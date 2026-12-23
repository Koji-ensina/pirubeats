import { createServer as createHttpServer, type Server as HttpServer } from "node:http";
import type { AddressInfo } from "node:net";
import { fileURLToPath } from "node:url";
import { dirname, join, resolve } from "node:path";
import express, { type Express, type NextFunction, type Request, type Response } from "express";
import { Server } from "@colyseus/core";
import { WebSocketTransport } from "@colyseus/ws-transport";
import { ROOM_NAME } from "@cronobeat/shared";
import type { MatchesAnswer } from "@cronobeat/engine";
import { createRoomClass, type RoomInfo, type Services } from "./CronobeatRoom.js";
import type { Timings } from "@cronobeat/improvisa";
import { IMPROVISA_ROOM, createImprovisaRoomClass, type ImprovisaRoomInfo, type ImprovisaServices } from "./ImprovisaRoom.js";
import { DeckStore, DeckValidationError, DECK_ID_RE, validateSongs } from "./decks.js";
import { DeezerPreviewResolver, type PreviewResolver } from "./preview.js";
import { isValidCode, normalizeCode, RoomCodeRegistry } from "./roomCodes.js";
import { YearReportLog } from "./yearReports.js";
import { ImportJobs, ImportLimitError, isReviewPicks, MAX_SOURCE_CHARS, type ImportFn } from "./imports.js";

const here = dirname(fileURLToPath(import.meta.url));
/** Raiz do repositório (apps/server/src -> ../../..). */
export const REPO_ROOT = resolve(here, "../../..");
export const FIXTURE_CATALOG = join(here, "fixtures", "songs.json");

export interface AppOptions {
  /** Porta; 0 = aleatória. */
  port: number;
  host?: string;
  /** Pasta de dados (catalog.json, decks/, year-reports.jsonl). Padrão: <repo>/data. */
  dataDir?: string;
  /** Origem(ns) liberadas no CORS, separadas por vírgula. Padrão "*". */
  corsOrigin?: string;
  previews?: PreviewResolver;
  matchesAnswer?: MatchesAnswer;
  /** Função de importação de playlist (testes injetam uma falsa). Padrão: @cronobeat/importer. */
  importer?: ImportFn;
  tickMs?: number;
  /** Tempos das fases do Improvisa (testes usam valores curtos). */
  improvisaTimings?: Partial<Timings>;
  reconnectSeconds?: number;
  maxPreviewFailures?: number;
  now?: () => number;
  log?: (...args: unknown[]) => void;
}

export interface RunningApp {
  port: number;
  url: string;
  services: Services;
  imports: ImportJobs;
  close(): Promise<void>;
}

function cors(allowed: string) {
  const list = allowed
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  return (req: Request, res: Response, next: NextFunction) => {
    const origin = req.headers.origin;
    if (list.includes("*")) res.setHeader("Access-Control-Allow-Origin", "*");
    else if (origin && list.includes(origin)) {
      res.setHeader("Access-Control-Allow-Origin", origin);
      res.setHeader("Vary", "Origin");
    }
    res.setHeader("Access-Control-Allow-Methods", "GET,PUT,POST,OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type");
    if (req.method === "OPTIONS") {
      res.status(204).end();
      return;
    }
    next();
  };
}

export function registerRoutes(app: Express, services: Services, imports: ImportJobs, corsOrigin: string, improvisa?: ImprovisaServices) {
  app.use(cors(corsOrigin));

  app.get("/health", (_req, res) => {
    res.json({ ok: true, rooms: services.rooms.size, catalog: services.decks.catalogFile });
  });

  app.get("/rooms/:code", (req, res) => {
    const code = normalizeCode(String(req.params.code));
    const info: RoomInfo | undefined = isValidCode(code) ? services.rooms.get(code) : undefined;
    if (!info) {
      res.status(404).json({ error: "room_not_found" });
      return;
    }
    res.json({ ...info, roomId: info.code, roomName: ROOM_NAME });
  });

  // Improvisa: o site confere o código antes de pedir o apelido.
  app.get("/improvisa/rooms/:code", (req, res) => {
    const code = normalizeCode(String(req.params.code));
    const info: ImprovisaRoomInfo | undefined = isValidCode(code) ? improvisa?.rooms.get(code) : undefined;
    if (!info) {
      res.status(404).json({ error: "room_not_found" });
      return;
    }
    res.json({ ...info, roomId: info.code, roomName: IMPROVISA_ROOM });
  });

  app.get("/decks", async (_req, res) => {
    res.json(await services.decks.list());
  });

  app.get("/decks/:id", async (req, res) => {
    const deck = await services.decks.get(String(req.params.id));
    if (!deck) {
      res.status(404).json({ error: "deck_not_found" });
      return;
    }
    res.json(deck);
  });

  app.post("/import", express.json({ limit: "64kb" }), (req, res) => {
    const source = (req.body as { source?: unknown } | undefined)?.source;
    if (typeof source !== "string" || !source.trim() || source.length > MAX_SOURCE_CHARS) {
      res.status(400).json({ error: "bad_request", message: "Mande o link da playlist ou a lista de músicas." });
      return;
    }
    try {
      const job = imports.start(source);
      res.status(202).json({ id: job.id });
    } catch (err) {
      if (err instanceof ImportLimitError) {
        res.status(429).json({ error: "busy", message: err.message });
        return;
      }
      throw err;
    }
  });

  app.get("/import/:id", (req, res) => {
    const job = imports.get(String(req.params.id));
    if (!job) {
      res.status(404).json({ error: "import_not_found" });
      return;
    }
    res.json(imports.view(job));
  });

  app.put("/decks/:id", express.json({ limit: "2mb" }), async (req, res) => {
    const id = String(req.params.id);
    if (!DECK_ID_RE.test(id)) {
      res.status(400).json({ error: "bad_request", message: "id de baralho inválido." });
      return;
    }
    try {
      const body = req.body as unknown;
      const songsInput = Array.isArray(body) ? body : (body as { songs?: unknown } | undefined)?.songs;
      const name = !Array.isArray(body) && typeof (body as { name?: unknown })?.name === "string" ? (body as { name: string }).name : undefined;
      // Vindo da tela de revisão: só { songId, year } de uma importação que terminou.
      let reviewed: ReturnType<ImportJobs["applyReview"]>;
      if (isReviewPicks(songsInput)) {
        reviewed = imports.applyReview(id, songsInput);
        if (!reviewed) {
          res.status(404).json({ error: "import_not_found", message: "Importação não encontrada ou ainda rodando." });
          return;
        }
      }
      const songs = validateSongs(reviewed ?? songsInput);
      const deck = await services.decks.put(id, songs, name ?? (reviewed ? `Playlist importada (${songs.length})` : undefined));
      res.json({ id: deck.id, name: deck.name, count: deck.count, kind: deck.kind });
    } catch (err) {
      if (err instanceof DeckValidationError) {
        const status = services.decks.isCatalogDeck(id) ? 403 : 400;
        res.status(status).json({ error: status === 403 ? "forbidden" : "bad_request", message: err.message });
        return;
      }
      throw err;
    }
  });
}

export async function startApp(options: AppOptions): Promise<RunningApp> {
  const dataDir = options.dataDir ?? join(REPO_ROOT, "data");
  const decks = new DeckStore(dataDir, FIXTURE_CATALOG);
  await decks.init();
  const services: Services = {
    decks,
    previews: options.previews ?? new DeezerPreviewResolver(),
    yearReports: new YearReportLog(join(dataDir, "year-reports.jsonl")),
    codes: new RoomCodeRegistry(),
    rooms: new Map(),
    matchesAnswer: options.matchesAnswer,
    tickMs: options.tickMs,
    reconnectSeconds: options.reconnectSeconds,
    maxPreviewFailures: options.maxPreviewFailures,
    now: options.now,
    log: options.log,
  };

  const improvisa: ImprovisaServices = {
    codes: services.codes,
    rooms: new Map(),
    reconnectSeconds: options.reconnectSeconds,
    now: options.now,
    tickMs: options.tickMs,
    timings: options.improvisaTimings,
    log: options.log,
  };

  const imports = new ImportJobs({
    run: options.importer,
    overridesPath: join(dataDir, "year-overrides.json"),
    now: options.now,
    log: options.log,
  });

  const httpServer: HttpServer = createHttpServer();
  const gameServer = new Server({
    transport: new WebSocketTransport({ server: httpServer }),
    express: (app) => registerRoutes(app as unknown as Express, services, imports, options.corsOrigin ?? "*", improvisa),
    gracefullyShutdown: false,
    greet: false,
  });
  gameServer.define(ROOM_NAME, createRoomClass(services));
  gameServer.define(IMPROVISA_ROOM, createImprovisaRoomClass(improvisa));
  await gameServer.listen(options.port, options.host);
  const port = (httpServer.address() as AddressInfo).port;

  return {
    port,
    url: `http://${options.host && options.host !== "0.0.0.0" ? options.host : "localhost"}:${port}`,
    services,
    imports,
    async close() {
      await gameServer.gracefullyShutdown(false);
      if (httpServer.listening) await new Promise<void>((r) => httpServer.close(() => r()));
    },
  };
}
