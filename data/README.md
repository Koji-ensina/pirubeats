# Catálogo

`catalog.json` é um array de `Song` (ver `packages/shared/src/types.ts`). Gerado e revisado pela sessão "importer + catálogo".

## Arquivos

- `catalog-seed.txt`: lista "Artista - Música | pacote". `npx tsx packages/importer/src/scripts/build-catalog.ts [--videos]` reconstrói tudo.
- `year-overrides.json`: anos revisados à mão (chave ISRC). É a mesma base que `YearOverrides` usa nas playlists importadas. O MusicBrainz estava inacessível (timeout) no ambiente de geração, então todos os anos do catálogo passaram por revisão manual (`yearSource: "manual"`).
- `catalog-videos.json`: vídeos do YouTube achados na busca pública, com duração conferida contra o Deezer e verificados pelo oEmbed. Opcional; sem vídeo o jogo toca a prévia do Deezer.
- `catalog-review.md`: casos em que o ano mudou ou é duvidoso.
- `catalog.json`: o catálogo (array de `Song`).

## Gênero (`genre`) e baralhos por gênero/época

Cada música do catálogo tem o campo opcional `genre`, um dos slugs de `GENRES` em `packages/shared/src/genres.ts` (`pop`, `rock`, `mpb`, `hip-hop`, `funk`, `sertanejo`, `samba-pagode`, `axe-forro`, `soul-rnb`, `reggae`, `eletronica`). Uma música tem um só gênero. Foi preenchido à mão (por artista, com exceções por música, ex.: Anitta "Show das Poderosas" = funk) e é diferente de `pack`, que é só o pacote de origem. Playlists importadas não têm `genre`.

O servidor monta baralhos a partir do catálogo, sem arquivos novos:

- `genre:<slug>` (ex.: `genre:rock`): músicas com aquele gênero;
- `decade:<ano>` (ex.: `decade:1980`, "Anos 80"): músicas da década, calculada pelo `year`.

`GET /decks` lista esses baralhos com `count`, `available` e `minSongs`. O mínimo é `RULES.minGenreSongs` (15): abaixo disso `available` é `false`, a tela mostra a opção desabilitada e o servidor recusa iniciar a partida. Para um gênero novo: acrescente o slug em `GENRES`, preencha `genre` no catálogo e reconstruir não apaga o campo se você o mantiver no `catalog.json` (o `build-catalog.ts` regera o arquivo e deve ser seguido de nova atribuição).
