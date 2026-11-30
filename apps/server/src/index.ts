import { DEFAULT_SERVER_PORT } from "@cronobeat/shared";
import { startApp } from "./app.js";

const port = process.env.PORT ? Number(process.env.PORT) : DEFAULT_SERVER_PORT;

const app = await startApp({
  port,
  host: process.env.HOST,
  dataDir: process.env.DATA_DIR,
  corsOrigin: process.env.CORS_ORIGIN ?? "*",
  log: (...args) => console.log(...args),
});

console.log(`[cronobeat] servidor em ${app.url} (catálogo: ${app.services.decks.catalogFile})`);

const stop = async () => {
  await app.close();
  process.exit(0);
};
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
