export { importPlaylist, matchQuery, buildSong, type ImportOptions } from "./import.js";
export { parsePlaylistInput, parseTextLine, parseTextLines } from "./parse.js";
export { DeezerClient } from "./deezer.js";
export { MusicBrainzClient, type MbResult } from "./musicbrainz.js";
export { pickBest, scoreCandidate, coreTitle } from "./match.js";
export { decideYear, type YearDecision, type YearInputs } from "./year.js";
export { YearOverrides, DEFAULT_OVERRIDES_PATH, type YearOverride } from "./overrides.js";
export {
  createYouTubeReader,
  DataApiYouTubeReader,
  ScrapeYouTubeReader,
  parseYouTubePlaylistHtml,
  type YouTubePlaylistReader,
  type YouTubeItem,
} from "./youtube.js";
export { RateLimiter } from "./http.js";
export type { ParsedInput, TrackQuery, DeezerTrack, ImportProgress, ImportResult, FetchLike } from "./types.js";
export { MAX_TRACKS } from "./types.js";
