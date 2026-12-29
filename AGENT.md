# AGENT.md — instruções para agentes (LLMs) no Flast

Este arquivo existe porque as regras do Flast são **deliberadamente
contraintuitivas para humanos**. Quem chega acostumado com Next.js, Nuxt,
SvelteKit ou Express tende a procurar nomes reservados (`layout`, `page`,
`middleware`, `route`, `index`, `_app`, `Render`, `src/pages`, `app/...`) e a
"consertar" o que parece errado. **Não faça isso.** O contrato do projeto é o
oposto: nomes são livres e o papel de cada arquivo é descoberto pelo conteúdo.

Se você é um agente alterando este repositório ou qualquer projeto que usa
Flast, leia este arquivo inteiro antes de editar.

## Regra central

**Nenhum arquivo, pasta, função ou variável tem nome reservado para definir
papel ou rota.**

O papel de cada arquivo é inferido pelo analisador de conteúdo
(`Flast/flast-analise.pr`) e usado de forma compartilhada por:

- build (`Flast/flast-build.pr`);
- roteador em runtime (`Flast/router.pr`);
- runtime (`Flast/flast.pr`);
- LSP (`Flast/flast-lsp.pr` e `integration/vscode/server/flast-lsp.js`).

Nomes como `Inicio`, `Abacaxi`, `Morango`, `Casca`, `Sumiu`, `zonas/tela.fhx`,
`telas/qualquer.pr` devem funcionar exatamente como `pagina.fhx`,
`layout.pr`, `not-found.pr` etc. Se uma mudança fizer um nome passar a ser
especial, a mudança está errada.

## O que é proibido

Não introduza, reintroduza ou documente como necessários:

- nomes fixos de função de entrada, componentes ou helpers (por exemplo
  `Render`, `Page`, `Layout`, `Middleware`, `Get` fora do contrato HTTP);
- exigência de `private funct` para auxiliares no mesmo arquivo — helpers
  públicos também são válidos;
- nomes reservados de arquivo ou pasta: `layout`, `loading`, `error`,
  `not-found`, `index`, `middleware`, `route`, `page.*`, `_app`, `_document`;
- raiz de rotas fixa em `src/pages`, `app` ou qualquer pasta com nome
  especial;
- configuração de rotas em arquivo (`routes`, lista de rotas, manifesto de
  páginas) ou marcadores de papel no código/comentários para classificar um
  arquivo;
- heurísticas específicas por nome de arquivo/pasta/função dentro do
  classificador, do build, do router ou do LSP;
- atalhos que pulem o classificador (por exemplo, o carregador gerado chamar
  um registro manual por nome, ou o runtime ter uma tabela fixa de caminhos);
- edição manual de arquivos gerados (`.gerado/`, carregador gerado, JS do
  cliente em `<static>/__flast/`). Sempre altere a fonte e rode o build.

Também não crie "fallbacks de compatibilidade" que devolvam comportamento
especial para `index`/`layout`/etc. Se um teste antigo espera um nome
convencional, o teste está errado: reescreva-o com nomes arbitrários.

## O que pode (e deve) ser contrato explícito

Estas coisas **são** gramática/API e podem ser verificadas por texto ou
assinatura, porque fazem parte da linguagem, do protocolo HTTP/JSX ou da
configuração do projeto — não são nomes de arquivo/função de aplicação:

- funções de verbo HTTP em handlers de rota: `Get`, `Post`, `Put`, `Patch`,
  `Delete`;
- chaves de `Ctx`: `title`, `path`, `method`, `params`, `cookies`, `headers`,
  `body`, `search`, `query`, `status`, `headers_out`, `set_cookies`,
  `children`, `loading`, `style`, `script`, `redirect`, `not_found`, `error`,
  `resposta`, `req`, etc.;
- helper `Err` recebido pelos boundaries de erro e 404 (com `status`,
  `mensagem`, `error`);
- sintaxe de rota dinâmica `[Param]` e catch-all `[...Param]`;
- diretiva `'use client'` e hooks no formato `const [valor, setValor] =
  useState(...)` (ou outro `use*`) em `.fhx` interativos;
- tags HTML/JSX, `funct`, `import`, extensões `.pr`/`.fhx` e a sintaxe da
  linguagem Jinga;
- URL pública de assets `/static/...` (o namespace público é fixo; a pasta
  física vem de `project.config.flast`, chave `static`);
- chaves de `project.config.flast` (`static`, `public`,
  `build.carregadores`, `build.funcao`, `build.pacote`) e os padrões
  documentados no README.

Se precisar adicionar um novo sinal de classificação, adicione-o como sinal
**semântico** (assinatura, retorno de markup, uso de `Ctx`, texto de 404/erro,
verbos HTTP, referências internas, etc.) em `Flast/flast-analise.pr` e use o
mesmo classificador em todos os consumidores.

## Onde está a lógica

| Arquivo | Responsabilidade |
|---|---|
| `Flast/flast-analise.pr` | Fonte única da classificação por conteúdo: entrada do arquivo e papel (`page`, `layout`, `loading`, `error`, `notfound`, `middleware`, `route`, `redirect`, `ignore`). |
| `Flast/flast-build.pr` | Descobre a raiz de rotas pontuando árvores pelo conteúdo, transpila `.fhx`/`.pr`, gera carregador e JS do cliente. |
| `Flast/router.pr` | Varre a árvore gerada, monta rotas por caminho relativo, herda layouts/boundaries/middleware e faz matching. |
| `Flast/flast.pr` | Runtime: registro, dispatch, renderização, static, boundaries, redirects. |
| `Flast/flast-jsx.pr` | Transpilador JSX e extração de estado/handlers do cliente. |
| `Flast/middleware.pr` | Execução e interpretação de middleware. |
| `Flast/ctx.pr` | `Ctx` e helpers de redirect/resposta. |
| `bin/flast.pr` | CLI: descoberta de entrada por conteúdo (`.Run(`/`.Serve(`), build/run/lsp. |
| `integration/vscode/server/flast-lsp.js` | LSP Node; usa o motor `jinga` e o transpilador do Flast. |
| `integration/vscode/build.sh` | Sincroniza módulos `.pr` do servidor e empacota o VSIX. |

Ao mudar classificação ou descoberta de raiz, mantenha build e runtime
consistentes. O carregador gerado não deve calcular papel; quem calcula é o
classificador/build, e o runtime também precisa continuar funcionando ao
varrer a árvore gerada (ex.: ao rodar sem carregador ou ao inspecionar rotas).

## Fluxo obrigatório ao alterar o Flast

1. Edite somente os fontes (`Flast/*.pr`, `bin/flast.pr`,
   `integration/vscode/...`). Nunca edite `.gerado/` nem `__flast/*.js` à mão.
2. Valide sintaxe de todos os `.pr` alterados (e, de preferência, de todos):
   `jinga --check Flast/*.pr bin/flast.pr`.
3. Reinstale o pacote e a CLI antes de testar qualquer projeto:
   `jpkg install ./Flast -asLib` e `jpkg install ./bin/flast.pr`.
4. Se mexer nos módulos usados pelo LSP, rode
   `sh integration/vscode/build.sh` (ele sincroniza
   `flast-lsp.pr`, `flast-jsx.pr` e `flast-analise.pr` em
   `integration/vscode/server/` e gera o VSIX).
5. Reconstrua projetos de teste com `flast build <projeto>` (nunca copie
   carregadores manualmente) e verifique em runtime com requisições HTTP
   reais. Não confie apenas em `jinga --check` ou em "build saiu 0": o build
   pode reportar pouco; confira rotas geradas, páginas, assets (inclusive
   binários como PNG) e boundaries.
6. Teste sempre um projeto com nomes arbitrários de arquivos, pastas e
   funções (sem `layout`/`index`/`Render`), além de casos com raiz inferida
   para `/`, parâmetros dinâmicos, middleware, redirect, 404/erro custom,
   handler HTTP e `'use client'`.

## Armadilhas comuns (para humanos e agentes)

- **"Vou procurar `layout.pr` para saber onde está o layout."** Não existe
  essa garantia. Leia o código/classificação ou rode `flast build --routes`
  para ver os papéis detectados.
- **"Vou adicionar suporte a `index` para a rota raiz."** Errado. A raiz é
  inferida por conteúdo e referências internas (links); um arquivo pode ter
  qualquer nome.
- **"Vou tornar o helper `private` para ele não virar entrada."** Não é
  necessário. A escolha de entrada usa assinatura, markup, referências e
  score; helpers públicos funcionam.
- **"Vou registrar a página no carregador manualmente."** Errado. O
  carregador é gerado; a classificação vem do conteúdo.
- **"Vou usar o nome `static` para achar a pasta de assets."** Use a
  configuração (`project.config.flast`, chave `static`), mantendo apenas a
  URL pública `/static/...`.
- **"O teste passou com `index.fhx`/`Render`."** Isso não prova nada sobre o
  contrato. Repita com nomes arbitrários.

## Commits e documentação

- Atualize `README.md` quando comportamento público mudar; não deixe exemplos
  com nomes reservados que contradigam este arquivo.
- Não commite artefatos gerados (`.gerado/`, VSIX, `node_modules/`) nem
  arquivos temporários.
- Se adicionar uma exceção/contrato novo, documente aqui e no README o motivo
  (gramática, protocolo HTTP ou configuração), nunca como "nome padrão de
  arquivo/função".
