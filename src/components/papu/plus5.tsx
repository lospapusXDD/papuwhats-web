/**
 * PapuWhats · ideas 1-10 acordadas con Grok (reto 5): pantallas y tarjetas.
 *
 * 1 respuestas rápidas (/atajo) · 2 leer en voz alta · 3 grupos «solo menciones»
 * 4 recordatorio para todo el grupo · 5 oscuro de noche (en plus3, Tema)
 * 6 encuestas anónimas · 7 saltar a una fecha · 8 listas de difusión
 * 9 mensaje importante con confirmación de lectura · 10 aviso sin conexión
 */
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { AtSign, BellRing, CalendarDays, Check, Megaphone, Plus, Radio, Trash2, Volume2, WifiOff, Zap } from "lucide-react";
import { cn } from "@/lib/cn";
import { PapuApi } from "@/lib/papu/api";
import { Plus2, isGroupChatId } from "@/lib/papu/plus2";
import { e2Preparar } from "@/lib/papu/e2ee";
import { usePapu } from "@/lib/papu/store";
import type { Chat, Message } from "@/lib/papu/types";
import { Sheet } from "@/components/papu/plus2";
import { FormattedText } from "@/components/papu/thread-extras";
import {
  LIST_MAX,
  LIST_MEMBERS_MAX,
  QUICK_MAX,
  QUICK_TEXT_MAX,
  ackList,
  canSpeak,
  checkReminder,
  cleanQuickKey,
  dayStart,
  findByDate,
  matchQuick,
  newListId,
  speak,
  useApp5,
  useNet,
  useSpeaking,
  type QuickReply,
} from "@/lib/papu/plus5";

const btn = "inline-flex h-11 items-center justify-center gap-2 rounded-full px-5 text-sm font-semibold transition active:scale-[0.96] disabled:opacity-50";
const btnMain = cn(btn, "bg-amber text-ink");
const btnSoft = cn(btn, "border border-line bg-ink text-bone hover:border-amber");
const input = "h-12 w-full rounded-xl border border-line bg-ink px-4 text-base text-bone outline-none placeholder:text-mute focus:border-amber";
const area = "min-h-24 w-full rounded-xl border border-line bg-ink px-4 py-3 text-base text-bone outline-none placeholder:text-mute focus:border-amber";

function fmtWhen(at: number) {
  return new Date(at).toLocaleString("es-CO", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
}
function localInput(at: number) {
  const d = new Date(at);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

// ═══════════════ 1 · respuestas rápidas ═══════════════

/** Lista que sale arriba del cuadro cuando escribes "/". */
export function QuickReplyMenu({ query, onPick, onManage }: { query: string; onPick: (r: QuickReply) => void; onManage: () => void }) {
  const list = useApp5((s) => s.state.quick);
  const hits = matchQuick(list, query);
  return (
    <div className="mx-auto mb-2 max-w-3xl overflow-hidden rounded-2xl border border-line bg-panel-2 shadow-lg" role="listbox" aria-label="Respuestas rápidas">
      {hits.length ? (
        hits.map((r, i) => (
          <button
            key={r.k}
            type="button"
            role="option"
            aria-selected={i === 0}
            className={cn("flex w-full items-start gap-3 px-3 py-2 text-left text-sm hover:bg-ink", i === 0 && "bg-ink/60")}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => onPick(r)}
          >
            <span className="shrink-0 font-semibold text-amber">/{r.k}</span>
            <span className="line-clamp-2 text-bone-dim">{r.t}</span>
          </button>
        ))
      ) : (
        <p className="px-3 py-2 text-sm text-bone-dim">{list.length ? "Ninguna respuesta con ese atajo." : "Todavía no tienes respuestas rápidas."}</p>
      )}
      <button type="button" className="flex w-full items-center gap-2 border-t border-line px-3 py-2 text-left text-xs font-semibold text-amber hover:bg-ink" onMouseDown={(e) => e.preventDefault()} onClick={onManage}>
        <Zap className="size-3.5" aria-hidden="true" />
        Administrar respuestas rápidas
      </button>
    </div>
  );
}

export function QuickRepliesSheet({ onClose, initialText = "" }: { onClose: () => void; initialText?: string }) {
  const list = useApp5((s) => s.state.quick);
  const update = useApp5((s) => s.update);
  const [k, setK] = useState("");
  const [t, setT] = useState(initialText);
  const [err, setErr] = useState("");
  async function add(e: React.FormEvent) {
    e.preventDefault();
    const key = cleanQuickKey(k);
    if (!key) return setErr("El atajo lleva letras o números, hasta 20, sin espacios. Ej: saludo");
    if (!t.trim()) return setErr("Escribe el texto de la respuesta.");
    if (list.length >= QUICK_MAX && !list.some((r) => r.k === key)) return setErr("Puedes guardar hasta " + QUICK_MAX + ".");
    setErr("");
    const e2 = await update((s) => ({ ...s, quick: [{ k: key, t: t.slice(0, QUICK_TEXT_MAX) }, ...s.quick.filter((r) => r.k !== key)] }));
    if (e2) setErr(e2);
    setK("");
    setT("");
  }
  return (
    <Sheet title="Respuestas rápidas" icon={<Zap className="size-5 text-amber" />} onClose={onClose}>
      <p className="mb-3 text-sm text-bone-dim">En cualquier chat escribe <b>/</b> y el atajo, y toca la respuesta para ponerla en el cuadro.</p>
      <form onSubmit={add} className="flex flex-col gap-2">
        <input className={input} value={k} onChange={(e) => setK(e.target.value)} placeholder="Atajo (ej: saludo)" aria-label="Atajo" maxLength={21} />
        <textarea className={area} value={t} onChange={(e) => setT(e.target.value)} placeholder="Texto de la respuesta" aria-label="Texto de la respuesta" maxLength={QUICK_TEXT_MAX} />
        {err ? <p className="text-sm text-clay-bright">{err}</p> : null}
        <button type="submit" className={btnMain}>
          <Plus className="size-4" aria-hidden="true" />
          Guardar
        </button>
      </form>
      <div className="mt-4 flex flex-col gap-2">
        {list.map((r) => (
          <div key={r.k} className="flex items-start gap-3 rounded-2xl border border-line bg-ink p-3">
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-amber">/{r.k}</p>
              <p className="line-clamp-3 whitespace-pre-wrap text-sm text-bone-dim">{r.t}</p>
            </div>
            <button type="button" aria-label={"Borrar /" + r.k} className="inline-flex size-9 items-center justify-center rounded-full hover:bg-panel" onClick={() => void update((s) => ({ ...s, quick: s.quick.filter((x) => x.k !== r.k) }))}>
              <Trash2 className="size-4 text-mute" />
            </button>
          </div>
        ))}
        {!list.length ? <p className="text-center text-sm text-mute">Aún no hay ninguna.</p> : null}
      </div>
    </Sheet>
  );
}

// ═══════════════ 2 · leer en voz alta ═══════════════

export function ReadAloudButton({ message, onDone }: { message: Message; onDone: (err: string) => void }) {
  const speaking = useSpeaking((s) => s.id === message.id);
  if (!canSpeak()) return null;
  return (
    <button type="button" className="inline-flex h-10 items-center gap-2 rounded-full px-3 text-sm text-bone" onClick={() => onDone(speak(message.id, message.body))}>
      <Volume2 className="size-4" aria-hidden="true" />
      {speaking ? "Parar lectura" : "Leer en voz alta"}
    </button>
  );
}

// ═══════════════ 3 · solo menciones ═══════════════

export function useMentionsOnly(chatId: string | null) {
  const on = useApp5((s) => (chatId ? s.state.mentionsOnly.includes(chatId) : false));
  const update = useApp5((s) => s.update);
  const toggle = () => {
    if (!chatId || !isGroupChatId(chatId)) return Promise.resolve("");
    return update((s) => ({ ...s, mentionsOnly: on ? s.mentionsOnly.filter((c) => c !== chatId) : [...s.mentionsOnly, chatId] }));
  };
  return { on, toggle };
}

export function MentionsOnlyBadge() {
  return (
    <p className="mx-auto mb-2 flex w-fit items-center gap-1.5 rounded-full bg-ink px-3 py-1 text-xs text-bone-dim">
      <AtSign className="size-3.5 text-amber" aria-hidden="true" />
      Solo te avisa cuando te mencionan
    </p>
  );
}

// ═══════════════ 4 · recordatorio para todo el grupo ═══════════════

export function GroupReminderSheet({ chat, onClose, onSend }: { chat: Chat; onClose: () => void; onSend: (text: string, at: number) => Promise<string> }) {
  const [text, setText] = useState("");
  const [when, setWhen] = useState(() => localInput(Date.now() + 60 * 60_000));
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const at = new Date(when).getTime();
    const bad = checkReminder(text, at);
    if (bad) return setErr(bad);
    setBusy(true);
    const r = await onSend(text.trim().slice(0, 300), at);
    setBusy(false);
    if (r) return setErr(r);
    onClose();
  }
  return (
    <Sheet title="Recordatorio para todos" icon={<BellRing className="size-5 text-amber" />} onClose={onClose}>
      <p className="mb-3 text-sm text-bone-dim">
        Sale ahora una tarjeta en {chat.kind === "group" ? "el grupo" : "el chat"} y a la hora elegida llega un mensaje con aviso para {chat.kind === "group" ? "todos" : "los dos"}.
      </p>
      <form onSubmit={submit} className="flex flex-col gap-3">
        <input className={input} value={text} onChange={(e) => setText(e.target.value)} placeholder="¿De qué es? (ej: partida a las 9)" aria-label="Texto del recordatorio" maxLength={300} />
        <input type="datetime-local" className={input} value={when} onChange={(e) => setWhen(e.target.value)} aria-label="Fecha y hora" />
        {err ? <p className="text-sm text-clay-bright">{err}</p> : null}
        <button type="submit" className={btnMain} disabled={busy}>
          {busy ? "Guardando…" : "Crear recordatorio"}
        </button>
      </form>
    </Sheet>
  );
}

// ═══════════════ 7 · saltar a una fecha ═══════════════

export function JumpDateSheet({ messages, onJump, onClose }: { messages: Message[]; onJump: (id: string) => void; onClose: () => void }) {
  const today = localInput(Date.now()).slice(0, 10);
  const first = messages.length ? Math.min(...messages.map((m) => m.createdAt)) : Date.now();
  const [day, setDay] = useState(today);
  const [note, setNote] = useState("");
  function go(e: React.FormEvent) {
    e.preventDefault();
    const start = dayStart(day);
    if (start === null) return setNote("Elige una fecha.");
    const hit = findByDate(messages, start);
    if (!hit) return setNote("Este chat no tiene mensajes todavía.");
    if (hit.older) setNote("Aquí solo están cargados los mensajes desde el " + new Date(first).toLocaleDateString("es-CO", { day: "numeric", month: "long", year: "numeric" }) + ". Te llevé al más viejo.");
    else if (!hit.exact) setNote("Ese día no hubo mensajes. Te llevé al siguiente.");
    else setNote("");
    onJump(hit.id);
    if (hit.exact) onClose();
  }
  return (
    <Sheet title="Ir a una fecha" icon={<CalendarDays className="size-5 text-amber" />} onClose={onClose}>
      <form onSubmit={go} className="flex flex-col gap-3">
        <input type="date" className={input} value={day} max={today} min={localInput(first).slice(0, 10)} onChange={(e) => setDay(e.target.value)} aria-label="Fecha" />
        <div className="flex flex-wrap gap-2">
          {[
            ["Hoy", 0],
            ["Ayer", 1],
            ["Hace 1 semana", 7],
            ["Hace 1 mes", 30],
          ].map(([label, d]) => (
            <button key={label as string} type="button" className="h-9 rounded-full border border-line bg-ink px-3 text-sm text-bone-dim hover:border-amber" onClick={() => setDay(localInput(Date.now() - (d as number) * 86400_000).slice(0, 10))}>
              {label}
            </button>
          ))}
        </div>
        {note ? <p className="text-sm text-amber">{note}</p> : null}
        <button type="submit" className={btnMain}>
          Ir
        </button>
      </form>
    </Sheet>
  );
}

// ═══════════════ 8 · listas de difusión ═══════════════

export function BroadcastSheet({ onClose }: { onClose: () => void }) {
  const me = usePapu((s) => s.sessionUserId);
  const chats = usePapu((s) => (s.sessionUserId ? s.data[s.sessionUserId]?.chats : undefined));
  const broadcast = usePapu((s) => s.broadcastText);
  const lists = useApp5((s) => s.state.lists);
  const update = useApp5((s) => s.update);
  const contacts = useMemo(() => (chats ?? []).filter((c) => c.kind === "dm" && c.id !== me && c.id !== "valeria" && c.id !== "mateo").map((c) => c.id).sort((a, b) => a.localeCompare(b, "es")), [chats, me]);
  const [mode, setMode] = useState<"pick" | "new" | { id: string }>(lists.length ? "pick" : "new");
  const [name, setName] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const [text, setText] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const current = typeof mode === "object" ? lists.find((l) => l.id === mode.id) : undefined;

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return setMsg("Ponle un nombre a la lista.");
    if (!picked.length) return setMsg("Elige al menos un contacto.");
    if (lists.length >= LIST_MAX) return setMsg("Puedes tener hasta " + LIST_MAX + " listas.");
    const id = newListId();
    const err = await update((s) => ({ ...s, lists: [...s.lists, { id, name: name.trim().slice(0, 40), members: picked.slice(0, LIST_MEMBERS_MAX) }] }));
    setMsg(err);
    setName("");
    setPicked([]);
    setMode({ id });
  }
  async function send() {
    if (!current || !text.trim()) return;
    setBusy(true);
    setMsg("Enviando…");
    const n = await broadcast(text.trim(), current.members, current.name);
    setBusy(false);
    if (n === current.members.length) {
      setMsg("Enviado a " + n + (n === 1 ? " contacto ✅" : " contactos ✅"));
      setText("");
    } else setMsg("Llegó a " + n + " de " + current.members.length + ". Revisa tu conexión e inténtalo con los que faltan.");
  }

  if (!PapuApi.getToken()) {
    return (
      <Sheet title="Listas de difusión" icon={<Radio className="size-5 text-amber" />} onClose={onClose}>
        <p className="text-sm text-bone-dim">Inicia sesión con tu cuenta de PapusBank para usar las listas.</p>
      </Sheet>
    );
  }
  return (
    <Sheet title="Listas de difusión" icon={<Radio className="size-5 text-amber" />} onClose={onClose}>
      <p className="mb-3 text-sm text-bone-dim">Un mensaje a varios a la vez, sin crear grupo. Cada uno lo recibe en su chat contigo y no ve a los demás.</p>
      {mode === "pick" ? (
        <div className="flex flex-col gap-2">
          {lists.map((l) => (
            <div key={l.id} className="flex items-center gap-2 rounded-2xl border border-line bg-ink p-3">
              <button type="button" className="min-w-0 flex-1 text-left" onClick={() => setMode({ id: l.id })}>
                <span className="block font-semibold">{l.name}</span>
                <span className="block truncate text-xs text-mute">{l.members.length} · {l.members.join(", ")}</span>
              </button>
              <button type="button" aria-label={"Borrar la lista " + l.name} className="inline-flex size-9 items-center justify-center rounded-full hover:bg-panel" onClick={() => void update((s) => ({ ...s, lists: s.lists.filter((x) => x.id !== l.id) }))}>
                <Trash2 className="size-4 text-mute" />
              </button>
            </div>
          ))}
          <button type="button" className={btnSoft} onClick={() => setMode("new")}>
            <Plus className="size-4" aria-hidden="true" />
            Nueva lista
          </button>
        </div>
      ) : mode === "new" ? (
        <form onSubmit={save} className="flex flex-col gap-3">
          <input className={input} value={name} onChange={(e) => setName(e.target.value)} placeholder="Nombre (ej: Clan)" aria-label="Nombre de la lista" maxLength={40} />
          <p className="text-xs text-mute">Elige contactos ({picked.length}/{LIST_MEMBERS_MAX})</p>
          <div className="flex max-h-60 flex-col gap-1 overflow-y-auto">
            {contacts.map((nick) => {
              const on = picked.includes(nick);
              return (
                <button key={nick} type="button" className={cn("flex h-11 items-center justify-between rounded-xl px-3 text-left text-sm", on ? "bg-amber/15 text-bone" : "bg-ink text-bone-dim")} onClick={() => setPicked((p) => (on ? p.filter((x) => x !== nick) : p.length < LIST_MEMBERS_MAX ? [...p, nick] : p))}>
                  {nick}
                  {on ? <Check className="size-4 text-amber" aria-hidden="true" /> : null}
                </button>
              );
            })}
            {!contacts.length ? <p className="text-sm text-mute">No tienes chats con contactos todavía.</p> : null}
          </div>
          {msg ? <p className="text-sm text-clay-bright">{msg}</p> : null}
          <div className="flex gap-2">
            {lists.length ? (
              <button type="button" className={cn(btnSoft, "flex-1")} onClick={() => setMode("pick")}>
                Volver
              </button>
            ) : null}
            <button type="submit" className={cn(btnMain, "flex-1")}>
              Guardar lista
            </button>
          </div>
        </form>
      ) : current ? (
        <div className="flex flex-col gap-3">
          <p className="text-sm">
            <b>{current.name}</b> <span className="text-mute">· {current.members.length} contactos</span>
          </p>
          <textarea className={area} value={text} onChange={(e) => setText(e.target.value)} placeholder="Escribe el mensaje" aria-label="Mensaje para la lista" maxLength={4000} />
          {msg ? <p className="text-sm text-amber">{msg}</p> : null}
          <div className="flex gap-2">
            <button type="button" className={cn(btnSoft, "flex-1")} onClick={() => { setMode("pick"); setMsg(""); }}>
              Volver
            </button>
            <button type="button" className={cn(btnMain, "flex-1")} disabled={busy || !text.trim()} onClick={() => void send()}>
              <Megaphone className="size-4" aria-hidden="true" />
              Enviar a {current.members.length}
            </button>
          </div>
        </div>
      ) : (
        <button type="button" className={btnSoft} onClick={() => setMode("pick")}>
          Volver
        </button>
      )}
    </Sheet>
  );
}

// ═══════════════ 9 · mensaje importante ═══════════════

export function ImportantComposer({ onClose, onSend }: { onClose: () => void; onSend: (text: string) => void }) {
  const [text, setText] = useState("");
  return (
    <Sheet title="Mensaje importante" icon={<Zap className="size-5 text-amber" />} onClose={onClose}>
      <p className="mb-3 text-sm text-bone-dim">Sale resaltado y cada uno toca «Lo leí». Tú ves quién ya lo confirmó.</p>
      <textarea autoFocus className={area} value={text} onChange={(e) => setText(e.target.value)} placeholder="Escribe el mensaje" aria-label="Mensaje importante" maxLength={4000} />
      <button
        type="button"
        className={cn(btnMain, "mt-3 w-full")}
        disabled={!text.trim()}
        onClick={() => {
          onSend(text.trim());
          onClose();
        }}
      >
        Enviar como importante
      </button>
    </Sheet>
  );
}

export function ImportantCard({
  message,
  chat,
  author,
  me,
  marks,
  highlight,
  onAck,
}: {
  message: Message;
  chat: Chat;
  author: string;
  me: string;
  marks: { who: string; t: string; at: number }[];
  highlight: string;
  onAck: () => void;
}) {
  const acks = ackList(marks, author);
  const mine = message.author === "me";
  const iAcked = acks.some((a) => a.who === me);
  const [open, setOpen] = useState(false);
  return (
    <div className="mb-1 min-w-56 rounded-xl border border-amber/60 bg-amber/10 p-2" onClick={(e) => e.stopPropagation()}>
      <p className="mb-1 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-amber">
        <Zap className="size-3.5" aria-hidden="true" />
        Importante
      </p>
      <FormattedText text={message.body} highlight={highlight} me={me} />
      {mine ? (
        <div className="mt-2 text-xs text-bone-dim">
          <button type="button" className="font-semibold text-amber" onClick={() => setOpen((v) => !v)}>
            {acks.length
              ? chat.kind === "dm"
                ? "✅ Lo confirmó"
                : "✅ " + acks.length + (acks.length === 1 ? " confirmó que lo leyó" : " confirmaron que lo leyeron")
              : "⏳ Nadie lo ha confirmado todavía"}
          </button>
          {open && acks.length ? (
            <ul className="mt-1 flex flex-col gap-0.5">
              {acks.map((a) => (
                <li key={a.who}>
                  {a.who} · {new Date(a.at).toLocaleString("es-CO", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : iAcked ? (
        <p className="mt-2 text-xs text-bone-dim">✅ Confirmaste que lo leíste</p>
      ) : (
        <button type="button" className="mt-2 inline-flex h-9 items-center gap-1.5 rounded-full bg-amber px-4 text-sm font-semibold text-ink active:scale-[0.96]" onClick={onAck}>
          <Check className="size-4" aria-hidden="true" />
          Lo leí
        </button>
      )}
    </div>
  );
}

export function ReminderCard({ message, at, text, go }: { message: Message; at: number; text: string; go?: boolean }) {
  const past = Date.now() >= at;
  return (
    <div className={cn("mb-1 min-w-56 rounded-xl border p-2", go ? "border-amber bg-amber/15" : "border-line bg-ink/40")}>
      <p className="mb-1 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-amber">
        <BellRing className="size-3.5" aria-hidden="true" />
        {go ? "¡Es la hora!" : "Recordatorio para todos"}
      </p>
      <p className="whitespace-pre-wrap break-words text-sm">{text}</p>
      <p className="mt-1 text-xs text-bone-dim">
        {go ? fmtWhen(at) : past ? "Era para el " + fmtWhen(at) : "Llega el " + fmtWhen(at)}
        {message.author === "me" && !go ? " · lo creaste tú" : ""}
      </p>
    </div>
  );
}

export function BroadcastTag() {
  return (
    <span className="mb-1 flex items-center gap-1 text-xs italic text-bone-dim">
      <Radio className="size-3" aria-hidden="true" />
      Por lista de difusión
    </span>
  );
}

// ═══════════════ 6 · quién votó (encuestas normales) ═══════════════

export function PollVoters({ options, votes }: { options: string[]; votes: Map<string, number[]> | undefined }) {
  const [open, setOpen] = useState(false);
  if (!votes || !votes.size) return null;
  const by = options.map((_, i) => [...votes.entries()].filter(([, picks]) => picks.includes(i)).map(([who]) => (who === "__me__" ? "Tú" : who === "__them__" ? "Contacto" : who)));
  return (
    <div className="mt-1 text-xs" onClick={(e) => e.stopPropagation()}>
      <button type="button" className="font-semibold text-amber" onClick={() => setOpen((v) => !v)}>
        {open ? "Ocultar votos" : "Ver quién votó"}
      </button>
      {open ? (
        <ul className="mt-1 flex flex-col gap-1 text-bone-dim">
          {options.map((o, i) => (by[i].length ? <li key={i}><b className="text-bone">{o}:</b> {by[i].join(", ")}</li> : null))}
        </ul>
      ) : null}
    </div>
  );
}

// ═══════════════ 10 · sin conexión ═══════════════

export function ConnectionBanner() {
  const state = useNet((s) => s.state);
  const check = useNet((s) => s.check);
  const [busy, setBusy] = useState(false);
  const [back, setBack] = useState(false);
  const [prev, setPrev] = useState(state);
  useEffect(() => {
    if ((prev === "offline" || prev === "server") && state === "ok") {
      setBack(true);
      const t = window.setTimeout(() => setBack(false), 4000);
      setPrev(state);
      return () => window.clearTimeout(t);
    }
    setPrev(state);
  }, [state]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!PapuApi.getToken()) return null;
  if (back) {
    return (
      <aside role="status" className="relative z-30 flex items-center justify-center gap-2 border-b border-moss/40 bg-moss/20 px-4 py-1.5 text-xs text-bone">
        <Check className="size-4" aria-hidden="true" />
        Conexión de vuelta. Ya puedes enviar.
      </aside>
    );
  }
  if (state !== "offline" && state !== "server") return null;
  return (
    <aside role="alert" className="relative z-30 flex items-center justify-between gap-3 border-b border-clay/40 bg-clay/20 px-4 py-2 text-xs text-bone">
      <span className="flex items-center gap-2">
        <WifiOff className="size-4 shrink-0 text-clay-bright" aria-hidden="true" />
        {state === "offline"
          ? "No tienes internet. Los mensajes no salen hasta que vuelva."
          : "No hay conexión con el servidor de PapusBank (puede estar apagado o el túnel caído). Los mensajes no salen hasta que vuelva."}
      </span>
      <button
        type="button"
        disabled={busy}
        className="shrink-0 rounded-full border border-line bg-ink px-3 py-1 font-semibold hover:border-amber disabled:opacity-50"
        onClick={() => {
          setBusy(true);
          void check().finally(() => setBusy(false));
        }}
      >
        {busy ? "Revisando…" : "Reintentar"}
      </button>
    </aside>
  );
}

// ═══════════════ ajustes ═══════════════

export function Plus5Settings() {
  const me = usePapu((s) => s.sessionUserId);
  const nQuick = useApp5((s) => s.state.quick.length);
  const nLists = useApp5((s) => s.state.lists.length);
  const nMent = useApp5((s) => s.state.mentionsOnly.length);
  const [open, setOpen] = useState<null | "quick" | "lists">(null);
  if (!PapuApi.getToken() || !me) return null;
  const row = "flex w-full items-center justify-between gap-3 rounded-3xl border border-line bg-ink p-4 text-left";
  const title = (icon: ReactNode, t: string, sub: string) => (
    <span className="flex items-center gap-3">{icon}<span><span className="block font-semibold">{t}</span><span className="block text-sm text-mute">{sub}</span></span></span>
  );
  return (
    <>
      <button type="button" className={row} onClick={() => setOpen("quick")}>{title(<Zap className="size-5 text-amber" />, "Respuestas rápidas", nQuick ? nQuick + " guardadas · escribe / en un chat" : "Escribe / en un chat y elige una")}</button>
      <button type="button" className={row} onClick={() => setOpen("lists")}>{title(<Radio className="size-5 text-amber" />, "Listas de difusión", nLists ? nLists + (nLists === 1 ? " lista" : " listas") : "Un mensaje a varios sin crear grupo")}</button>
      {nMent ? <div className={row}>{title(<AtSign className="size-5 text-amber" />, "Grupos en solo menciones", nMent + (nMent === 1 ? " grupo" : " grupos") + " · se cambia en el menú ⋮ del grupo")}</div> : null}
      {open === "quick" ? <QuickRepliesSheet onClose={() => setOpen(null)} /> : null}
      {open === "lists" ? <BroadcastSheet onClose={() => setOpen(null)} /> : null}
    </>
  );
}

/** Programa el aviso de la hora en el servidor y manda la tarjeta al chat. */
export function useScheduleReminder(chat: Chat | undefined, sendStructured: (m: { kind: "text"; body: string; p4: any }) => Promise<boolean>) {
  return async (text: string, at: number): Promise<string> => {
    if (!chat) return "Abre un chat primero.";
    if (!PapuApi.getToken()) return "Esto necesita el servidor. Inicia sesión con tu cuenta.";
    const go = JSON.stringify({ kind: "text", body: "⏰ Recordatorio: " + text, p4: { t: "rem", at, text, go: true } });
    let sobre: string;
    try {
      sobre = await e2Preparar(chat.id, go, usePapu.getState().sessionUserId);
    } catch (e) {
      return (e as Error).message;
    }
    const r = await Plus2.schedule(chat.id, sobre, new Date(at));
    if (!r.ok) return r.notReady ? "Los mensajes programados todavía no están en el servidor." : r.error;
    const ok = await sendStructured({ kind: "text", body: "⏰ Recordatorio para el " + fmtWhen(at) + ": " + text, p4: { t: "rem", at, text } });
    return ok ? "" : "Quedó programado, pero no pude mandar la tarjeta al chat.";
  };
}

