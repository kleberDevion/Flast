# Flast FHX (VS Code extension)

Adds support for `.fhx` files (Jinga with JSX) to Visual Studio Code.

- Registers the `fhx` language for `.fhx` files.
- Syntax highlighting from `syntaxes/fhx.tmLanguage.json`: derived from the Jinga grammar (keywords, types, strings, f-strings, numbers, decorators, comments, calls) plus JSX elements (tags, attributes, values, `{expression}`).
- Language server (bundled `server/flast-lsp.js`): diagnostics, completion, hover, document symbols, and go-to-definition. It transpiles `.fhx` in a temporary mirror using the project's own layout and analyzes functions by their declarations, without fixed project folder or route file names.
- Also contributes the `flast-config` language for `project.config.flast`.

The language server can be configured with `flast.jinga` (path to the `jinga` binary, default `jinga`) and `flast.lsp` (custom server path; empty uses the bundled server).

Build the VSIX with `./build.sh` (syncs the Jinga framework modules into `server/` and runs `vsce package`).
