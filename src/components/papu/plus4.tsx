/**
 * Pantallas de las funciones nuevas de PapuWhats (reto 4).
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  BarChart3,
  Bell,
  Brush,
  CalendarDays,
  Check,
  Clock,
  Coffee,
  Coins,
  Copy,
  Crop,
  Dice5,
  Download,
  Eraser,
  Eye,
  EyeOff,
  FileDown,
  FileText,
  FolderPlus,
  Gamepad2,
  Gauge,
  HandCoins,
  Images,
  KeyRound,
  Link2,
  Loader2,
  Lock,
  MapPin,
  MessageCircle,
  Moon,
  QrCode,
  RotateCw,
  Search,
  Settings2,
  Share2,
  ShieldCheck,
  Sparkles,
  Trash2,
  Type,
  Undo2,
  UserPlus,
  UserRound,
  Users,
  Video,
  X,
} from "lucide-react";
import { cn } from "@/lib/cn";
import { PapuApi } from "@/lib/papu/api";
import { MSG_TONES, previewTone } from "@/lib/papu/audio";
import { clock, previewText } from "@/lib/papu/format";
import { formatPPC, pollTally, type FoldedChat } from "@/lib/papu/extras";
import { groupChatId, groupIdOf, isGroupChatId, resolveMediaUrl } from "@/lib/papu/plus2";
import { e2Medio, e2Preparar, esMedioCifrado } from "@/lib/papu/e2ee";
import { BajarMedio, ImgMedio, VideoMedio } from "@/components/papu/e2ee";
import { loadQrLib } from "@/lib/papu/plus3";
import {
  DEFAULT_NOTIFY,
  DEFAULT_PRIVACY,
  FX,
  FX_LABEL,
  MAX_FOLDERS,
  PIN_RE,
  Plus4,
  RPS,
  SLOW_OPTIONS,
  addMeLink,
  addNickFromUrl,
  exportChatText,
  firstUrl,
  flipCoin,
  groupSummary,
  hhmm,
  mapEmbed,
  mapsLink,
  onceRef,
  parseHhmm,
  pinHash,
  reminderPresets,
  rollDice,
  rpsState,
  slowLabel,
  togglePinned,
  tttState,
  useApp4,
  type ApiLinkPreview,
  type ApiNotify,
  type ApiPrivacy,
  type FxId,
  type P4,
  type sanitizeGroupSettings,
} from "@/lib/papu/plus4";
import { usePapu } from "@/lib/papu/store";
import type { Chat, Message } from "@/lib/papu/types";
import { Avatar } from "@/components/papu/avatar";
import { Sheet } from "@/components/papu/plus2";

export type GroupSettings = ReturnType<typeof sanitizeGroupSettings>;
const NO_CHATS: Chat[] = [];

const btn = "inline-flex h-11 items-center justify-center gap-2 rounded-full px-5 text-sm font-semibold transition active:scale-[0.96] disabled:opacity-50";
const btnMain = cn(btn, "bg-amber text-ink");
const btnSoft = cn(btn, "border border-line bg-ink text-bone hover:border-amber");
const input = "h-12 w-full rounded-xl border border-line bg-ink px-4 text-base text-bone outline-none placeholder:text-mute focus:border-amber";
const chipCls = (on: boolean) => cn("h-9 rounded-full px-3 text-sm font-semibold transition active:scale-[0.96]", on ? "bg-amber text-ink" : "border border-line bg-ink text-bone-dim");
const sw = (on: boolean) => cn("flex h-7 w-12 shrink-0 items-center rounded-full p-1 transition-colors", on ? "bg-amber" : "bg-line");
const knob = (on: boolean) => cn("size-5 rounded-full bg-bone transition-transform duration-150", on && "translate-x-5");

function useBusy() {
  const [busy, setBusy] = useState(false);
  const run = async (fn: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    try {
      await fn();
    } finally {
      setBusy(false);
    }
  };
  return [busy, run] as const;
}

function Switch({ on, onChange, label, disabled }: { on: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} disabled={disabled} className={sw(on)} onClick={() => onChange(!on)}>
      <span className={knob(on)} />
    </button>
  );
}

/** Quién mandó un mensaje, como nick (yo = mi nick, en un DM "them" = el contacto). */
export function whoOf(m: Message, myNick: string | null, chatId: string) {
  if (m.author === "me") return myNick || "__me__";
  return m.senderName || (isGroupChatId(chatId) ? "?" : chatId);
}

/** Jugadas y marcas (votos con p4) agrupadas por el mensaje al que apuntan. */
export function controlMarks(messages: Message[], myNick: string | null, chatId: string) {
  const out = new Map<string, { who: string; option: number; t: string; at: number }[]>();
  const sorted = messages.slice().sort((a, b) => a.createdAt - b.createdAt);
  for (const m of sorted) {
    if (m.kind !== "vote" || !m.targetId || !m.p4) continue;
    const arr = out.get(m.targetId) ?? [];
    arr.push({ who: whoOf(m, myNick, chatId), option: typeof m.option === "number" ? m.option : -1, t: m.p4.t, at: m.createdAt });
    out.set(m.targetId, arr);
  }
  return out;
}

// ═══════════════ Efectos al enviar ═══════════════

const FX_EMOJI: Record<FxId, string[]> = {
  confetti: ["🎉", "🎊", "✨", "🥳"],
  hearts: ["❤️", "💖", "💕", "😍"],
  fire: ["🔥", "💥", "🔥", "⚡"],
  stars: ["⭐", "🌟", "✨", "💫"],
};

export function playFx(fx: FxId) {
  if (typeof document === "undefined") return;
  if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
  const layer = document.createElement("div");
  layer.setAttribute("aria-hidden", "true");
  layer.style.cssText = "position:fixed;inset:0;pointer-events:none;z-index:80;overflow:hidden";
  document.body.appendChild(layer);
  const set = FX_EMOJI[fx];
  const n = 34;
  for (let i = 0; i < n; i++) {
    const s = document.createElement("span");
    s.textContent = set[i % set.length];
    const left = Math.random() * 100;
    const size = 18 + Math.random() * 22;
    s.style.cssText = `position:absolute;left:${left}%;${fx === "fire" ? "bottom:-40px" : "top:-40px"};font-size:${size}px;will-change:transform,opacity`;
    layer.appendChild(s);
    const dy = (fx === "fire" ? -1 : 1) * (window.innerHeight + 80);
    const dx = (Math.random() - 0.5) * 160;
    s.animate(
      [
        { transform: "translate(0,0) rotate(0deg)", opacity: 1 },
        { transform: `translate(${dx}px, ${dy}px) rotate(${(Math.random() - 0.5) * 540}deg)`, opacity: 0.2 },
      ],
      { duration: 1800 + Math.random() * 1200, delay: Math.random() * 500, easing: "cubic-bezier(.2,.6,.4,1)", fill: "forwards" },
    );
  }
  window.setTimeout(() => layer.remove(), 3800);
}

const playedFx = new Set<string>();
/** Reproduce el efecto de los mensajes que acaban de llegar (una sola vez cada uno). */
export function useIncomingFx(messages: Message[]) {
  useEffect(() => {
    const now = Date.now();
    for (const m of messages.slice(-5)) {
      if (!m.fx || playedFx.has(m.id)) continue;
      playedFx.add(m.id);
      if (now - m.createdAt < 15_000) playFx(m.fx);
    }
  }, [messages]);
}

export function FxPicker({ value, onPick }: { value: FxId | null; onPick: (fx: FxId | null) => void }) {
  return (
    <div className="mx-auto mb-2 flex max-w-3xl flex-wrap items-center gap-2">
      <Sparkles className="size-4 text-amber" aria-hidden="true" />
      {FX.map((fx) => (
        <button key={fx} type="button" className={chipCls(value === fx)} onClick={() => onPick(value === fx ? null : fx)}>
          {FX_LABEL[fx]}
        </button>
      ))}
      {value ? (
        <button type="button" className="text-xs text-mute underline" onClick={() => onPick(null)}>
          Sin efecto
        </button>
      ) : null}
    </div>
  );
}

// ═══════════════ Ver una vez ═══════════════

const onceOpened = new Set<string>();

export function OnceBubble({ message, chatId, mine, openedBy }: { message: Message; chatId: string; mine: boolean; openedBy?: string[] }) {
  const [url, setUrl] = useState<string | null>(null);
  const [err, setErr] = useState("");
  const [busy, run] = useBusy();
  const ref = onceRef(chatId, message.id);
  const done = onceOpened.has(ref);
  const label = message.kind === "video" ? "Video" : "Foto";
  if (mine) {
    return (
      <span className="mb-1 flex items-center gap-2 rounded-xl bg-ink/40 px-3 py-2 text-sm">
        <Eye className="size-4 text-amber" aria-hidden="true" />
        {label} de ver una vez · {openedBy && openedBy.length ? (isGroupChatId(chatId) ? `abierta por ${openedBy.length}` : "abierta") : "sin abrir"}
      </span>
    );
  }
  return (
    <>
      <button
        type="button"
        disabled={busy || done}
        className="mb-1 flex w-full items-center gap-2 rounded-xl bg-ink/40 px-3 py-2 text-left text-sm disabled:opacity-60"
        onClick={(e) => {
          e.stopPropagation();
          void run(async () => {
            const r = await Plus4.openOnce(ref);
            if (!r.ok) {
              if (r.status === 410) onceOpened.add(ref);
              return setErr(r.status === 410 ? "Ya la abriste." : r.error);
            }
            onceOpened.add(ref);
            // Cifrada: se baja por la dirección que da el servidor y se abre con la llave del mensaje.
            try {
              setUrl(esMedioCifrado(message.mediaUrl) ? await e2Medio(message.mediaUrl, r.data.url) : (resolveMediaUrl(r.data.url) ?? r.data.url));
            } catch {
              setErr("No pude abrirla.");
            }
          });
        }}
      >
        {busy ? <Loader2 className="size-4 animate-spin text-amber" /> : done ? <EyeOff className="size-4 text-mute" /> : <Eye className="size-4 text-amber" />}
        {done ? "Abierta" : `Toca para ver la ${label.toLowerCase()} (una vez)`}
      </button>
      {err ? <span className="block text-xs text-clay-bright">{err}</span> : null}
      {url ? (
        <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-ink/95 p-4" onClick={(e) => e.stopPropagation()}>
          <p className="mb-3 text-sm text-bone-dim">Se cierra y no se puede volver a abrir.</p>
          {message.kind === "video" ? (
            <video src={url} autoPlay playsInline controls controlsList="nodownload" className="max-h-[75vh] max-w-full rounded-2xl" onContextMenu={(e) => e.preventDefault()} />
          ) : (
            <img src={url} alt="Foto de ver una vez" className="max-h-[75vh] max-w-full rounded-2xl object-contain" draggable={false} onContextMenu={(e) => e.preventDefault()} />
          )}
          <button type="button" className={cn(btnMain, "mt-4")} onClick={() => setUrl(null)}>
            Cerrar
          </button>
        </div>
      ) : null}
    </>
  );
}

// ═══════════════ Contenido nuevo dentro de la burbuja ═══════════════

export function P4Content({
  message,
  chat,
  myNick,
  marks,
  onZoom,
  onMove,
  onPaid,
}: {
  message: Message;
  chat: Chat;
  myNick: string | null;
  marks: { who: string; option: number; t: string; at: number }[];
  onZoom: (src: string) => void;
  onMove: (targetId: string, option: number, t: "mv" | "paid") => void;
  onPaid: (amount: number, note: string) => Promise<string>;
}) {
  const p = message.p4 as P4 | undefined;
  const openChat = usePapu((s) => s.openChat);
  if (!p) return null;
  const me = myNick || "__me__";
  const author = whoOf(message, myNick, chat.id);
  switch (p.t) {
    case "album": {
      const urls = p.urls.map((u) => resolveMediaUrl(u) ?? u);
      return (
        <div className={cn("mb-1 grid gap-1", urls.length === 2 ? "grid-cols-2" : "grid-cols-2")}>
          {urls.slice(0, 4).map((u, i) => (
            <button
              key={u + i}
              type="button"
              className="relative aspect-square overflow-hidden rounded-lg"
              onClick={(e) => {
                e.stopPropagation();
                onZoom(u);
              }}
            >
              <img src={u} alt={"Foto " + (i + 1)} loading="lazy" className="size-full object-cover" />
              {i === 3 && urls.length > 4 ? <span className="absolute inset-0 flex items-center justify-center bg-ink/60 text-2xl font-bold">+{urls.length - 4}</span> : null}
            </button>
          ))}
          {urls.length > 4 ? (
            <details className="col-span-2 text-xs text-bone-dim" onClick={(e) => e.stopPropagation()}>
              <summary className="cursor-pointer">Ver las {urls.length}</summary>
              <div className="mt-1 grid grid-cols-3 gap-1">
                {urls.slice(4).map((u, i) => (
                  <img key={u + i} src={u} alt={"Foto " + (i + 5)} loading="lazy" className="aspect-square w-full cursor-pointer rounded object-cover" onClick={() => onZoom(u)} />
                ))}
              </div>
            </details>
          ) : null}
        </div>
      );
    }
    case "loc":
      return (
        <div className="mb-1 overflow-hidden rounded-xl bg-ink/40" onClick={(e) => e.stopPropagation()}>
          <iframe title="Mapa" src={mapEmbed(p.lat, p.lng)} className="h-40 w-64 max-w-full border-0" loading="lazy" referrerPolicy="no-referrer" />
          <a href={mapsLink(p.lat, p.lng)} target="_blank" rel="noopener noreferrer" className="flex items-center gap-2 px-3 py-2 text-sm text-amber">
            <MapPin className="size-4" aria-hidden="true" />
            {p.label || "Ubicación"} · Abrir mapa
          </a>
        </div>
      );
    case "contact":
      return (
        <div className="mb-1 flex items-center gap-3 rounded-xl bg-ink/40 p-2" onClick={(e) => e.stopPropagation()}>
          <Avatar name={p.nick} tone="amber" size="sm" nick={p.nick} />
          <span className="min-w-0 flex-1">
            <span className="block truncate font-semibold">{p.nick}</span>
            <span className="block text-xs text-mute">Contacto de PapuWhats</span>
          </span>
          {p.nick !== myNick ? (
            <button
              type="button"
              className="rounded-full bg-amber px-3 py-1.5 text-xs font-semibold text-ink"
              onClick={() => {
                void PapuApi.sendFriendRequest(p.nick);
                openChat(p.nick);
              }}
            >
              Escribir
            </button>
          ) : null}
        </div>
      );
    case "ttt": {
      const moves = marks.filter((m) => m.t === "mv").map((m) => ({ who: m.who, cell: m.option }));
      const st = tttState(author, p.vs, moves);
      const mySymbol = st.x === me ? "X" : st.o === me ? "O" : st.o === null && me !== st.x ? "O" : null;
      const myTurn = !st.winner && mySymbol === st.turn;
      const name = (n: string | null) => (n === me ? "Tú" : n || "alguien");
      return (
        <div className="mb-1" onClick={(e) => e.stopPropagation()}>
          <div className="grid w-44 grid-cols-3 gap-1">
            {st.board.map((cell, i) => (
              <button
                key={i}
                type="button"
                disabled={!myTurn || !!cell}
                aria-label={"Casilla " + (i + 1)}
                className={cn(
                  "flex aspect-square items-center justify-center rounded-lg bg-ink/50 text-2xl font-bold",
                  st.line?.includes(i) && "bg-amber/40",
                  myTurn && !cell && "hover:bg-ink",
                  cell === "X" ? "text-amber" : "text-bone",
                )}
                onClick={() => onMove(message.id, i, "mv")}
              >
                {cell ?? ""}
              </button>
            ))}
          </div>
          <p className="mt-1 text-xs text-bone-dim">
            {st.winner === "draw"
              ? "Empate 🤝"
              : st.winner
                ? "Ganó " + name(st.winner === "X" ? st.x : st.o) + " 🏆"
                : myTurn
                  ? "Tu turno (" + mySymbol + ")"
                  : "Turno de " + (st.turn === "X" ? name(st.x) : st.o ? name(st.o) : "quien acepte el reto")}
          </p>
        </div>
      );
    }
    case "rps": {
      const picks = marks.filter((m) => m.t === "mv").map((m) => ({ who: m.who, pick: m.option }));
      const st = rpsState(author, p.vs, picks);
      const mine = st.picked.get(me);
      const canPick = mine === undefined && (me === author || !st.rival || st.rival === me) && (!p.vs || me === p.vs || me === author);
      const name = (n: string | null) => (n === me ? "Tú" : n || "alguien");
      return (
        <div className="mb-1" onClick={(e) => e.stopPropagation()}>
          {canPick ? (
            <div className="flex gap-2">
              {RPS.map((r, i) => (
                <button key={r} type="button" className="rounded-full bg-ink/60 px-3 py-2 text-sm hover:bg-ink" onClick={() => onMove(message.id, i, "mv")}>
                  {r}
                </button>
              ))}
            </div>
          ) : null}
          <p className="mt-1 text-xs text-bone-dim">
            {st.result === "pending"
              ? mine !== undefined
                ? "Elegiste " + RPS[mine] + ". Esperando al otro…"
                : st.picked.size
                  ? name([...st.picked.keys()][0]) + " ya eligió. ¡Te toca!"
                  : "Nadie ha elegido todavía"
              : `${name(st.challenger)}: ${RPS[st.a!]} · ${name(st.rival)}: ${RPS[st.b!]} → ${
                  st.result === "draw" ? "Empate 🤝" : "Ganó " + name(st.result === "challenger" ? st.challenger : st.rival) + " 🏆"
                }`}
          </p>
        </div>
      );
    }
    case "dice":
      return <span className="mb-1 block text-5xl" aria-label={"Dado: " + p.v}>{["⚀", "⚁", "⚂", "⚃", "⚄", "⚅"][p.v - 1]}</span>;
    case "coin":
      return <span className="mb-1 block text-4xl">{p.v ? "🪙 Cara" : "🪙 Sello"}</span>;
    case "ppcreq":
      return <PpcRequestCard message={message} req={p} chat={chat} myNick={myNick} paid={marks.some((m) => m.t === "paid" && m.who !== author)} onPaid={onPaid} onMark={() => onMove(message.id, 1, "paid")} />;
    case "st":
      return (
        <span className="mb-2 flex items-center gap-2 rounded-lg border-l-2 border-amber bg-ink/40 px-2 py-1 text-xs text-bone-dim">
          {p.thumb ? <img src={resolveMediaUrl(p.thumb) ?? p.thumb} alt="" className="size-8 rounded object-cover" /> : null}
          <span className="min-w-0">
            <span className="block font-semibold text-amber">{message.author === "me" ? "Respondiste a su estado" : "Respondió a tu estado"}</span>
            {p.text ? <span className="line-clamp-1">{p.text}</span> : null}
          </span>
        </span>
      );
    case "pq":
      return (
        <span className="mb-2 block rounded-lg border-l-2 border-moss bg-ink/40 px-2 py-1 text-xs text-bone-dim">
          <span className="block font-semibold text-amber">Respuesta privada · {p.g}</span>
          <span className="line-clamp-2">{p.q}</span>
        </span>
      );
    default:
      return null;
  }
}

/** Video nota circular (video con p4 round). */
export function RoundVideo({ src }: { src: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);
  return (
    <button
      type="button"
      className="relative mb-1 block size-48 overflow-hidden rounded-full bg-black"
      onClick={(e) => {
        e.stopPropagation();
        const v = ref.current;
        if (!v) return;
        if (v.paused) {
          void v.play();
          setPlaying(true);
        } else {
          v.pause();
          setPlaying(false);
        }
      }}
      aria-label={playing ? "Pausar video nota" : "Ver video nota"}
    >
      <video ref={ref} src={src} playsInline preload="metadata" className="size-full object-cover" onEnded={() => setPlaying(false)} />
      {!playing ? <span className="absolute inset-0 flex items-center justify-center bg-ink/30 text-3xl">▶️</span> : null}
    </button>
  );
}

function PpcRequestCard({
  message,
  req,
  chat,
  myNick,
  paid,
  onPaid,
  onMark,
}: {
  message: Message;
  req: { amount: number; note?: string };
  chat: Chat;
  myNick: string | null;
  paid: boolean;
  onPaid: (amount: number, note: string) => Promise<string>;
  onMark: () => void;
}) {
  const [confirm, setConfirm] = useState(false);
  const [err, setErr] = useState("");
  const [busy, run] = useBusy();
  const mine = message.author === "me";
  return (
    <div className="mb-1 rounded-xl bg-ink/40 p-3" onClick={(e) => e.stopPropagation()}>
      <p className="flex items-center gap-2 text-xs text-bone-dim">
        <HandCoins className="size-4 text-amber" aria-hidden="true" />
        {mine ? "Pediste" : (message.senderName || chat.title) + " te pide"}
      </p>
      <p className="mt-1 font-display text-2xl">{formatPPC(req.amount)}</p>
      {req.note ? <p className="text-sm text-bone-dim">{req.note}</p> : null}
      {paid ? (
        <p className="mt-2 flex items-center gap-1 text-sm text-amber">
          <Check className="size-4" /> Pagado
        </p>
      ) : mine ? (
        <p className="mt-2 text-xs text-mute">Esperando el pago</p>
      ) : confirm ? (
        <div className="mt-2 flex flex-wrap gap-2">
          <button
            type="button"
            className={cn(btnMain, "h-9 px-4")}
            disabled={busy}
            onClick={() =>
              run(async () => {
                const e = await onPaid(req.amount, req.note ? "Pago: " + req.note : "Pago de lo que pediste");
                if (e) return setErr(e);
                onMark();
                setConfirm(false);
              })
            }
          >
            {busy ? <Loader2 className="size-4 animate-spin" /> : null}
            Sí, pagar {formatPPC(req.amount)}
          </button>
          <button type="button" className={cn(btnSoft, "h-9 px-4")} onClick={() => setConfirm(false)}>
            Cancelar
          </button>
        </div>
      ) : (
        <button type="button" className={cn(btnMain, "mt-2 h-9 px-4")} onClick={() => setConfirm(true)} disabled={!myNick}>
          Pagar
        </button>
      )}
      {err ? <p className="mt-2 text-xs text-clay-bright">{err}</p> : null}
    </div>
  );
}

// ═══════════════ Evento con Voy / No voy ═══════════════

export const EVENT_OPTIONS = ["✅ Voy", "❌ No voy", "🤔 Tal vez"];

export function EventCard({ poll, folded, onVote }: { poll: Message; folded: FoldedChat; onVote: (option: number) => void }) {
  const p = poll.p4 as Extract<P4, { t: "event" }>;
  const tally = pollTally(folded, poll);
  const votes = folded.votes.get(poll.id);
  const going: string[] = [];
  votes?.forEach((picks, who) => {
    if (picks[0] === 0) going.push(who === "__me__" ? "Tú" : who === "__them__" ? "Contacto" : who);
  });
  const d = new Date(p.at);
  const past = p.at < Date.now();
  return (
    <div className="mb-1 min-w-56" onClick={(e) => e.stopPropagation()}>
      <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-amber">
        <CalendarDays className="size-4" aria-hidden="true" /> Evento
      </p>
      <p className="mt-1 font-semibold">{poll.body}</p>
      <p className="text-sm text-bone-dim">
        {d.toLocaleDateString("es-CO", { weekday: "long", day: "numeric", month: "long" })} · {d.toLocaleTimeString("es-CO", { hour: "numeric", minute: "2-digit" })}
        {past ? " · ya pasó" : ""}
      </p>
      {p.place ? (
        <p className="flex items-center gap-1 text-sm text-bone-dim">
          <MapPin className="size-3.5" /> {p.place}
        </p>
      ) : null}
      <div className="mt-2 flex flex-wrap gap-1.5">
        {EVENT_OPTIONS.map((o, i) => (
          <button key={o} type="button" disabled={past} className={chipCls(tally.minePicks.includes(i))} onClick={() => onVote(tally.minePicks.includes(i) ? -1 : i)}>
            {o} {tally.counts[i] ? "· " + tally.counts[i] : ""}
          </button>
        ))}
      </div>
      {going.length ? <p className="mt-2 text-xs text-bone-dim">Van: {going.slice(0, 12).join(", ")}{going.length > 12 ? "…" : ""}</p> : null}
    </div>
  );
}

export function EventComposer({ onCreate, onClose }: { onCreate: (title: string, at: number, place: string) => void; onClose: () => void }) {
  const [title, setTitle] = useState("");
  const [when, setWhen] = useState(() => {
    const d = new Date(Date.now() + 86400_000);
    d.setMinutes(0, 0, 0);
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:00`;
  });
  const [place, setPlace] = useState("");
  const [err, setErr] = useState("");
  return (
    <Sheet title="Nuevo evento" onClose={onClose} icon={<CalendarDays className="size-5 text-amber" />}>
      <form
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          const at = new Date(when).getTime();
          if (!title.trim()) return setErr("Ponle un nombre al evento.");
          if (!Number.isFinite(at) || at < Date.now() - 60_000) return setErr("Elige una fecha que no haya pasado.");
          onCreate(title.trim().slice(0, 100), at, place.trim().slice(0, 80));
          onClose();
        }}
      >
        <input className={input} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="¿Qué van a hacer?" maxLength={100} aria-label="Nombre del evento" />
        <input className={input} type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} aria-label="Fecha y hora" />
        <input className={input} value={place} onChange={(e) => setPlace(e.target.value)} placeholder="Lugar (opcional)" maxLength={80} aria-label="Lugar" />
        <p className="text-xs text-mute">Todos podrán responder Voy, No voy o Tal vez.</p>
        {err ? <p className="text-sm text-clay-bright">{err}</p> : null}
        <button type="submit" className={btnMain}>
          Crear evento
        </button>
      </form>
    </Sheet>
  );
}

// ═══════════════ Quiz ═══════════════

export function QuizCard({ poll, folded, onVote }: { poll: Message; folded: FoldedChat; onVote: (option: number) => void }) {
  const p = poll.p4 as Extract<P4, { t: "quiz" }>;
  const tally = pollTally(folded, poll);
  const answered = tally.minePicks.length > 0;
  const options = poll.options ?? [];
  let right = 0;
  folded.votes.get(poll.id)?.forEach((picks) => {
    if (picks[0] === p.correct) right += 1;
  });
  return (
    <div className="mb-1 min-w-56" onClick={(e) => e.stopPropagation()}>
      <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-amber">
        <BarChart3 className="size-4" aria-hidden="true" /> Quiz
      </p>
      <p className="mt-1 font-semibold">{poll.body}</p>
      <div className="mt-2 flex flex-col gap-1.5">
        {options.map((o, i) => {
          const isRight = i === p.correct;
          const picked = tally.minePicks.includes(i);
          return (
            <button
              key={i}
              type="button"
              disabled={answered}
              onClick={() => onVote(i)}
              className={cn(
                "flex items-center justify-between rounded-xl border px-3 py-2 text-left text-sm",
                !answered && "border-line bg-ink/40 hover:border-amber",
                answered && isRight && "border-moss bg-moss/40",
                answered && picked && !isRight && "border-clay bg-clay/30",
                answered && !picked && !isRight && "border-line bg-ink/20 opacity-70",
              )}
            >
              <span>{o}</span>
              <span className="text-xs tabular-nums">{answered ? (isRight ? "✅ " : picked ? "❌ " : "") + (tally.counts[i] || 0) : ""}</span>
            </button>
          );
        })}
      </div>
      <p className="mt-2 text-xs text-bone-dim">{answered ? `${right} de ${tally.voters} acertaron` : "Elige una. No se puede cambiar."}</p>
    </div>
  );
}

export function QuizComposer({ onCreate, onClose }: { onCreate: (question: string, options: string[], correct: number) => void; onClose: () => void }) {
  const [q, setQ] = useState("");
  const [opts, setOpts] = useState(["", "", ""]);
  const [correct, setCorrect] = useState(0);
  const [err, setErr] = useState("");
  return (
    <Sheet title="Nuevo quiz" onClose={onClose} icon={<BarChart3 className="size-5 text-amber" />}>
      <form
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          const clean = opts.map((o) => o.trim()).filter(Boolean);
          if (!q.trim()) return setErr("Escribe la pregunta.");
          if (clean.length < 2) return setErr("Pon al menos 2 respuestas.");
          const idx = opts.slice(0, correct + 1).filter((o) => o.trim()).length - 1;
          if (!opts[correct]?.trim() || idx < 0) return setErr("Marca cuál es la respuesta correcta.");
          onCreate(q.trim().slice(0, 200), clean.map((o) => o.slice(0, 100)), idx);
          onClose();
        }}
      >
        <input className={input} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Pregunta" maxLength={200} aria-label="Pregunta" />
        {opts.map((o, i) => (
          <div key={i} className="flex items-center gap-2">
            <button type="button" aria-label={"Marcar como correcta la " + (i + 1)} className={cn("inline-flex size-9 shrink-0 items-center justify-center rounded-full border", correct === i ? "border-moss bg-moss text-bone" : "border-line text-mute")} onClick={() => setCorrect(i)}>
              <Check className="size-4" />
            </button>
            <input className={input} value={o} onChange={(e) => setOpts(opts.map((x, j) => (j === i ? e.target.value : x)))} placeholder={"Respuesta " + (i + 1)} maxLength={100} />
          </div>
        ))}
        {opts.length < 6 ? (
          <button type="button" className="self-start text-sm text-amber" onClick={() => setOpts([...opts, ""])}>
            + Otra respuesta
          </button>
        ) : null}
        <p className="text-xs text-mute">Toca el ✓ de la respuesta correcta. Se revela cuando cada uno responde.</p>
        {err ? <p className="text-sm text-clay-bright">{err}</p> : null}
        <button type="submit" className={btnMain}>
          Crear quiz
        </button>
      </form>
    </Sheet>
  );
}

// ═══════════════ Juegos ═══════════════

export function GamesSheet({ onPick, onClose }: { onPick: (game: "ttt" | "rps" | "dice" | "coin") => void; onClose: () => void }) {
  const items = [
    { id: "ttt", label: "Tres en raya", icon: "❌⭕" },
    { id: "rps", label: "Piedra, papel o tijera", icon: "✊✋✌️" },
    { id: "dice", label: "Tirar un dado", icon: "🎲" },
    { id: "coin", label: "Cara o sello", icon: "🪙" },
  ] as const;
  return (
    <Sheet title="Juegos" onClose={onClose} icon={<Gamepad2 className="size-5 text-amber" />}>
      <div className="grid grid-cols-2 gap-2">
        {items.map((g) => (
          <button
            key={g.id}
            type="button"
            className="flex flex-col items-center gap-2 rounded-2xl border border-line bg-ink p-4 text-center text-sm hover:border-amber"
            onClick={() => {
              onPick(g.id);
              onClose();
            }}
          >
            <span className="text-3xl">{g.icon}</span>
            {g.label}
          </button>
        ))}
      </div>
    </Sheet>
  );
}

export function gameMessage(game: "ttt" | "rps" | "dice" | "coin", me: string, vs?: string): { kind: "text"; body: string; p4: P4 } {
  if (game === "dice") {
    const v = rollDice();
    return { kind: "text", body: `🎲 ${me} tiró el dado: ${v}`, p4: { t: "dice", v } };
  }
  if (game === "coin") {
    const v = flipCoin();
    return { kind: "text", body: `🪙 ${me} lanzó una moneda: ${v ? "cara" : "sello"}`, p4: { t: "coin", v } };
  }
  if (game === "ttt") return { kind: "text", body: `🎮 ${me} reta a tres en raya${vs ? " a " + vs : ""}. Abre PapuWhats para jugar.`, p4: { t: "ttt", ...(vs ? { vs } : {}) } };
  return { kind: "text", body: `✊✋✌️ ${me} reta a piedra, papel o tijera${vs ? " a " + vs : ""}. Abre PapuWhats para jugar.`, p4: { t: "rps", ...(vs ? { vs } : {}) } };
}

// ═══════════════ Pedir PPC ═══════════════

export function PpcRequestComposer({ to, onSend, onClose }: { to: string; onSend: (amount: number, note: string) => void; onClose: () => void }) {
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [err, setErr] = useState("");
  return (
    <Sheet title={"Pedir PPC a " + to} onClose={onClose} icon={<HandCoins className="size-5 text-amber" />}>
      <form
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          const n = Math.floor(Number(amount.replace(/[.\s]/g, "")));
          if (!Number.isFinite(n) || n < 1) return setErr("Escribe cuánto quieres pedir.");
          onSend(n, note.trim().slice(0, 80));
          onClose();
        }}
      >
        <input className={input} inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="Cantidad en PPC" aria-label="Cantidad" />
        <input className={input} value={note} onChange={(e) => setNote(e.target.value)} placeholder="¿Para qué? (opcional)" maxLength={80} aria-label="Nota" />
        <p className="text-xs text-mute">Le llega un mensaje con el botón Pagar. Nadie paga sin confirmar.</p>
        {err ? <p className="text-sm text-clay-bright">{err}</p> : null}
        <button type="submit" className={btnMain}>
          Pedir
        </button>
      </form>
    </Sheet>
  );
}

// ═══════════════ Ubicación y contacto ═══════════════

export function LocationSheet({ onSend, onClose }: { onSend: (lat: number, lng: number, label: string) => void; onClose: () => void }) {
  const [pos, setPos] = useState<{ lat: number; lng: number; acc: number } | null>(null);
  const [label, setLabel] = useState("");
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    if (!navigator.geolocation) {
      setErr("Este dispositivo no puede dar tu ubicación.");
      setLoading(false);
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setPos({ lat: p.coords.latitude, lng: p.coords.longitude, acc: Math.round(p.coords.accuracy) });
        setLoading(false);
      },
      (e) => {
        setErr(e.code === 1 ? "Diste que no al permiso de ubicación. Actívalo en el candado 🔒 del navegador." : "No pude saber dónde estás. Intenta de nuevo.");
        setLoading(false);
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 30000 },
    );
  }, []);
  return (
    <Sheet title="Enviar ubicación" onClose={onClose} icon={<MapPin className="size-5 text-amber" />}>
      {loading ? <Loader2 className="mx-auto my-6 size-6 animate-spin text-amber" /> : null}
      {pos ? (
        <>
          <iframe title="Tu ubicación" src={mapEmbed(pos.lat, pos.lng)} className="h-48 w-full rounded-2xl border-0" referrerPolicy="no-referrer" />
          <p className="mt-2 text-xs text-mute">Precisión: unos {pos.acc} m. Solo se manda este punto, no se sigue tu ubicación.</p>
          <input className={cn(input, "mt-3")} value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Nombre del lugar (opcional)" maxLength={80} />
          <button
            type="button"
            className={cn(btnMain, "mt-3 w-full")}
            onClick={() => {
              onSend(pos.lat, pos.lng, label.trim());
              onClose();
            }}
          >
            Enviar esta ubicación
          </button>
        </>
      ) : null}
      {err ? <p className="text-sm text-clay-bright">{err}</p> : null}
    </Sheet>
  );
}

export function ContactSheet({ exclude, onSend, onClose }: { exclude: string; onSend: (nick: string) => void; onClose: () => void }) {
  const me = usePapu((s) => s.sessionUserId);
  const chats = usePapu((s) => (me ? s.data[me]?.chats : undefined)) ?? NO_CHATS;
  const [q, setQ] = useState("");
  const people = chats.filter((c) => c.kind === "dm" && c.id !== exclude && c.id !== me && c.id !== "valeria" && c.id !== "mateo" && c.title.toLowerCase().includes(q.toLowerCase()));
  return (
    <Sheet title="Compartir contacto" onClose={onClose} icon={<UserRound className="size-5 text-amber" />}>
      <input className={input} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar" aria-label="Buscar contacto" />
      <ul className="mt-3 max-h-72 overflow-y-auto">
        {people.length === 0 ? <li className="py-4 text-center text-sm text-mute">No hay contactos para compartir.</li> : null}
        {people.map((c) => (
          <li key={c.id}>
            <button
              type="button"
              className="flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left hover:bg-ink"
              onClick={() => {
                onSend(c.id);
                onClose();
              }}
            >
              <Avatar name={c.title} tone={c.tone} size="sm" nick={c.id} />
              <span className="font-semibold">{c.title}</span>
            </button>
          </li>
        ))}
      </ul>
    </Sheet>
  );
}

// ═══════════════ Editar foto, dibujo y video nota ═══════════════

type Stroke = { color: string; size: number; pts: [number, number][] };

function useDrawing(canvas: React.RefObject<HTMLCanvasElement | null>, enabled: boolean, color: string, size: number, redraw: () => void, strokes: React.MutableRefObject<Stroke[]>) {
  useEffect(() => {
    const c = canvas.current;
    if (!c || !enabled) return;
    let cur: Stroke | null = null;
    const at = (e: PointerEvent): [number, number] => {
      const r = c.getBoundingClientRect();
      return [((e.clientX - r.left) / r.width) * c.width, ((e.clientY - r.top) / r.height) * c.height];
    };
    const down = (e: PointerEvent) => {
      c.setPointerCapture(e.pointerId);
      cur = { color, size: size * (c.width / 400), pts: [at(e)] };
      strokes.current.push(cur);
      redraw();
    };
    const move = (e: PointerEvent) => {
      if (!cur) return;
      cur.pts.push(at(e));
      redraw();
    };
    const up = () => {
      cur = null;
    };
    c.addEventListener("pointerdown", down);
    c.addEventListener("pointermove", move);
    c.addEventListener("pointerup", up);
    c.addEventListener("pointercancel", up);
    return () => {
      c.removeEventListener("pointerdown", down);
      c.removeEventListener("pointermove", move);
      c.removeEventListener("pointerup", up);
      c.removeEventListener("pointercancel", up);
    };
  }, [canvas, enabled, color, size, redraw, strokes]);
}

function paintStrokes(ctx: CanvasRenderingContext2D, strokes: Stroke[]) {
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  for (const s of strokes) {
    ctx.strokeStyle = s.color;
    ctx.lineWidth = s.size;
    ctx.beginPath();
    s.pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    if (s.pts.length === 1) ctx.lineTo(s.pts[0][0] + 0.1, s.pts[0][1]);
    ctx.stroke();
  }
}

const COLORS = ["#ffffff", "#111111", "#e2a15a", "#ef4444", "#22c55e", "#3b82f6", "#a855f7", "#facc15"];

export function PhotoEditor({ file, onDone, onClose }: { file: File; onDone: (blob: Blob) => void; onClose: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const img = useRef<HTMLImageElement | null>(null);
  const strokes = useRef<Stroke[]>([]);
  const [rot, setRot] = useState(0);
  const [crop, setCrop] = useState<"orig" | "1:1" | "4:5">("orig");
  const [mode, setMode] = useState<"none" | "draw">("none");
  const [color, setColor] = useState(COLORS[3]);
  const [caption, setCaption] = useState("");
  const [ready, setReady] = useState(false);
  const [, force] = useState(0);

  const redraw = useMemo(
    () => () => {
      const c = canvas.current;
      const im = img.current;
      if (!c || !im) return;
      const rotated = rot % 180 !== 0;
      const sw0 = rotated ? im.naturalHeight : im.naturalWidth;
      const sh0 = rotated ? im.naturalWidth : im.naturalHeight;
      const ratio = crop === "1:1" ? 1 : crop === "4:5" ? 4 / 5 : sw0 / sh0;
      let cw = sw0;
      let ch = sh0;
      if (sw0 / sh0 > ratio) cw = sh0 * ratio;
      else ch = sw0 / ratio;
      const scale = Math.min(1, 1600 / Math.max(cw, ch));
      c.width = Math.round(cw * scale);
      c.height = Math.round(ch * scale);
      const ctx = c.getContext("2d");
      if (!ctx) return;
      ctx.save();
      ctx.translate(c.width / 2, c.height / 2);
      ctx.rotate((rot * Math.PI) / 180);
      const dw = im.naturalWidth * scale;
      const dh = im.naturalHeight * scale;
      ctx.drawImage(im, -dw / 2, -dh / 2, dw, dh);
      ctx.restore();
      paintStrokes(ctx, strokes.current);
      if (caption.trim()) {
        const fs = Math.round(c.width / 12);
        ctx.font = `bold ${fs}px system-ui, sans-serif`;
        ctx.textAlign = "center";
        ctx.lineWidth = Math.max(2, fs / 8);
        ctx.strokeStyle = "rgba(0,0,0,.85)";
        ctx.fillStyle = "#fff";
        const y = c.height - fs * 0.8;
        ctx.strokeText(caption.trim(), c.width / 2, y, c.width * 0.92);
        ctx.fillText(caption.trim(), c.width / 2, y, c.width * 0.92);
      }
    },
    [rot, crop, caption],
  );

  useEffect(() => {
    const url = URL.createObjectURL(file);
    const im = new Image();
    im.onload = () => {
      img.current = im;
      setReady(true);
    };
    im.src = url;
    return () => URL.revokeObjectURL(url);
  }, [file]);
  useEffect(() => {
    if (ready) redraw();
  }, [ready, redraw]);
  useDrawing(canvas, mode === "draw", color, 6, redraw, strokes);

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-ink">
      <div className="flex items-center justify-between gap-2 border-b border-line p-2">
        <button type="button" aria-label="Cerrar" className="inline-flex size-11 items-center justify-center rounded-full" onClick={onClose}>
          <X className="size-5" />
        </button>
        <span className="font-semibold">Editar foto</span>
        <button
          type="button"
          className={cn(btnMain, "h-10")}
          disabled={!ready}
          onClick={() => canvas.current?.toBlob((b) => b && onDone(b), "image/jpeg", 0.88)}
        >
          Enviar
        </button>
      </div>
      <div className="flex min-h-0 flex-1 items-center justify-center p-3">
        {!ready ? <Loader2 className="size-6 animate-spin text-amber" /> : null}
        <canvas ref={canvas} className={cn("max-h-full max-w-full rounded-xl", mode === "draw" && "touch-none")} />
      </div>
      <div className="flex flex-col gap-2 border-t border-line p-3">
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className={chipCls(false)} onClick={() => setRot((r) => (r + 90) % 360)}>
            <RotateCw className="mr-1 inline size-4" /> Girar
          </button>
          {(["orig", "1:1", "4:5"] as const).map((c) => (
            <button key={c} type="button" className={chipCls(crop === c)} onClick={() => { strokes.current = []; setCrop(c); }}>
              <Crop className="mr-1 inline size-4" /> {c === "orig" ? "Original" : c}
            </button>
          ))}
          <button type="button" className={chipCls(mode === "draw")} onClick={() => setMode(mode === "draw" ? "none" : "draw")}>
            <Brush className="mr-1 inline size-4" /> Dibujar
          </button>
          <button type="button" className={chipCls(false)} onClick={() => { strokes.current.pop(); redraw(); force((n) => n + 1); }}>
            <Undo2 className="mr-1 inline size-4" /> Deshacer
          </button>
        </div>
        {mode === "draw" ? (
          <div className="flex gap-2">
            {COLORS.map((c) => (
              <button key={c} type="button" aria-label={"Color " + c} className={cn("size-8 rounded-full border-2", color === c ? "border-amber" : "border-line")} style={{ background: c }} onClick={() => setColor(c)} />
            ))}
          </div>
        ) : null}
        <label className="flex items-center gap-2">
          <Type className="size-4 text-amber" />
          <input className={cn(input, "h-10")} value={caption} onChange={(e) => setCaption(e.target.value)} placeholder="Texto sobre la foto (opcional)" maxLength={60} />
        </label>
      </div>
    </div>
  );
}

export function DrawPad({ onDone, onClose }: { onDone: (blob: Blob) => void; onClose: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const strokes = useRef<Stroke[]>([]);
  const [color, setColor] = useState(COLORS[2]);
  const [size, setSize] = useState(6);
  const [bg, setBg] = useState("#ffffff");
  const [, force] = useState(0);
  const redraw = useMemo(
    () => () => {
      const c = canvas.current;
      const ctx = c?.getContext("2d");
      if (!c || !ctx) return;
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, c.width, c.height);
      paintStrokes(ctx, strokes.current);
    },
    [bg],
  );
  useEffect(() => {
    const c = canvas.current;
    if (!c) return;
    c.width = 800;
    c.height = 800;
    redraw();
  }, [redraw]);
  useDrawing(canvas, true, color, size, redraw, strokes);
  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-ink">
      <div className="flex items-center justify-between gap-2 border-b border-line p-2">
        <button type="button" aria-label="Cerrar" className="inline-flex size-11 items-center justify-center rounded-full" onClick={onClose}>
          <X className="size-5" />
        </button>
        <span className="font-semibold">Dibujo rápido</span>
        <button type="button" className={cn(btnMain, "h-10")} onClick={() => canvas.current?.toBlob((b) => b && onDone(b), "image/png")}>
          Enviar
        </button>
      </div>
      <div className="flex min-h-0 flex-1 items-center justify-center p-3">
        <canvas ref={canvas} className="aspect-square max-h-full w-full max-w-[min(100%,70vh)] touch-none rounded-xl" />
      </div>
      <div className="flex flex-wrap items-center gap-2 border-t border-line p-3">
        {COLORS.map((c) => (
          <button key={c} type="button" aria-label={"Color " + c} className={cn("size-8 rounded-full border-2", color === c ? "border-amber" : "border-line")} style={{ background: c }} onClick={() => setColor(c)} />
        ))}
        {[3, 6, 12, 22].map((s) => (
          <button key={s} type="button" className={chipCls(size === s)} onClick={() => setSize(s)}>
            {s === 3 ? "Fino" : s === 6 ? "Medio" : s === 12 ? "Grueso" : "Marcador"}
          </button>
        ))}
        <button type="button" className={chipCls(false)} onClick={() => { strokes.current.pop(); redraw(); force((n) => n + 1); }}>
          <Undo2 className="mr-1 inline size-4" /> Deshacer
        </button>
        <button type="button" className={chipCls(false)} onClick={() => { strokes.current = []; redraw(); force((n) => n + 1); }}>
          <Eraser className="mr-1 inline size-4" /> Borrar todo
        </button>
        <button type="button" className={chipCls(bg !== "#ffffff")} onClick={() => setBg(bg === "#ffffff" ? "#111111" : "#ffffff")}>
          Fondo {bg === "#ffffff" ? "blanco" : "negro"}
        </button>
      </div>
    </div>
  );
}

export function VideoNoteRecorder({ onDone, onClose }: { onDone: (blob: Blob, durationMs: number) => void; onClose: () => void }) {
  const preview = useRef<HTMLVideoElement>(null);
  const rec = useRef<MediaRecorder | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const chunks = useRef<Blob[]>([]);
  const started = useRef(0);
  const [state, setState] = useState<"init" | "ready" | "rec">("init");
  const [err, setErr] = useState("");
  const [elapsed, setElapsed] = useState(0);
  const [front, setFront] = useState(true);

  useEffect(() => {
    let alive = true;
    stream.current?.getTracks().forEach((t) => t.stop());
    setState("init");
    navigator.mediaDevices
      ?.getUserMedia({ video: { facingMode: front ? "user" : "environment", width: { ideal: 480 }, height: { ideal: 480 } }, audio: true })
      .then((s) => {
        if (!alive) return s.getTracks().forEach((t) => t.stop());
        stream.current = s;
        if (preview.current) {
          preview.current.srcObject = s;
          void preview.current.play().catch(() => {});
        }
        setState("ready");
      })
      .catch((e) => setErr(e?.name === "NotAllowedError" ? "Diste que no al permiso de cámara. Actívalo en el candado 🔒." : "No pude abrir la cámara."));
    return () => {
      alive = false;
    };
  }, [front]);
  useEffect(() => () => stream.current?.getTracks().forEach((t) => t.stop()), []);
  useEffect(() => {
    if (state !== "rec") return;
    const t = window.setInterval(() => {
      const ms = Date.now() - started.current;
      setElapsed(ms);
      if (ms >= 60_000) stop();
    }, 200);
    return () => window.clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  function start() {
    const s = stream.current;
    if (!s || typeof MediaRecorder === "undefined") return setErr("Este dispositivo no puede grabar video.");
    const type = ["video/webm;codecs=vp8,opus", "video/webm", "video/mp4"].find((t) => MediaRecorder.isTypeSupported?.(t));
    const r = type ? new MediaRecorder(s, { mimeType: type, videoBitsPerSecond: 600_000 }) : new MediaRecorder(s);
    chunks.current = [];
    r.ondataavailable = (e) => e.data.size && chunks.current.push(e.data);
    r.onstop = () => {
      const blob = new Blob(chunks.current, { type: r.mimeType || "video/webm" });
      const ms = Math.max(800, Date.now() - started.current);
      stream.current?.getTracks().forEach((t) => t.stop());
      if (blob.size) onDone(blob, ms);
    };
    rec.current = r;
    started.current = Date.now();
    r.start(500);
    setState("rec");
  }
  function stop() {
    if (rec.current && rec.current.state !== "inactive") rec.current.stop();
  }

  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-4 bg-ink/95 p-4">
      <div className="relative size-72 overflow-hidden rounded-full border-4 border-amber bg-black">
        <video ref={preview} muted playsInline className="size-full scale-x-[-1] object-cover" />
        {state === "rec" ? <span className="absolute left-1/2 top-3 -translate-x-1/2 rounded-full bg-clay px-2 py-0.5 text-xs tabular-nums">● {Math.floor(elapsed / 1000)} s / 60</span> : null}
      </div>
      {err ? <p className="max-w-xs text-center text-sm text-clay-bright">{err}</p> : null}
      <div className="flex items-center gap-3">
        <button type="button" className={btnSoft} onClick={() => { stop(); stream.current?.getTracks().forEach((t) => t.stop()); onClose(); }}>
          Cancelar
        </button>
        {state === "rec" ? (
          <button type="button" className={btnMain} onClick={stop}>
            Enviar
          </button>
        ) : (
          <button type="button" className={btnMain} disabled={state !== "ready"} onClick={start}>
            <Video className="size-4" /> Grabar
          </button>
        )}
        {state === "ready" ? (
          <button type="button" className={btnSoft} onClick={() => setFront((f) => !f)}>
            <RotateCw className="size-4" /> Cámara
          </button>
        ) : null}
      </div>
      <p className="text-xs text-mute">Hasta 60 segundos.</p>
    </div>
  );
}

// ═══════════════ Vista previa de links ═══════════════

const previewCache = new Map<string, ApiLinkPreview | null>();
export function LinkPreview({ text }: { text: string }) {
  const url = firstUrl(text);
  const saver = useApp4((s) => s.state.saver);
  const [data, setData] = useState<ApiLinkPreview | null | undefined>(url ? previewCache.get(url) : null);
  useEffect(() => {
    if (!url || saver || !PapuApi.getToken() || previewCache.has(url)) return;
    let alive = true;
    previewCache.set(url, null);
    void Plus4.linkPreview(url).then((r) => {
      const v = r.ok && (r.data.title || r.data.description) ? r.data : null;
      previewCache.set(url, v);
      if (alive) setData(v);
    });
    return () => {
      alive = false;
    };
  }, [url, saver]);
  if (!url || !data) return null;
  const img = data.image && /^https:\/\//.test(data.image) ? data.image : null;
  return (
    <a href={url} target="_blank" rel="noopener noreferrer nofollow" onClick={(e) => e.stopPropagation()} className="mt-1 block overflow-hidden rounded-xl border border-line bg-ink/40 hover:border-amber">
      {img ? <img src={img} alt="" loading="lazy" referrerPolicy="no-referrer" className="max-h-36 w-full object-cover" /> : null}
      <span className="block px-3 py-2">
        <span className="block text-xs text-mute">{data.site || new URL(url).hostname}</span>
        {data.title ? <span className="line-clamp-2 block text-sm font-semibold">{data.title}</span> : null}
        {data.description ? <span className="line-clamp-2 block text-xs text-bone-dim">{data.description}</span> : null}
      </span>
    </a>
  );
}

/** Con ahorro de datos, las fotos y videos esperan a que los toques. */
export function SaverGate({ kind, children }: { kind: "image" | "video"; children: ReactNode }) {
  const saver = useApp4((s) => s.state.saver);
  const [show, setShow] = useState(false);
  if (!saver || show) return <>{children}</>;
  return (
    <button
      type="button"
      className="mb-1 flex h-24 w-56 items-center justify-center gap-2 rounded-lg bg-ink/50 text-sm text-bone-dim"
      onClick={(e) => {
        e.stopPropagation();
        setShow(true);
      }}
    >
      <Download className="size-4 text-amber" /> Toca para cargar {kind === "image" ? "la foto" : "el video"}
    </button>
  );
}

// ═══════════════ Grupo: ajustes, solicitudes, quién leyó, resumen ═══════════════

export function GroupSettingsSheet({ chat, settings, onSaved, onClose }: { chat: Chat; settings: GroupSettings; onSaved: (s: GroupSettings) => void; onClose: () => void }) {
  const gid = groupIdOf(chat.id);
  const [s, setS] = useState(settings);
  const [requests, setRequests] = useState<{ nick: string }[] | null>(null);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [busy, run] = useBusy();
  const amAdmin = chat.myRole === "admin";

  useEffect(() => {
    if (!gid || !amAdmin) return;
    void Plus4.joinRequests(gid).then((r) => setRequests(r.ok ? r.data : []));
  }, [gid, amAdmin]);

  if (!amAdmin) {
    return (
      <Sheet title="Ajustes del grupo" onClose={onClose} icon={<Settings2 className="size-5 text-amber" />}>
        <ul className="flex flex-col gap-2 text-sm text-bone-dim">
          <li>Escriben: {settings.send_policy === "admins" ? "solo los admins" : "todos"}</li>
          <li>Cambian nombre y foto: {settings.info_policy === "all" ? "todos" : "solo los admins"}</li>
          <li>Modo lento: {slowLabel(settings.slow_seconds)}</li>
          <li>Entrar por link: {settings.join_approval ? "con aprobación de un admin" : "directo"}</li>
        </ul>
        <p className="mt-3 text-xs text-mute">Solo los admins pueden cambiar esto.</p>
      </Sheet>
    );
  }
  const save = () =>
    run(async () => {
      if (!gid) return;
      setErr("");
      const r = await Plus4.putGroupSettings(gid, { send_policy: s.send_policy, info_policy: s.info_policy, slow_seconds: s.slow_seconds, welcome: s.welcome.trim() || null, join_approval: s.join_approval });
      if (!r.ok) return setErr(r.error);
      onSaved(s);
      setMsg("Guardado ✅");
    });
  return (
    <Sheet title="Ajustes del grupo" onClose={onClose} icon={<Settings2 className="size-5 text-amber" />}>
      <div className="flex flex-col gap-4">
        <div>
          <p className="font-semibold">¿Quién puede escribir?</p>
          <div className="mt-2 flex gap-2">
            <button type="button" className={chipCls(s.send_policy === "all")} onClick={() => setS({ ...s, send_policy: "all" })}>Todos</button>
            <button type="button" className={chipCls(s.send_policy === "admins")} onClick={() => setS({ ...s, send_policy: "admins" })}>Solo admins</button>
          </div>
          <p className="mt-1 text-xs text-mute">Con "solo admins", los demás pueden reaccionar y votar.</p>
        </div>
        <div>
          <p className="font-semibold">¿Quién cambia nombre, descripción y foto?</p>
          <div className="mt-2 flex gap-2">
            <button type="button" className={chipCls(s.info_policy === "all")} onClick={() => setS({ ...s, info_policy: "all" })}>Todos</button>
            <button type="button" className={chipCls(s.info_policy === "admins")} onClick={() => setS({ ...s, info_policy: "admins" })}>Solo admins</button>
          </div>
        </div>
        <div>
          <p className="font-semibold">Modo lento</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {SLOW_OPTIONS.map((n) => (
              <button key={n} type="button" className={chipCls(s.slow_seconds === n)} onClick={() => setS({ ...s, slow_seconds: n })}>
                {slowLabel(n)}
              </button>
            ))}
          </div>
          <p className="mt-1 text-xs text-mute">Cada miembro espera ese tiempo entre mensajes. Los admins no.</p>
        </div>
        <div>
          <p className="font-semibold">Mensaje de bienvenida</p>
          <textarea
            className={cn(input, "mt-2 h-24 py-3")}
            value={s.welcome}
            maxLength={300}
            onChange={(e) => setS({ ...s, welcome: e.target.value })}
            placeholder="¡Bienvenido {nick}! Lee las reglas fijadas 📌"
          />
          <p className="mt-1 text-xs text-mute">Sale solo cuando alguien entra. {"{nick}"} se cambia por su nombre. Vacío = sin bienvenida.</p>
        </div>
        <div className="flex items-center justify-between gap-3">
          <span>
            <span className="block font-semibold">Aprobar a quien entra por link</span>
            <span className="block text-xs text-mute">Un admin dice sí o no antes de que entren.</span>
          </span>
          <Switch on={s.join_approval} onChange={(v) => setS({ ...s, join_approval: v })} label="Aprobar entradas" />
        </div>
        <button type="button" className={btnMain} disabled={busy} onClick={() => void save()}>
          {busy ? <Loader2 className="size-4 animate-spin" /> : null}
          Guardar
        </button>
        {msg ? <p className="text-sm text-amber">{msg}</p> : null}
        {err ? <p className="text-sm text-clay-bright">{err}</p> : null}
        {requests && requests.length ? (
          <div className="rounded-2xl border border-line bg-ink p-3">
            <p className="font-semibold">Quieren entrar ({requests.length})</p>
            <ul className="mt-2 flex flex-col gap-2">
              {requests.map((r) => (
                <li key={r.nick} className="flex items-center justify-between gap-2 text-sm">
                  <span className="flex items-center gap-2"><Avatar name={r.nick} tone="amber" size="sm" nick={r.nick} />{r.nick}</span>
                  <span className="flex gap-1">
                    {[true, false].map((ok) => (
                      <button
                        key={String(ok)}
                        type="button"
                        disabled={busy}
                        className={cn("rounded-full px-3 py-1 text-xs font-semibold", ok ? "bg-amber text-ink" : "border border-line")}
                        onClick={() =>
                          run(async () => {
                            if (!gid) return;
                            const res = await Plus4.decideRequest(gid, r.nick, ok);
                            if (!res.ok) return setErr(res.error);
                            setRequests((list) => (list ?? []).filter((x) => x.nick !== r.nick));
                          })
                        }
                      >
                        {ok ? "Aceptar" : "Rechazar"}
                      </button>
                    ))}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>
    </Sheet>
  );
}

export function ReceiptsSheet({ chat, message, onClose }: { chat: Chat; message: Message; onClose: () => void }) {
  const gid = groupIdOf(chat.id);
  const [data, setData] = useState<{ read: { nick: string; read_at?: string | null }[]; pending: string[] } | null>(null);
  const [err, setErr] = useState("");
  useEffect(() => {
    if (!gid) return;
    void Plus4.receipts(gid, message.id).then((r) => (r.ok ? setData({ read: r.data.read ?? [], pending: r.data.pending ?? [] }) : setErr(r.error)));
  }, [gid, message.id]);
  return (
    <Sheet title="Info del mensaje" onClose={onClose} icon={<Eye className="size-5 text-amber" />}>
      <p className="line-clamp-3 rounded-xl bg-ink px-3 py-2 text-sm text-bone-dim">{previewText(message)}</p>
      {!data && !err ? <Loader2 className="mx-auto mt-4 size-6 animate-spin text-amber" /> : null}
      {err ? <p className="mt-3 text-sm text-clay-bright">{err}</p> : null}
      {data ? (
        <>
          <p className="mt-4 font-semibold">Leído por {data.read.length}</p>
          <ul className="mt-1">
            {data.read.map((r) => (
              <li key={r.nick} className="flex justify-between py-1 text-sm">
                <span>{r.nick}</span>
                <span className="text-mute">{r.read_at ? new Date(r.read_at).toLocaleString("es-CO", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) : ""}</span>
              </li>
            ))}
          </ul>
          <p className="mt-3 font-semibold">Sin leer ({data.pending.length})</p>
          <p className="text-sm text-mute">{data.pending.join(", ") || "Nadie"}</p>
          <p className="mt-2 text-xs text-mute">Quien apagó las confirmaciones de lectura sale como sin leer.</p>
        </>
      ) : null}
    </Sheet>
  );
}

export function GroupSummarySheet({ chat, messages, myNick, onClose }: { chat: Chat; messages: Message[]; myNick: string | null; onClose: () => void }) {
  const s = useMemo(() => groupSummary(messages, myNick), [messages, myNick]);
  const max = Math.max(1, ...s.hours);
  return (
    <Sheet title={"Resumen de " + chat.title} onClose={onClose} icon={<BarChart3 className="size-5 text-amber" />}>
      <div className="grid grid-cols-3 gap-2 text-center">
        <div className="rounded-2xl bg-ink p-3"><p className="font-display text-2xl tabular-nums">{s.total}</p><p className="text-xs text-mute">mensajes</p></div>
        <div className="rounded-2xl bg-ink p-3"><p className="font-display text-2xl tabular-nums">{s.media}</p><p className="text-xs text-mute">fotos y archivos</p></div>
        <div className="rounded-2xl bg-ink p-3"><p className="font-display text-2xl tabular-nums">{s.links}</p><p className="text-xs text-mute">links</p></div>
      </div>
      <p className="mt-4 font-semibold">Quién escribe más</p>
      <ol className="mt-1">
        {s.ranking.slice(0, 10).map(([who, n], i) => (
          <li key={who} className="flex items-center gap-2 py-1 text-sm">
            <span className="w-6 text-mute">{i === 0 ? "👑" : i + 1}</span>
            <span className="flex-1 truncate">{who === myNick ? "Tú" : who}</span>
            <span className="tabular-nums text-bone-dim">{n}</span>
          </li>
        ))}
      </ol>
      <p className="mt-4 font-semibold">Horas más activas {s.peak >= 0 ? "· sobre todo a las " + s.peak + ":00" : ""}</p>
      <div className="mt-2 flex h-20 items-end gap-[2px]" aria-label="Mensajes por hora">
        {s.hours.map((n, h) => (
          <span key={h} title={h + ":00 · " + n} className={cn("flex-1 rounded-t", h === s.peak ? "bg-amber" : "bg-bone-dim/40")} style={{ height: Math.max(3, (n / max) * 100) + "%" }} />
        ))}
      </div>
      <div className="mt-1 flex justify-between text-[10px] text-mute"><span>0h</span><span>6h</span><span>12h</span><span>18h</span><span>23h</span></div>
      <p className="mt-3 text-xs text-mute">Cuenta los mensajes que se ven en este chat{s.since ? " desde el " + new Date(s.since).toLocaleDateString("es-CO") : ""}.</p>
    </Sheet>
  );
}

// ═══════════════ Galería del chat y exportar ═══════════════

export function GallerySheet({ chat, messages, onZoom, onJump, onClose }: { chat: Chat; messages: Message[]; onZoom: (src: string) => void; onJump: (id: string) => void; onClose: () => void }) {
  const [tab, setTab] = useState<"media" | "links" | "files">("media");
  const media = messages.filter((m) => !m.once && ((m.kind === "image" && m.mediaUrl) || (m.kind === "video" && m.mediaUrl)));
  const albumUrls = messages.flatMap((m) => (m.p4?.t === "album" ? m.p4.urls.slice(1).map((u) => ({ id: m.id, url: resolveMediaUrl(u) ?? u })) : []));
  const links = messages.filter((m) => m.kind === "text" && firstUrl(m.body));
  const files = messages.filter((m) => m.kind === "file" || (m.kind === "voice" && m.mediaUrl));
  return (
    <Sheet title={"Archivos de " + chat.title} onClose={onClose} icon={<Images className="size-5 text-amber" />}>
      <div className="mb-3 flex gap-2">
        <button type="button" className={chipCls(tab === "media")} onClick={() => setTab("media")}>Fotos y videos ({media.length + albumUrls.length})</button>
        <button type="button" className={chipCls(tab === "links")} onClick={() => setTab("links")}>Links ({links.length})</button>
        <button type="button" className={chipCls(tab === "files")} onClick={() => setTab("files")}>Archivos ({files.length})</button>
      </div>
      {tab === "media" ? (
        <div className="grid grid-cols-3 gap-1">
          {media.map((m) =>
            m.kind === "video" ? (
              <button key={m.id} type="button" className="relative aspect-square overflow-hidden rounded bg-black" onClick={() => { onClose(); onJump(m.id); }}>
                <VideoMedio src={m.mediaUrl} preload="metadata" muted className="size-full object-cover" />
                <span className="absolute bottom-1 right-1 text-xs">🎬</span>
              </button>
            ) : (
              <ImgMedio key={m.id} src={m.mediaUrl} alt="" loading="lazy" className={cn("aspect-square w-full cursor-pointer rounded object-cover", m.sticker && "object-contain")} onAbierta={onZoom} />
            ),
          )}
          {albumUrls.map((a, i) => (
            <ImgMedio key={a.url + i} src={a.url} alt="" loading="lazy" className="aspect-square w-full cursor-pointer rounded object-cover" onAbierta={onZoom} />
          ))}
          {media.length + albumUrls.length === 0 ? <p className="col-span-3 py-6 text-center text-sm text-mute">Nada todavía.</p> : null}
        </div>
      ) : tab === "links" ? (
        <ul className="flex flex-col gap-2">
          {links.map((m) => {
            const u = firstUrl(m.body)!;
            return (
              <li key={m.id} className="rounded-xl border border-line bg-ink p-2 text-sm">
                <a href={u} target="_blank" rel="noopener noreferrer nofollow" className="break-all text-amber">{u}</a>
                <button type="button" className="mt-1 block text-xs text-mute underline" onClick={() => { onClose(); onJump(m.id); }}>Ir al mensaje · {clock(m.createdAt)}</button>
              </li>
            );
          })}
          {links.length === 0 ? <p className="py-6 text-center text-sm text-mute">Nada todavía.</p> : null}
        </ul>
      ) : (
        <ul className="flex flex-col gap-2">
          {files.map((m) => (
            <li key={m.id} className="flex items-center gap-2 rounded-xl border border-line bg-ink p-2 text-sm">
              <FileText className="size-5 shrink-0 text-amber" />
              <span className="min-w-0 flex-1 truncate">{m.mediaName || m.body}</span>
              {m.mediaUrl ? <BajarMedio url={m.mediaUrl} nombre={(m.mediaName || m.body || "archivo").replace(/ · [\d.]+ [KM]?B$/, "")} /> : null}
            </li>
          ))}
          {files.length === 0 ? <p className="py-6 text-center text-sm text-mute">Nada todavía.</p> : null}
        </ul>
      )}
    </Sheet>
  );
}

export function downloadChat(chat: Chat, messages: Message[], myNick: string | null) {
  const text = exportChatText(messages, myNick, chat.title);
  const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "chat-" + chat.title.replace(/[^\w.-]+/g, "_").slice(0, 40) + ".txt";
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

// ═══════════════ Recordatorios ═══════════════

export function ReminderSheet({ chat, message, onClose, onDone }: { chat: Chat; message: Message; onClose: () => void; onDone: (text: string) => void }) {
  const update = useApp4((s) => s.update);
  const [custom, setCustom] = useState("");
  const add = (at: number) => {
    void update((s) => ({
      ...s,
      reminders: [...s.reminders, { id: Math.random().toString(36).slice(2, 10), chatId: chat.id, messageId: message.id, text: previewText(message).slice(0, 140), at }].slice(-50),
    }));
    onDone("Te lo recuerdo el " + new Date(at).toLocaleString("es-CO", { weekday: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) + " ⏰");
    onClose();
  };
  return (
    <Sheet title="Recordarme este mensaje" onClose={onClose} icon={<Bell className="size-5 text-amber" />}>
      <p className="line-clamp-2 rounded-xl bg-ink px-3 py-2 text-sm text-bone-dim">{previewText(message)}</p>
      <div className="mt-3 flex flex-col gap-2">
        {reminderPresets().map((p) => (
          <button key={p.label} type="button" className={btnSoft} onClick={() => add(p.at)}>
            <Clock className="size-4" /> {p.label}
          </button>
        ))}
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            const at = new Date(custom).getTime();
            if (Number.isFinite(at) && at > Date.now()) add(at);
          }}
        >
          <input type="datetime-local" className={input} value={custom} onChange={(e) => setCustom(e.target.value)} aria-label="Otra fecha" />
          <button type="submit" className={btnMain}>Ok</button>
        </form>
      </div>
      <p className="mt-2 text-xs text-mute">Te aviso en PapuWhats cuando lo abras o lo tengas abierto, en el celu y en el PC.</p>
    </Sheet>
  );
}

/** Aviso de los recordatorios que ya tocan (va una vez en la app). */
export function ReminderToaster() {
  const reminders = useApp4((s) => s.state.reminders);
  const update = useApp4((s) => s.update);
  const openChat = usePapu((s) => s.openChat);
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(t);
  }, []);
  const due = reminders.filter((r) => r.at <= now);
  const notified = useRef(new Set<string>());
  useEffect(() => {
    for (const r of due) {
      if (notified.current.has(r.id)) continue;
      notified.current.add(r.id);
      try {
        if (typeof Notification !== "undefined" && Notification.permission === "granted" && document.hidden) new Notification("⏰ Recordatorio de PapuWhats", { body: r.text, tag: "rem-" + r.id });
      } catch {
        /* sin notificaciones */
      }
    }
  }, [due]);
  if (!due.length) return null;
  const r = due[0];
  const done = () => void update((s) => ({ ...s, reminders: s.reminders.filter((x) => x.id !== r.id) }));
  return (
    <div className="fixed inset-x-3 top-3 z-50 mx-auto max-w-md rounded-2xl border border-amber bg-panel p-3 shadow-2xl" role="status">
      <p className="flex items-center gap-2 text-sm font-semibold text-amber"><Bell className="size-4" /> Recordatorio{due.length > 1 ? ` (1 de ${due.length})` : ""}</p>
      <p className="mt-1 line-clamp-2 text-sm">{r.text}</p>
      <div className="mt-2 flex gap-2">
        <button type="button" className={cn(btnMain, "h-9 px-4")} onClick={() => { done(); openChat(r.chatId); window.setTimeout(() => document.getElementById("msg-" + r.messageId)?.scrollIntoView({ block: "center", behavior: "smooth" }), 600); }}>
          Ir al mensaje
        </button>
        <button type="button" className={cn(btnSoft, "h-9 px-4")} onClick={() => { void update((s) => ({ ...s, reminders: s.reminders.map((x) => (x.id === r.id ? { ...x, at: Date.now() + 3600_000 } : x)) })); }}>
          En 1 hora
        </button>
        <button type="button" className="ml-auto text-sm text-mute" onClick={done}>Listo</button>
      </div>
    </div>
  );
}

// ═══════════════ Chat con PIN ═══════════════

export function LockGate({ chat, onBack }: { chat: Chat; onBack: () => void }) {
  const me = usePapu((s) => s.sessionUserId) || "";
  const hash = useApp4((s) => s.state.locks[chat.id]);
  const [pin, setPin] = useState("");
  const [err, setErr] = useState("");
  const tries = useRef(0);
  const until = useRef(0);
  return (
    <div className="thread-bg flex h-full flex-col items-center justify-center gap-4 px-8 text-center">
      <Lock className="size-10 text-amber" />
      <p className="font-display text-2xl">{chat.title}</p>
      <p className="text-sm text-bone-dim">Este chat tiene PIN.</p>
      <form
        className="flex w-full max-w-xs flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (Date.now() < until.current) return setErr("Espera un momento antes de intentar otra vez.");
          void pinHash(me, chat.id, pin).then((h) => {
            if (h === hash) {
              useApp4.setState((s) => ({ unlocked: { ...s.unlocked, [chat.id]: true } }));
              return;
            }
            tries.current += 1;
            setPin("");
            if (tries.current >= 5) {
              until.current = Date.now() + 30_000;
              tries.current = 0;
              setErr("PIN incorrecto. Espera 30 segundos.");
            } else setErr("PIN incorrecto.");
          });
        }}
      >
        <input className={cn(input, "text-center text-2xl tracking-[0.5em]")} type="password" inputMode="numeric" autoComplete="off" maxLength={6} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))} aria-label="PIN del chat" autoFocus />
        <button type="submit" className={btnMain} disabled={pin.length < 4}>Abrir</button>
      </form>
      {err ? <p className="text-sm text-clay-bright">{err}</p> : null}
      <button type="button" className="text-sm text-mute underline" onClick={onBack}>Volver</button>
      <p className="max-w-xs text-xs text-mute">¿Olvidaste el PIN? Ajustes → Chats con PIN → Quitar todos (te pide tu contraseña de la cuenta al iniciar sesión otra vez).</p>
    </div>
  );
}

export function LockSheet({ chat, onClose, onDone }: { chat: Chat; onClose: () => void; onDone: (t: string) => void }) {
  const me = usePapu((s) => s.sessionUserId) || "";
  const locked = useApp4((s) => !!s.state.locks[chat.id]);
  const update = useApp4((s) => s.update);
  const [pin, setPin] = useState("");
  const [pin2, setPin2] = useState("");
  const [err, setErr] = useState("");
  return (
    <Sheet title={locked ? "Quitar PIN del chat" : "Poner PIN al chat"} onClose={onClose} icon={<KeyRound className="size-5 text-amber" />}>
      {locked ? (
        <>
          <p className="text-sm text-bone-dim">El chat se podrá abrir sin PIN.</p>
          <button
            type="button"
            className={cn(btnMain, "mt-4 w-full")}
            onClick={() => {
              void update((s) => {
                const locks = { ...s.locks };
                delete locks[chat.id];
                return { ...s, locks };
              });
              onDone("PIN quitado.");
              onClose();
            }}
          >
            Quitar PIN
          </button>
        </>
      ) : (
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (!PIN_RE.test(pin)) return setErr("El PIN tiene que ser de 4 a 6 números.");
            if (pin !== pin2) return setErr("Los dos PIN no coinciden.");
            void pinHash(me, chat.id, pin).then((h) => {
              void update((s) => ({ ...s, locks: { ...s.locks, [chat.id]: h } }));
              useApp4.setState((s) => ({ unlocked: { ...s.unlocked, [chat.id]: true } }));
              onDone("Chat protegido con PIN 🔒");
              onClose();
            });
          }}
        >
          <p className="text-sm text-bone-dim">Para abrir este chat te pedirá el PIN. En la lista no se ve el último mensaje.</p>
          <input className={input} type="password" inputMode="numeric" autoComplete="new-password" maxLength={6} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))} placeholder="PIN (4 a 6 números)" aria-label="PIN" />
          <input className={input} type="password" inputMode="numeric" autoComplete="new-password" maxLength={6} value={pin2} onChange={(e) => setPin2(e.target.value.replace(/\D/g, ""))} placeholder="Repite el PIN" aria-label="Repetir PIN" />
          {err ? <p className="text-sm text-clay-bright">{err}</p> : null}
          <button type="submit" className={btnMain}>Poner PIN</button>
        </form>
      )}
    </Sheet>
  );
}

// ═══════════════ Tono por chat ═══════════════

export function ToneSheet({ chat, onClose }: { chat: Chat; onClose: () => void }) {
  const tone = useApp4((s) => s.state.tones[chat.id] || "");
  const update = useApp4((s) => s.update);
  return (
    <Sheet title={"Tono de " + chat.title} onClose={onClose} icon={<Bell className="size-5 text-amber" />}>
      <div className="flex flex-col gap-2">
        <button type="button" className={cn(btnSoft, !tone && "border-amber")} onClick={() => void update((s) => { const tones = { ...s.tones }; delete tones[chat.id]; return { ...s, tones }; })}>
          El de siempre {!tone ? "✓" : ""}
        </button>
        {MSG_TONES.map((t) => (
          <button
            key={t.id}
            type="button"
            className={cn(btnSoft, tone === t.id && "border-amber")}
            onClick={() => {
              void update((s) => ({ ...s, tones: { ...s.tones, [chat.id]: t.id } }));
              if (t.id !== "ninguno") previewTone("msg");
            }}
          >
            {t.label} {tone === t.id ? "✓" : ""}
          </button>
        ))}
      </div>
      <p className="mt-2 text-xs text-mute">Suena cuando llega un mensaje de este chat con PapuWhats abierto.</p>
    </Sheet>
  );
}

// ═══════════════ Lista de chats: fijar, carpetas, no leído, búsqueda global ═══════════════

export function usePinned4() {
  return useApp4((s) => s.state.pinned);
}

export async function togglePin4(chatId: string): Promise<string> {
  const { state, update } = useApp4.getState();
  const r = togglePinned(state, chatId);
  if (r.error) return r.error;
  await update(() => r.next);
  return "";
}

export function FolderChips({ value, onChange }: { value: string; onChange: (id: string) => void }) {
  const folders = useApp4((s) => s.state.folders);
  const [manage, setManage] = useState(false);
  return (
    <>
      {folders.map((f) => (
        <button key={f.id} type="button" className={cn("h-9 shrink-0 rounded-full px-4 text-sm font-semibold", value === f.id ? "bg-amber text-ink" : "bg-ink text-bone-dim")} onClick={() => onChange(value === f.id ? "all" : f.id)}>
          {f.emoji} {f.name}
        </button>
      ))}
      <button type="button" aria-label="Carpetas" title="Carpetas" className="inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-ink text-amber" onClick={() => setManage(true)}>
        <FolderPlus className="size-4" />
      </button>
      {manage ? <FolderManager onClose={() => setManage(false)} /> : null}
    </>
  );
}

export function FolderManager({ onClose }: { onClose: () => void }) {
  const folders = useApp4((s) => s.state.folders);
  const update = useApp4((s) => s.update);
  const me = usePapu((s) => s.sessionUserId);
  const chats = usePapu((s) => (me ? s.data[me]?.chats : undefined)) ?? NO_CHATS;
  const [editing, setEditing] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [emoji, setEmoji] = useState("📁");
  const cur = folders.find((f) => f.id === editing);
  return (
    <Sheet title="Carpetas" onClose={onClose} icon={<FolderPlus className="size-5 text-amber" />}>
      {cur ? (
        <>
          <p className="font-semibold">{cur.emoji} {cur.name}: elige los chats</p>
          <ul className="mt-2 max-h-72 overflow-y-auto">
            {chats.map((c) => {
              const on = cur.chats.includes(c.id);
              return (
                <li key={c.id}>
                  <button
                    type="button"
                    className="flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left hover:bg-ink"
                    onClick={() =>
                      void update((s) => ({
                        ...s,
                        folders: s.folders.map((f) => (f.id !== cur.id ? f : { ...f, chats: on ? f.chats.filter((x) => x !== c.id) : [...f.chats, c.id] })),
                      }))
                    }
                  >
                    <span className={cn("inline-flex size-6 items-center justify-center rounded-md border", on ? "border-amber bg-amber text-ink" : "border-line")}>{on ? <Check className="size-4" /> : null}</span>
                    {c.title}
                  </button>
                </li>
              );
            })}
          </ul>
          <div className="mt-3 flex gap-2">
            <button type="button" className={btnMain} onClick={() => setEditing(null)}>Listo</button>
            <button type="button" className={cn(btnSoft, "text-clay-bright")} onClick={() => { void update((s) => ({ ...s, folders: s.folders.filter((f) => f.id !== cur.id) })); setEditing(null); }}>
              <Trash2 className="size-4" /> Borrar carpeta
            </button>
          </div>
        </>
      ) : (
        <>
          <ul className="flex flex-col gap-2">
            {folders.map((f) => (
              <li key={f.id}>
                <button type="button" className="flex w-full items-center justify-between rounded-2xl border border-line bg-ink px-4 py-3 text-left" onClick={() => setEditing(f.id)}>
                  <span>{f.emoji} {f.name}</span>
                  <span className="text-xs text-mute">{f.chats.length} chats</span>
                </button>
              </li>
            ))}
          </ul>
          {folders.length < MAX_FOLDERS ? (
            <form
              className="mt-3 flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                const n = name.trim().slice(0, 24);
                if (!n) return;
                const id = Math.random().toString(36).slice(2, 8);
                void update((s) => ({ ...s, folders: [...s.folders, { id, name: n, emoji: emoji || "📁", chats: [] }] }));
                setName("");
                setEditing(id);
              }}
            >
              <select className={cn(input, "w-20 px-2")} value={emoji} onChange={(e) => setEmoji(e.target.value)} aria-label="Emoji">
                {"📁 👨‍👩‍👧 💀 🎮 💼 🏫 ❤️ ⚽ 🔥 ⭐".split(" ").map((x) => <option key={x}>{x}</option>)}
              </select>
              <input className={input} value={name} onChange={(e) => setName(e.target.value)} placeholder="Nueva carpeta (Familia, Clan…)" maxLength={24} />
              <button type="submit" className={btnMain}>Crear</button>
            </form>
          ) : <p className="mt-3 text-xs text-mute">Máximo {MAX_FOLDERS} carpetas.</p>}
          <p className="mt-2 text-xs text-mute">Salen arriba de tus chats como filtros. Se guardan en tu cuenta.</p>
        </>
      )}
    </Sheet>
  );
}

export function GlobalSearchResults({ query, onOpen }: { query: string; onOpen: (chatId: string, messageId: string) => void }) {
  const [hits, setHits] = useState<{ chatId: string; id: string; who: string; text: string; at: number }[] | null>(null);
  const [err, setErr] = useState("");
  const me = usePapu((s) => s.sessionUserId);
  useEffect(() => {
    const q = query.trim();
    if (q.length < 2 || !PapuApi.getToken()) {
      setHits(null);
      return;
    }
    let alive = true;
    const t = window.setTimeout(() => {
      void Plus4.search(q).then((r) => {
        if (!alive) return;
        if (!r.ok) {
          setHits([]);
          return setErr(r.notReady ? "" : r.error);
        }
        setErr("");
        setHits(
          r.data.map((h) => {
            let text = h.msg || "";
            try {
              const p = JSON.parse(text);
              if (p && typeof p.body === "string") text = p.body;
            } catch {
              /* texto */
            }
            const chatId = h.group_id ? groupChatId(h.group_id) : h.with || (h.from_nick === me ? "" : h.from_nick);
            return { chatId, id: String(h.id), who: h.from_nick, text, at: new Date(h.created_at).getTime() };
          }).filter((h) => h.chatId),
        );
      });
    }, 350);
    return () => {
      alive = false;
      window.clearTimeout(t);
    };
  }, [query, me]);
  if (!hits || (!hits.length && !err)) return null;
  return (
    <div className="border-b border-line">
      <p className="flex items-center gap-2 px-4 pt-3 text-xs font-semibold uppercase tracking-wide text-amber"><Search className="size-3.5" /> Mensajes en todos tus chats</p>
      {err ? <p className="px-4 py-2 text-sm text-clay-bright">{err}</p> : null}
      {hits.slice(0, 30).map((h) => (
        <button key={h.chatId + h.id} type="button" className="block w-full px-4 py-2 text-left hover:bg-panel-2" onClick={() => onOpen(h.chatId, h.id)}>
          <span className="flex justify-between text-xs text-mute"><span>{h.who === me ? "Tú" : h.who}{h.chatId.startsWith("g:") ? " · grupo" : ""}</span><span>{new Date(h.at).toLocaleDateString("es-CO")}</span></span>
          <span className="line-clamp-1 text-sm">{h.text}</span>
        </button>
      ))}
    </div>
  );
}

// ═══════════════ Ajustes: privacidad, no molestar, ausente, QR, notas, ahorro ═══════════════

export function Plus4Settings() {
  const me = usePapu((s) => s.sessionUserId);
  const openChat = usePapu((s) => s.openChat);
  const saver = useApp4((s) => s.state.saver);
  const locks = useApp4((s) => s.state.locks);
  const update = useApp4((s) => s.update);
  const [open, setOpen] = useState<null | "privacy" | "notify" | "qr">(null);
  if (!PapuApi.getToken() || !me) return null;
  const row = "flex w-full items-center justify-between gap-3 rounded-3xl border border-line bg-ink p-4 text-left";
  const title = (icon: ReactNode, t: string, sub: string) => (
    <span className="flex items-center gap-3">{icon}<span><span className="block font-semibold">{t}</span><span className="block text-sm text-mute">{sub}</span></span></span>
  );
  const nLocks = Object.keys(locks).length;
  return (
    <>
      <button type="button" className={row} onClick={() => openChat(me)}>{title(<MessageCircle className="size-5 text-amber" />, "Mis notas", "Un chat contigo mismo para guardar cosas")}</button>
      <button type="button" className={row} onClick={() => setOpen("qr")}>{title(<QrCode className="size-5 text-amber" />, "Mi QR y link", "Para que te agreguen en un toque")}</button>
      <button type="button" className={row} onClick={() => setOpen("privacy")}>{title(<ShieldCheck className="size-5 text-amber" />, "Privacidad", "Quién ve tu foto, info, en línea y estados")}</button>
      <button type="button" className={row} onClick={() => setOpen("notify")}>{title(<Moon className="size-5 text-amber" />, "No molestar y ausente", "Horario sin avisos y respuesta automática")}</button>
      <div className={row}>
        {title(<Gauge className="size-5 text-amber" />, "Ahorro de datos", "Fotos y videos solo cuando los toques")}
        <Switch on={saver} onChange={(v) => void update((s) => ({ ...s, saver: v }))} label="Ahorro de datos" />
      </div>
      {nLocks ? (
        <div className={row}>
          {title(<Lock className="size-5 text-amber" />, "Chats con PIN", nLocks + (nLocks === 1 ? " chat protegido" : " chats protegidos"))}
          <button type="button" className="rounded-full border border-line px-3 py-1 text-xs hover:border-amber" onClick={() => { if (window.confirm("¿Quitar el PIN de todos los chats?")) void update((s) => ({ ...s, locks: {} })); }}>
            Quitar todos
          </button>
        </div>
      ) : null}
      {open === "privacy" ? <PrivacySheet onClose={() => setOpen(null)} /> : null}
      {open === "notify" ? <NotifySheet onClose={() => setOpen(null)} /> : null}
      {open === "qr" ? <MyQrSheet nick={me} onClose={() => setOpen(null)} /> : null}
    </>
  );
}

function Choice<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: { id: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div>
      <p className="font-semibold">{label}</p>
      <div className="mt-2 flex flex-wrap gap-2">
        {options.map((o) => (
          <button key={o.id} type="button" className={chipCls(value === o.id)} onClick={() => onChange(o.id)}>{o.label}</button>
        ))}
      </div>
    </div>
  );
}

export function PrivacySheet({ onClose }: { onClose: () => void }) {
  const [p, setP] = useState<ApiPrivacy | null>(null);
  const [except, setExcept] = useState("");
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, run] = useBusy();
  useEffect(() => {
    void Plus4.getPrivacy().then((r) => {
      if (!r.ok) {
        setErr(r.error);
        return setP(DEFAULT_PRIVACY);
      }
      const v = { ...DEFAULT_PRIVACY, ...r.data, statuses_except: Array.isArray(r.data.statuses_except) ? r.data.statuses_except : [] };
      setP(v);
      setExcept(v.statuses_except.join(", "));
    });
  }, []);
  const vis = [
    { id: "all" as const, label: "Todos" },
    { id: "contacts" as const, label: "Mis contactos" },
    { id: "nobody" as const, label: "Nadie" },
  ];
  return (
    <Sheet title="Privacidad" onClose={onClose} icon={<ShieldCheck className="size-5 text-amber" />}>
      {!p ? <Loader2 className="mx-auto size-6 animate-spin text-amber" /> : (
        <div className="flex flex-col gap-4">
          <Choice label="Foto de perfil" value={p.avatar} options={vis} onChange={(v) => setP({ ...p, avatar: v })} />
          <Choice label="Info (descripción)" value={p.about} options={vis} onChange={(v) => setP({ ...p, about: v })} />
          <Choice label="En línea" value={p.online} options={[{ id: "all", label: "Todos" }, { id: "nobody", label: "Nadie" }]} onChange={(v) => setP({ ...p, online: v })} />
          <Choice label="Mis estados" value={p.statuses} options={[{ id: "contacts", label: "Mis contactos" }, { id: "except", label: "Contactos menos…" }, { id: "nobody", label: "Nadie" }]} onChange={(v) => setP({ ...p, statuses: v })} />
          {p.statuses === "except" ? <input className={input} value={except} onChange={(e) => setExcept(e.target.value)} placeholder="Nicks separados por coma" aria-label="Contactos que no ven tus estados" /> : null}
          <div className="flex items-center justify-between gap-3">
            <span><span className="block font-semibold">Confirmaciones de lectura</span><span className="block text-xs text-mute">Si las apagas, tampoco ves cuándo leen lo tuyo.</span></span>
            <Switch on={p.read_receipts} onChange={(v) => setP({ ...p, read_receipts: v })} label="Confirmaciones de lectura" />
          </div>
          <button
            type="button"
            className={btnMain}
            disabled={busy}
            onClick={() =>
              run(async () => {
                setErr("");
                const list = except.split(/[\s,]+/).map((x) => x.trim()).filter(Boolean).slice(0, 200);
                const r = await Plus4.putPrivacy({ ...p, statuses_except: list });
                if (!r.ok) return setErr(r.error);
                setMsg("Guardado ✅");
              })
            }
          >
            Guardar
          </button>
          {msg ? <p className="text-sm text-amber">{msg}</p> : null}
        </div>
      )}
      {err ? <p className="mt-2 text-sm text-clay-bright">{err}</p> : null}
    </Sheet>
  );
}

export function NotifySheet({ onClose }: { onClose: () => void }) {
  const [n, setN] = useState<ApiNotify | null>(null);
  const [start, setStart] = useState("22:00");
  const [end, setEnd] = useState("07:00");
  const [untilDay, setUntilDay] = useState("");
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, run] = useBusy();
  useEffect(() => {
    void Plus4.getNotify().then((r) => {
      const v = { ...DEFAULT_NOTIFY, ...(r.ok ? r.data : {}) };
      if (!r.ok) setErr(r.error);
      setN(v);
      setStart(hhmm(v.dnd_start));
      setEnd(hhmm(v.dnd_end));
      setUntilDay(v.away_until ? v.away_until.slice(0, 10) : "");
    });
  }, []);
  return (
    <Sheet title="No molestar y ausente" onClose={onClose} icon={<Moon className="size-5 text-amber" />}>
      {!n ? <Loader2 className="mx-auto size-6 animate-spin text-amber" /> : (
        <div className="flex flex-col gap-4">
          <div className="flex items-center justify-between gap-3">
            <span><span className="block font-semibold">No molestar con horario</span><span className="block text-xs text-mute">Sin avisos en ese horario (hora de Colombia). Las llamadas sí suenan.</span></span>
            <Switch on={n.dnd_on} onChange={(v) => setN({ ...n, dnd_on: v })} label="No molestar" />
          </div>
          {n.dnd_on ? (
            <div className="flex items-center gap-2 text-sm">
              De <input type="time" className={cn(input, "h-10 w-32")} value={start} onChange={(e) => setStart(e.target.value)} aria-label="Desde" />
              a <input type="time" className={cn(input, "h-10 w-32")} value={end} onChange={(e) => setEnd(e.target.value)} aria-label="Hasta" />
            </div>
          ) : null}
          <div className="flex items-center justify-between gap-3">
            <span><span className="flex items-center gap-1 font-semibold"><Coffee className="size-4 text-amber" /> Respuesta automática</span><span className="block text-xs text-mute">Contesta sola a quien te escriba por privado, 1 vez cada 12 horas.</span></span>
            <Switch on={n.away_on} onChange={(v) => setN({ ...n, away_on: v })} label="Respuesta automática" />
          </div>
          {n.away_on ? (
            <>
              <textarea className={cn(input, "h-20 py-3")} maxLength={300} value={n.away_text ?? ""} onChange={(e) => setN({ ...n, away_text: e.target.value })} placeholder="Ahora no puedo responder, te escribo más tarde 🙏" />
              <label className="flex items-center gap-2 text-sm">Hasta el <input type="date" className={cn(input, "h-10 w-44")} value={untilDay} onChange={(e) => setUntilDay(e.target.value)} /> <span className="text-xs text-mute">(vacío = hasta que la apagues)</span></label>
            </>
          ) : null}
          <button
            type="button"
            className={btnMain}
            disabled={busy}
            onClick={() =>
              run(async () => {
                setErr("");
                const s = parseHhmm(start);
                const e = parseHhmm(end);
                if (n.dnd_on && (s === null || e === null || s === e)) return setErr("Revisa el horario de no molestar.");
                if (n.away_on && !(n.away_text ?? "").trim()) return setErr("Escribe el mensaje de ausente.");
                const until = untilDay ? new Date(untilDay + "T23:59:00-05:00").toISOString() : null;
                const r = await Plus4.putNotify({ dnd_on: n.dnd_on, dnd_start: s ?? n.dnd_start, dnd_end: e ?? n.dnd_end, away_on: n.away_on, away_text: (n.away_text ?? "").trim() || null, away_until: until });
                if (!r.ok) return setErr(r.error);
                setMsg("Guardado ✅");
              })
            }
          >
            Guardar
          </button>
          {msg ? <p className="text-sm text-amber">{msg}</p> : null}
        </div>
      )}
      {err ? <p className="mt-2 text-sm text-clay-bright">{err}</p> : null}
    </Sheet>
  );
}

export function MyQrSheet({ nick, onClose }: { nick: string; onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const link = addMeLink(nick);
  const [msg, setMsg] = useState("");
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    void loadQrLib().then((ok) => {
      el.innerHTML = "";
      const QR = (window as any).QRCode;
      if (!ok || !QR) return void (el.textContent = "No pude dibujar el QR, pero el link funciona.");
      try {
        new QR(el, { text: link, width: 200, height: 200, colorDark: "#000000", colorLight: "#ffffff", correctLevel: QR.CorrectLevel?.M });
      } catch {
        el.textContent = "No pude dibujar el QR, pero el link funciona.";
      }
    });
  }, [link]);
  return (
    <Sheet title="Mi QR" onClose={onClose} icon={<QrCode className="size-5 text-amber" />}>
      <div className="flex flex-col items-center text-center">
        <Avatar name={nick} tone="amber" size="lg" nick={nick} />
        <p className="mt-2 font-display text-xl">{nick}</p>
        <div ref={box} className="mt-3 flex size-[216px] items-center justify-center rounded-2xl bg-white p-2 text-xs text-ink" aria-label="Tu código QR" />
        <p className="mt-3 break-all rounded-xl border border-line bg-ink px-3 py-2 text-xs text-bone-dim">{link}</p>
        <div className="mt-3 flex gap-2">
          <button type="button" className={btnSoft} onClick={() => void navigator.clipboard?.writeText(link).then(() => setMsg("Link copiado ✅"), () => setMsg("No pude copiar."))}>
            <Copy className="size-4" /> Copiar
          </button>
          {typeof navigator !== "undefined" && "share" in navigator ? (
            <button type="button" className={btnSoft} onClick={() => void navigator.share({ title: "PapuWhats", text: "Agrégame en PapuWhats", url: link }).catch(() => {})}>
              <Share2 className="size-4" /> Compartir
            </button>
          ) : null}
        </div>
        {msg ? <p className="mt-2 text-sm text-amber">{msg}</p> : null}
        <p className="mt-3 text-xs text-mute">Quien lo abra te manda solicitud de amistad y abre un chat contigo.</p>
      </div>
    </Sheet>
  );
}

/** Si la página llegó con ?agregar=nick, ofrece agregar a esa persona. */
export function AddFromUrl() {
  const me = usePapu((s) => s.sessionUserId);
  const openChat = usePapu((s) => s.openChat);
  const [nick, setNick] = useState<string | null>(() => addNickFromUrl());
  const [busy, run] = useBusy();
  const [err, setErr] = useState("");
  if (!nick || !me || !PapuApi.getToken()) return null;
  const close = () => {
    setNick(null);
    try {
      const u = new URL(window.location.href);
      u.searchParams.delete("agregar");
      window.history.replaceState(null, "", u.toString());
    } catch {
      /* nada */
    }
  };
  if (nick === me) {
    close();
    return null;
  }
  return (
    <Sheet title="Agregar contacto" onClose={close} icon={<UserPlus className="size-5 text-amber" />}>
      <div className="flex flex-col items-center text-center">
        <Avatar name={nick} tone="amber" size="lg" nick={nick} />
        <p className="mt-2 font-display text-xl">{nick}</p>
        <p className="mt-1 text-sm text-bone-dim">Te compartió su link de PapuWhats.</p>
        <button
          type="button"
          className={cn(btnMain, "mt-4 w-full")}
          disabled={busy}
          onClick={() =>
            run(async () => {
              try {
                await PapuApi.sendFriendRequest(nick);
              } catch (e: any) {
                setErr(e?.message || "");
              }
              openChat(nick);
              close();
            })
          }
        >
          <Users className="size-4" /> Agregar y escribir
        </button>
        {err ? <p className="mt-2 text-sm text-clay-bright">{err}</p> : null}
      </div>
    </Sheet>
  );
}

// ═══════════════ Responder y reaccionar a estados ═══════════════

export function StatusReplyBar({ owner, text, thumb, onSent }: { owner: string; text?: string; thumb?: string; onSent: (t: string) => void }) {
  const [msg, setMsg] = useState("");
  const [busy, run] = useBusy();
  const send = (body: string) =>
    run(async () => {
      const payload = JSON.stringify({ kind: "text", body, p4: { t: "st", ...(text ? { text: text.slice(0, 120) } : {}), ...(thumb ? { thumb } : {}) } });
      let sobre: string;
      try {
        sobre = await e2Preparar(owner, payload, usePapu.getState().sessionUserId);
      } catch (e) {
        return onSent((e as Error).message);
      }
      const r = await PapuApi.sendMessage(owner, sobre);
      onSent(r ? "Respuesta enviada a " + owner + " ✅" : "No pude enviar la respuesta.");
      setMsg("");
    });
  return (
    <div className="flex flex-col gap-2" onClick={(e) => e.stopPropagation()}>
      <div className="flex justify-center gap-2">
        {["😍", "😂", "🔥", "😮", "😢", "👏"].map((e) => (
          <button key={e} type="button" className="text-2xl transition active:scale-90" disabled={busy} onClick={() => void send(e)} aria-label={"Reaccionar " + e}>
            {e}
          </button>
        ))}
      </div>
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (msg.trim()) void send(msg.trim().slice(0, 1000));
        }}
      >
        <input className={cn(input, "h-11 bg-ink/80")} value={msg} onChange={(e) => setMsg(e.target.value)} placeholder={"Responder a " + owner} aria-label="Responder al estado" />
        <button type="submit" className={cn(btnMain, "h-11")} disabled={busy || !msg.trim()}>Enviar</button>
      </form>
    </div>
  );
}

// ═══════════════ Unirse a un grupo con aprobación ═══════════════

export function pendingJoinText(groupName: string) {
  return "Pediste entrar a " + groupName + ". Un admin tiene que aceptarte; te avisamos.";
}

