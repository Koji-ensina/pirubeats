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
import { DeckStore, DeckValidationError, DECK_ID_RE, validateSongs } from "./decks.js";
import { DeezerPreviewResolver, type PreviewResolver } from "./preview.js";
import { isValidCode, normalizeCode, RoomCodeRegistry } from "./roomCodes.js";
import { YearReportLog } from "./yearReports.js";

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
  tickMs?: number;
  reconnectSeconds?: number;
  maxPreviewFailures?: number;
  now?: () => number;
  log?: (...args: unknown[]) => void;
}

export interface RunningApp {
  port: number;
  url: string;
  services: Services;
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

export function registerRoutes(app: Express, services: Services, corsOrigin: string) {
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
      const songs = validateSongs(songsInput);
      const deck = await services.decks.put(id, songs, name);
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

  const httpServer: HttpServer = createHttpServer();
  const gameServer = new Server({
    transport: new WebSocketTransport({ server: httpServer }),
    express: (app) => registerRoutes(app as unknown as Express, services, options.corsOrigin ?? "*"),
    gracefullyShutdown: false,
    greet: false,
  });
  gameServer.define(ROOM_NAME, createRoomClass(services));
  await gameServer.listen(options.port, options.host);
  const port = (httpServer.address() as AddressInfo).port;

  return {
    port,
    url: `http://${options.host && options.host !== "0.0.0.0" ? options.host : "localhost"}:${port}`,
    services,
    async close() {
      await gameServer.gracefullyShutdown(false);
      if (httpServer.listening) await new Promise<void>((r) => httpServer.close(() => r()));
    },
  };
}
