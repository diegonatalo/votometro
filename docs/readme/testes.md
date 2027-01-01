### Testes

```bash
pnpm test
```

Usa [Vitest](https://vitest.dev). Os testes cobrem as estatísticas (votos válidos, margem, vencedor, comparecimento e abstenção), a validação dos totais (inclusive do painel das 17h), a regra do horário de encerramento, a formatação, as faixas de cor do mapa, a geometria por estado e o enquadramento de cada município, o parser dos dados do TSE e dos Boletins de Urna (que recusa formato inesperado), o cache e os hashes das origens (`sources.json`), o índice e a busca de municípios e componentes com comportamento (mapa, busca, tabela, abas, contador, painel das 17h, skip link e tela de erro).

Para reexecutar ao salvar: `pnpm test:watch`.

Os testes de ponta a ponta usam [Playwright](https://playwright.dev), só no Chromium e contra o build de produção:

```bash
pnpm exec playwright install chromium
pnpm test:e2e
```

Eles abrem cada página sem erros no console, seguem o botão da landing até o app, conferem o tema depois de recarregar (e o print da landing no tema escolhido), o skip link e o menu de seções, e a 404, e passam o [axe](https://github.com/dequelabs/axe-core) (WCAG 2.1, níveis A e AA) na landing, no app e na 404, nos temas claro e escuro, no computador e a 320 px. Também conferem as três telas a 320 px sem rolagem lateral, os percentuais do topo entre 640 e 1024 px o foco no mapa e sob o cabeçalho fixo e o texto que diz quem ficou à frente nos municípios quase empatados.

Os prints da landing (`public/landing/`) e deste README (`docs/screenshots/`) saem de `SCREENSHOTS=1 pnpm test:e2e e2e/screenshots.spec.ts`.
