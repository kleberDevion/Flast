#!/bin/sh
# Empacota o VSIX com o LSP embutido: copia os arquivos do servidor para
# server/ e roda `vsce package`. Nada de configuração manual: o server vive
# dentro do VSIX.
#
# O LSP é `server/flast-lsp.js` (Node, baseado no motor LSP da jinga: usa
# `jinga --ast`/`--check` sobre o .pr gerado a partir do .fhx).  Também vai o
# `flast-jsx.pr` (transpilador) e o `flast-lsp.pr` (fallback, servidor antigo
# em Jinga).
set -e
cd "$(dirname "$0")"
mkdir -p server
cp ../../Flast/flast-lsp.pr ../../Flast/flast-jsx.pr server/
if [ -f server/flast-lsp.js ]; then :; fi
if [ ! -d node_modules ]; then npm install --no-audit --no-fund; fi
npx --yes @vscode/vsce package --allow-missing-repository -o flast-fhx-0.2.0.vsix