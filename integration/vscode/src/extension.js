// Flast FHX — a extensão já inicia o LSP sozinha:
// highlighting + completion/hover/diagnostics/symbols/definition.
// Não há outro lugar para configurar: `flast.jinga` (binário) e `flast.lsp`
// (caminho do server; vazio = o embutido no VSIX) ficam nas configurações
// da extensão, e nada mais.
"use strict";
const path = require("path");
const fs = require("fs");
const vscode = require("vscode");

let client;

function caminhoDoLsp(context, cfg) {
  const configurado = cfg.get("lsp");
  if (configurado) return configurado;
  // o LSP do Flast é o servidor Node (baseado no motor LSP da jinga: `--ast`/
  // `--check` sobre o .fhx transpilado).  O .pr antigo fica como fallback.
  const js = path.join(context.extensionPath, "server", "flast-lsp.js");
  if (fs.existsSync(js)) return js;
  return path.join(context.extensionPath, "server", "flast-lsp.pr");
}

function ativar(context) {
  const cfg = vscode.workspace.getConfiguration("flast");
  const jinga = cfg.get("jinga") || "jinga";
  const lsp = caminhoDoLsp(context, cfg);
  if (!fs.existsSync(lsp)) {
    vscode.window.showErrorMessage(
      `Flast: LSP não encontrado em ${lsp} (defina flast.lsp).`,
    );
    return;
  }
  const {
    LanguageClient,
    TransportKind,
  } = require("vscode-languageclient/node");
  const raiz =
    vscode.workspace.workspaceFolders && vscode.workspace.workspaceFolders[0];
  const ehJs = lsp.endsWith(".js");
  const comando = ehJs ? process.execPath || "node" : jinga;
  const server = {
    command: comando,
    args: [lsp],
    transport: TransportKind.stdio,
  };
  client = new LanguageClient("flast", "Flast Language Server", server, {
    documentSelector: [{ language: "fhx" }, { language: "flast-config" }],
    workspaceFolder: raiz,
  });
  client.start();
}

function desativar() {
  if (client) return client.stop();
}

module.exports = { activate: ativar, deactivate: desativar };
