import { useState } from "react";
import { cn } from "@/lib/cn";
import { initials } from "@/lib/papu/format";
import { useAvatars } from "@/lib/papu/plus3";
import type { Tone } from "@/lib/papu/types";

const toneClass: Record<Tone, string> = {
  amber: "bg-amber text-ink",
  clay: "bg-clay text-bone",
  moss: "bg-moss text-bone",
  bone: "bg-bone text-ink",
};

const sizeClass = {
  sm: "size-8 text-xs",
  md: "size-12 text-sm",
  lg: "size-16 text-lg",
  xl: "size-28 text-3xl",
};

const emojiSize = {
  sm: "text-base",
  md: "text-2xl",
  lg: "text-3xl",
  xl: "text-6xl",
};

/**
 * Avatar con foto de perfil (reto 3). Con `nick` busca la foto, el emoji y el
 * color que esa persona eligió; si no hay, quedan las iniciales de siempre.
 */
export function Avatar({
  name,
  tone,
  size = "md",
  online,
  className,
  nick,
}: {
  name: string;
  tone: Tone;
  size?: keyof typeof sizeClass;
  online?: boolean;
  className?: string;
  nick?: string;
}) {
  const info = useAvatars((s) => (nick ? s.byNick[nick.toLowerCase()] : undefined));
  const [broken, setBroken] = useState<string | null>(null);
  const photo = info?.url && broken !== info.url ? info.url : undefined;
  return (
    <span className={cn("relative inline-flex shrink-0", className)}>
      {photo ? (
        <img src={photo} alt="" loading="lazy" onError={() => setBroken(photo)} className={cn("rounded-full object-cover", sizeClass[size])} />
      ) : info?.emoji || info?.color ? (
        <span
          className={cn(
            "inline-flex items-center justify-center rounded-full font-semibold tracking-wide",
            !info.color && toneClass[tone],
            sizeClass[size],
            info.emoji && emojiSize[size],
          )}
          style={info.color ? { background: info.color, color: "#fff" } : undefined}
          aria-hidden="true"
        >
          {info.emoji || initials(name)}
        </span>
      ) : (
        <span
          className={cn("inline-flex items-center justify-center rounded-full font-semibold tracking-wide", toneClass[tone], sizeClass[size])}
          aria-hidden="true"
        >
          {initials(name)}
        </span>
      )}
      {online ? <span className="absolute right-0 bottom-0 size-3 rounded-full bg-amber ring-2 ring-ink" /> : null}
    </span>
  );
}
