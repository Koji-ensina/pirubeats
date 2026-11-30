"use client";

import { useDroppable } from "@dnd-kit/core";
import { useEffect, useRef, type ReactNode } from "react";
import { motion } from "motion/react";
import type { RevealedCard } from "@cronobeat/shared";
import { Vinyl } from "./Vinyl";
import { useReducedMotion } from "@/lib/clock";

export interface TimelineProps {
  cards: RevealedCard[];
  /** Espaços tocáveis/soltáveis. */
  interactive?: boolean;
  /** Espaço escolhido por mim (mostra a carta misteriosa ali). */
  selected?: number;
  /** Posição já escolhida pelo jogador da vez (fase de desafio). */
  pending?: number;
  pendingBadge?: ReactNode;
  /** Espaços que não podem ser escolhidos. */
  disabledSlots?: number[];
  /** Marcas extras por espaço (ex.: desafiantes na revelação). */
  slotBadges?: Record<number, ReactNode[]>;
  /** Carta recém-chegada, destacada com animação. */
  highlightSongId?: string;
  onPick?: (slot: number) => void;
  label: string;
}

function slotLabel(cards: RevealedCard[], slot: number): string {
  const prev = cards[slot - 1];
  const next = cards[slot];
  if (!prev && !next) return "Colocar aqui";
  if (!prev && next) return `Colocar antes de ${next.year}`;
  if (prev && !next) return `Colocar depois de ${prev.year}`;
  return `Colocar entre ${prev?.year} e ${next?.year}`;
}

function SlotInner({ selected, pending, pendingBadge, badges, interactive }: { selected: boolean; pending: boolean; pendingBadge?: ReactNode; badges?: ReactNode[]; interactive: boolean }) {
  return (
    <>
      {selected && (
        <motion.span initial={{ scale: 0.4, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="slot-disk">
          <Vinyl seed="x" mystery size={64} />
          <span className="slot-tag">Sua carta</span>
        </motion.span>
      )}
      {pending && !selected && (
        <span className="slot-disk">
          <Vinyl seed="x" mystery size={64} spin />
          <span className="slot-tag">{pendingBadge ?? "Aposta"}</span>
        </span>
      )}
      {!selected && !pending && interactive && <span className="slot-plus">+</span>}
      {badges && badges.length > 0 && <span className="slot-badges">{badges}</span>}
    </>
  );
}

function DroppableSlot({ slot, cards, ...rest }: { slot: number; cards: RevealedCard[]; selected: boolean; pending: boolean; pendingBadge?: ReactNode; badges?: ReactNode[]; disabled: boolean; onPick?: (s: number) => void }) {
  const { setNodeRef, isOver } = useDroppable({ id: `slot-${slot}`, data: { slot }, disabled: rest.disabled });
  const reduced = useReducedMotion();
  void reduced;
  return (
    <button
      ref={setNodeRef}
      type="button"
      className={`slot ${rest.selected ? "slot-selected" : ""} ${isOver ? "slot-over" : ""} ${rest.pending ? "slot-pending" : ""}`}
      disabled={rest.disabled}
      aria-pressed={rest.selected}
      aria-label={slotLabel(cards, slot)}
      onClick={() => rest.onPick?.(slot)}
      data-slot={slot}
    >
      <SlotInner selected={rest.selected} pending={rest.pending} pendingBadge={rest.pendingBadge} badges={rest.badges} interactive />
    </button>
  );
}

export function TimelineCardView({ card, highlight }: { card: RevealedCard; highlight?: boolean }) {
  const reduced = useReducedMotion();
  return (
    <motion.li
      className={`tcard ${highlight ? "tcard-new" : ""}`}
      initial={highlight && !reduced ? { scale: 0.3, y: -60, opacity: 0, rotate: -25 } : false}
      animate={{ scale: 1, y: 0, opacity: 1, rotate: 0 }}
      transition={{ type: "spring", stiffness: 180, damping: 15, delay: highlight ? 0.25 : 0 }}
    >
      <Vinyl seed={card.songId} size={76} />
      <span className="tyear">{card.year}</span>
      <span className="ttitle">{card.title}</span>
      <span className="tartist">{card.artist}</span>
    </motion.li>
  );
}

/** Linha do tempo horizontal rolável. Com `interactive`, os espaços entre as cartas recebem a carta arrastada ou um toque. */
export function Timeline(props: TimelineProps) {
  const { cards, interactive = false, selected, pending, pendingBadge, disabledSlots = [], slotBadges = {}, highlightSongId, onPick, label } = props;
  const scroller = useRef<HTMLDivElement>(null);
  const focusSlot = selected ?? pending;

  useEffect(() => {
    if (focusSlot === undefined) return;
    const el = scroller.current?.querySelector<HTMLElement>(`[data-slot="${focusSlot}"]`);
    el?.scrollIntoView({ inline: "center", block: "nearest", behavior: "smooth" });
  }, [focusSlot]);

  useEffect(() => {
    if (!highlightSongId) return;
    scroller.current?.querySelector<HTMLElement>(".tcard-new")?.scrollIntoView({ inline: "center", block: "nearest", behavior: "smooth" });
  }, [highlightSongId]);

  const items: ReactNode[] = [];
  for (let i = 0; i <= cards.length; i++) {
    const badges = slotBadges[i];
    const isPending = pending === i;
    const show = interactive || isPending || (badges && badges.length > 0);
    if (show) {
      if (interactive) {
        items.push(
          <li key={`s${i}`} className="slot-li">
            <DroppableSlot slot={i} cards={cards} selected={selected === i} pending={isPending} pendingBadge={pendingBadge} badges={badges} disabled={disabledSlots.includes(i)} onPick={onPick} />
          </li>,
        );
      } else {
        items.push(
          <li key={`s${i}`} className="slot-li">
            <span className={`slot slot-static ${isPending ? "slot-pending" : ""}`}>
              <SlotInner selected={false} pending={isPending} pendingBadge={pendingBadge} badges={badges} interactive={false} />
            </span>
          </li>,
        );
      }
    } else {
      items.push(<li key={`s${i}`} className="slot-gap" aria-hidden="true" />);
    }
    const c = cards[i];
    if (c) items.push(<TimelineCardView key={`c${c.songId}`} card={c} highlight={highlightSongId === c.songId} />);
  }

  return (
    <div className="timeline" role="group" aria-label={label}>
      <div className="timeline-axis" aria-hidden="true">
        <span>mais antiga</span>
        <span>mais recente</span>
      </div>
      <div className="timeline-scroll" ref={scroller} tabIndex={0} aria-label={`${label} (role para os lados)`}>
        <ul className="timeline-row">{items}</ul>
      </div>
    </div>
  );
}
