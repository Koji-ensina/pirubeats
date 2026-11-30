import type { PublicPlayer } from "@cronobeat/shared";
import { Avatar } from "./Avatar";

interface Props {
  players: PublicPlayer[];
  meId: string | null;
  activeId?: string;
  target: number;
}

/** Faixa horizontal com todos os jogadores: cartas, fichas e de quem é a vez. */
export function PlayersBar({ players, meId, activeId, target }: Props) {
  return (
    <ul className="players-bar" aria-label="Jogadores">
      {players.map((p) => (
        <li
          key={p.id}
          className={`pb-item ${p.id === activeId ? "pb-active" : ""} ${p.connected ? "" : "pb-off"}`}
          aria-current={p.id === activeId ? "true" : undefined}
        >
          <Avatar avatar={p.avatar} name={p.nickname} size={34} />
          <span className="pb-name">
            {p.nickname}
            {p.id === meId ? " (você)" : ""}
          </span>
          <span className="pb-stats">
            <span title="Cartas" aria-label={`${p.timeline.length} de ${target} cartas`}>
              💿 {p.timeline.length}/{target}
            </span>
            <span title="Fichas" aria-label={`${p.tokens} fichas`}>
              🪙 {p.tokens}
            </span>
          </span>
          {!p.connected && <span className="pb-offline">fora</span>}
        </li>
      ))}
    </ul>
  );
}
