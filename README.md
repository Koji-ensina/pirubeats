# pirubeats · Cronobeat

Releitura do Hitster para jogar com os amigos no navegador: o anfitrião é o DJ (celular ligado na caixa de som), os outros entram pelo QR code, e cada um encaixa a música na sua linha do tempo. Primeiro a juntar 10 cartas vence.

Plano completo: [doc do plano](https://claude.ai/artifact/T6Zj1kVrwj5GQvU6MC82jE). Divisão do trabalho: [`docs/ORCHESTRATION.md`](docs/ORCHESTRATION.md).

## Estrutura

| Pasta | O que é |
| --- | --- |
| `packages/shared` | Contrato: tipos, protocolo de mensagens, constantes de regra. Todo mundo importa daqui. |
| `packages/engine` | Regras do jogo como funções puras (sem rede), testadas com Vitest. |
| `packages/text` | Normalização de texto, comparação aproximada de respostas, limpeza de títulos do YouTube. |
| `packages/importer` | "Use sua playlist": lê Deezer/YouTube/texto, casa com o Deezer, acha o ano no MusicBrainz. |
| `apps/server` | Servidor de salas (Node + Colyseus) que envolve o engine. |
| `apps/web` | Site Next.js: telas dos jogadores e painel do DJ. |
| `packages/improvisa` | Improvisa (apresentação surpresa): tipos, protocolo e lobby. Ver [`docs/IMPROVISA.md`](docs/IMPROVISA.md). |
| `data` | Catálogo básico (`catalog.json`) com as músicas revisadas. |

## Rodar

```bash
npm install
npm test
npm run dev:server   # porta 2567
npm run dev:web      # porta 3000
```

## Publicar na internet

Site na Vercel e servidor no Render, no plano gratuito: passo a passo em [`docs/DEPLOY.md`](docs/DEPLOY.md).

- Site: https://pirubeats.vercel.app
- Servidor: https://cronobeat-server.onrender.com (conferir em `/health`)

## Testar nos celulares (mesmo Wi-Fi)

No computador (Node 22+), com o computador e os celulares no mesmo Wi-Fi:

```bash
git clone https://github.com/koji-ensina/pirubeats.git
cd pirubeats
git checkout ccr-57c92c95-r2zmxx
npm install
npm run celular
```

O terminal mostra um endereço como `http://192.168.0.10:3000`. Abra esse endereço no celular do DJ (o que vai na caixa de som), crie a sala e os amigos entram pelo QR code. Se o celular não abrir a página, libere as portas 3000 e 2567 no firewall do computador (Windows e macOS perguntam na primeira vez). `Ctrl+C` para parar.

Sem HTTPS, o navegador não deixa o site manter a tela ligada: no celular do DJ, desligue o bloqueio automático de tela durante a partida.

## Dividir o celular (vários jogadores no mesmo aparelho)

Na sala de espera, o botão **➕ Adicionar jogador neste celular** abre o formulário de apelido e avatar e coloca mais um jogador na sala. Cada perfil é um jogador normal para o servidor (uma conexão por perfil, até o limite de 12 jogadores). A barra **Quem está jogando neste celular** troca a tela entre os perfis; na vez de um deles (Carioquinha) aparece o aviso "Passe o celular para…", e nos modos simultâneos a barra mostra quem já respondeu. Se o DJ for um dos perfis, o som toca neste aparelho. Ao recarregar a página, todos os perfis voltam (sessões em `cronobeat.sessions`; a chave antiga `cronobeat.session` ainda é lida). Não está disponível no modo `?mock=1`.
