// Flast FHX — a extensão já inicia o LSP (flast-lsp.pr) sozinha:
// highlighting + completion/hover/diagnostics/symbols/definition.
// Não há outro lugar para configurar: `flast.jinga` (binário) e `flast.lsp`
// (caminho do server; vazio = o embutido no VSIX) ficam nas configurações
// da extensão, e nada mais.
'use strict';
const path = require('path');
const fs = require('fs');
const vscode = require('vscode');

let client;

function caminhoDoLsp(context, cfg) {
  const configurado = cfg.get('lsp');
  if (configurado) return configurado;
  return path.join(context.extensionPath, 'server', 'flast-lsp.pr');
}

function ativar(context) {
  const cfg = vscode.workspace.getConfiguration('flast');
  const jinga = cfg.get('jinga') || 'jinga';
  const lsp = caminhoDoLsp(context, cfg);
  if (!fs.existsSync(lsp)) {
    vscode.window.showErrorMessage(`Flast: LSP não encontrado em ${lsp} (defina flast.lsp).`);
    return;
  }
  const { LanguageClient, TransportKind } = require('vscode-languageclient/node');
  const server = {
    command: jinga,
    args: [lsp],
    transport: TransportKind.stdio
  };
  const raiz = vscode.workspace.workspaceFolders && vscode.workspace.workspaceFolders[0];
  client = new LanguageClient(
    'flast',
    'Flast Language Server',
    { command: jinga, args: [lsp] },
    {
      documentSelector: [{ language: 'fhx' }],
      workspaceFolder: raiz
    }
  );
  client.start();
}

function desativar() {
  if (client) return client.stop();
}

module.exports = { activate: ativar, deactivate: desativar };
