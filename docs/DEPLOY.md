# Publicar o Cronobeat na internet

Duas partes, as duas no plano gratuito:

| Parte | Onde | Por quê |
| --- | --- | --- |
| Site (`apps/web`) | Vercel | Feita para Next.js; HTTPS e link fixo (`https://….vercel.app`) |
| Servidor de salas (`apps/server`) | Render | Aceita WebSocket (o Colyseus precisa); configurado por `render.yaml` |

Leva uns 20 minutos na primeira vez. Depois, cada atualização no ramo `main` publica as duas partes sozinha.

> **Publicado:** site em https://pirubeats.vercel.app e servidor em https://cronobeat-server.onrender.com.

## 0. Código no ramo `main`

Render e Vercel publicam o ramo principal do repositório. O jogo está no ramo `ccr-57c92c95-r2zmxx`; faça o merge dele no `main` (pelo pull request no GitHub) antes de começar.

## 1. Servidor no Render

Na tela do Blueprint, o nome pode ficar `pirubeats`, o ramo `main` e o caminho do arquivo em branco.

1. Entre em [render.com](https://render.com) e crie a conta com **Sign up with GitHub**.
2. No painel: **New +** → **Blueprint**.
3. Conecte o GitHub quando pedir e dê acesso ao repositório `pirubeats`. Escolha o repositório.
4. O Render lê o `render.yaml` e mostra o serviço `cronobeat-server`. Clique em **Apply** (ou **Deploy Blueprint**).
5. Espere o primeiro build (3 a 5 minutos) até aparecer **Live**.
6. Copie o endereço do serviço, algo como `https://cronobeat-server.onrender.com` (o Render pode acrescentar letras se o nome já existir).
7. Teste no navegador: `https://cronobeat-server.onrender.com/health` deve mostrar `{"ok":true,…}`.

## 2. Site na Vercel

1. Entre em [vercel.com](https://vercel.com) e crie a conta com **Continue with GitHub**.
2. **Add New…** → **Project** → em `pirubeats`, clique em **Import**.
3. Em **Root Directory**, clique em **Edit** e escolha `apps/web`. O **Framework Preset** fica **Next.js**. Não mexa nos comandos de build. A opção "Include files outside of the Root Directory" não aparece nessa tela e não precisou ser alterada; se um build falhar por falta de pacotes, confira-a em **Settings → Build and Deployment → Root Directory**.
4. Abra **Environment Variables** e adicione:
   - Nome: `NEXT_PUBLIC_SERVER_URL`
   - Valor: o endereço do passo 1 trocando `https` por `wss`, por exemplo `wss://cronobeat-server.onrender.com`
5. Clique em **Deploy**. Em 2 a 3 minutos sai o link do site, algo como `https://pirubeats.vercel.app`.

Se trocar o valor de `NEXT_PUBLIC_SERVER_URL` depois, faça um **Redeploy** na Vercel: o endereço entra no site na hora do build.

## 3. Jogar

1. No celular do DJ (o que vai na caixa de som), abra o link da Vercel e crie a sala.
2. Os amigos entram pelo QR code, de qualquer rede (Wi-Fi ou 4G).

## Limites do plano gratuito

- **O servidor dorme.** Sem ninguém jogando por 15 minutos, o Render desliga o servidor; o primeiro acesso depois disso leva uns 30 a 60 segundos. O site já "acorda" o servidor quando alguém abre a página inicial, então abra o link um minuto antes de começar.
- **Partidas em andamento** se perdem se o servidor reiniciar (por exemplo, numa nova publicação). Não publique atualizações no meio de uma festa.
- **Playlists importadas** ficam no disco do servidor, que o plano gratuito apaga a cada reinício. O catálogo básico não é afetado. Para guardar playlists de vez, a próxima etapa é o Supabase (já previsto no plano).
- **Opcional:** no Render, em **Environment**, troque `CORS_ORIGIN` de `*` pelo link do site (`https://pirubeats.vercel.app`).
