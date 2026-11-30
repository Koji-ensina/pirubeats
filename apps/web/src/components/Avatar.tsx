import type { CSSProperties } from "react";
import { hueOf } from "@/lib/identity";

export function Avatar({ avatar, name, size = 36 }: { avatar: string; name: string; size?: number }) {
  const style = { "--s": `${size}px`, "--hue": hueOf(name) } as CSSProperties;
  return (
    <span className="avatar" style={style} aria-hidden="true">
      {avatar}
    </span>
  );
}
