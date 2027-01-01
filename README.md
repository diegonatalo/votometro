<!-- Arquivo gerado pelo readme-kit. Não edite aqui: altere docs/readme/ e rode "readme-kit build". -->
<div align="center">

<picture><source media="(prefers-color-scheme: dark)" srcset="docs/assets/banner.svg" /><img src="docs/assets/banner-light.svg" alt="Votômetro: O resultado do 2º turno de 2026, direto da fonte. Stack: Next.js 16, React 19, TypeScript 6, Tailwind CSS 4" width="100%" /></picture>

<a href="https://votometrobr.vercel.app"><img src="docs/assets/btn-demo.svg" alt="Abrir o app ↗" height="46" /></a>

[![CI](https://github.com/diegonatalo/votometro/actions/workflows/ci.yml/badge.svg)](https://github.com/diegonatalo/votometro/actions/workflows/ci.yml)
![Next.js](https://img.shields.io/badge/Next.js_16-000000?style=flat-square&logo=nextdotjs&logoColor=white)
![React](https://img.shields.io/badge/React_19-20232a?style=flat-square&logo=react&logoColor=61dafb)
![TypeScript](https://img.shields.io/badge/TypeScript_6-3178c6?style=flat-square&logo=typescript&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS_4-06b6d4?style=flat-square&logo=tailwindcss&logoColor=white)
![Abrir o app](https://img.shields.io/badge/abrir_o_app-votometrobr.vercel.app-10b981?style=flat-square&logo=vercel&logoColor=white)
![Dados](https://img.shields.io/badge/dados-oficiais_do_TSE-10b981?style=flat-square)
![Licença](https://img.shields.io/badge/licen%C3%A7a-MIT-16a34a?style=flat-square)

<a href="#demonstração">Demonstração</a> · <a href="#como-funciona">Como funciona</a> · <a href="#rodando-localmente">Rodando localmente</a> · <a href="#próximos-passos">Próximos passos</a>

<br />

<picture><source media="(prefers-color-scheme: dark)" srcset="docs/assets/shot-01.svg" /><img src="docs/assets/shot-01-light.svg" alt="Resultado com Lula e Flávio Bolsonaro lado a lado, com foto, partido, percentual em destaque e total de votos" width="100%" /></picture>

</div>

## Sobre

Mapa por estado e município, comparação com o 1º turno, voto no exterior e fonte e horário em cada número.

**Stack:** Next.js 16 · React 19 · TypeScript 6 · Tailwind CSS 4 · d3-geo · d3-zoom · d3-interpolate · d3-selection · topojson-client · topojson-server · topojson-simplify · unzipper · tsx

## Destaques

- **Nenhum número digitado à mão.** Tudo que aparece na tela sai de `public/data/*.json`, gerado por `pnpm build-data` a partir das APIs do TSE e do IBGE.
- **Build que confere os totais.** O build falha se estados + exterior não somarem o total nacional, se os totais fugirem dos valores de referência ou se comparecimento e abstenção não fecharem.
- **Origem rastreável.** Cada ingestão grava em `public/data/sources.json` os arquivos do TSE e do IBGE, com SHA-256 e tamanho, e cada seção mostra a fonte e o horário de referência.
- **Mapa leve.** Os 27 estados são desenhados em SVG; os municípios de cada estado são baixados sob demanda e desenhados em Canvas, com índice em grade para o mouse.
- **E2E com acessibilidade.** O Playwright roda contra o build de produção e passa o axe (WCAG 2.1, níveis A e AA) na landing, no app e na 404, nos temas claro e escuro.

## Funcionalidades

- **Mapa interativo.** Veja quem ficou à frente em cada estado, com tooltip e legenda. Dê zoom e arraste, ou use as setas do teclado.
- **Estado e municípios.** Clique num estado para aproximar e listar os municípios dele, com filtro e ordenação.
- **Busca de município.** Digite o nome e escolha na lista com autocomplete, inclusive pelo teclado.
- **Resumo por região.** Compare Norte, Nordeste, Centro-Oeste, Sudeste e Sul: percentuais, diferença em votos e quantos estados cada lado venceu.
- **Entre os turnos.** Veja a variação de cada candidato do 1º para o 2º turno, no Brasil e no exterior, sempre com sinal (+ ou −).
- **Todos os estados.** Tabela que você pode ordenar e filtrar por região, como alternativa acessível ao mapa.
- **Seções após as 17h.** Mede o resultado das seções que encerraram mais de 15 minutos depois do horário regular. Nunca estima nada (veja abaixo).
- **Claro e escuro.** Segue o tema do seu sistema e deixa trocar com um clique.

## Demonstração

<div align="center">

<sub>Capturas com os dados reais do TSE (referência 25/10/2026 23:27:02).</sub>

<img src="docs/assets/shot-02.svg" alt="Mapa com a Bahia selecionada, mostrando os municípios coloridos por candidato e o painel com os totais do estado" width="100%" />
<br />
<sub><b>Estado</b>: municípios coloridos pelo candidato à frente e painel com os totais.</sub>

<br />

<img src="docs/assets/shot-03.svg" alt="Uma linha por região, com a barra dividida, os percentuais, as siglas dos estados e a diferença em votos" width="100%" />
<br />
<sub><b>Regiões</b>: percentuais, diferença em votos e estados vencidos.</sub>

<br />

<img src="docs/assets/shot-04.svg" alt="Gráfico da virada entre o 1º e o 2º turno, ganho de votos de cada candidato e tabela com abas Brasil e Exterior" width="100%" />
<br />
<sub><b>Turnos</b>: a virada entre os turnos e a variação de cada linha.</sub>

<br />

<img src="docs/assets/shot-05.svg" alt="Versão para celular com os dois candidatos empilhados e a navegação por seções logo abaixo do logo" width="380" />
<br />
<sub><b>Celular</b>: o layout empilha os candidatos e o mapa ocupa a largura da tela.</sub>

</div>

## Como funciona

| Conceito | Regra |
| --- | --- |
| **Dados** | Tudo que aparece na tela sai de `public/data/*.json`, gerado por `pnpm build-data`. Nenhum número é digitado à mão. |
| **Percentuais** | Calculados sobre os votos válidos (sem brancos e nulos), com os dois candidatos no mesmo formato. |
| **Cor do mapa** | Vermelho para Lula à frente, azul para Flávio Bolsonaro à frente, em 4 faixas pelo percentual do mais votado: 50–55%, 55–60%, 60–70% e 70% ou mais. |
| **Validação** | O build falha se estados + exterior ≠ total nacional, se os totais fugirem dos valores de referência, se as contas de comparecimento e abstenção não fecharem, se o 1º turno ou a soma dos municípios não bater, se um arquivo por estado (números ou malha) divergir de `municipios.json` ou se os Boletins de Urna do painel das 17h não somarem o total sem o exterior, UF a UF. |
| **Fonte e horário** | Cada seção mostra “Fonte: TSE”, o arquivo de origem e a data/hora de referência do arquivo. |
| **Seções após as 17h** | O Boletim de Urna traz a hora de abertura e de encerramento de cada seção, mas não a hora de cada voto. Por isso o painel mede as **seções** que encerraram mais de 15 minutos depois das 17h (Brasília), nunca “votos depois das 17h”. O fim do horário de cada município é a hora de abertura mais comum das urnas dele mais nove horas; quando essa hora difere da mais comum no estado, o painel avisa e a validação lista os municípios. |

> [!NOTE]
> O TSE publicou os Boletins de Urna do 2º turno em 27/10/2026. Os dados de `overtime.json` vêm dos boletins
> dos 27 estados (`pnpm overtime`), e a soma das seções, dos votos e do comparecimento bate com a totalização
> do TSE sem o exterior; o build confere isso a cada execução. O exterior (arquivo ZZ) fica fora desse cálculo.

## Rodando localmente

Requer [Node.js](https://nodejs.org) 24 ou mais novo e [pnpm](https://pnpm.io).

```bash
pnpm install
pnpm build-data   # baixa TSE + IBGE, valida os totais e só então grava public/data (sem cache, 20 minutos ou mais)
pnpm dev          # http://localhost:3000
```

Os arquivos de `public/data` já estão no projeto, então você pode pular o `build-data` se só quiser ver o site.

| Comando | O que faz |
| --- | --- |
| `pnpm dev` | Servidor de desenvolvimento em `localhost:3000` |
| `pnpm build` | Valida os totais e gera o build de produção (falha se os números não baterem) |
| `pnpm start` | Serve o build de produção |
| `pnpm build-data` | Baixa os dados do TSE e do IBGE e regenera `public/data` |
| `pnpm validate` | Roda só a validação sobre os JSON já gerados |
| `pnpm overtime` | Procura os Boletins de Urna do 2º turno e regenera o painel das 17h (falha, sem mexer no arquivo, se o catálogo do TSE não os trouxer). Com `--uf XX` ou `--turno 1`, grava o recorte em `.cache/overtime-partial.json` |
| `pnpm typecheck` | Checa os tipos com o TypeScript |
| `pnpm lint` | Verifica o código com ESLint |
| `pnpm test:coverage` | Roda os testes unitários com relatório de cobertura |

> [!NOTE]
> Não rode `pnpm build` com o servidor de desenvolvimento ligado. Os dois usam a pasta `.next` e o
> servidor quebra. Se acontecer, pare o servidor, apague `.next` e inicie de novo.

Sem cache, o `build-data` faz mais de 5.600 pedidos ao TSE, com 200 ms entre eles, e baixa cerca de 165 MB, quase
tudo dos Boletins de Urna. Só o intervalo entre os pedidos soma quase 19 minutos: o script não travou.

O TSE responde `429` quando recebe pedidos demais. O script espaça as requisições, pausa sozinho e guarda
cada resposta em `.cache/tse` (e os Boletins de Urna em `.cache/bu`). O cache vale por 7 dias; depois disso o
arquivo é baixado de novo. Para mudar o prazo, use `--cache-dias N` (ex.: `pnpm build-data --cache-dias 0`
baixa tudo de novo).

Cada ingestão grava em `public/data/sources.json` a lista dos arquivos usados (TSE e IBGE), com o
SHA-256 e o tamanho de cada um, para conferir de onde vieram os dados publicados.

### Variáveis de ambiente

| Variável | Para que serve | Se não definir |
| --- | --- | --- |
| `NEXT_PUBLIC_SITE_URL` | URL pública do site. Alimenta o canonical, o Open Graph, o `robots.txt` e o `sitemap.xml`. | Usa `https://votometrobr.vercel.app`. |

Só precisa definir se publicar em outro domínio:

```bash
NEXT_PUBLIC_SITE_URL=https://seu-dominio.com.br pnpm build
```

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

## Estrutura

<details>
<summary>Ver a árvore de pastas</summary>

```text
├── app/            landing (/), o resultado em /app, layout, favicon, imagem Open Graph, robots e sitemap
├── components/     logo, landing, Hero, seções, tabela de estados, abas, tema
│   └── map/        BrazilMap (SVG + Canvas), mapa estático da landing, legenda, tooltip, painel e busca
├── hooks/          tema e montagem no navegador
├── lib/            formatação, estatísticas, cores, geometria, validação, site
├── types/          tipos do domínio e declarações de CSS
└── e2e/            testes Playwright e geração dos prints
scripts/            build-data · build-geo · build-overtime · validate · lib/tse · lib/bu · lib/sources
public/
├── data/           JSON gerados (nacional, estados, municípios, 17h, origens com SHA-256) e geo/ com os TopoJSON
├── img/            fotos dos candidatos
└── landing/        prints do app usados na landing
docs/               fontes, banner e capturas de tela deste README
```

</details>

## Sobre os dados

| Dado | Fonte |
| --- | --- |
| Resultados por Brasil, UF, exterior e município (1º e 2º turno) | API de resultados do TSE, `resultados.tse.jus.br/oficial/ele2026` (`6258` = 2º turno, `6257` = 1º turno) |
| Fotos dos candidatos | Arquivos de fotos do TSE, copiados para `public/img/candidatos/` |
| Geometrias | API de malhas do IBGE, simplificadas em `scripts/build-geo.ts` |
| Horário de encerramento das seções | Boletim de Urna, dados abertos do TSE |

Limitações conhecidas:

- A abstenção no arquivo do TSE é 19,22%. A imprensa cita entre 19% e 19,2%. A diferença está em “Notas”, na própria página.
- O município de Boa Esperança do Norte (MT) tem resultado, mas não tem polígono na malha do IBGE. Ele entra nos totais e na busca, não no desenho.
- O exterior é um território à parte e não aparece no mapa.
- A API do TSE não é documentada formalmente, então o caminho dos arquivos pode mudar.
- O corte de 15 minutos é um critério de medição, não uma definição legal de prorrogação.

<details><summary><b>Como o mapa carrega os municípios</b></summary>

1. O mapa do Brasil desenha só os 27 estados (SVG), leve e imediato.
2. Ao clicar num estado, o arquivo `municipios-XX.json` e a malha `municipios-XX.topo.json` dele são baixados sob demanda.
3. Os municípios são desenhados em Canvas, com índice em grade e `isPointInPath` para saber qual está sob o mouse.
4. Durante zoom e arraste, o Canvas reaproveita uma imagem pronta do desenho e só redesenha ao parar.
5. A busca usa um índice leve (`municipios-index.json`, só código IBGE, nome e UF), carregado quando você foca o campo.

</details>

## Deploy

O site é publicado na Vercel. Todas as páginas são geradas no build, a partir dos JSON de `public/data`.

- O site está no ar em [votometrobr.vercel.app](https://votometrobr.vercel.app). Esse é o endereço padrão do Open Graph, do canonical e do sitemap; em outro domínio, defina `NEXT_PUBLIC_SITE_URL` no build.
- Se os dados mudarem, rode o build de novo: a imagem de compartilhamento usa os números do momento.

## Próximos passos

- [ ] Testes do índice espacial do mapa (hoje os testes cobrem a geometria por estado, não o índice em grade do Canvas).
- [ ] Medir o desempenho do mapa em celulares reais (os testes foram feitos em navegador headless).
- [ ] Conferir o preview de compartilhamento no site publicado (WhatsApp, X, LinkedIn).
- [ ] Atualizar os dados sozinho com um agendamento, em vez de rodar `build-data` à mão.

## Créditos e licença

- Dados de votação, fotos dos candidatos e Boletins de Urna: [TSE](https://www.tse.jus.br). No [Portal de Dados Abertos](https://dadosabertos.tse.jus.br/dataset/resultados-2026), os conjuntos de resultados, candidatos e boletins estão sob Creative Commons Atribuição.
- Malhas de estados e municípios: [IBGE](https://servicodados.ibge.gov.br/api/docs/malhas), sob licença compatível com a [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/deed.pt-br) ([nota do IBGE](https://biblioteca.ibge.gov.br/visualizacao/livros/liv102268.pdf)). Elas foram simplificadas para o mapa.
- A licença MIT cobre só o código. Quem reusar dados, fotos ou malhas precisa citar o TSE e o IBGE.
- Mapa: [d3-geo](https://d3js.org/d3-geo), [d3-zoom](https://d3js.org/d3-zoom) e [TopoJSON](https://github.com/topojson/topojson).
- Fontes: Newsreader, Schibsted Grotesk e IBM Plex Mono, via Google Fonts e Fontsource.
- Distribuído sob a licença **MIT**. Veja o arquivo [LICENSE](LICENSE).

<br />

<div align="center">
<sub>Feito com 💚 para quem quer conferir a apuração direto da fonte.<br />
© 2026 Diego Natalo · <a href="https://diegonatalo.dev">Portfólio</a> · <a href="https://www.linkedin.com/in/diegonatalo/">LinkedIn</a> · <a href="https://github.com/diegonatalo">GitHub</a></sub>
</div>
