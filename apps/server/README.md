# @cronobeat/server

Servidor de salas do Cronobeat: Node + Colyseus 0.18 (`@colyseus/core` + `@colyseus/ws-transport`) envolvendo o `@cronobeat/engine`, mais umas rotas HTTP.

## Rodar

```bash
npm install
npm run dev:server        # tsx watch, porta 2567
# ou
npm start -w @cronobeat/server
```

### Variáveis de ambiente

| Variável | Padrão | O que faz |
| --- | --- | --- |
| `PORT` | `2567` (`DEFAULT_SERVER_PORT`) | Porta HTTP/WebSocket. |
| `HOST` | todas as interfaces | Endereço de escuta. |
| `CORS_ORIGIN` | `*` | Origem(ns) do site liberadas nas rotas HTTP do Cronobeat, separadas por vírgula (ex.: `http://localhost:3000,https://cronobeat.app`). As rotas de matchmaking do Colyseus (`/matchmake/*`) usam o CORS próprio do Colyseus (permissivo). |
| `DATA_DIR` | `<repo>/data` | Pasta de dados: `catalog.json`, `decks/`, `year-reports.jsonl`. |

### Dados

- Catálogo: `data/catalog.json` (array de `Song`). Enquanto não existir, o servidor usa `src/fixtures/songs.json` (43 músicas reais, anos do lançamento original conferidos à mão, `deezerId` verificados em `api.deezer.com/track/{id}` com prévia; sem `youtubeId`). `GET /health` mostra qual arquivo está em uso. O catálogo é lido na partida do servidor.
- Baralhos importados: `data/decks/{id}.json` (`{ id, name, songs }`). A pasta é criada pelo servidor. Não commitar decks gerados.
- Denúncias de ano (`reportYear`): `data/year-reports.jsonl`, uma por linha (`at`, `room`, `playerId`, `nickname`, `songId`, `artist`, `title`, `year`, `note`).

## HTTP

| Rota | Resposta |
| --- | --- |
| `GET /health` | `{ ok, rooms, catalog }` |
| `GET /rooms/:code` | `{ code, roomId, roomName, phase, players, maxPlayers }` ou 404 `{ error: "room_not_found" }`. Código sem diferença de maiúsculas. |
| `GET /decks` | `[{ id, name, count, kind }]`. `kind`: `"catalog"` (`basic` = catálogo inteiro, e um baralho por `pack` do catálogo) ou `"custom"` (importados). |
| `GET /decks/:id` | `{ id, name, count, kind, songs: Song[] }` ou 404. Atenção: contém as respostas; é para a tela de revisão de anos, não para os jogadores. |
| `PUT /decks/:id` | Corpo `{ name?, songs: Song[] }` ou só `Song[]`. Cria ou substitui (revisão de anos). Valida cada música (id único, artista, título, ano inteiro). 400 se inválido, 403 para baralhos do catálogo. Responde `{ id, name, count, kind }`. |

As rotas `POST /import` e `GET /import/:id` serão ligadas ao importador pelo orquestrador (`registerRoutes` em `src/app.ts`).

## Sala

- Nome: `ROOM_NAME` (`"cronobeat"`). O `roomId` **é** o código curto da sala: 4 letras de `ABCDEFGHJKMNPQRSTWXYZ` (sem I, L, O, U, V). É o que vai no QR/link.
- Estado: nada de schema do Colyseus. A cada mudança o servidor manda `state` (`{ state: PublicRoomState, serverNow }`) para todos; quem entra ou reconecta recebe um na hora. Use `serverNow` para corrigir o relógio e exibir `phaseEndsAt`.
- `welcome` (`{ playerId, reconnectToken }`) chega para quem entra. Guarde o token (ex.: `localStorage` por código de sala).
- `djPlay`/`djStop` só vão para o cliente do DJ. Na fonte Deezer o servidor busca a URL fresca da prévia em `api.deezer.com/track/{id}` (cache de 10 min) antes de mandar; se a faixa não tem prévia, sorteia outra sozinho (até 3 falhas seguidas; depois manda sem `previewUrl` e o DJ pode usar `skipBroken`).
- Erros de regra chegam como `error` (`{ code, message }`) só para quem enviou. `guessAck.accepted` = acertou artista e título.
- Reconexão: queda de rede → o Colyseus segura o lugar por 60 s (`allowReconnection`). Recarregou a página / trocou de aparelho → entre de novo com `joinById(code, { ..., reconnectToken })`: você assume o mesmo jogador (fichas e linha do tempo), enquanto a sala existir. Token desconhecido entra como jogador novo. Saída voluntária (`room.leave()`) no lobby tira o jogador da sala; durante a partida só o marca como desconectado.
- Laço de tick a cada 250 ms (`engine.tick`).
- Mensagens desconhecidas recebem `error` `bad_request`.

### Receita para o site (`@colyseus/sdk` 0.18)

```ts
import { Client, type Room } from "@colyseus/sdk";
import { ROOM_NAME, type ServerMessages, type JoinOptions } from "@cronobeat/shared";

const client = new Client(process.env.NEXT_PUBLIC_SERVER_URL ?? "http://localhost:2567");

function wire(room: Room, code: string) {
  room.onMessage("welcome", (m: ServerMessages["welcome"]) => {
    localStorage.setItem(`cronobeat:${code}`, JSON.stringify(m)); // playerId + reconnectToken
  });
  room.onMessage("state", ({ state, serverNow }: ServerMessages["state"]) => {
    const clockOffset = serverNow - Date.now(); // phaseEndsAt - (Date.now() + clockOffset) = ms restantes
    render(state, clockOffset);
  });
  room.onMessage("djPlay", (cmd: ServerMessages["djPlay"]) => playOnDjPhone(cmd)); // só o DJ recebe
  room.onMessage("djStop", () => stopAudio());
  room.onMessage("error", (e: ServerMessages["error"]) => toast(e.message));
  room.onMessage("guessAck", (a: ServerMessages["guessAck"]) => showGuessResult(a.accepted));
}

// DJ cria a sala (o primeiro a entrar é o DJ)
const room = await client.create(ROOM_NAME, { nickname, avatar, config: { mode: "classic" } } satisfies JoinOptions);
const code = room.roomId;               // "KXQP" -> QR com https://site/?sala=KXQP
wire(room, code);

// Jogador entra pelo código (opcional: GET /rooms/:code antes, para dizer "sala não existe")
const saved = JSON.parse(localStorage.getItem(`cronobeat:${code}`) ?? "null");
const room2 = await client.joinById(code, { nickname, avatar, reconnectToken: saved?.reconnectToken });
wire(room2, code);

// Ações
room.send("start", {});
room2.send("place", { slot: 2 });
```

Quedas curtas de conexão são tratadas pelo próprio SDK (reconexão automática com `room.reconnectionToken`); o `reconnectToken` do `welcome` cobre recarregar a página.

## Testes

```bash
npx vitest run apps/server
```

Sobem o servidor numa porta aleatória (pasta de dados temporária, resolvedor de prévia falso) e, com o `@colyseus/sdk` em Node, jogam uma partida clássica curta com DJ + 2 jogadores até o fim, verificando que só o DJ recebe `djPlay`/`djStop` e que nenhum título/artista sai fora das linhas do tempo antes da revelação. Também: rotas HTTP, reconexão por token, troca do DJ que sai, música sem prévia e cache do resolvedor.

Nota: o `@colyseus/core` carrega o `@pm2/io`, que escreve no canal IPC do processo. No pool `forks` do Vitest isso derruba o runner; `src/ipcGuard.test-setup.ts` filtra essas mensagens só nos testes.
