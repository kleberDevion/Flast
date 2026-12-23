#!/bin/sh
# Empacota o VSIX com o LSP embutido: copia tools/flast-*.pr para server/ e
# roda `vsce package`. Nada de configuração manual: o server vive dentro do VSIX.
set -e
cd "$(dirname "$0")"
mkdir -p server
cp ../../tools/flast-lsp.pr ../../tools/flast-jsx.pr server/
if [ ! -d node_modules ]; then npm install --no-audit --no-fund; fi
npx --yes @vscode/vsce package --allow-missing-repository -o flast-fhx-0.2.0.vsix
