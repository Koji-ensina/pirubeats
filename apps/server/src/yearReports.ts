import { appendFile, mkdir } from "node:fs/promises";
import { dirname } from "node:path";

export interface YearReport {
  at: string;
  room: string;
  playerId: string;
  nickname?: string;
  songId: string;
  artist?: string;
  title?: string;
  year?: number;
  note?: string;
}

/** Acrescenta denúncias de ano em JSON Lines (uma por linha). */
export class YearReportLog {
  private queue: Promise<void> = Promise.resolve();
  constructor(public readonly file: string) {}

  append(report: YearReport): Promise<void> {
    this.queue = this.queue
      .then(async () => {
        await mkdir(dirname(this.file), { recursive: true });
        await appendFile(this.file, JSON.stringify(report) + "\n", "utf8");
      })
      .catch((err) => console.error("[year-reports] falha ao gravar:", err));
    return this.queue;
  }
}
