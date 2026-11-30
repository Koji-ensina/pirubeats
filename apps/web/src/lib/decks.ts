import { isMockEnabled, serverHttpUrl } from "./connection";

export interface DeckInfo {
  id: string;
  name: string;
  count?: number;
}

export const FALLBACK_DECKS: DeckInfo[] = [{ id: "basic", name: "Lista básica" }];

const MOCK_DECKS: DeckInfo[] = [
  { id: "basic", name: "Lista básica", count: 50 },
  { id: "mpb", name: "MPB e brasilidades", count: 30 },
  { id: "pop-80s", name: "Pop dos anos 80", count: 30 },
];

/** GET /decks do servidor, com a "Lista básica" como reserva. */
export async function fetchDecks(): Promise<DeckInfo[]> {
  if (isMockEnabled()) return MOCK_DECKS;
  try {
    const res = await fetch(`${serverHttpUrl()}/decks`, { signal: AbortSignal.timeout(4000) });
    if (!res.ok) return FALLBACK_DECKS;
    const data: unknown = await res.json();
    const list = Array.isArray(data) ? data : (data as { decks?: unknown }).decks;
    if (!Array.isArray(list)) return FALLBACK_DECKS;
    const decks = list
      .map((d: { id?: unknown; name?: unknown; title?: unknown; count?: unknown; size?: unknown }) => ({
        id: String(d.id ?? ""),
        name: String(d.name ?? d.title ?? d.id ?? ""),
        count: typeof d.count === "number" ? d.count : typeof d.size === "number" ? d.size : undefined,
      }))
      .filter((d) => d.id);
    return decks.length ? decks : FALLBACK_DECKS;
  } catch {
    return FALLBACK_DECKS;
  }
}
