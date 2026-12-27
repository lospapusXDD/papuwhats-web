/**
 * Pantallas de las funciones nuevas de PapuWhats (reto 2).
 */
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Ban, Bell, BellOff, CalendarClock, Clock, Crown, Eye, Flag, LogOut, Pin, Star, Timer, Trash2, UserMinus, UserPlus, Users, X } from "lucide-react";
import { cn } from "@/lib/cn";
import { PapuApi } from "@/lib/papu/api";
import { refreshGroupsNow, usePapu } from "@/lib/papu/store";
import { e2Preparar, e2Reportar } from "@/lib/papu/e2ee";
import {
  EPHEMERAL_OPTIONS,
  Plus2,
  ephemeralLabel,
  groupChatId,
  groupIdOf,
  isGroupChatId,
  validateScheduleTime,
  type ApiGroupMember,
  type ApiScheduled,
} from "@/lib/papu/plus2";
import {
  disablePush,
  enablePush,
  isBlocked,
  loadStarred,
  setBlocked,
  setEphemeral,
  setShowLastSeen,
  togglePinMessage,
  useLive,
} from "@/lib/papu/plus2-live";
import { Avatar } from "@/components/papu/avatar";
import type { Chat } from "@/lib/papu/types";

const NICK_RE = /^[A-Za-z0-9_.\-áéíóúÁÉÍÓÚñÑüÜ]{1,40}$/;

export function Sheet({ title, onClose, children, icon }: { title: string; onClose: () => void; children: ReactNode; icon?: ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink/70 p-3 sm:items-center" role="presentation" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label={title} className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-3xl border border-line bg-panel p-5 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 className="flex items-center gap-2 font-display text-xl">{icon}{title}</h2>
          <button type="button" aria-label="Cerrar" className="inline-flex size-10 items-center justify-center rounded-full hover:bg-ink" onClick={onClose}>
            <X className="size-5" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

const btn = "inline-flex h-11 items-center justify-center gap-2 rounded-full px-5 text-sm font-semibold transition active:scale-[0.96] disabled:opacity-50";
const btnMain = cn(btn, "bg-amber text-ink");
const btnSoft = cn(btn, "border border-line bg-ink text-bone hover:border-amber");
const input = "h-12 w-full rounded-xl border border-line bg-ink px-4 text-base text-bone outline-none placeholder:text-mute focus:border-amber";

function useBusy() {
  const [busy, setBusy] = useState(false);
  const run = async (fn: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    try { await fn(); } finally { setBusy(false); }
  };
  return [busy, run] as const;
}

// ═══════════════ PW6 · barra de mensajes fijados ═══════════════
export function PinnedBar({ chatId, onJump }: { chatId: string; onJump: (messageId: string) => void }) {
  const pins = useLive((s) => s.pins[chatId]) || [];
  const [idx, setIdx] = useState(0);
  if (!pins.length) return null;
  const pin = pins[Math.min(idx, pins.length - 1)];
  let preview = String(pin.msg || "");
  try {
    const p = JSON.parse(preview);
    if (p && typeof p === "object") preview = typeof p.body === "string" && p.body ? p.body : p.kind === "image" ? "📷 Foto" : p.kind === "voice" ? "🎙️ Nota de voz" : "Mensaje";
  } catch { /* texto normal */ }
  return (
    <button
      type="button"
      className="flex w-full items-center gap-3 border-b border-line bg-panel px-4 py-2 text-left"
      onClick={() => {
        onJump(String(pin.message_id));
        setIdx((i) => (i + 1) % pins.length);
      }}
      aria-label="Ir al mensaje fijado"
    >
      <Pin className="size-4 shrink-0 text-amber" aria-hidden="true" />
      <span className="min-w-0 flex-1">
        <span className="block text-xs font-semibold text-amber">Fijado{pins.length > 1 ? ` ${Math.min(idx, pins.length - 1) + 1}/${pins.length}` : ""}</span>
        <span className="block truncate text-sm text-bone-dim">{pin.from_nick}: {preview.slice(0, 120)}</span>
      </span>
    </button>
  );
}

// ═══════════════ PW5 · temporales ═══════════════
export function EphemeralBanner({ chatId, onOpen }: { chatId: string; onOpen: () => void }) {
  const seconds = useLive((s) => s.ephemeral[chatId]) || 0;
  if (!seconds) return null;
  return (
    <button type="button" onClick={onOpen} className="mx-auto my-2 flex w-fit items-center gap-2 rounded-full bg-panel px-3 py-1 text-xs text-bone-dim">
      <Timer className="size-3.5 text-amber" aria-hidden="true" />
      Mensajes temporales: se borran a los {ephemeralLabel(seconds).toLowerCase()}
    </button>
  );
}

export function EphemeralDialog({ chat, onClose }: { chat: Chat; onClose: () => void }) {
  const current = useLive((s) => s.ephemeral[chat.id]) || 0;
  const [choice, setChoice] = useState(current);
  const [error, setError] = useState("");
  const [busy, run] = useBusy();
  const isGroup = chat.kind === "group";
  const canChange = !isGroup || chat.myRole === "admin";
  return (
    <Sheet title="Mensajes temporales" onClose={onClose} icon={<Timer className="size-5 text-amber" />}>
      <p className="mb-4 text-sm text-bone-dim">Los mensajes nuevos de este chat se borran solos pasado ese tiempo, para los dos{isGroup ? " y para todo el grupo" : ""}. Los mensajes viejos no cambian.</p>
      {!canChange ? <p className="mb-3 text-sm text-clay-bright">Solo los admins del grupo pueden cambiarlo.</p> : null}
      <div className="flex flex-col gap-2" role="radiogroup">
        {EPHEMERAL_OPTIONS.map((o) => (
          <label key={o.seconds} className={cn("flex h-12 cursor-pointer items-center gap-3 rounded-xl border px-4", choice === o.seconds ? "border-amber" : "border-line")}>
            <input type="radio" name="eph" checked={choice === o.seconds} disabled={!canChange} onChange={() => setChoice(o.seconds)} className="accent-amber" />
            {o.label}
          </label>
        ))}
      </div>
      {error ? <p className="mt-3 text-sm text-clay-bright">{error}</p> : null}
      <div className="mt-5 flex justify-end gap-2">
        <button type="button" className={btnSoft} onClick={onClose}>Cancelar</button>
        <button
          type="button"
          className={btnMain}
          disabled={busy || !canChange || choice === current}
          onClick={() => run(async () => {
            const err = await setEphemeral(chat.id, choice);
            if (err) setError(err);
            else onClose();
          })}
        >
          Guardar
        </button>
      </div>
    </Sheet>
  );
}

// ═══════════════ PW4 · programados ═══════════════
function localValue(d: Date) {
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}
export function ScheduleDialog({ chat, initialText, onClose, onScheduled }: { chat: Chat; initialText: string; onClose: () => void; onScheduled: () => void }) {
  const [text, setText] = useState(initialText);
  const [when, setWhen] = useState(localValue(new Date(Date.now() + 60 * 60000)));
  const [error, setError] = useState("");
  const [items, setItems] = useState<ApiScheduled[] | null>(null);
  const [busy, run] = useBusy();

  const load = async () => {
    const r = await Plus2.scheduled(chat.id);
    if (r.ok) setItems(r.data.filter((i) => i.status === "pending"));
    else { setItems([]); if (r.notReady) setError(r.error); }
  };
  useEffect(() => { void load(); }, [chat.id]);

  const preview = (msg: string) => {
    try { const p = JSON.parse(msg); if (p && typeof p.body === "string") return p.body; } catch { /* texto */ }
    return msg;
  };

  return (
    <Sheet title="Programar mensaje" onClose={onClose} icon={<CalendarClock className="size-5 text-amber" />}>
      <label className="block text-sm text-bone-dim" htmlFor="sch-text">Mensaje para {chat.title}</label>
      <textarea id="sch-text" value={text} onChange={(e) => setText(e.target.value)} rows={3} maxLength={4000} className="mt-2 w-full resize-none rounded-xl border border-line bg-ink px-4 py-3 text-base text-bone outline-none focus:border-amber" />
      <label className="mt-3 block text-sm text-bone-dim" htmlFor="sch-when">Cuándo se envía</label>
      <input id="sch-when" type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} className={cn(input, "mt-2")} />
      {error ? <p className="mt-3 text-sm text-clay-bright">{error}</p> : null}
      <div className="mt-4 flex justify-end">
        <button
          type="button"
          className={btnMain}
          disabled={busy || !text.trim()}
          onClick={() => run(async () => {
            setError("");
            const date = new Date(when);
            const bad = validateScheduleTime(date);
            if (bad) return setError(bad);
            let sobre: string;
            try {
              sobre = await e2Preparar(chat.id, text.trim(), usePapu.getState().sessionUserId);
            } catch (e) {
              return setError((e as Error).message);
            }
            const r = await Plus2.schedule(chat.id, sobre, date);
            if (!r.ok) return setError(r.error);
            setText("");
            onScheduled();
            await load();
          })}
        >
          <Clock className="size-4" /> Programar
        </button>
      </div>
      <div className="mt-5 border-t border-line pt-4">
        <p className="text-sm font-semibold">Pendientes en este chat</p>
        {items == null ? <p className="mt-2 text-sm text-mute">Cargando…</p> : items.length === 0 ? <p className="mt-2 text-sm text-mute">No hay mensajes programados.</p> : (
          <ul className="mt-2 flex flex-col gap-2">
            {items.map((it) => (
              <li key={it.id} className="flex items-center gap-3 rounded-xl bg-ink px-3 py-2">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm">{preview(it.msg)}</span>
                  <span className="block text-xs text-mute">{new Date(it.send_at).toLocaleString("es-CO", { dateStyle: "medium", timeStyle: "short" })}</span>
                </span>
                <button
                  type="button"
                  aria-label="Cancelar mensaje programado"
                  className="inline-flex size-9 items-center justify-center rounded-full text-clay-bright hover:bg-panel"
                  onClick={() => run(async () => {
                    const r = await Plus2.cancelScheduled(it.id);
                    if (!r.ok) setError(r.error);
                    await load();
                  })}
                >
                  <Trash2 className="size-4" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Sheet>
  );
}

// ═══════════════ PW8 · reportar ═══════════════
export function ReportDialog({ nick, messageId, chatId, onClose }: { nick: string; messageId?: string; chatId?: string; onClose: () => void }) {
  const [reason, setReason] = useState("");
  const [alsoBlock, setAlsoBlock] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const [busy, run] = useBusy();
  return (
    <Sheet title={"Reportar a " + nick} onClose={onClose} icon={<Flag className="size-5 text-clay-bright" />}>
      {done ? (
        <>
          <p className="text-sm text-bone-dim">Listo. Los admins de PapusBank van a revisar el reporte.</p>
          <div className="mt-4 flex justify-end"><button type="button" className={btnMain} onClick={onClose}>Cerrar</button></div>
        </>
      ) : (
        <>
          <p className="mb-3 text-sm text-bone-dim">Cuéntales a los admins qué pasó{messageId ? ". El mensaje elegido va con el reporte" : ""}.</p>
          <textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={3} maxLength={300} placeholder="Ej: me está mandando spam" className="w-full resize-none rounded-xl border border-line bg-ink px-4 py-3 text-base text-bone outline-none focus:border-amber" />
          <label className="mt-3 flex items-center gap-3 text-sm">
            <input type="checkbox" checked={alsoBlock} onChange={(e) => setAlsoBlock(e.target.checked)} className="size-4 accent-amber" />
            Bloquear también a {nick}
          </label>
          {error ? <p className="mt-3 text-sm text-clay-bright">{error}</p> : null}
          <div className="mt-5 flex justify-end gap-2">
            <button type="button" className={btnSoft} onClick={onClose}>Cancelar</button>
            <button
              type="button"
              className={cn(btn, "bg-clay text-bone")}
              disabled={busy || reason.trim().length < 3}
              onClick={() => run(async () => {
                const r = await Plus2.report(nick, reason.trim(), messageId && /^\d+$/.test(messageId) ? Number(messageId) : undefined);
                if (!r.ok) return setError(r.error);
                // Mensaje cifrado: con el reporte va la llave de ese mensaje, y de ninguno más.
                if (chatId && messageId) {
                  try {
                    await e2Reportar(chatId, messageId, reason.trim());
                  } catch (e) {
                    return setError("El reporte llegó, pero sin el mensaje: " + (e as Error).message);
                  }
                }
                if (alsoBlock) {
                  const err = await setBlocked(nick, true);
                  if (err) return setError("Reporte enviado, pero no pude bloquear: " + err);
                }
                setDone(true);
              })}
            >
              Enviar reporte
            </button>
          </div>
        </>
      )}
    </Sheet>
  );
}

// ═══════════════ PW1 · nuevo grupo ═══════════════
export function NewGroupDialog({ onClose }: { onClose: () => void }) {
  const sessionUserId = usePapu((s) => s.sessionUserId);
  const chats = usePapu((s) => (s.sessionUserId ? s.data[s.sessionUserId]?.chats ?? [] : []));
  const openChat = usePapu((s) => s.openChat);
  const syncFromApi = usePapu((s) => s.syncFromApi);
  const [name, setName] = useState("");
  const [about, setAbout] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const [filter, setFilter] = useState("");
  const [kind, setKind] = useState<"group" | "channel">("group");
  const [error, setError] = useState("");
  const [busy, run] = useBusy();
  const contacts = useMemo(
    () => chats.filter((c) => c.kind === "dm" && c.id !== sessionUserId && NICK_RE.test(c.id) && c.id.toLowerCase().includes(filter.trim().toLowerCase())).map((c) => c.id),
    [chats, sessionUserId, filter],
  );
  const toggle = (nick: string) => setPicked((p) => (p.includes(nick) ? p.filter((x) => x !== nick) : p.length >= 49 ? p : [...p, nick]));
  return (
    <Sheet title={kind === "channel" ? "Nuevo canal" : "Nuevo grupo"} onClose={onClose} icon={<Users className="size-5 text-amber" />}>
      <div className="mb-3 flex gap-2" role="radiogroup" aria-label="Tipo">
        {([
          ["group", "Grupo", "Todos escriben"],
          ["channel", "Canal de anuncios", "Solo los admins escriben"],
        ] as const).map(([id, label, hint]) => (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={kind === id}
            onClick={() => setKind(id)}
            className={cn("flex-1 rounded-2xl border px-3 py-2 text-left", kind === id ? "border-amber bg-amber/10" : "border-line")}
          >
            <span className="block text-sm font-semibold">{label}</span>
            <span className="block text-xs text-mute">{hint}</span>
          </button>
        ))}
      </div>
      <input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} placeholder={kind === "channel" ? "Nombre del canal" : "Nombre del grupo"} className={input} aria-label="Nombre" />
      <input value={about} onChange={(e) => setAbout(e.target.value)} maxLength={200} placeholder="Descripción (opcional)" className={cn(input, "mt-2")} aria-label="Descripción" />
      <p className="mt-4 text-sm text-bone-dim">
        {kind === "channel" ? "Añade a quien quieras ahora (luego compartes el link)" : "Añade a tus contactos"} ({picked.length} elegidos)
      </p>
      <input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Buscar contacto" className={cn(input, "mt-2 h-10")} aria-label="Buscar contacto" />
      <ul className="mt-2 max-h-56 overflow-y-auto">
        {contacts.length === 0 ? <li className="py-3 text-sm text-mute">Primero agrega amigos en PapuWhats.</li> : contacts.map((nick) => (
          <li key={nick}>
            <label className="flex cursor-pointer items-center gap-3 rounded-xl px-2 py-2 hover:bg-ink">
              <input type="checkbox" checked={picked.includes(nick)} onChange={() => toggle(nick)} className="size-4 accent-amber" />
              <Avatar name={nick} tone="amber" size="sm" />
              <span className="text-sm font-semibold">{nick}</span>
            </label>
          </li>
        ))}
      </ul>
      {error ? <p className="mt-3 text-sm text-clay-bright">{error}</p> : null}
      <div className="mt-5 flex justify-end gap-2">
        <button type="button" className={btnSoft} onClick={onClose}>Cancelar</button>
        <button
          type="button"
          className={btnMain}
          disabled={busy || name.trim().length < 2 || (kind === "group" && picked.length === 0)}
          onClick={() => run(async () => {
            const r = await Plus2.createGroup(name.trim(), picked, about.trim(), kind);
            if (!r.ok) return setError(r.error);
            const id = r.data?.group?.id ?? r.data?.id;
            refreshGroupsNow();
            await syncFromApi();
            onClose();
            if (id) window.setTimeout(() => openChat(groupChatId(id)), 300);
          })}
        >
          {kind === "channel" ? "Crear canal" : "Crear grupo"}
        </button>
      </div>
    </Sheet>
  );
}

// ═══════════════ PW1 · datos del grupo / PW8 · seguridad del DM ═══════════════
export function GroupInfo({ chat }: { chat: Chat }) {
  const me = usePapu((s) => s.sessionUserId) || "";
  const closeChat = usePapu((s) => s.closeChat);
  const syncFromApi = usePapu((s) => s.syncFromApi);
  const gid = groupIdOf(chat.id);
  const [members, setMembers] = useState<ApiGroupMember[] | null>(null);
  const [adding, setAdding] = useState("");
  const [error, setError] = useState("");
  const [busy, run] = useBusy();
  const amAdmin = chat.myRole === "admin";
  const load = async () => {
    if (!gid) return;
    const r = await Plus2.group(gid);
    if (r.ok) setMembers(r.data.members);
    else setError(r.error);
  };
  useEffect(() => { void load(); }, [gid]);
  if (!gid) return null;
  const act = (fn: () => Promise<{ ok: boolean; error?: string }>) => run(async () => {
    setError("");
    const r = await fn();
    if (!r.ok) setError((r as any).error || "Algo falló");
    await load();
    refreshGroupsNow();
    void syncFromApi();
  });
  return (
    <div className="border-t border-line px-5 py-4">
      <p className="flex items-center gap-2 text-sm font-semibold"><Users className="size-4 text-amber" /> {members ? members.length : "…"} miembros</p>
      {amAdmin ? (
        <form
          className="mt-3 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            const nick = adding.trim().replace(/^@/, "");
            if (!NICK_RE.test(nick)) return setError("Nick no válido");
            setAdding("");
            act(() => Plus2.addMember(gid, nick));
          }}
        >
          <input value={adding} onChange={(e) => setAdding(e.target.value)} placeholder="Añadir por nick" className={cn(input, "h-10")} aria-label="Añadir miembro" />
          <button type="submit" disabled={busy} aria-label="Añadir" className="inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-amber text-ink"><UserPlus className="size-4" /></button>
        </form>
      ) : null}
      {error ? <p className="mt-2 text-sm text-clay-bright">{error}</p> : null}
      <ul className="mt-2">
        {(members || []).map((m) => {
          const isMe = m.nick.toLowerCase() === me.toLowerCase();
          return (
            <li key={m.nick} className="flex items-center gap-3 py-2">
              <Avatar name={m.nick} tone="amber" size="sm" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold">{isMe ? "Tú" : m.nick}</span>
                {m.role === "admin" ? <span className="flex items-center gap-1 text-xs text-amber"><Crown className="size-3" /> Admin</span> : null}
              </span>
              {amAdmin && !isMe ? (
                <span className="flex gap-1">
                  <button type="button" disabled={busy} className="rounded-full border border-line px-2 py-1 text-xs hover:border-amber" onClick={() => act(() => Plus2.setAdmin(gid, m.nick, m.role !== "admin"))}>
                    {m.role === "admin" ? "Quitar admin" : "Hacer admin"}
                  </button>
                  <button type="button" disabled={busy} aria-label={"Sacar a " + m.nick} className="inline-flex size-7 items-center justify-center rounded-full text-clay-bright hover:bg-ink" onClick={() => { if (window.confirm("¿Sacar a " + m.nick + " del grupo?")) act(() => Plus2.removeMember(gid, m.nick)); }}>
                    <UserMinus className="size-4" />
                  </button>
                </span>
              ) : null}
            </li>
          );
        })}
      </ul>
      <button
        type="button"
        disabled={busy}
        className="mt-3 flex items-center gap-2 text-sm font-semibold text-clay-bright"
        onClick={() => {
          if (!window.confirm("¿Salir del grupo " + chat.title + "?")) return;
          void run(async () => {
            const r = await Plus2.removeMember(gid, me);
            if (!r.ok) return setError(r.error);
            closeChat();
            refreshGroupsNow();
    void syncFromApi();
          });
        }}
      >
        <LogOut className="size-4" /> Salir del grupo
      </button>
    </div>
  );
}

export function DmSafety({ chat }: { chat: Chat }) {
  const blocked = useLive((s) => s.blocked.some((b) => b.toLowerCase() === chat.id.toLowerCase()));
  const [report, setReport] = useState(false);
  const [error, setError] = useState("");
  const [busy, run] = useBusy();
  if (chat.kind !== "dm" || !PapuApi.getToken()) return null;
  return (
    <div className="flex flex-col items-start gap-3 border-t border-line px-5 py-4">
      <button
        type="button"
        disabled={busy}
        className="flex items-center gap-2 text-sm font-semibold text-clay-bright"
        onClick={() => {
          if (!blocked && !window.confirm("¿Bloquear a " + chat.title + "? No podrá escribirte, llamarte ni ver tus estados.")) return;
          void run(async () => {
            const err = await setBlocked(chat.id, !blocked);
            setError(err || "");
          });
        }}
      >
        <Ban className="size-4" /> {blocked ? "Desbloquear a " + chat.title : "Bloquear a " + chat.title}
      </button>
      <button type="button" className="flex items-center gap-2 text-sm font-semibold text-clay-bright" onClick={() => setReport(true)}>
        <Flag className="size-4" /> Reportar
      </button>
      {error ? <p className="text-sm text-clay-bright">{error}</p> : null}
      {report ? <ReportDialog nick={chat.id} onClose={() => setReport(false)} /> : null}
    </div>
  );
}

// ═══════════════ Ajustes: destacados, privacidad, bloqueados, push ═══════════════
export function StarredDialog({ onClose }: { onClose: () => void }) {
  const starred = useLive((s) => s.starred);
  const me = (usePapu((s) => s.sessionUserId) || "").toLowerCase();
  const openChat = usePapu((s) => s.openChat);
  const setView = usePapu((s) => s.setView);
  useEffect(() => { void loadStarred(); }, []);
  const chatIdOf = (key: string) => {
    if (key.startsWith("g:")) return key;
    if (key.startsWith("dm:")) return key.slice(3).split("|").find((n) => n !== me) || "";
    return "";
  };
  const text = (msg: string) => {
    try { const p = JSON.parse(msg); if (p && typeof p === "object") return typeof p.body === "string" && p.body ? p.body : p.kind === "image" ? "📷 Foto" : "Mensaje"; } catch { /* texto */ }
    return msg;
  };
  return (
    <Sheet title="Mensajes destacados" onClose={onClose} icon={<Star className="size-5 text-amber" />}>
      {starred.length === 0 ? <p className="text-sm text-mute">Mantén un mensaje seleccionado y toca la estrella para guardarlo aquí.</p> : (
        <ul className="flex flex-col gap-2">
          {starred.map((s) => {
            const cid = chatIdOf(String(s.chat_key));
            return (
              <li key={s.chat_key + s.message_id}>
                <button
                  type="button"
                  className="w-full rounded-xl bg-ink px-3 py-2 text-left hover:ring-1 hover:ring-amber"
                  onClick={() => {
                    if (!cid) return;
                    setView("chats");
                    openChat(cid);
                    onClose();
                    window.setTimeout(() => document.getElementById("msg-" + s.message_id)?.scrollIntoView({ block: "center", behavior: "smooth" }), 900);
                  }}
                >
                  <span className="block text-xs font-semibold text-amber">{s.from_nick}{cid.startsWith("g:") ? " · grupo" : ""}</span>
                  <span className="mt-0.5 block line-clamp-3 text-sm text-bone">{text(String(s.msg || ""))}</span>
                  <span className="mt-1 block text-xs text-mute">{new Date(s.created_at).toLocaleString("es-CO", { dateStyle: "medium", timeStyle: "short" })}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </Sheet>
  );
}

export function Plus2Settings() {
  const push = useLive((s) => s.push);
  const blocked = useLive((s) => s.blocked);
  const notReady = useLive((s) => s.notReady);
  const [showLastSeen, setShow] = useState<boolean>(() => {
    try { return localStorage.getItem("papuwhats_show_last_seen") !== "0"; } catch { return true; }
  });
  const [starOpen, setStarOpen] = useState(false);
  const [msg, setMsg] = useState("");
  const [busy, run] = useBusy();
  if (!PapuApi.getToken()) return null;
  const row = "flex items-center justify-between gap-3 rounded-3xl border border-line bg-ink p-4";
  const sw = (on: boolean) => cn("flex h-7 w-12 shrink-0 items-center rounded-full p-1 transition-colors", on ? "bg-amber" : "bg-line");
  const knob = (on: boolean) => cn("size-5 rounded-full bg-bone transition-transform duration-150", on && "translate-x-5");
  return (
    <>
      <button type="button" className={cn(row, "text-left")} onClick={() => setStarOpen(true)}>
        <span className="flex items-center gap-3"><Star className="size-5 text-amber" /><span><span className="block font-semibold">Mensajes destacados</span><span className="block text-sm text-mute">Los que guardaste, en todos tus dispositivos</span></span></span>
      </button>
      <div className={row}>
        <span className="flex items-center gap-3">
          {push === "on" ? <Bell className="size-5 text-amber" /> : <BellOff className="size-5 text-mute" />}
          <span>
            <span className="block font-semibold">Notificaciones push</span>
            <span className="block text-sm text-mute">
              {push === "unsupported" ? "Este navegador no las admite" : push === "denied" ? "Bloqueadas en el navegador: permítelas en el candado 🔒" : "Te avisan de mensajes y llamadas con la app cerrada"}
            </span>
          </span>
        </span>
        <button
          type="button"
          role="switch"
          aria-checked={push === "on"}
          aria-label="Notificaciones push"
          disabled={busy || push === "unsupported" || push === "working"}
          className={sw(push === "on")}
          onClick={() => run(async () => { const err = push === "on" ? await disablePush() : await enablePush(); setMsg(err || ""); })}
        >
          <span className={knob(push === "on")} />
        </button>
      </div>
      <div className={row}>
        <span className="flex items-center gap-3"><Eye className="size-5 text-amber" /><span><span className="block font-semibold">Mostrar mi "última vez"</span><span className="block text-sm text-mute">Si la ocultas, tampoco ves la de los demás</span></span></span>
        <button
          type="button"
          role="switch"
          aria-checked={showLastSeen}
          aria-label="Mostrar mi última vez"
          disabled={busy || !!notReady.presence}
          className={sw(showLastSeen)}
          onClick={() => run(async () => {
            const next = !showLastSeen;
            const r = await setShowLastSeen(next);
            if (!r.ok) return setMsg(r.error);
            setShow(next);
            try { localStorage.setItem("papuwhats_show_last_seen", next ? "1" : "0"); } catch { /* sin almacenamiento */ }
            setMsg("");
          })}
        >
          <span className={knob(showLastSeen)} />
        </button>
      </div>
      <div className="rounded-3xl border border-line bg-ink p-4">
        <p className="flex items-center gap-2 font-semibold"><Ban className="size-5 text-clay-bright" /> Bloqueados</p>
        {blocked.length === 0 ? <p className="mt-2 text-sm text-mute">No has bloqueado a nadie.</p> : (
          <ul className="mt-2">
            {blocked.map((nick) => (
              <li key={nick} className="flex items-center justify-between py-1.5 text-sm">
                {nick}
                <button type="button" disabled={busy} className="rounded-full border border-line px-3 py-1 text-xs hover:border-amber" onClick={() => run(async () => { const err = await setBlocked(nick, false); setMsg(err || ""); })}>
                  Desbloquear
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      {msg ? <p className="text-sm text-clay-bright">{msg}</p> : null}
      {starOpen ? <StarredDialog onClose={() => setStarOpen(false)} /> : null}
    </>
  );
}

/** Aviso dentro del chat si la persona está bloqueada. */
export function BlockedNotice({ chat }: { chat: Chat }) {
  const blocked = useLive((s) => s.blocked.some((b) => b.toLowerCase() === chat.id.toLowerCase()));
  const [busy, run] = useBusy();
  if (chat.kind !== "dm" || !blocked) return null;
  return (
    <div className="mx-auto mb-2 flex max-w-3xl items-center justify-between gap-3 rounded-xl bg-ink px-4 py-2 text-sm">
      <span className="text-bone-dim">Bloqueaste a {chat.title}.</span>
      <button type="button" disabled={busy} className="font-semibold text-amber" onClick={() => run(async () => { await setBlocked(chat.id, false); })}>Desbloquear</button>
    </div>
  );
}

export { isBlocked, isGroupChatId, togglePinMessage };
