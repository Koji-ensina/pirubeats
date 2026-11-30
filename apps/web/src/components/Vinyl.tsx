import type { CSSProperties, ReactNode } from "react";
import { hueOf } from "@/lib/identity";

interface VinylProps {
  /** Texto usado para escolher a cor do rótulo. */
  seed: string;
  size?: number;
  mystery?: boolean;
  spin?: boolean;
  children?: ReactNode;
  className?: string;
}

/** A carta do Cronobeat: um disco de vinil com rótulo colorido. */
export function Vinyl({ seed, size = 88, mystery = false, spin = false, children, className = "" }: VinylProps) {
  const style = { "--s": `${size}px`, "--hue": mystery ? 275 : hueOf(seed) } as CSSProperties;
  return (
    <div className={`vinyl ${mystery ? "vinyl-mystery" : ""} ${spin ? "vinyl-spin" : ""} ${className}`} style={style} aria-hidden="true">
      <div className="vinyl-label">{mystery ? <span className="vinyl-q">?</span> : children}</div>
    </div>
  );
}
