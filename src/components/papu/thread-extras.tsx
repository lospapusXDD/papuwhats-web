import { useEffect, useRef, useState, type ReactNode } from "react";
import { BadgeCheck, BarChart3, ChevronDown, ChevronUp, Coins, Plus, Search, Trash2, X } from "lucide-react";
import { cn } from "@/lib/cn";
import { PapuApi } from "@/lib/papu/api";
import { cleanPoll, formatPPC, formatText, POLL_MAX_OPTIONS, type PollTally, type ReactionSummary } from "@/lib/papu/extras";
import { MENTION_RE } from "@/lib/papu/plus3";
import { useStyle } from "@/lib/papu/style";
import type { Message } from "@/lib/papu/types";

// ─────────────────────────── Texto con formato ───────────────────────────

/** Reto 3: las menciones @nick se pintan; la mía resalta más. */
function WithMentions({ text, query, me }: { text: string; query?: string; me?: string | null }) {
  const parts: ReactNode[] = [];
  let last = 0;
  for (const m of text.matchAll(MENTION_RE)) {
    const start = (m.index ?? 0) + m[1].length;
    if (start > last) parts.push(<Highlight key={"t" + last} text={text.slice(last, start)} query={query} />);
    const nick = m[2];
    const mine = !!me && nick.toLowerCase() === me.toLowerCase();
    const isAll = nick.toLowerCase() === "todos";
    parts.push(
      <span key={"m" + start} className={cn("font-semibold text-amber", (mine || isAll) && "rounded bg-amber/20 px-0.5")}>
        @{nick}
      </span>,
    );
    last = start + nick.length + 1;
  }
  if (!parts.length) return <Highlight text={text} query={query} />;
  if (last < text.length) parts.push(<Highlight key={"t" + last} text={text.slice(last)} query={query} />);
  return <>{parts}</>;
}

export function FormattedText({ text, highlight, me }: { text: string; highlight?: string; me?: string | null }) {
  const tokens = formatText(text);
  return (
    <span className="block text-sm text-pretty whitespace-pre-wrap break-words">
      {tokens.map((tok, i) => {
        const inner = <Highlight text={tok.v} query={highlight} />;
        switch (tok.t) {
          case "bold":
            return <strong key={i}>{inner}</strong>;
          case "italic":
            return <em key={i}>{inner}</em>;
          case "strike":
            return <s key={i}>{inner}</s>;
          case "mono":
            return (
              <code key={i} className="rounded bg-ink/50 px-1 font-mono text-[0.85em]">
                {inner}
              </code>
            );
          case "link":
            return (
              <a
                key={i}
                href={tok.href}
                target="_blank"
                rel="noopener noreferrer nofollow"
                onClick={(event) => event.stopPropagation()}
                className="text-amber underline underline-offset-2 break-all"
              >
                {inner}
              </a>
            );
          default:
            return (
              <span key={i}>
                <WithMentions text={tok.v} query={highlight} me={me} />
              </span>
            );
        }
      })}
    </span>
  );
}

function Highlight({ text, query }: { text: string; query?: string }) {
  const q = query?.trim();
  if (!q) return <>{text}</>;
  const lower = text.toLowerCase();
  const needle = q.toLowerCase();
  const parts: ReactNode[] = [];
  let from = 0;
  let idx = lower.indexOf(needle, from);
  while (idx !== -1) {
    if (idx > from) parts.push(text.slice(from, idx));
    parts.push(
      <mark key={idx} className="rounded bg-amber px-0.5 text-ink">
        {text.slice(idx, idx + needle.length)}
      </mark>,
    );
    from = idx + needle.length;
    idx = lower.indexOf(needle, from);
  }
  if (from < text.length) parts.push(text.slice(from));
  return <>{parts}</>;
}

// ─────────────────────────── Reacciones ───────────────────────────

export function ReactionChips({ reactions, onToggle }: { reactions: ReactionSummary[]; onToggle: (emoji: string) => void }) {
  if (!reactions.length) return null;
  return (
    <span className="mt-1 flex flex-wrap gap-1">
      {reactions.map((r) => (
        <button
          key={r.emoji}
          type="button"
          title={r.who.join(", ")}
          aria-label={`${r.emoji} ${r.count}${r.mine ? ", tu reacción" : ""}`}
          onClick={(event) => {
            event.stopPropagation();
            onToggle(r.emoji);
          }}
          className={cn(
            "inline-flex h-6 items-center gap-1 rounded-full border px-2 text-xs transition active:scale-95",
            r.mine ? "border-amber bg-amber/20 text-bone" : "border-line bg-ink/60 text-bone-dim",
          )}
        >
          <span>{r.emoji}</span>
          {r.count > 1 ? <span className="tabular-nums">{r.count}</span> : null}
        </button>
      ))}
    </span>
  );
}

export function QuickReactions({ current, onPick, onMore }: { current: string; onPick: (emoji: string) => void; onMore: () => void }) {
  const quick = useStyle((s) => s.prefs.quick);
  return (
    <div className="flex items-center gap-1" role="group" aria-label="Reaccionar">
      {quick.map((emoji) => (
        <button
          key={emoji}
          type="button"
          aria-label={`Reaccionar ${emoji}`}
          aria-pressed={current === emoji}
          onClick={() => onPick(emoji)}
          className={cn(
            "inline-flex size-9 items-center justify-center rounded-full text-lg transition active:scale-90",
            current === emoji ? "bg-amber/25 ring-1 ring-amber" : "hover:bg-ink",
          )}
        >
          {emoji}
        </button>
      ))}
      <button
        type="button"
        aria-label="Más emojis"
        onClick={onMore}
        className="inline-flex size-9 items-center justify-center rounded-full text-bone-dim hover:bg-ink hover:text-bone"
      >
        <Plus className="size-4" />
      </button>
    </div>
  );
}

// ─────────────────────────── Selector de emojis ───────────────────────────

/**
 * Selector completo de emojis (emoji-picker-element, Apache-2.0). Se carga
 * solo cuando se abre, en español, y guarda los datos en el navegador para
 * funcionar sin conexión la siguiente vez.
 */
export function EmojiPicker({ onPick, onClose }: { onPick: (emoji: string) => void; onClose: () => void }) {
  const host = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);
  const pickRef = useRef(onPick);
  pickRef.current = onPick;

  useEffect(() => {
    let alive = true;
    let picker: HTMLElement | null = null;
    const handler = (event: Event) => {
      const unicode = (event as CustomEvent<{ unicode?: string }>).detail?.unicode;
      if (unicode) pickRef.current(unicode);
    };
    void (async () => {
      try {
        const [{ Picker }, es] = await Promise.all([import("emoji-picker-element"), import("emoji-picker-element/i18n/es.js")]);
        if (!alive || !host.current) return;
        picker = new Picker({
          locale: "es",
          // Datos en español servidos desde la propia web (CLDR, vía emoji-picker-element-data).
          dataSource: new URL("emoji-es.json", document.baseURI).href,
          i18n: es.default,
        }) as unknown as HTMLElement;
        picker.classList.add("papu-emoji-picker");
        picker.addEventListener("emoji-click", handler);
        host.current.appendChild(picker);
      } catch {
        if (alive) setFailed(true);
      }
    })();
    return () => {
      alive = false;
      picker?.removeEventListener("emoji-click", handler);
      picker?.remove();
    };
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="absolute bottom-14 left-0 z-30 overflow-hidden rounded-2xl border border-line bg-panel-2 shadow-2xl" onClick={(e) => e.stopPropagation()}>
      <div className="flex items-center justify-between px-3 py-2 text-xs text-bone-dim">
        <span>Emojis</span>
        <button type="button" aria-label="Cerrar emojis" onClick={onClose}>
          <X className="size-4" />
        </button>
      </div>
      {failed ? (
        <div className="grid w-72 grid-cols-8 gap-1 p-2">
          {FALLBACK_EMOJIS.map((emoji) => (
            <button key={emoji} type="button" className="rounded-lg p-1 text-xl hover:bg-ink" onClick={() => onPick(emoji)}>
              {emoji}
            </button>
          ))}
        </div>
      ) : (
        <div ref={host} className="min-h-24 min-w-72" />
      )}
    </div>
  );
}

const FALLBACK_EMOJIS = "😀 😂 🤣 😊 😍 😘 😎 🤔 😅 😭 😡 🥺 😴 🤯 🥳 😇 👍 👎 👏 🙏 💪 🤝 👀 🔥 ❤️ 💔 💯 ✨ 🎉 💸 🪙 🏆".split(" ");

// ─────────────────────────── Encuestas ───────────────────────────

function closeLabel(at: number) {
  const d = new Date(at);
  const today = new Date().toDateString() === d.toDateString();
  const hm = d.toLocaleTimeString("es-CO", { hour: "numeric", minute: "2-digit" });
  return today ? "hoy, " + hm : d.toLocaleDateString("es-CO", { day: "numeric", month: "short" }) + ", " + hm;
}

export function PollCard({
  poll,
  tally,
  onVote,
  onClosePoll,
  votersSlot,
}: {
  poll: Message;
  tally: PollTally;
  onVote: (option: number, picks?: number[]) => void;
  onClosePoll?: () => void;
  /** Reto 5: lista de quién votó (no sale en las anónimas). */
  votersSlot?: ReactNode;
}) {
  const anon = poll.p4?.t === "anon";
  const options = poll.options ?? [];
  const multi = !!poll.multi;
  const closed = tally.closed;
  const max = Math.max(1, ...tally.counts);
  function press(i: number) {
    if (closed) return;
    if (!multi) {
      onVote(tally.mine === i ? -1 : i);
      return;
    }
    const set = new Set<number>(tally.minePicks);
    if (set.has(i)) set.delete(i);
    else set.add(i);
    const picks = [...set].sort((a, b) => a - b);
    onVote(picks.length ? picks[0] : -1, picks);
  }
  return (
    <div className="mb-1 min-w-56" onClick={(event) => event.stopPropagation()}>
      <p className="mb-1 flex items-start gap-2 text-sm font-semibold">
        <BarChart3 className="mt-0.5 size-4 shrink-0 text-amber" aria-hidden="true" />
        <span className="text-pretty break-words">{poll.body}</span>
      </p>
      <p className="mb-2 text-xs text-bone-dim">{anon ? "🕶️ Anónima · " : ""}{closed ? "Encuesta cerrada" : multi ? "Puedes elegir varias" : "Elige una"}</p>
      <div className="flex flex-col gap-1.5" role={multi ? "group" : "radiogroup"} aria-label="Opciones de la encuesta">
        {options.map((opt, i) => {
          const count = tally.counts[i] ?? 0;
          const pct = tally.voters ? Math.round((count / tally.voters) * 100) : 0;
          const mine = tally.minePicks.includes(i);
          const winner = closed && count > 0 && count === max;
          return (
            <button
              key={i}
              type="button"
              role={multi ? "checkbox" : "radio"}
              aria-checked={mine}
              disabled={closed}
              onClick={() => press(i)}
              className={cn(
                "relative overflow-hidden rounded-xl border px-3 py-2 text-left text-sm transition active:scale-[0.98] disabled:cursor-default disabled:active:scale-100",
                mine ? "border-amber" : winner ? "border-bone-dim" : "border-line",
              )}
            >
              <span className="absolute inset-y-0 left-0 bg-amber/20 transition-[width] duration-300" style={{ width: `${pct}%` }} aria-hidden="true" />
              <span className="relative flex items-center justify-between gap-3">
                <span className="flex min-w-0 items-center gap-2">
                  <span className={cn("size-3.5 shrink-0 border", multi ? "rounded" : "rounded-full", mine ? "border-amber bg-amber" : "border-bone-dim")} />
                  <span className="break-words">{opt}</span>
                  {winner ? <span aria-label="Ganadora">🏆</span> : null}
                </span>
                <span className="shrink-0 text-xs tabular-nums text-bone-dim">{count}</span>
              </span>
            </button>
          );
        })}
      </div>
      <p className="mt-2 text-xs text-bone-dim">
        {tally.voters === 1 ? "1 persona votó" : `${tally.voters} personas votaron`}
        {!closed && tally.closesAt ? " · cierra " + closeLabel(tally.closesAt) : ""}
        {closed && tally.closesAt ? " · cerró " + closeLabel(tally.closesAt) : ""}
        {!closed && tally.mine >= 0 && !multi ? " · toca tu opción otra vez para quitar el voto" : ""}
      </p>
      {!anon && votersSlot ? votersSlot : null}
      {!closed && onClosePoll && poll.author === "me" ? (
        <button type="button" className="mt-2 text-xs font-semibold text-amber" onClick={onClosePoll}>
          Cerrar encuesta ya
        </button>
      ) : null}
    </div>
  );
}

const CLOSE_CHOICES = [
  { id: "none", label: "Sin cierre", ms: 0 },
  { id: "1h", label: "En 1 hora", ms: 3600_000 },
  { id: "24h", label: "En 24 horas", ms: 86400_000 },
  { id: "3d", label: "En 3 días", ms: 3 * 86400_000 },
  { id: "1w", label: "En 1 semana", ms: 7 * 86400_000 },
  { id: "custom", label: "Elegir fecha", ms: -1 },
] as const;

export function PollComposer({
  onCreate,
  onClose,
}: {
  onCreate: (question: string, options: string[], extra?: { multi?: boolean; closesAt?: number; anon?: boolean }) => void;
  onClose: () => void;
}) {
  const [anon, setAnon] = useState(false);
  const [question, setQuestion] = useState("");
  const [options, setOptions] = useState(["", ""]);
  const [error, setError] = useState("");
  const [multi, setMulti] = useState(false);
  const [closeId, setCloseId] = useState<(typeof CLOSE_CHOICES)[number]["id"]>("none");
  const [customAt, setCustomAt] = useState("");

  function submit(event: React.FormEvent) {
    event.preventDefault();
    const clean = cleanPoll(question, options);
    if (!clean) {
      setError("Escribe la pregunta y al menos 2 opciones distintas.");
      return;
    }
    let closesAt: number | undefined;
    const choice = CLOSE_CHOICES.find((c) => c.id === closeId);
    if (choice && choice.ms > 0) closesAt = Date.now() + choice.ms;
    if (choice && choice.ms < 0) {
      const t = new Date(customAt).getTime();
      if (!Number.isFinite(t) || t < Date.now() + 5 * 60_000 || t > Date.now() + 30 * 86400_000) {
        setError("Elige un cierre entre 5 minutos y 30 días desde ahora.");
        return;
      }
      closesAt = t;
    }
    onCreate(clean.question, clean.options, { multi, closesAt, anon });
    onClose();
  }

  return (
    <Modal title="Nueva encuesta" onClose={onClose}>
      <form onSubmit={submit} className="flex flex-col gap-3">
        <input
          autoFocus
          value={question}
          maxLength={200}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="Pregunta"
          aria-label="Pregunta de la encuesta"
          className="h-11 rounded-xl border border-line bg-ink px-3 text-base outline-none focus:border-amber"
        />
        {options.map((opt, i) => (
          <div key={i} className="flex items-center gap-2">
            <input
              value={opt}
              maxLength={100}
              onChange={(e) => setOptions((list) => list.map((o, j) => (j === i ? e.target.value : o)))}
              placeholder={`Opción ${i + 1}`}
              aria-label={`Opción ${i + 1}`}
              className="h-10 flex-1 rounded-xl border border-line bg-ink px-3 text-sm outline-none focus:border-amber"
            />
            {options.length > 2 ? (
              <button type="button" aria-label={`Quitar opción ${i + 1}`} onClick={() => setOptions((list) => list.filter((_, j) => j !== i))}>
                <Trash2 className="size-4 text-mute" />
              </button>
            ) : null}
          </div>
        ))}
        {options.length < POLL_MAX_OPTIONS ? (
          <button type="button" className="self-start text-sm font-semibold text-amber" onClick={() => setOptions((list) => list.concat(""))}>
            + Añadir opción
          </button>
        ) : null}
        <label className="flex items-center justify-between gap-3 rounded-xl border border-line px-3 py-2 text-sm">
          <span>Permitir varias respuestas</span>
          <input type="checkbox" checked={multi} onChange={(e) => setMulti(e.target.checked)} className="size-4 accent-amber" />
        </label>
        <label className="flex items-center justify-between gap-3 rounded-xl border border-line px-3 py-2 text-sm">
          <span>
            Anónima
            <span className="block text-xs text-mute">Nadie del chat ve quién votó qué, solo los totales</span>
          </span>
          <input type="checkbox" checked={anon} onChange={(e) => setAnon(e.target.checked)} className="size-4 accent-amber" />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          <span className="text-bone-dim">Cierre de la encuesta</span>
          <select
            value={closeId}
            onChange={(e) => setCloseId(e.target.value as (typeof CLOSE_CHOICES)[number]["id"])}
            className="h-10 rounded-xl border border-line bg-ink px-3 text-sm outline-none focus:border-amber"
          >
            {CLOSE_CHOICES.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </select>
        </label>
        {closeId === "custom" ? (
          <input
            type="datetime-local"
            value={customAt}
            onChange={(e) => setCustomAt(e.target.value)}
            aria-label="Fecha y hora de cierre"
            className="h-10 rounded-xl border border-line bg-ink px-3 text-sm outline-none focus:border-amber"
          />
        ) : null}
        {error ? <p className="text-sm text-clay-bright">{error}</p> : null}
        <button type="submit" className="h-11 rounded-full bg-amber font-semibold text-ink active:scale-[0.98]">
          Enviar encuesta
        </button>
      </form>
    </Modal>
  );
}

// ─────────────────────────── Pagos en PPC ───────────────────────────

export function PaymentCard({ message, chatTitle, myNick }: { message: Message; chatTitle: string; myNick: string | null }) {
  const mine = message.author === "me";
  const [verified, setVerified] = useState<boolean | null>(null);
  const [checking, setChecking] = useState(false);
  const [checkFailed, setCheckFailed] = useState(false);

  async function verify(event: React.MouseEvent) {
    event.stopPropagation();
    if (!myNick || checking) return;
    setChecking(true);
    const sender = message.senderName || chatTitle;
    const found = await PapuApi.findIncomingTransfer(sender, myNick, message.amount ?? 0, message.createdAt);
    setVerified(found);
    setCheckFailed(found === null);
    setChecking(false);
  }

  return (
    <div className="mb-1 min-w-52 rounded-xl bg-ink/40 p-3">
      <p className="flex items-center gap-2 text-xs font-semibold tracking-wide text-amber uppercase">
        <Coins className="size-4" aria-hidden="true" />
        {mine ? `Enviaste a ${chatTitle}` : "Te envió PPC"}
      </p>
      <p className="mt-1 font-display text-2xl tabular-nums">{formatPPC(message.amount ?? 0)}</p>
      {message.body ? <p className="mt-1 text-sm text-bone-dim break-words">{message.body}</p> : null}
      {!mine ? (
        verified === true ? (
          <p className="mt-2 flex items-center gap-1 text-xs text-amber">
            <BadgeCheck className="size-4" /> Confirmado en tus movimientos de PapusBank
          </p>
        ) : verified === false ? (
          <p className="mt-2 text-xs text-clay-bright">No aparece en tus movimientos. Revisa tu saldo antes de dar el pago por hecho.</p>
        ) : (
          <span className="mt-2 block">
            <button type="button" onClick={verify} disabled={checking} className="text-xs font-semibold text-amber underline underline-offset-2">
              {checking ? "Revisando…" : "Comprobar en PapusBank"}
            </button>
            {checkFailed && !checking ? <span className="mt-1 block text-xs text-bone-dim">No pude revisar el banco ahora. Intenta en un rato.</span> : null}
          </span>
        )
      ) : null}
    </div>
  );
}

export function PaymentComposer({
  to,
  onSend,
  onClose,
}: {
  to: string;
  onSend: (amount: number, note: string) => Promise<{ ok: true } | { ok: false; error: string }>;
  onClose: () => void;
}) {
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [step, setStep] = useState<"form" | "confirm">("form");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [balance, setBalance] = useState<number | null>(null);
  const amt = Math.floor(Number(amount) || 0);

  useEffect(() => {
    const nick = localStorage.getItem("papuwhats_nick");
    if (nick && PapuApi.getToken()) void PapuApi.getBalance(nick).then(setBalance);
  }, []);

  async function confirm() {
    if (busy) return;
    setBusy(true);
    setError("");
    const res = await onSend(amt, note);
    setBusy(false);
    if (res.ok) onClose();
    else {
      setError(res.error);
      setStep("form");
    }
  }

  return (
    <Modal title={`Enviar PPC a ${to}`} onClose={onClose}>
      {step === "form" ? (
        <form
          className="flex flex-col gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            if (amt < 1) {
              setError("Escribe una cantidad mayor que 0.");
              return;
            }
            if (balance !== null && amt > balance) {
              setError("No te alcanza: tienes " + formatPPC(balance) + ".");
              return;
            }
            setError("");
            setStep("confirm");
          }}
        >
          {balance !== null ? <p className="text-sm text-bone-dim">Tu saldo: {formatPPC(balance)}</p> : null}
          <input
            autoFocus
            inputMode="numeric"
            value={amount}
            onChange={(e) => setAmount(e.target.value.replace(/[^\d]/g, "").slice(0, 12))}
            placeholder="Cantidad de PPC"
            aria-label="Cantidad de PPC"
            className="h-12 rounded-xl border border-line bg-ink px-3 text-lg tabular-nums outline-none focus:border-amber"
          />
          <input
            value={note}
            maxLength={120}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Nota (opcional)"
            aria-label="Nota del envío"
            className="h-10 rounded-xl border border-line bg-ink px-3 text-sm outline-none focus:border-amber"
          />
          {error ? <p className="text-sm text-clay-bright">{error}</p> : null}
          <button type="submit" className="h-11 rounded-full bg-amber font-semibold text-ink active:scale-[0.98]">
            Continuar
          </button>
        </form>
      ) : (
        <div className="flex flex-col gap-3">
          <p className="text-sm text-bone-dim">Vas a enviar</p>
          <p className="font-display text-3xl tabular-nums">{formatPPC(amt)}</p>
          <p className="text-sm">
            a <strong>{to}</strong>
            {note.trim() ? <> · “{note.trim()}”</> : null}
          </p>
          <p className="text-xs text-mute">El banco puede cobrar comisión según tu rango. El envío no se puede deshacer.</p>
          <div className="flex gap-2">
            <button type="button" className="h-11 flex-1 rounded-full border border-line text-sm" onClick={() => setStep("form")} disabled={busy}>
              Cambiar
            </button>
            <button type="button" className="h-11 flex-1 rounded-full bg-amber font-semibold text-ink disabled:opacity-60" onClick={() => void confirm()} disabled={busy}>
              {busy ? "Enviando…" : "Enviar"}
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
}

// ─────────────────────────── Buscar en el chat ───────────────────────────

export function ChatSearchBar({
  query,
  onQuery,
  index,
  total,
  onPrev,
  onNext,
  onClose,
}: {
  query: string;
  onQuery: (q: string) => void;
  index: number;
  total: number;
  onPrev: () => void;
  onNext: () => void;
  onClose: () => void;
}) {
  return (
    <div className="flex items-center gap-2 border-b border-line bg-panel px-3 py-2">
      <Search className="size-4 shrink-0 text-mute" aria-hidden="true" />
      <input
        autoFocus
        value={query}
        onChange={(e) => onQuery(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") (e.shiftKey ? onPrev : onNext)();
          if (e.key === "Escape") onClose();
        }}
        placeholder="Buscar en este chat"
        aria-label="Buscar en este chat"
        className="h-9 min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-mute"
      />
      <span className="shrink-0 text-xs tabular-nums text-bone-dim" aria-live="polite">
        {query.trim() ? (total ? `${index + 1} de ${total}` : "Sin resultados") : ""}
      </span>
      <button type="button" aria-label="Resultado anterior" disabled={!total} onClick={onPrev} className="inline-flex size-8 items-center justify-center rounded-full disabled:opacity-40">
        <ChevronUp className="size-4" />
      </button>
      <button type="button" aria-label="Resultado siguiente" disabled={!total} onClick={onNext} className="inline-flex size-8 items-center justify-center rounded-full disabled:opacity-40">
        <ChevronDown className="size-4" />
      </button>
      <button type="button" aria-label="Cerrar búsqueda" onClick={onClose} className="inline-flex size-8 items-center justify-center rounded-full">
        <X className="size-4" />
      </button>
    </div>
  );
}

// ─────────────────────────── Edición ───────────────────────────

export function EditBar({ original, onSave, onCancel }: { original: string; onSave: (body: string) => void; onCancel: () => void }) {
  const [value, setValue] = useState(original);
  return (
    <div className="mx-auto mb-2 flex max-w-3xl items-end gap-2 rounded-xl border-l-4 border-amber bg-ink px-3 py-2">
      <div className="min-w-0 flex-1">
        <p className="text-xs font-semibold text-amber">Editar mensaje</p>
        <textarea
          autoFocus
          rows={1}
          value={value}
          aria-label="Texto editado"
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              if (value.trim() && value.trim() !== original.trim()) onSave(value);
              else onCancel();
            }
            if (e.key === "Escape") onCancel();
          }}
          className="mt-1 max-h-32 w-full resize-none bg-transparent text-sm outline-none"
        />
      </div>
      <button type="button" className="text-sm text-bone-dim" onClick={onCancel}>
        Cancelar
      </button>
      <button
        type="button"
        className="rounded-full bg-amber px-3 py-1.5 text-sm font-semibold text-ink disabled:opacity-50"
        disabled={!value.trim() || value.trim() === original.trim()}
        onClick={() => onSave(value)}
      >
        Guardar
      </button>
    </div>
  );
}

// ─────────────────────────── Modal simple ───────────────────────────

export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-ink/80 p-3 sm:items-center" onClick={onClose} role="presentation">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="w-full max-w-md rounded-3xl border border-line bg-panel p-4 shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="mb-3 flex items-center justify-between">
          <p className="font-semibold">{title}</p>
          <button type="button" aria-label="Cerrar" onClick={onClose} className="inline-flex size-9 items-center justify-center rounded-full hover:bg-ink">
            <X className="size-4" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

