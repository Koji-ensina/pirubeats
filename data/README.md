# Catálogo

`catalog.json` é um array de `Song` (ver `packages/shared/src/types.ts`). Gerado e revisado pela sessão "importer + catálogo".

## Arquivos

- `catalog-seed.txt`: lista "Artista - Música | pacote". `npx tsx packages/importer/src/scripts/build-catalog.ts [--videos]` reconstrói tudo.
- `year-overrides.json`: anos revisados à mão (chave ISRC). É a mesma base que `YearOverrides` usa nas playlists importadas. O MusicBrainz estava inacessível (timeout) no ambiente de geração, então todos os anos do catálogo passaram por revisão manual (`yearSource: "manual"`).
- `catalog-videos.json`: vídeos do YouTube achados na busca pública, com duração conferida contra o Deezer e verificados pelo oEmbed. Opcional; sem vídeo o jogo toca a prévia do Deezer.
- `catalog-review.md`: casos em que o ano mudou ou é duvidoso.
- `catalog.json`: o catálogo (array de `Song`).
