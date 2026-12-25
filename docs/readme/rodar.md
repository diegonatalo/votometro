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
