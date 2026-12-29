# Flast

Framework web para a linguagem [Jinga](https://github.com/kleberDevion/poolscript): renderização no servidor, roteamento pelo caminho dos arquivos, layouts e boundaries, handlers HTTP, middleware, redirects, CSS, JSX em `.fhx`, CLI e LSP.

O princípio central do Flast é **não depender de nomes reservados**. O nome do arquivo, da pasta, da função de entrada e de qualquer auxiliar é livre. O papel de cada arquivo (página, layout, loading, erro, 404, middleware, handler HTTP ou redirect) é descoberto pelo **conteúdo do código**, não pelo nome.

Tudo neste repositório é escrito em Jinga: runtime, analisador de conteúdo, build, transpilador JSX e LSP.

## Como os papéis são descobertos

O analisador em `Flast/flast-analise.pr` lê as funções de topo de cada `.pr`/`.fhx` e pontua qual delas é a entrada do arquivo por assinatura, retorno de markup, uso do contexto e chamadas internas. Auxiliares no mesmo arquivo podem ser públicos; não é obrigatório marcá-los como privados.

O papel do arquivo é classificado por sinais do próprio código:

| Papel | Como é reconhecido |
|---|---|
| página | função de entrada com markup/HTML, sem sinais de boundary, layout ou loading |
| layout | função de entrada com markup que usa `Ctx["children"]` |
| loading | markup de carregamento (texto como "Carregando", "loading", "aguarde" ou "spinner") sem título de página |
| erro | boundary com markup de erro (dois parâmetros `(Ctx, Err)` ou texto de erro 500/erro interno) |
| 404 | boundary com markup de 404/não encontrado (um ou dois parâmetros) |
| middleware | função sem markup que usa o `Ctx` e controla a requisição (`Ctx["redirect"]`, `Ctx["resposta"]`, `Ctx["error"]`, helpers como `Redirecionar`, `Respondido`, `JsonCtx`, `NaoEncontrado`, `ErroHttp`, ou retorno de controle `Null`/`True`/`False`) |
| handler HTTP | arquivo com funções de verbo HTTP (`Get`, `Post`, `Put`, `Patch`, `Delete`) |
| redirect | arquivo sem funções de rota com uma variável de topo contendo um caminho `"/..."` |
| ignorado | wrapper vazio (por exemplo, só devolve `Ctx["children"]` sem markup) ou arquivo sem papel |

O mesmo classificador é usado pelo build, pelo roteador em runtime e pelo LSP. Também não há nomes fixos para:

- a pasta que contém a árvore de rotas: o build pontua as árvores do projeto pelo conteúdo e escolhe a que concentra páginas/handlers que usam o contexto;
- o arquivo de entrada da aplicação: a CLI procura por `.pr` que chamam `Run()`/`Serve()`;
- a variável de prefixo do middleware ou a variável de destino do redirect: qualquer variável de topo com um literal de caminho é lida;
- o nome da função de entrada ou de componentes/auxiliares.

## Estrutura do repositório

| Caminho | Descrição |
|---|---|
| `Flast/flast-analise.pr` | Análise de conteúdo: funções de topo, escolha da entrada, classificação de papéis, variável de caminho |
| `Flast/flast-build.pr` | Build: descobre a raiz de rotas, transpila `.fhx`/`.pr` para `.gerado/`, gera carregadores e JS do cliente |
| `Flast/flast-jsx.pr` | Transpilador JSX `.fhx` → Jinga e extração de estado/handlers do cliente |
| `Flast/flast.pr` | Runtime: registro de rotas, dispatch, páginas, layouts, boundaries, HTTP, redirects, static |
| `Flast/router.pr` | Varredura da árvore de rotas, ordenação por especificidade, matching, herança de layouts/middleware/boundaries |
| `Flast/ctx.pr` | Contexto da requisição (`Ctx`) e helpers de navegação/resposta |
| `Flast/middleware.pr` | Execução de middleware e interpretação do resultado |
| `Flast/html.pr` | Escape, helpers HTML e `Documento` |
| `Flast/component.pr` | Helpers de componentes (`Props`, `Filhos`, `Classe`, `Se`, `Atributos`, `Criar`, `Compor`, `Repeat`) |
| `Flast/jsx.pr` | Runtime JSX: tags, fragmentos, componentes, listas, condicionais |
| `Flast/tags.pr` | Uma função Jinga por tag HTML |
| `Flast/css.pr` | Helpers de CSS inline, regras, folhas e especificidade |
| `Flast/priority.pr` | Prioridade de componentes/tags e ordenação CSS |
| `Flast/flast-config.pr` | Leitura de `project.config.flast` |
| `Flast/flast-lsp.pr` | Language Server em Jinga (JSON-RPC sobre stdio) |
| `Flast/__init__.pr` | Reexporta a API pública do pacote `Flast` |
| `bin/flast.pr` | CLI `flast` |
| `integration/vscode/` | Extensão VS Code: realce `.fhx` e LSP Node embutido |

## Requisitos e instalação

- binário `jinga` no `PATH`;
- o pacote `Flast` instalado como biblioteca Jinga:

```bash
jpkg install /caminho/para/Flast/Flast -asLib
```

Isso instala o pacote em `~/.jinga/libs/Flast`, permitindo `import Flast` e `from Flast.tags import ...` em qualquer projeto. O framework não é copiado para dentro da aplicação.

## Configuração do projeto

O arquivo opcional `project.config.flast` usa blocos com indentação:

```yaml
name: meu-app
static: assets
public: publico
build:
  carregadores: carregador.pr
  funcao: Inicializa
  pacote: Flast
```

| Chave | Padrão | Efeito |
|---|---|---|
| `static` | `static` | Pasta de assets servida em `/static/...`; também recebe o JS gerado do cliente em `<static>/__flast/` |
| `public` | `public` | Pasta copiada para `.gerado/public` no build |
| `build.carregadores` | `flast.carregadores.pr` | Nome do arquivo de carregador gerado na raiz do projeto |
| `build.funcao` | `Carregar` | Nome da função exportada pelo carregador gerado |
| `build.pacote` | `Flast` | Pacote de onde o carregador importa as funções de registro |

Essas chaves configuram apenas a geração do carregador e os caminhos de assets; não há configuração de nomes de rotas, arquivos de página, layouts ou funções.

## Build e CLI

```bash
flast build <projeto>
flast build <projeto> --routes
flast build <projeto> --sem-jsx
flast run <projeto> [porta]
flast lsp
flast version
```

Também é possível rodar o build diretamente:

```bash
jinga ~/.jinga/libs/Flast/flast-build.pr <projeto>
```

O build:

1. pontua as árvores de código do projeto e descobre a raiz de rotas pelo conteúdo;
2. transpila todos os `.fhx` e `.pr` do projeto para `.gerado/`, preservando a estrutura relativa para que os imports continuem funcionando;
3. copia a pasta `static` configurada para `.gerado/static` (e `public` para `.gerado/public`);
4. gera o carregador configurado com os imports das funções de entrada e os registros de cada papel;
5. em `.fhx` interativos, emite o JS do cliente em `<static>/__flast/` e injeta `Ctx["script"]` na página.

`.gerado/` é saída gerada: nunca edite esses arquivos à mão.

Um arquivo de entrada pode ter qualquer nome; o que importa é chamar a API do Flast:

```jinga
import Flast
from './carregador' import Inicializa

if __name__ == "main" {
    Flast.Create("meu-app");
    Inicializa();
    Flast.Run()
}
```

Variáveis de ambiente do runtime:

| Variável | Padrão | Descrição |
|---|---|---|
| `FLAST_PORT` | `3000` | Porta HTTP |
| `FLAST_HOST` | `127.0.0.1` | Endereço de bind |
| `FLAST_DEBUG` | `""` | `1`/`true` liga o debug do jinker |
| `FLAST_APP_DIR` | pasta gerada pelo build | Sobrescreve a pasta de rotas |
| `FLAST_HOME` | `~/.jinga/libs/Flast` | Localização do pacote usado pela CLI |

## Rotas e URLs

Cada arquivo-fonte dentro da árvore de rotas vira uma rota pelo caminho relativo:

- o nome do arquivo (sem a extensão) é o último segmento da URL;
- segmentos dinâmicos usam `[Nome]`, expostos em `Ctx["params"]["Nome"]`;
- catch-all usa `[...Nome]`, exposto em `Ctx["params"]["Nome"]` com o restante do caminho;
- a ordem de precedência é: mais segmentos primeiro; segmentos estáticos antes de dinâmicos; catch-all por último.

Quando o arquivo da raiz tem nome arbitrário, o roteador o mapeia para `/` se ele for o único arquivo de página de primeiro nível não referenciado por links internos do projeto e existir link para `/`. Projetos com uma única página também a mapeiam para `/`.

Layouts, loading, erro, 404 e middleware são herdados do segmento pai mais próximo que define cada um.

## Páginas e `Ctx`

Uma página recebe `Ctx` e devolve HTML (string ou JSX). Exemplo com nomes arbitrários de arquivo e função:

```jinga
# zonas/contato.pr
from 'Flast.html' import H

funct Formulario(dict Ctx) {
    str Id = str(Ctx["params"].get("Id", ""));
    Ctx["title"] = "Contato " + Id;
    return "<h1>Contato " + H(Id) + "</h1>"
}
```

Chaves de `Ctx`:

| Chave | Tipo | Descrição |
|---|---|---|
| `Ctx["path"]` | `str` | Caminho da requisição |
| `Ctx["method"]` | `str` | Método HTTP |
| `Ctx["params"]` | `dict` | Parâmetros dinâmicos da rota |
| `Ctx["search"]` / `Ctx["query"]` | `dict` | Reservados; use `Q(Ctx, chave, padrao)` para ler a query string via request |
| `Ctx["headers"]` | `dict` | Cabeçalhos da requisição |
| `Ctx["cookies"]` | `dict` | Cookies parseados do header `Cookie` |
| `Ctx["body"]` | `dict`/`list`/`str`/`Null` | Corpo JSON parseado, quando houver |
| `Ctx["host"]`, `Ctx["scheme"]`, `Ctx["url"]` | `str` | Host, esquema e URL completa |
| `Ctx["req"]` | request | Objeto de request do jinker |
| `Ctx["status"]` | `int` | Status HTTP |
| `Ctx["headers_out"]` | `dict` | Cabeçalhos extras de resposta |
| `Ctx["set_cookies"]` | `list` | Valores de `Set-Cookie` |
| `Ctx["title"]`, `Ctx["description"]` | `str` | Metadados do `Documento` |
| `Ctx["style"]`, `Ctx["script"]` | `list` | URLs de CSS/JS do `<head>` |
| `Ctx["children"]` | `str` | HTML interno entregue a um layout |
| `Ctx["loading"]` | `str` | HTML do boundary de loading da rota |
| `Ctx["redirect"]`, `Ctx["not_found"]`, `Ctx["error"]`, `Ctx["resposta"]` | interno | Estado de parada controlado pelos helpers |

Helpers de `Flast.ctx`:

| Função | Efeito |
|---|---|
| `Redirecionar(Ctx, Alvo, Status)` | Marca redirect com status (normalmente 307) |
| `NaoEncontrado(Ctx)` | Marca 404 e dispara o boundary de 404 |
| `ErroHttp(Ctx, Status, Mensagem)` | Marca erro e dispara o boundary de erro |
| `Respondido(Ctx, Status, Corpo)` | Marca resposta pronta (rotas) |
| `JsonCtx(Ctx, Dados, Status)` | Marca resposta JSON pronta |
| `Q(Ctx, Chave, Padrao)` | Lê parâmetro da query string |
| `Param(Ctx, Chave, Padrao)` | Lê parâmetro dinâmico |
| `EhRedirect`, `EhNaoEncontrado`, `EhResposta`, `EhErro` | Testam o estado de controle |

## Layouts, loading, erro e 404

Layout é qualquer arquivo cuja função de entrada devolva markup e use `Ctx["children"]`:

```jinga
# zonas/moldura.pr
funct Moldura(dict Ctx) {
    return "<header><a href=\"/\">Início</a></header><main>" + Ctx["children"] + "</main>"
}
```

Loading é um arquivo com markup de carregamento:

```jinga
# zonas/espera.pr
funct Aguarde(dict Ctx) {
    return "<p>Carregando...</p>"
}
```

Ele é renderizado antes da página e disponibilizado em `Ctx["loading"]`.

Boundaries de erro e 404 podem receber um ou dois parâmetros. Com dois, o segundo recebe `Err` com `status`, `mensagem` e `error`:

```jinga
# zonas/falhou.pr
funct Falha(dict Ctx, dict Err) {
    return "<h1>Erro " + str(Err.get("status", 500)) + "</h1>"
}
```

```jinga
# zonas/sumiu.pr
funct NaoAchei(dict Ctx) {
    return "<h1>404 — Página não encontrada</h1>"
}
```

Uma exceção na página ou `ErroHttp` aciona o boundary de erro mais próximo; uma URL sem rota aciona o boundary de 404 do segmento mais profundo que casa com o caminho (ou o global).

## Handlers HTTP

Arquivos com funções `Get`, `Post`, `Put`, `Patch` e/ou `Delete` são handlers de rota. O nome do arquivo e das funções auxiliares é livre; os nomes dos verbos HTTP são o contrato da API.

```jinga
# api/somar.pr
from 'Flast.ctx import Q

funct Get(Ctx) {
    return {"resultado": Q(Ctx, "a", "0") + "+" + Q(Ctx, "b", "0")}
}

funct Post(Ctx) {
    return {"recebido": Ctx["body"]}
}
```

| Retorno | Resposta |
|---|---|
| `dict` ou `list` | JSON, status 200 |
| tupla `(corpo, status)` | JSON com o status dado |
| `Null` | Corpo vazio, status 204 |
| `str` | Texto, status 200 |
| `Redirecionar`/`Respondido`/`JsonCtx`/`ErroHttp` | Respeita o helper |
| método não definido | JSON 405 com header `Allow` |

## Middleware

Qualquer arquivo classificado como middleware intercepta as requisições do segmento antes de páginas e handlers HTTP. O nome do arquivo, da função e da variável de prefixo é livre. Se houver uma variável de topo com um literal de caminho `"/..."`, ela limita o middleware a paths iguais ou descendentes desse prefixo.

```jinga
# zona-privada/portaria.pr
Caminho = "/zona-privada"

funct Barreira(dict Ctx) {
    if Ctx["cookies"].has("session") == False {
        Redirecionar(Ctx, "/", 307)
    }
    return Null
}
```

O middleware pode agir pelo `Ctx` (helpers de `ctx.pr`) ou devolver um `dict`:

| Retorno | Efeito |
|---|---|
| `{"redirect": "/alvo", "status": 307}` | Redireciona (status padrão 307) |
| `{"status": 403, "body": "..."}` | Resposta crua |
| `{"error": "...", "status": 500}` | Erro HTTP |
| `Null` / `True` | Continua a requisição |
| `False` | Interrompe |

## Redirects declarativos

Um arquivo sem funções de rota com uma variável de topo contendo um caminho é um redirect:

```jinga
# atalho.pr
DestinoQualquer = "/zonas/contato"
```

A rota responde `307` com `Location` igual ao valor da variável. O nome da variável e do arquivo é livre.

## Static e CSS

Arquivos na pasta configurada em `static` são servidos em `/static/<caminho>` (a URL `/static/` é o namespace do framework). O `MimeDe` cobre CSS, JS, JSON, HTML, SVG, imagens comuns, `.ico` e texto.

Todo `.css` de primeiro nível da pasta `static` é injetado automaticamente no `<head>` quando a página não define `Ctx["style"]`. O `<head>` também inclui `Ctx["script"]`.

Helpers de `Flast.css`:

- `Estilo(dict)` → declarações CSS inline;
- `StyleAttr(dict)` → atributo `style="..."` escapado;
- `Regra(seletor, corpo)`, `Sheet(lista)`, `StyleTag(css)`;
- `Spec(seletor)` → especificidade (`id*100 + classe*10 + tag`).

Helpers de `Flast.priority`: `DaTag`, `Resolver`, `CssSpec`, `CssAntesDe`, `CssOrdenar`, `CssTexto`.

## JSX em `.fhx`

`.fhx` é Jinga com elementos JSX. O transpilador `Flast/flast-jsx.pr` gera Jinga/`_Jsx*` e o build preserva a estrutura em `.gerado/`:

| JSX | Saída |
|---|---|
| `<Div class="x">{Nome}</Div>` | `_JsxTag("div", {"class": "x"}, [Nome])` |
| `<Titulo texto="Ola" />` | `_JsxComp(Titulo, {"texto": "Ola"}, [])` |
| `<>a{b}</>` | `_JsxFrag(["a", b])` |
| `<Div {...props} />` | `_JsxSpread(props)` |
| `{Lista.map(X => ...)}` | `ParaCada(Lista, funct(X) { ... })` |
| `{Lista.filter(...)}` | `ListaFiltro(...)` |
| `cond ? A : B` | `Cond(cond, A)` / `Se(...)` |

O preview do transpilador:

```bash
jinga ~/.jinga/libs/Flast/flast-jsx.pr arquivo.fhx -o saida.pr
```

Componentes são funções Jinga que recebem props (dict) e devolvem HTML; o nome é livre e pode ser usado direto (`Titulo({"texto": "Olá"})`) ou como tag JSX (`<Titulo texto="Olá" />`). Componentes importados são reconhecidos pela importação do próprio arquivo, mesmo quando o nome coincide com uma tag HTML.

Exemplo de página `.fhx` com nomes livres:

```fhx
from 'Flast.html' import H
from 'Flast.tags' import Div, H1, Ul, Li
from '../pecas/Cartao.fhx' import Cartao

funct MinhaTela(dict Ctx) {
    Ctx["title"] = "Minha tela";
    Itens = ["um", "dois"];
    return <Div class="pagina">
        <H1>{Ctx["params"].get("Nome", "Olá")}</H1>
        <Cartao destaque={True} />
        <Ul>
            {Itens.map(I => <Li>{I}</Li>)}
        </Ul>
    </Div>
}
```

Interatividade no cliente: arquivos com a diretiva `'use client'` podem declarar estado com qualquer hook no formato `const [valor, setValor] = useState(inicial)` (ou outro `use*`) e handlers de topo que referenciam esse estado. O transpilador converte leituras/escritas de estado, atributos ligados (`data-fl-*`), texto (`data-fl-text`), exibição (`data-fl-show`) e eventos (`data-fl-on`). O build emite o JS em `<static>/__flast/` e injeta o `<script>` via `Ctx["script"]`. Nomes de estado, setters, handlers, campos e eventos são livres.

## Componentes e HTML

Helpers de `Flast.component` / `Flast`:

| Função | Descrição |
|---|---|
| `Props(Padrao, Dados)` | Junta props com padrões |
| `Filhos(Props)` | Devolve `Props["children"]` como string |
| `Classe(Base, Ativo)` | Classe condicional |
| `Se(Ativo, Html)` | Devolve `Html` se `Ativo` for verdadeiro |
| `Atributos(Dict)` | Serializa atributos HTML escapados |
| `Criar(Tag, Attrs, Filhos)` | Monta um elemento |
| `Compor(Lista)` | Monta lista de `{"comp", "props"}` ou strings |
| `Repeat(Itens, Funcao)` | Mapeia itens por uma função |

Helpers de `Flast.html`: `Esc`/`H`, `Doctype`, `HeadHtml`, `Documento`, `Lista`, `Nav`.

`Documento(Ctx, Corpo)` monta `<!DOCTYPE html>`, `<html>`, `<head>` (título, descrição, CSS e scripts do `Ctx`) e `<body>`.

## LSP

```bash
flast lsp
# ou
jinga ~/.jinga/libs/Flast/flast-lsp.pr
```

O LSP fala JSON-RPC sobre stdio e implementa `initialize` (incluindo `rootUri`, `rootPath` e `workspaceFolders`), `shutdown`, `exit`, `textDocument/didOpen`, `didChange`, `didClose`, `completion`, `hover`, `documentSymbol`, `definition` e diagnósticos de JSX. A descoberta de funções do projeto lê as declarações em todos os `.pr`/`.fhx`, sem nomes de pasta ou de função reservados.

A extensão em `integration/vscode/` registra a linguagem `.fhx`, fornece realce de sintaxe e inicia o LSP Node embutido (`server/flast-lsp.js`). O `build.sh` sincroniza os módulos Jinga do servidor (`flast-lsp.pr`, `flast-jsx.pr`, `flast-analise.pr`) e empacota o VSIX. O LSP Node transpila em um espelho temporário preservando a estrutura relativa do projeto e usa AST/checagem do `jinga` para diagnósticos, símbolos, hover, completion e definição.
