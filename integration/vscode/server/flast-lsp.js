#!/usr/bin/env node
"use strict";
/*
 * Flast LSP (Node) — baseado no motor LSP da jinga.
 *
 * O motor da jinga expõe `jinga --ast` (árvore JSON com linha/coluna) e
 * `jinga --check` (erros) para arquivos .pr.  O .fhx (JSX) não é .pr, então o
 * LSP transpila o .fhx com o transpilador do Flast (flast-jsx.pr, o mesmo do
 * build) e roda o motor da jinga em cima do .pr gerado.  Tudo o que responde
 * (diagnóstico, símbolos, hover, definição, completion) sai da árvore do
 * motor — nada de lista fixa de tags nem regex de varredura de arquivos.
 *
 * Protocolo LSP por stdio (JSON-RPC com Content-Length).  Logs em stderr.
 */

const cp = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");

// ---------------------------------------------------------------------------
// Localiza o motor
// ---------------------------------------------------------------------------

function jingaBin() {
  return process.env.FLAST_JINGA || "jinga";
}

function libFlast() {
  const p = process.env.FLAST_HOME;
  if (p && fs.existsSync(path.join(p, "flast-jsx.pr"))) return p;
  const home = process.env.HOME || "";
  const padrao = path.join(home, ".jinga", "libs", "Flast");
  if (fs.existsSync(path.join(padrao, "flast-jsx.pr"))) return padrao;
  // ao lado deste server (VSIX embutido)
  const local = __dirname;
  if (fs.existsSync(path.join(local, "flast-jsx.pr"))) return local;
  return null;
}

let _cacheLib;
function libDir() {
  if (_cacheLib !== undefined) return _cacheLib;
  _cacheLib = libFlast();
  return _cacheLib;
}

function run(cmd, args, input) {
  try {
    const r = cp.execFileSync(cmd, args, {
      input: input === undefined ? undefined : input,
      encoding: "utf8",
      maxBuffer: 8 * 1024 * 1024,
      timeout: 15000,
    });
    return { ok: true, stdout: r, stderr: "", status: 0 };
  } catch (e) {
    return {
      ok: false,
      stdout: e.stdout ? String(e.stdout) : "",
      stderr: e.stderr ? String(e.stderr) : String(e.message || e),
      status: typeof e.status === "number" ? e.status : 1,
    };
  }
}

// ---------------------------------------------------------------------------
// Transpilação .fhx -> .pr (transpilador do Flast, o mesmo do build)
// ---------------------------------------------------------------------------

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "flast-lsp-"));

// Espelho temporario do projeto: transpila cada .fhx para .pr no mesmo
// caminho relativo, dentro de TMP.  Os imports relativos continuam
// resolvendo (qualquer nome de pasta/arquivo), e o --check encontra os
// modulos importados como .pr.  Nada e escrito dentro do projeto.
let _espelhoRaiz = null;
let _espelhoFeito = new Set();
function raizDoProjeto(p) {
  if (raizProjeto) return path.resolve(raizProjeto);
  let d = path.resolve(p);
  try {
    if (fs.statSync(d).isFile()) d = path.dirname(d);
  } catch (e) {
    d = path.dirname(d);
  }
  return d;
}
function espelharProjeto(p, forcar) {
  const raiz = raizDoProjeto(p);
  if (!raiz || !fs.existsSync(raiz)) return null;
  const dest = path.join(TMP, "espelho-" + Buffer.from(raiz).toString("hex").slice(0, 16));
  const marca = path.join(dest, ".pronto");
  if (!forcar && _espelhoRaiz === dest && fs.existsSync(marca)) return dest;
  const lib = libDir();
  if (!lib) return null;
  const transpilarArq = (arq) => {
    const rel = path.relative(raiz, arq);
    const out = path.join(dest, rel).replace(/\.fhx$/i, ".pr");
    fs.mkdirSync(path.dirname(out), { recursive: true });
    const r = run(jingaBin(), [path.join(lib, "flast-jsx.pr"), arq]);
    let s = r.stdout || "";
    s = s.replace(/\.fhx' import/g, ".pr' import").replace(/\.fhx" import/g, '.pr" import');
    s = s.replace(/^@@JSX_IMPORT@@\n?/m, "");
    const usados = [
      "_JsxTag", "_JsxComp", "_JsxFrag", "_JsxSpread",
      "ParaCada", "Se", "Cond", "Filhos", "ListaFiltro",
    ].filter((n) => s.includes(n + "(") || s.includes(n + " ("));
    if (usados.length) s = "from 'Flast.jsx' import " + usados.join(", ") + "\n" + s;
    fs.writeFileSync(out, s, "utf8");
  };
  const andar = (dir) => {
    let itens = [];
    try { itens = fs.readdirSync(dir, { withFileTypes: true }); } catch (e) { return; }
    for (const it of itens) {
      if (it.isSymbolicLink()) continue;
      const p2 = path.join(dir, it.name);
      if (it.isDirectory()) andar(p2);
      else if (/\.fhx$/i.test(it.name)) {
        try { transpilarArq(p2); } catch (e) { /* */ }
      } else if (/\.pr$/i.test(it.name)) {
        const rel = path.relative(raiz, p2);
        const out = path.join(dest, rel);
        fs.mkdirSync(path.dirname(out), { recursive: true });
        try { fs.copyFileSync(p2, out); } catch (e) { /* */ }
      }
    }
  };
  andar(raiz);
  try { fs.writeFileSync(marca, String(Date.now()), "utf8"); } catch (e) { /* */ }
  _espelhoRaiz = dest;
  return dest;
}

function transpilar(uri, texto) {
  const lib = libDir();
  if (!lib)
    return {
      ok: false,
      erro: "flast-jsx.pr nao encontrado (defina FLAST_HOME)",
    };
  const base = path.basename(uri).replace(/^file:\/\//, "") || "doc.fhx";
  // Nada e escrito dentro do projeto.  O .fhx editado vai para o espelho
  // temporario no mesmo caminho relativo a raiz; imports relativos resolvem
  // e o projeto nao ve arquivo extra.
  const arqReal = uriParaPath(uri);
  const espelho = espelharProjeto(arqReal, false);
  const baseFhx = base.replace(/[^\w.\-]/g, "_").replace(/\.(pr|fhx)$/i, "") + ".fhx";
  const raiz = raizDoProjeto(arqReal);
  let tmp;
  let rel = path.relative(raiz, arqReal);
  if (espelho && rel && !rel.startsWith("..") && !path.isAbsolute(rel)) {
    tmp = path.join(espelho, rel);
    if (/\.pr$/i.test(tmp)) tmp = tmp.replace(/\.pr$/i, ".fhx");
  } else {
    tmp = path.join(TMP, baseFhx);
  }
  fs.mkdirSync(path.dirname(tmp), { recursive: true });
  fs.writeFileSync(tmp, texto, "utf8");
  const r = run(jingaBin(), [path.join(lib, "flast-jsx.pr"), tmp]);
  let saida = r.stdout || "";
  // erro de transpilacao: o transpilador escreve `erro: JSX em <arq> pos
  // <n>: <msg>` no stdout (ou stderr) e sai com codigo != 0.  Sem isto o LSP
  // analisa o texto de erro como .pr e cospe diagnosticos absurdos
  // ('5K3yeM' nao e numero nem nome...) em vez do erro real.
  if (r.status !== 0) {
    const bruto = (saida + "\n" + (r.stderr || "")).trim();
    const linhasErro = bruto.split("\n").filter((l) => /erro:/i.test(l));
    let erro = linhasErro[0] || bruto || "falha ao transpilar";
    erro = erro.trim();
    let linhaErr = 0;
    const mpos = /\bpos\s+(\d+)/.exec(erro);
    if (mpos) {
      const pos = parseInt(mpos[1], 10);
      linhaErr = (texto.slice(0, pos).match(/\n/g) || []).length;
    }
    // limpa o caminho absoluto do tmp (o usuario ve o arquivo dele)
    erro = erro.replace(/ em \S+ pos \d+:/, ":").replace(/^erro:\s*/i, "");
    return { ok: false, erro, linha: linhaErr };
  }
  // igual ao build (ComImportJsx): imports relativos do app apontam para
  // .fhx no fonte, mas no gerado sao .pr.  Sem isso o --check tenta
  // analisar o .fhx importado como .pr e acusa "expressao invalida".
  saida = saida.replace(/\.fhx' import/g, ".pr' import");
  saida = saida.replace(/\.fhx" import/g, '.pr" import');
  // o transpilador emite o marcador @@JSX_IMPORT@@; o build troca por
  // `from 'Flast.jsx' import ...`.  Aqui fazemos o mesmo, senao o
  // `jinga --check` acusa `name '_JsxTag' is not defined` em todo .fhx.
  const q = /^@@JSX_IMPORT@@\n?/m;
  if (q.test(saida)) {
    saida = saida.replace(q, "");
    const usados = [
      "_JsxTag", "_JsxComp", "_JsxFrag", "_JsxSpread",
      "ParaCada", "Se", "Cond", "Filhos", "ListaFiltro",
    ].filter((n) => saida.includes(n + "(") || saida.includes(n + " ("));
    if (usados.length) saida = "from 'Flast.jsx' import " + usados.join(", ") + "\n" + saida;
  }
  // o .pr gerado vai para o espelho, ao lado dos modulos importados
  const saidaPr = espelho && rel && !rel.startsWith("..") && !path.isAbsolute(rel)
    ? path.join(espelho, rel).replace(/\.(fhx|pr)$/i, ".pr")
    : path.join(TMP, base.replace(/\.[a-z]+$/i, "") + ".pr");
  try {
    fs.mkdirSync(path.dirname(saidaPr), { recursive: true });
    fs.writeFileSync(saidaPr, saida, "utf8");
  } catch (e) { /* */ }
  return { ok: true, pr: saida, arquivo: saidaPr };
}

function transpilarPr(uri, texto) {
  return { ok: true, pr: texto, arquivo: uri.replace(/^file:\/\//, "") };
}

// ---------------------------------------------------------------------------
// Motor do jinga: --ast e --check sobre um .pr
// ---------------------------------------------------------------------------

function motorPr(pr, sufixo, arquivo) {
  // quando sabemos o arquivo real do .fhx, o .pr gerado vai para o espelho
  // temporario no mesmo caminho relativo, para imports relativos resolverem.
  // Nada e escrito dentro do projeto.
  let tmp = path.join(TMP, "doc_" + sufixo + ".pr");
  if (arquivo) {
    const dentroDoTmp = String(arquivo).startsWith(TMP);
    if (dentroDoTmp) {
      try { fs.mkdirSync(path.dirname(arquivo), { recursive: true }); } catch (e) { /* */ }
      tmp = arquivo;
    }
  }
  fs.writeFileSync(tmp, pr, "utf8");
  const ast = run(jingaBin(), ["--ast", tmp]);
  const chk = run(jingaBin(), ["--check", tmp]);
  let arvore = null;
  let erros = [];
  try {
    const j = JSON.parse((ast.stdout || "").trim() || "{}");
    arvore = j && j.arvore ? j.arvore : null;
  } catch (e) {
    /* */
  }
  try {
    const c = JSON.parse((chk.stdout || "").trim() || "{}");
    if (c && Array.isArray(c.erros)) erros = c.erros;
  } catch (e) {
    // --check pode sair em stderr/status != 0 sem JSON
    if (chk.status !== 0 && (chk.stderr || "").trim()) {
      erros = [{ mensagem: (chk.stderr || "").trim() }];
    }
  }
  return { arvore, erros };
}

// ---------------------------------------------------------------------------
// Indexação a partir da AST da jinga (sem regex varrendo o projeto)
// ---------------------------------------------------------------------------

function acharNo(arvore, fn) {
  const out = [];
  (function walk(n) {
    if (!n || typeof n !== "object") return;
    out.push(n);
    fn(n);
    for (const f of filhos(n)) walk(f);
  })(arvore);
  return out;
}

function filhos(n) {
  const out = [];
  if (!n || typeof n !== "object") return out;
  for (const k of Object.keys(n)) {
    const v = n[k];
    if (Array.isArray(v)) {
      for (const x of v) if (x && typeof x === "object") out.push(x);
    } else if (v && typeof v === "object" && typeof v.k === "string") {
      out.push(v);
    }
  }
  return out;
}

function nomeDeImport(n) {
  return n && n.texto && /^(ImportStmt)$/.test(n.k) ? n : null;
}

function analisarArvore(arvore) {
  const simbolos = [];
  const imports = [];
  if (!arvore) return { simbolos, imports };

  const nodes = acharNo(arvore, () => {});
  for (const n of nodes) {
    if (n.k === "ImportStmt") {
      const nomes = [];
      if (Array.isArray(n.lista2)) {
        n.lista2.forEach((x, i) => {
          nomes.push({
            nome: x && x.texto ? x.texto : "",
            linha: n.l || 1,
            col: x && x.c ? x.c : 1,
          });
        });
      }
      let mod = "";
      if (Array.isArray(n.lista) && n.lista.length && n.lista[0]) {
        mod = String(n.lista[0].texto || "");
      }
      imports.push({ modulo: mod, nomes, linha: n.l || 1 });
    }
    if (n.k === "FunctDecl" || n.k === "FuncDecl") {
      const nome =
        typeof n.texto === "string" ? n.texto : n.nome ? String(n.nome) : "";
      if (nome) {
        simbolos.push({
          nome,
          linha: n.l || 1,
          col: n.c || 1,
          linhaFim: n.l2 || n.l || 1,
          params: extrairParams(n),
        });
      }
    }
    if (n.k === "Name" && n.texto) {
      // nada: os names vem de imports/uses
    }
  }
  return { simbolos, imports };
}

function extrairParams(n) {
  // varios formatos possiveis; se nao achou, vazio
  const ps = n.params || n.parametros || n.listaParams;
  if (Array.isArray(ps))
    return ps.map((p) => (p && (p.texto || p.nome)) || String(p)).join(", ");
  if (typeof n.params === "string") return n.params;
  return "";
}

// ---------------------------------------------------------------------------
// Documentos abertos
// ---------------------------------------------------------------------------

const docs = new Map(); // uri -> { texto, langId, versao }
let raizProjeto = "";

function uriParaPath(uri) {
  return String(uri || "").replace(/^file:\/\//, "");
}

function acharRaiz(uri) {
  if (raizProjeto) return path.resolve(raizProjeto);
  const arq = uriParaPath(uri);
  if (arq) {
    const d = path.dirname(path.resolve(arq));
    if (fs.existsSync(d)) return d;
  }
  return process.cwd();
}

// ---------------------------------------------------------------------------
// Análise de um documento (cache por texto)
// ---------------------------------------------------------------------------

const cacheAnalise = new Map(); // uri -> { texto, resultado }

function ehJsx(uri, langId) {
  const p = uriParaPath(uri);
  return langId === "fhx" || /\.fhx$/i.test(p);
}

function analisarDocumento(uri, texto, langId) {
  const c = cacheAnalise.get(uri);
  if (c && c.texto === texto) return c.resultado;

  let r;
  if (ehJsx(uri, langId)) {
    const t = transpilar(uri, texto);
    if (!t.ok) {
      r = {
        ok: false,
        erro: t.erro,
        arvore: null,
        erros: [{ mensagem: t.erro, linha: 0, col: 0 }],
      };
    } else {
      const m = motorPr(t.pr, "fhx", t.arquivo);
      r = {
        ok: true,
        pr: t.pr,
        arvore: m.arvore,
        erros: m.erros,
        ...analisarArvore(m.arvore),
      };
      if (process.env.FLAST_LSP_DEBUG) {
        process.stderr.write("[flast-lsp] arvore=" + (m.arvore ? m.arvore.k : "null") + " simb=" + r.simbolos.length + "\n");
      }
    }
  } else {
    const m = motorPr(texto, "pr", uriParaPath(uri));
    r = {
      ok: true,
      pr: texto,
      arvore: m.arvore,
      erros: m.erros,
      ...analisarArvore(m.arvore),
    };
  }
  cacheAnalise.set(uri, { texto, resultado: r });
  return r;
}

// ---------------------------------------------------------------------------
// JSON-RPC sobre stdio
// ---------------------------------------------------------------------------

let buf = Buffer.alloc(0);
let esperando = 0; // bytes do corpo
let corpoEhJson = false; // jsonrpc 2.0 sem Content-Length? nao: sempre Content-Length

function enviar(msg) {
  const dados = JSON.stringify(msg);
  process.stdout.write(
    "Content-Length: " + Buffer.byteLength(dados, "utf8") + "\r\n\r\n" + dados,
  );
}

let entradaPendente = "";
process.stdin.on("data", (chunk) => {
  entradaPendente += chunk.toString("utf8");
  processar();
});
process.stdin.on("end", () => process.exit(0));

function processar() {
  for (;;) {
    const idx = entradaPendente.indexOf("\r\n\r\n");
    if (idx < 0) return;
    const cab = entradaPendente.slice(0, idx);
    const m = /content-length:\s*(\d+)/i.exec(cab);
    if (!m) {
      // sem header valido: descarta a linha para nao travar
      entradaPendente = entradaPendente.slice(idx + 4);
      continue;
    }
    const n = parseInt(m[1], 10);
    const ini = idx + 4;
    if (Buffer.byteLength(entradaPendente.slice(ini), "utf8") < n) return;
    // corta o corpo em bytes (utf8)
    const corpoBytes = Buffer.from(entradaPendente.slice(ini), "utf8");
    const corpo = corpoBytes.slice(0, n).toString("utf8");
    const resto = corpoBytes.slice(n).toString("utf8");
    entradaPendente = resto;
    let msg;
    try {
      msg = JSON.parse(corpo);
    } catch (e) {
      continue;
    }
    tratar(msg);
  }
}

function resposta(id, result) {
  enviar({ jsonrpc: "2.0", id, result });
}

function respostaErro(id, code, message) {
  enviar({ jsonrpc: "2.0", id, error: { code, message } });
}

function notificacao(method, params) {
  enviar({ jsonrpc: "2.0", method, params });
}

// ---------------------------------------------------------------------------
// Diagnósticos
// ---------------------------------------------------------------------------

function publicarDiags(uri) {
  const doc = docs.get(uri);
  const texto = doc ? doc.texto : "";
  const lang = doc ? doc.langId : "";
  const a = analisarDocumento(uri, texto, lang);
  const diags = [];

  if (a.ok === false && a.erro) {
    diags.push({
      range: {
        start: { line: 0, character: 0 },
        end: { line: 0, character: 1 },
      },
      severity: 1,
      source: "flast-lsp",
      message: a.erro,
    });
  } else if (Array.isArray(a.erros)) {
    for (const e of a.erros) {
      const linha = Math.max(
        0,
        (typeof e.linha === "number" ? e.linha : e.line || 1) - 1,
      );
      const col = Math.max(
        0,
        (typeof e.coluna === "number"
          ? e.coluna
          : typeof e.col === "number"
            ? e.col
            : 1) - 1,
      );
      const msg = e.mensagem || e.message || e.msg || String(e);
      if (!msg || /^ok$/.test(msg)) continue;
      diags.push({
        range: {
          start: { line: linha, character: col },
          end: { line: linha, character: col + 1 },
        },
        severity: 1,
        source: "flast-lsp",
        message: msg,
      });
    }
  }

  notificacao("textDocument/publishDiagnostics", { uri, diagnostics: diags });
}

// ---------------------------------------------------------------------------
// Posição -> offset (UTF-16, como o LSP)
// ---------------------------------------------------------------------------

function offsetDe(texto, line, character) {
  const linhas = texto.split("\n");
  let off = 0;
  for (let i = 0; i < line && i < linhas.length; i++)
    off += linhas[i].length + 1;
  off += character;
  return Math.min(off, texto.length);
}

function posDe(texto, off) {
  const antes = texto.slice(0, off);
  const lin = antes.split("\n");
  return { line: lin.length - 1, character: lin[lin.length - 1].length };
}

function palavraEm(texto, off) {
  let i = off,
    f = off;
  const id = (c) => /[A-Za-z0-9_.\-]/.test(c);
  while (i > 0 && id(texto[i - 1])) i--;
  while (f < texto.length && id(texto[f])) f++;
  return texto.slice(i, f);
}

// ---------------------------------------------------------------------------
// Completion (a partir da AST + imports + palavras do motor)
// ---------------------------------------------------------------------------

function completions(uri, pos) {
  const doc = docs.get(uri) || { texto: "", langId: "" };
  const texto = doc.texto;
  const off = offsetDe(texto, pos.line, pos.character);
  const antes = texto.slice(0, off);
  const a = analisarDocumento(uri, texto, doc.langId);
  const itens = [];
  const vistos = new Set();
  const add = (label, kind, detail, doc) => {
    if (!label || vistos.has(label)) return;
    vistos.add(label);
    const it = { label, kind, detail };
    if (doc) it.documentation = { kind: "markdown", value: doc };
    itens.push(it);
  };

  // dentro de uma tag?  (ultimo < depois do ultimo >)
  const ultAbre = antes.lastIndexOf("<");
  const ultFecha = antes.lastIndexOf(">");
  const dentroTag = ultAbre > ultFecha;
  if (dentroTag) {
    // atributos: do AST (tudo que pareca atributo de JSX no codigo gerado
    // venha como atributo de elementos _JsxTag) + atributos comuns do DOM.
    const comuns = [
      "class",
      "className",
      "id",
      "style",
      "href",
      "src",
      "alt",
      "title",
      "type",
      "name",
      "value",
      "placeholder",
      "disabled",
      "checked",
      "for",
      "onClick",
      "onChange",
      "onInput",
      "onSubmit",
      "key",
      "children",
    ];
    for (const x of comuns) add(x, 5, "atributo");
    // atributos vistos na AST (Name/Keyword depois do _JsxTag)
    if (a && a.arvore) {
      const nodes = acharNo(a.arvore, () => {});
      for (const n of nodes) {
        if (n.k === "Name" && n.texto && /^[A-Za-z_][\w]*$/.test(n.texto)) {
          // nao temos tipo de contexto aqui; so
        }
      }
    }
    return { isIncomplete: false, items: itens };
  }

  // fora de tag: tags/componentes importados (da AST) + HTML
  if (a && Array.isArray(a.imports)) {
    for (const imp of a.imports) {
      const mod = imp.modulo || "";
      for (const nm of imp.nomes || []) {
        if (!nm || !nm.nome) continue;
        add(
          nm.nome,
          3,
          "importado de " + mod,
          mod ? "```jinga\n" + nm.nome + "\n```\n\n`" + mod + "`" : undefined,
        );
      }
    }
  }
  // simbolos (functs) do documento e do projeto
  if (a && Array.isArray(a.simbolos)) {
    for (const s of a.simbolos)
      add(
        s.nome,
        3,
        "funct",
        "```jinga\nfunct " + s.nome + "(" + s.params + ")\n```",
      );
  }
  const raiz = acharRaiz(uri);
  for (const comp of componentesDoProjeto(raiz)) {
    add(
      comp.nome,
      7,
      "componente",
      comp.arquivo ? "`" + comp.arquivo + "`" : undefined,
    );
  }
  // tags html (do vocabulario HTML — sem lista de tags do DOM na gramatica)
  const html = [
    "Div",
    "Span",
    "P",
    "H1",
    "H2",
    "H3",
    "H4",
    "H5",
    "H6",
    "A",
    "Header",
    "Nav",
    "Main",
    "Footer",
    "Section",
    "Article",
    "Aside",
    "Ul",
    "Ol",
    "Li",
    "Table",
    "Tbody",
    "Tr",
    "Th",
    "Td",
    "Form",
    "Label",
    "Input",
    "Button",
    "Select",
    "Textarea",
    "Img",
    "Br",
    "Hr",
    "Strong",
    "Em",
    "B",
    "I",
    "Code",
    "Pre",
    "Small",
  ];
  for (const x of html) add(x, 7, "tag html <" + x.toLowerCase() + ">");

  return { isIncomplete: false, items: itens };
}

function componentesDoProjeto(raiz) {
  const out = [];
  if (!raiz || !fs.existsSync(raiz)) return out;
  const vistos = new Map();
  (function walk(dir) {
    let ents = [];
    try {
      ents = fs.readdirSync(dir, { withFileTypes: true });
    } catch (e) {
      return;
    }
    for (const ent of ents) {
      if (ent.isSymbolicLink()) continue;
      const p = path.join(dir, ent.name);
      if (ent.isDirectory()) {
        walk(p);
        continue;
      }
      if (!/\.(fhx|pr)$/i.test(ent.name)) continue;
      try {
        const s = fs.readFileSync(p, "utf8");
        const re = /(?:^|\n)\s*(?:private\s+)?funct\s+([A-Za-z_$][\w$]*)\s*\(/g;
        let m;
        while ((m = re.exec(s))) {
          if (!vistos.has(m[1])) {
            vistos.set(m[1], p);
            out.push({ nome: m[1], arquivo: p });
          }
        }
      } catch (e) {
        /* */
      }
    }
  })(raiz);
  return out;
}

// ---------------------------------------------------------------------------
// Hover / Definition / DocumentSymbol
// ---------------------------------------------------------------------------

// O .fhx e transpilado para .pr: as linhas da AST (do .pr) nao entendem ao
// original quando o JSX comprime linhas.  Acha a linha real da declaracao
// `funct Nome(` (ou `export const Nome`) no texto do editor.
function linhaNoOriginal(texto, nome) {
  const linhas = texto.split("\n");
  const esc = nome.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp("(?:^|\\n)\\s*(?:funct|export\\s+const)\\s+" + esc + "\\b");
  for (let i = 0; i < linhas.length; i++) {
    if (new RegExp("\\b" + esc + "\\b").test(linhas[i]) &&
        /(?:^|\s)(?:funct|export\s+const)\s/.test(linhas[i])) {
      return { line: i, character: Math.max(0, linhas[i].indexOf(nome)) };
    }
  }
  const m = re.exec(texto);
  if (m) {
    const antes = texto.slice(0, m.index + (m[0].lastIndexOf(nome) >= 0 ? m[0].lastIndexOf(nome) : 0));
    const lin = antes.split("\n");
    return { line: lin.length - 1, character: lin[lin.length - 1].length };
  }
  return null;
}

function hover(uri, pos) {
  const doc = docs.get(uri) || { texto: "", langId: "" };
  const off = offsetDe(doc.texto, pos.line, pos.character);
  const pal = palavraEm(doc.texto, off);
  if (!pal) return null;
  const a = analisarDocumento(uri, doc.texto, doc.langId);
  if (a && Array.isArray(a.simbolos)) {
    const s = a.simbolos.find((x) => x.nome === pal);
    if (s) {
      const loc = linhaNoOriginal(doc.texto, s.nome);
      const lin = loc ? loc.line + 1 : s.linha;
      return {
        contents: {
          kind: "markdown",
          value:
            "**funct** `" +
            s.nome +
            "(" +
            s.params +
            ")`\n\n" +
            path.basename(uriParaPath(uri)) +
            ":" +
            lin,
        },
      };
    }
  }
  if (a && Array.isArray(a.imports)) {
    for (const imp of a.imports) {
      const nm = (imp.nomes || []).find((x) => x && x.nome === pal);
      if (nm)
        return {
          contents: {
            kind: "markdown",
            value: "importado de `" + imp.modulo + "`",
          },
        };
    }
  }
  const comp = componentesDoProjeto(acharRaiz(uri)).find((c) => c.nome === pal);
  if (comp)
    return {
      contents: {
        kind: "markdown",
        value: "**componente** `" + comp.nome + "`\n\n`" + comp.arquivo + "`",
      },
    };
  return null;
}

function definicao(uri, pos) {
  const doc = docs.get(uri) || { texto: "", langId: "" };
  const off = offsetDe(doc.texto, pos.line, pos.character);
  const pal = palavraEm(doc.texto, off);
  if (!pal) return null;
  const a = analisarDocumento(uri, doc.texto, doc.langId);
  if (a && Array.isArray(a.simbolos)) {
    const s = a.simbolos.find((x) => x.nome === pal);
    if (s) {
      const loc = linhaNoOriginal(doc.texto, s.nome);
      const lin = loc ? loc.line : Math.max(0, s.linha - 1);
      const col = loc ? loc.character : Math.max(0, s.col - 1);
      return {
        uri,
        range: {
          start: {
            line: lin,
            character: col,
          },
          end: {
            line: lin,
            character: col + pal.length,
          },
        },
      };
    }
  }
  const comp = componentesDoProjeto(acharRaiz(uri)).find((c) => c.nome === pal);
  if (comp) {
    return {
      uri: "file://" + comp.arquivo,
      range: {
        start: { line: 0, character: 0 },
        end: { line: 0, character: 1 },
      },
    };
  }
  return null;
}

function symbols(uri) {
  const doc = docs.get(uri) || { texto: "", langId: "" };
  const a = analisarDocumento(uri, doc.texto, doc.langId);
  const out = [];
  if (!a) return out;
  const linhas = doc.texto.split("\n");
  const fimDoc = Math.max(0, linhas.length - 1);
  for (const s of a.simbolos || []) {
    const loc = linhaNoOriginal(doc.texto, s.nome);
    const lin = Math.max(0, Math.min(loc ? loc.line : s.linha - 1, fimDoc));
    // o range vai da linha do simbolo ate o fim dele (linhaFim), sem never
    // passar do fim do documento.
    const ini = lin;
    const fim = Math.max(ini, Math.min((s.linhaFim || s.linha) - 1, fimDoc));
    const linhaTxt = linhas[ini] || "";
    // o selectionRange precisa estar DENTRO do range: se a heuristica
    // (linhaNoOriginal) colocou a coluna fora da linha do simbolo, usa a
    // posicao do nome na propria linha do range.
    let col = Math.max(0, Math.min(loc ? loc.character : s.col - 1, linhaTxt.length));
    if (loc && loc.line !== ini) col = Math.max(0, linhaTxt.indexOf(s.nome));
    if (col < 0) col = 0;
    let colFim = Math.min(col + s.nome.length, linhaTxt.length);
    if (colFim <= col) colFim = Math.min(col + 1, Math.max(linhaTxt.length, col + 1));
    out.push({
      name: s.nome,
      kind: 12, // Function
      detail: s.params,
      range: {
        start: { line: ini, character: 0 },
        end: { line: fim, character: 0 },
      },
      selectionRange: {
        start: { line: ini, character: col },
        end: { line: ini, character: colFim },
      },
    });
  }
  return out;
}

// ---------------------------------------------------------------------------
// Tratamento das mensagens
// ---------------------------------------------------------------------------

function tratar(msg) {
  const method = msg.method;
  const params = msg.params || {};
  const id = msg.id;
  const temId = id !== undefined;

  switch (method) {
    case "initialize":
      if (params.rootUri) raizProjeto = uriParaPath(params.rootUri);
      else if (params.rootPath) raizProjeto = String(params.rootPath);
      else if (Array.isArray(params.workspaceFolders) && params.workspaceFolders.length) {
        const wf = params.workspaceFolders[0];
        if (wf && wf.uri) raizProjeto = uriParaPath(wf.uri);
      }
      resposta(id, {
        capabilities: {
          textDocumentSync: 1,
          completionProvider: { triggerCharacters: ["<", " ", "{", "."] },
          hoverProvider: true,
          definitionProvider: true,
          documentSymbolProvider: true,
        },
        serverInfo: { name: "flast-lsp", version: "0.2.0" },
      });
      return;
    case "initialized":
      return;
    case "shutdown":
      resposta(id, null);
      return;
    case "exit":
      process.exit(0);
    case "textDocument/didOpen": {
      const td = params.textDocument || {};
      docs.set(td.uri, {
        texto: td.text || "",
        langId: td.languageId || "",
        versao: td.version,
      });
      publicarDiags(td.uri);
      return;
    }
    case "textDocument/didChange": {
      const td = params.textDocument || {};
      const prev = docs.get(td.uri) || { langId: "" };
      const changes = params.contentChanges || [];
      const texto = changes.length
        ? changes[changes.length - 1].text
        : prev.texto;
      docs.set(td.uri, {
        texto,
        langId: td.languageId || prev.langId,
        versao: td.version,
      });
      publicarDiags(td.uri);
      return;
    }
    case "textDocument/didClose": {
      const td = params.textDocument || {};
      docs.delete(td.uri);
      cacheAnalise.delete(td.uri);
      notificacao("textDocument/publishDiagnostics", {
        uri: td.uri,
        diagnostics: [],
      });
      return;
    }
    case "textDocument/completion":
      resposta(id, completions(params.textDocument.uri, params.position));
      return;
    case "textDocument/hover":
      resposta(id, hover(params.textDocument.uri, params.position));
      return;
    case "textDocument/definition":
      resposta(id, definicao(params.textDocument.uri, params.position));
      return;
    case "textDocument/documentSymbol":
      resposta(id, symbols(params.textDocument.uri));
      return;
    default:
      if (temId) resposta(id, null);
      return;
  }
}
