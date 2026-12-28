# Flast

**Flast** is a Next.js App Router-style web framework for the [Jinga](https://github.com/kleberDevion/poolscript) language: file-system routing (`app/`), server-side rendering, route handlers, middleware, redirects, CSS, and JSX in `.fhx` files.

Everything in this repository is written in Jinga — the runtime, the build tool, the JSX transpiler, and the `.fhx` language server.

## Repository layout

| Path | Description |
|---|---|
| `Flast/` | Framework runtime written in Jinga |
| `Flast/flast.pr` | Core: app creation, request dispatch, page rendering, jinker fallback handlers |
| `Flast/router.pr` | Scans `app/`, orders routes by specificity, matches params and catch-all segments |
| `Flast/ctx.pr` | Request context (`Ctx`) and navigation/response helpers |
| `Flast/middleware.pr` | Middleware execution |
| `Flast/html.pr` | `Esc`/`H`, `Documento` (document shell), `HeadHtml` |
| `Flast/component.pr` | Component helpers: `Props`, `Filhos`, `Classe`, `Se`, `Atributos`, `Criar`, `Compor`, `Repeat` |
| `Flast/jsx.pr` | JSX runtime targets: `_JsxTag`, `_JsxComp`, `_JsxFrag`, `_JsxSpread`, plus `Tag`, `ParaCada`, `Se` |
| `Flast/tags.pr` | One Jinga function per HTML tag (`Div`, `H1`, `P`, `A`, `Ul`, `Li`, ...) |
| `Flast/css.pr` | CSS helpers: `Estilo`, `StyleAttr`, `Regra`, `Sheet`, `StyleTag`, `Spec` |
| `Flast/priority.pr` | Component/tag priority table and CSS specificity/cascade helpers |
| `Flast/flast-build.pr` | Build: generates `flast.carregadores.pr` and transpiles `.fhx` files into `.gerado/` |
| `Flast/flast-jsx.pr` | JSX transpiler: `.fhx` → Jinga (`_JsxTag`, `_JsxComp`, `_JsxFrag`, `_JsxSpread`) |
| `Flast/flast-lsp.pr` | Language Server (JSON-RPC over stdio) for `.fhx` files |
| `integration/vscode/` | VS Code extension: `.fhx` syntax highlighting (derived from the Jinga grammar) |
| `examples/basic/` | Runnable example application covering every feature |

## Requirements

- The `jinga` binary on `PATH` (built/installed from the [poolscript](https://github.com/kleberDevion/poolscript) repository).
- No Python or Node.js is required to build or run Flast applications.

## Quick start

```bash
# 1. Build: transpile .fhx files and generate flast.carregadores.pr
jinga Flast/flast-build.pr examples/basic

# 2. Run the example app
cd examples/basic
FLAST_PORT=3000 jinga main.pr
```

The project entry point (`main.pr`):

```jinga
import flast
from './flast.carregadores' import Carregar

if __name__ == "main" {
    flast.Create("basic");
    Carregar();
    flast.Run()
}
```

Configuration is read from environment variables:

| Variable | Default | Description |
|---|---|---|
| `FLAST_PORT` | `3000` | Port the server listens on |
| `FLAST_HOST` | `127.0.0.1` | Address the server binds to |
| `FLAST_DEBUG` | `""` | Set to `1` or `true` to enable jinker debug output |
| `FLAST_APP_DIR` | `<project>/app` | Override the `app/` directory |

## File-system routing

Every file under `app/` maps to a route, following the Next.js App Router conventions:

| File or directory | Route or behavior |
|---|---|
| `app/page.pr` or `app/page.fhx` | `GET /` — page |
| `app/users/page.pr` | `GET /users` — page |
| `app/users/[Id]/page.pr` | `GET /users/<Id>` — dynamic segment; `Ctx["params"]["Id"]` |
| `app/docs/[...Slug]/page.pr` | `GET /docs/<Slug>` — catch-all; `Ctx["params"]["Slug"]` contains the remaining path |
| `app/api/hello/route.pr` | HTTP route handler (`Get`, `Post`, `Put`, `Patch`, `Delete`) |
| `app/(marketing)/sobre/page.pr` | `GET /sobre` — route group (the group name is not part of the URL) |
| `app/_private/...` | Ignored — private folder |
| `app/old/route.301.pr` | Permanent redirect from `/old` to the value of `Destino` |
| `app/users/layout.pr` | Layout wrapping the segment and its children (`Ctx["children"]`) |
| `app/users/loading.pr` | Loading fallback, exposed as `Ctx["loading"]` |
| `app/users/error.pr` | Error UI for the segment (status 500) |
| `app/users/not-found.pr` | 404 UI for the segment |
| `app/admin/middleware.pr` | Middleware that runs before the segment's pages and route handlers |

`loading.pr`, `error.pr`, and `not-found.pr` are inherited from parent segments when a segment does not define its own.

Route specificity: more segments first; static segments before dynamic segments; catch-all routes last.

## Pages

A page exports `Render(Ctx)`. It returns an HTML string.

```jinga
# app/users/[Id]/page.pr
from '../../Flast/html' import H

funct Render(dict Ctx) {
    str Id = Ctx["params"].get("Id", "");
    Ctx["title"] = "User " + Id;
    return "<h1>User " + H(Id) + "</h1>"
}
```

### The `Ctx` object

`Ctx` is a `dict` shared by pages, layouts, loading/error/not-found views, middleware, and route handlers.

| Key | Type | Description |
|---|---|---|
| `Ctx["path"]` | `str` | Request path, e.g. `"/users/42"` |
| `Ctx["method"]` | `str` | HTTP method, e.g. `"GET"` |
| `Ctx["params"]` | `dict` | Dynamic route parameters |
| `Ctx["query"]` | `dict` | Query values (see `Q` below) |
| `Ctx["headers"]` | `dict` | Request headers |
| `Ctx["cookies"]` | `dict` | Parsed `Cookie` header |
| `Ctx["body"]` | `dict` / `list` / `str` / `Null` | Parsed JSON body, when present |
| `Ctx["host"]`, `Ctx["scheme"]`, `Ctx["url"]` | `str` | Request host, scheme, and full URL |
| `Ctx["status"]` | `int` | Response status (default `200`) |
| `Ctx["headers_out"]` | `dict` | Response headers to send |
| `Ctx["set_cookies"]` | `list` | `Set-Cookie` header values to send |
| `Ctx["title"]`, `Ctx["description"]` | `str` | Document metadata used by `Documento` |
| `Ctx["style"]`, `Ctx["script"]` | `list` | Stylesheet and script URLs for `<head>` |
| `Ctx["children"]` | `str` | Inner HTML passed to a layout |
| `Ctx["loading"]` | `str` | Rendered loading fallback, when present |
| `Ctx["req"]` | `RequestProxy` | Underlying jinker request object |

Navigation and response helpers (import from `Flast/ctx`):

| Function | Description |
|---|---|
| `Redirecionar(Ctx, Destino, Status)` | Redirect the response |
| `NaoEncontrado(Ctx)` | Render the segment's 404 view with status 404 |
| `ErroHttp(Ctx, Status, Mensagem)` | Render the segment's error view with the given status |
| `Respondido(Ctx, Status, Corpo)` | Short-circuit with a raw response (route handlers) |
| `JsonCtx(Ctx, Dados, Status)` | Short-circuit with a JSON response (route handlers) |
| `Q(Ctx, Chave, Padrao)` | Read a query string parameter by name |
| `Param(Ctx, Chave, Padrao)` | Read a dynamic route parameter by name |

## Layouts, loading, error, not-found

```jinga
# app/layout.pr
funct Render(dict Ctx) {
    Ctx["title"] = "Flast — " + Ctx.get("title", "App");
    return f"""<header><nav><a href="/">Home</a></nav></header>
<main>{Ctx["children"]}</main>
<footer>Flast</footer>"""
}
```

```jinga
# app/error.pr
funct Render(dict Ctx, dict Err) {
    return "<h1>Error " + str(Err["status"]) + "</h1><p>" + H(Err["mensagem"]) + "</p>"
}
```

If a page raises an exception, the framework renders the segment's `error.pr` (inherited from the nearest ancestor that defines one) with status 500.

## Route handlers

A `route.pr` exports one or more of `Get`, `Post`, `Put`, `Patch`, `Delete`. Each receives `Ctx`.

Return conventions:

| Return value | Response |
|---|---|
| `dict` or `list` | JSON, status 200 |
| `(body, status)` tuple | JSON with the given status |
| `Null` | Empty body, status 204 |
| `Ctx` helper used (`Respondido`, `JsonCtx`, `Redirecionar`, `ErroHttp`) | Respects the helper |
| Unsupported method | JSON 405 with an `Allow` header |

```jinga
# app/api/items/[Id]/route.pr
from '../../../../Flast/ctx' import Q

funct Get(Ctx) {
    str Id = Ctx["params"].get("Id", "?");
    return {"item": Id, "q": Q(Ctx, "q", "")}
}

funct Delete(Ctx) {
    return {"deleted": Ctx["params"].get("Id", "?")}
}
```

## Middleware

A `middleware.pr` declares `Filtro` (a path prefix the middleware applies to; `""` or `"/"` applies to the whole segment) and `Handle(Ctx)`. `Handle` returns `Null` (or `True`) to continue, or a raw response by mutating `Ctx` or returning a dict:

```jinga
# app/admin/middleware.pr
Filtro = "/admin";

funct Handle(Ctx) {
    if Ctx["cookies"].has("session") == False {
        return {"redirect": "/login", "status": 307}
    }
    return Null
}
```

Supported dict shapes returned from `Handle`:

| Return | Effect |
|---|---|
| `{"redirect": "/path", "status": 307}` | Redirect (default status 307) |
| `{"status": 403, "body": "..."}` | Raw response (default status 200) |
| `{"error": "...", "status": 500}` | Error response |

## Redirects

`app/old/route.301.pr`:

```jinga
str Destino = "/sobre"
```

Supported suffixes: `301` (`permanent`), `302` (`temporary`), `307`, `308`.

## JSX in `.fhx` files

`.fhx` files use the same Jinga syntax plus JSX elements. The build step transpiles each `.fhx` into `.gerado/app/**/*.pr`:

| JSX | Generated Jinga |
|---|---|
| `<Div class="x">{nome}</Div>` | `_JsxTag("div", {"class": "x"}, [nome])` |
| `<Titulo texto="Olá" />` | `_JsxComp(Titulo, {"texto": "Olá"}, [])` |
| `<>a{b}</>` | `_JsxFrag(["a", b])` |
| `<Div {...props} />` | `_JsxSpread({}, props)` |

Tag names that are lowercase or match a known HTML tag (`Div`, `H1`, `P`, ...) generate `_JsxTag`. Other capitalized names generate `_JsxComp`. Text children and `{expression}` children are passed in a list; `{expression}` contents are transpiled recursively.

A `.fhx` page:

```fhx
from '../../Flast/html' import H
from '../../Flast/jsx' import _JsxTag, _JsxComp, _JsxFrag, _JsxSpread, ParaCada
from '../../Flast/tags' import Div, H1, P, Ul, Li
from '../components' import Titulo, Cartao

funct Render(dict Ctx) {
    Ctx["title"] = "JSX";
    Itens = ["um", "dois", "tres"];
    return <Div class="pagina">
        <Titulo texto={"JSX em Jinga"} />
        <Ul>
            {ParaCada(Itens, funct(I) { return <Li class="item">{I}</Li> })}
        </Ul>
        <Cartao destaque={True}><span>content</span></Cartao>
        <>fragmento {Ctx["path"]}</>
    </Div>
}
```

The transpiler ignores `#` comments and string literals (including triple-quoted strings), so `<` inside those is not treated as JSX.

Run the transpiler directly:

```bash
jinga Flast/flast-jsx.pr app/page.fhx -o page.pr
```

## Components

A component is a Jinga function that receives a `dict` of props and returns HTML:

```jinga
funct Titulo(dict Props) {
    return "<h1>" + H(str(Props.get("texto", ""))) + "</h1>"
}

funct Cartao(dict Props) {
    str Cls = Classe("cartao", Props.get("destaque", False));
    return "<div class=\"" + Cls + "\">" + Filhos(Props) + "</div>"
}
```

Use them as functions (`Titulo({"texto": "Olá"})`) or in JSX (`<Titulo texto="Olá" />`).

Helper functions in `Flast/component.pr`:

| Function | Description |
|---|---|
| `Props(Padrao, Dados)` | Merge defaults with values |
| `Filhos(Props)` | Return `Props["children"]` as a string |
| `Classe(Base, Ativo)` | Conditional class name |
| `Se(Ativo, Html)` | Return `Html` only when `Ativo` is `True` |
| `Atributos(Dict)` | Serialize a dict as HTML attributes |
| `Criar(Tag, Atrs, Filhos)` | Build a `<tag ...>...</tag>` string |
| `Compor(Lista)` | Render a list of `{"comp", "props"}` items |
| `Repeat(Itens, Funcao)` | Map items through a render function |

## HTML helpers

```jinga
from './Flast/html' import H, Esc, Documento
```

`Esc(Valor)` — escape `&`, `<`, `>`, `"`, `'`. `H` is an alias.
`Documento(Ctx, Corpo)` — wrap `Corpo` in `<!DOCTYPE html>`, `<html>`, `<head>` (title, description, styles, scripts), and `<body>`.

## CSS

1. **Stylesheets** — any `.css` in `<project>/static/` is served at `/static/<name>.css` and injected into `<head>` automatically when the page does not set `Ctx["style"]`.
2. **Inline style** — `Estilo({"color": "red"})` returns `color:red;`, `StyleAttr({...})` returns a complete ` style="..."` attribute.
3. **Rules and sheets** — `Regra(seletor, corpo)`, `Sheet(lista)`, `StyleTag(css)`.
4. **Specificity** — `Spec(seletor)` computes `id * 100 + class * 10 + tag`.

```jinga
from '../Flast/css import Estilo, Regra, Sheet, StyleTag

funct Render(Ctx) {
    return "<div style=\"" + Estilo({"color": "tomato"}) + "\">x</div>"
        + StyleTag(Sheet([Regra(".item", "margin-right: 4px")]))
}
```

## Component and tag priority table

`Flast/priority.pr` defines the precedence used to resolve competing components and HTML tags:

| Name | Value | Examples |
|---|---|---|
| `component-override` | 1 | Component from a child segment overrides one inherited from a parent segment |
| `component-local` | 2 | Component declared in the same file |
| `component-import` | 3 | Component imported from another module |
| `tag-structural` | 4 | `html`, `head`, `body`, `meta`, `link`, `script`, `style`, `title` |
| `tag-layout` | 5 | `header`, `nav`, `main`, `footer` |
| `tag-semantic` | 6 | `section`, `article`, `h1`–`h6`, `p`, `ul`, `ol`, `li`, `table`, `form`, ... |
| `tag-inline` | 7 | `span`, `a`, `strong`, `em`, `code`, `small`, `img`, `br` |
| `tag-generic` | 8 | `div`, ..., default |

| Function | Description |
|---|---|
| `DaTag(Tag)` | Priority value of an HTML tag |
| `Resolver(Lista)` | Pick the winning candidate from `[{"nome", "origem": "override"|"local"|"import", "comp"}]` |
| `CssSpec(Seletor)` | CSS specificity value |
| `CssOrdenar(Regras)` | Sort rules from weakest to strongest in cascade order |
| `CssTexto(Regras)` | Render sorted rules as CSS text |

## Install
Flast is a package (a folder with `__init__.pr` + its modules). Install it as a
library with `jpkg`:

```bash
jpkg install <flast-checkout>/Flast -asLib
```

That puts the tree in `~/.jinga/libs/Flast/`, so `import Flast` and
`from Flast.tags import ...` work from any project. No files are copied into
the project.

## Build tool

`jinga Flast/flast-build.pr <project>` performs:

1. Transpiles the pages/components (`.fhx`, or `.pr` containing JSX) into `.gerado/` (convention: `src/pages/*.fhx` for Next-style, or `app/**/*.fhx`).
2. Copies `static/` and `public/` (from `project.config.flast`) into `.gerado/`.
3. Generates `<project>/flast.carregadores.pr` with one import per route and a `Carregar()` function that registers everything with the framework.

The framework is NOT copied: the app imports it from the installed `Flast` package.

| Option | Description |
|---|---|
| `--routes` | Print the discovered routes instead of building |
| `--sem-jsx` | Generate loaders without the `flast.gerado` step |

## Language server for `.fhx`

```bash
jinga Flast/flast-lsp.pr
```

Implements JSON-RPC over stdio:

| Method | Support |
|---|---|
| `initialize`, `shutdown`, `exit` | Yes |
| `textDocument/didOpen`, `didChange`, `didClose` | Yes; publishes diagnostics |
| `textDocument/completion` | HTML tags, project components, common attributes |
| `textDocument/hover` | Tag and attribute docs; component signature and file |
| `textDocument/documentSymbol` | Functions in the file |
| `textDocument/definition` | Jump to the `funct` declaration in the project |

Diagnostics report unclosed JSX tags and mismatched closing tags.

## VS Code extension

`integration/vscode/` contains an extension that:

- associates the `fhx` language with `.fhx` files;
- provides syntax highlighting using a TextMate grammar derived from the Jinga grammar (keywords, types, strings, f-strings with interpolation, numbers, decorators, comments) plus JSX tag and attribute rules;
- provides the TextMate grammar used for `.fhx` files.

## Verification status

The features listed in this README were exercised against `examples/basic` with `jinga` (build → serve → HTTP requests to every route, route handler methods, redirect, middleware, static CSS, JSX page, 404, 500). The `.fhx` language server was exercised over stdio for `initialize`, `didOpen`, `completion`, `hover`, `documentSymbol`, and diagnostics.
