# Improvisa (apresentação surpresa)

Jogo de festa no navegador: um jogador apresenta slides que nunca viu, criados antes pelos amigos (a história começa num tema e "vira" no meio). A plateia reage e manda mensagens que aparecem na TV como o chat de uma live. Vive no mesmo monorepo do Cronobeat, sob `/improvisa`.

## Decisões de design

- **Modos:** "No rolê" (TV na sala + um celular por pessoa) é o primeiro. "Em casa" (online, com câmera) aparece como "em breve"; o modo é um parâmetro da sala (`GameMode`).
- **TV como âncora:** quem abre o site na TV só cria a sala, sem poder especial. A rota curta `/improvisa/tv` cria a sala sozinha e mostra QR code e código de 4 letras; recarregar a TV volta para a mesma sala.
- **Papéis:** apresentador e **assistente** (passa os slides quando o apresentador pede) sorteados ou votados entre todos; o resto é plateia. A plateia também pode votar para pular o slide (maioria simples).
- **Gênero:** os jogadores votam no gênero (terror, documentário, pitch…); uma roleta sorteia entre os mais votados e depois o tema dentro do gênero.
- **Slides:** corrente paralela (estilo Gartic Phone). Cada jogador tem um deck "dono"; a cada rodada cada um escreve um slide para o deck de outra pessoa, vendo só o slide anterior.
- **Regra de ouro:** o conteúdo dos slides só sai do servidor quando liberado.
- **Chat da live:** canto da TV, fundo transparente, mensagens e reações que sobem e somem. "Espectadores fantasmas" entram quando o chat esfria (modelos de frases primeiro; IA depois, com os modelos como plano B).

## O que já existe (M0)

| Peça | Onde |
| --- | --- |
| Tipos, protocolo e funções puras do lobby (testadas) | `packages/improvisa` |
| Sala `improvisa` no Colyseus (TV + jogadores, reconexão por token) e `GET /improvisa/rooms/:code` | `apps/server/src/ImprovisaRoom.ts` |
| Landing com a sala de estar animada, escolha de modo, criar/entrar em sala, telão e celular | `apps/web/src/app/improvisa`, `apps/web/src/components/improvisa`, `apps/web/src/lib/improvisa` |
| Teste de integração do servidor | `apps/server/src/improvisa.test.ts` |
| Teste de ponta a ponta com navegadores (landing → TV → celulares) | `apps/web/e2e/improvisa.cjs` |

Rotas: `/improvisa` (landing) · `/improvisa/jogar` (modo) · `/improvisa/jogar/role` (criar ou entrar) · `/improvisa/tv` (telão) · `/improvisa/entrar` (código no celular) · `/improvisa/p/CÓDIGO` (celular).

Rodar: `npm run dev:server` e `npm run dev:web`, depois `BASE=http://localhost:3000 node apps/web/e2e/improvisa.cjs`.

## Próximos marcos

- **M1:** votação do gênero com roleta, sorteio de apresentador e assistente, criação dos slides em corrente e apresentação.
- **M2:** chat da live, reações, votação para pular slide e espectadores fantasmas.
- **M3:** resultado (estrelas, melhor slide, melhor virada) e jogar de novo.
- **M4:** imagens, mais gêneros e temas, IA nas mensagens do sistema.

## Pendências

- A landing está em `/improvisa` porque `/` ainda é o Cronobeat. Quando o Improvisa virar o site principal, é só mover.
- O servidor guarda as salas em memória (no plano gratuito do Render, dorme depois de 15 min parado).
