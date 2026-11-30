# @cronobeat/web

Site Next.js (App Router) do Cronobeat. Mobile first, retrato, em português.

```bash
npm run dev -w @cronobeat/web        # http://localhost:3000
npm run build -w @cronobeat/web
npm run typecheck -w @cronobeat/web
npm run lint -w @cronobeat/web
npm run e2e -w @cronobeat/web        # Playwright: joga uma partida no mock e refaz os prints (site precisa estar no ar)
```

- `NEXT_PUBLIC_SERVER_URL` — servidor Colyseus (padrão `ws://localhost:2567`).
- `?mock=1` — servidor falso em memória (3 bots, 3 modos). Fica ligado na aba; `?mock=0` desliga. Extras do mock: `&fast=1` (bots rápidos), `&yt=1` (rodadas do YouTube).
- `NEXT_PUBLIC_IMPORT_API=http` — liga a tela de importar ao backend real (sem isso usa o mock).
- Scripts usam `--webpack` porque o Turbopack não resolve os imports `./types.js` → `types.ts` do `@cronobeat/shared`.

Toda a conversa com o servidor está em `src/lib/connection.ts` (+ `colyseusConnection.ts` e `mockConnection.ts`).
Prints das telas em `screenshots/`.
