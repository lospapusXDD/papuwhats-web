/**
 * Reto 4 · utilidades puras de PapuWhats (sin imports de la app, para poder probarlas con node).
 */
import type { Message } from "@/lib/papu/types";

export type ApiGroupSettings = {
  send_policy?: "all" | "admins";
  info_policy?: "all" | "admins";
  slow_seconds?: number;
  welcome?: string | null;
  join_approval?: boolean;
};
export const SLOW_OPTIONS = [0, 10, 30, 60, 300, 900, 3600] as const;

const NICK = /^[A-Za-z0-9_.\-áéíóúÁÉÍÓÚñÑüÜ]{1,40}$/;

// ═══════════════ emojis grandes ═══════════════

const EMOJI_ONLY = /^(?:\p{Extended_Pictographic}|\p{Emoji_Modifier}|\p{Emoji_Component}|\u200d|\ufe0f|\s)+$/u;
/** 1 a 3 emojis solos → se muestran en grande. Devuelve cuántos son (0 = no). */
export function jumboCount(text: string): number {
  const t = (text || "").trim();
  if (!t || t.length > 40 || !EMOJI_ONLY.test(t) || /\d/.test(t)) return 0;
  const seg = typeof Intl !== "undefined" && (Intl as any).Segmenter ? new (Intl as any).Segmenter("es", { granularity: "grapheme" }) : null;
  const parts = seg ? Array.from(seg.segment(t.replace(/\s+/g, "")) as Iterable<unknown>).length : [...t.replace(/\s+/g, "")].length;
  return parts >= 1 && parts <= 3 ? parts : 0;
}

// ═══════════════ links ═══════════════

const URL_RE = /\bhttps?:\/\/[^\s<>"']{4,400}/i;
export function firstUrl(text: string): string | null {
  const m = (text || "").match(URL_RE);
  if (!m) return null;
  return m[0].replace(/[).,!?;:]+$/, "");
}

// ═══════════════ juegos ═══════════════

export const TTT_LINES = [
  [0, 1, 2], [3, 4, 5], [6, 7, 8],
  [0, 3, 6], [1, 4, 7], [2, 5, 8],
  [0, 4, 8], [2, 4, 6],
];

export type TttState = { board: ("X" | "O" | null)[]; x: string; o: string | null; turn: "X" | "O"; winner: "X" | "O" | "draw" | null; line: number[] | null };

/**
 * Tres en raya: el que reta es X. O es el primero que juega (o el retado si lo hay).
 * Solo cuentan jugadas en turno, en casillas libres y antes de que haya ganador.
 */
export function tttState(challenger: string, vs: string | undefined, moves: { who: string; cell: number }[]): TttState {
  const board: TttState["board"] = Array(9).fill(null);
  let o: string | null = vs ?? null;
  let turn: "X" | "O" = "X";
  let winner: TttState["winner"] = null;
  let line: number[] | null = null;
  for (const mv of moves) {
    if (winner) break;
    if (!Number.isInteger(mv.cell) || mv.cell < 0 || mv.cell > 8 || board[mv.cell]) continue;
    if (turn === "X" && mv.who !== challenger) continue;
    if (turn === "O") {
      if (mv.who === challenger) continue;
      if (o === null) o = mv.who;
      if (mv.who !== o) continue;
    }
    board[mv.cell] = turn;
    for (const l of TTT_LINES) {
      if (board[l[0]] && board[l[0]] === board[l[1]] && board[l[1]] === board[l[2]]) {
        winner = board[l[0]];
        line = l;
      }
    }
    if (!winner && board.every(Boolean)) winner = "draw";
    turn = turn === "X" ? "O" : "X";
  }
  return { board, x: challenger, o, turn, winner, line };
}

export const RPS = ["✊ Piedra", "✋ Papel", "✌️ Tijera"] as const;
/** Piedra, papel o tijera: el primer pick de cada uno de los dos primeros jugadores. */
export function rpsState(challenger: string, vs: string | undefined, picks: { who: string; pick: number }[]) {
  const got = new Map<string, number>();
  for (const p of picks) {
    if (!Number.isInteger(p.pick) || p.pick < 0 || p.pick > 2 || got.has(p.who)) continue;
    if (p.who !== challenger) {
      if (vs && p.who !== vs) continue;
      if ([...got.keys()].some((k) => k !== challenger)) continue;
    }
    got.set(p.who, p.pick);
  }
  const rival = [...got.keys()].find((k) => k !== challenger) ?? vs ?? null;
  const a = got.get(challenger);
  const b = rival ? got.get(rival) : undefined;
  let result: "pending" | "draw" | "challenger" | "rival" = "pending";
  if (a !== undefined && b !== undefined) result = a === b ? "draw" : (a - b + 3) % 3 === 1 ? "challenger" : "rival";
  return { challenger, rival, a, b, result, picked: got };
}

// ═══════════════ resumen del grupo y exportar ═══════════════

export function groupSummary(messages: Message[], myNick: string | null) {
  const per = new Map<string, number>();
  const hours = Array(24).fill(0) as number[];
  let media = 0;
  let links = 0;
  let first = Infinity;
  for (const m of messages) {
    if (m.kind === "system" || m.kind === "call") continue;
    const who = m.author === "me" ? myNick || "Tú" : m.senderName || "Contacto";
    per.set(who, (per.get(who) || 0) + 1);
    hours[new Date(m.createdAt).getHours()] += 1;
    if (m.kind === "image" || m.kind === "video" || m.kind === "voice" || m.kind === "file") media += 1;
    if (m.kind === "text" && firstUrl(m.body)) links += 1;
    first = Math.min(first, m.createdAt);
  }
  const ranking = [...per.entries()].sort((a, b) => b[1] - a[1]);
  const total = ranking.reduce((s, [, n]) => s + n, 0);
  const peak = hours.indexOf(Math.max(...hours));
  return { total, ranking, hours, peak: total ? peak : -1, media, links, since: Number.isFinite(first) ? first : null };
}

function pad(n: number) {
  return String(n).padStart(2, "0");
}
export function exportLine(m: Message, myNick: string | null, title: string) {
  const d = new Date(m.createdAt);
  const when = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  const who = m.kind === "system" ? "—" : m.author === "me" ? myNick || "Tú" : m.senderName || title;
  let body = m.body || "";
  if (m.kind === "image") body = m.sticker ? "[sticker]" : "[foto]" + (m.body && m.body !== "Imagen" ? " " + m.body : "");
  else if (m.kind === "video") body = "[video]";
  else if (m.kind === "voice") body = "[nota de voz]";
  else if (m.kind === "file") body = "[archivo] " + (m.mediaName || m.body);
  else if (m.kind === "poll") body = "[encuesta] " + m.body + " · " + (m.options ?? []).join(" / ");
  else if (m.kind === "payment") body = "[PPC] " + (m.amount ?? 0) + " " + (m.body || "");
  return `[${when}] ${who}: ${body.replace(/\s+/g, " ").trim()}`;
}
export function exportChatText(messages: Message[], myNick: string | null, title: string) {
  const head = `Chat de PapuWhats: ${title}\nExportado: ${new Date().toLocaleString("es-CO")}\n\n`;
  return head + messages.filter((m) => m.kind !== "call").map((m) => exportLine(m, myNick, title)).join("\n") + "\n";
}

// ═══════════════ horario de no molestar ═══════════════

/** Minutos desde la medianoche en hora de Bogotá. */
export function bogotaMinutes(now = Date.now()) {
  const d = new Date(now - 5 * 3600_000);
  return d.getUTCHours() * 60 + d.getUTCMinutes();
}
export function inWindow(minute: number, start: number, end: number) {
  if (start === end) return false;
  return start < end ? minute >= start && minute < end : minute >= start || minute < end;
}
export function hhmm(min: number) {
  return pad(Math.floor(min / 60) % 24) + ":" + pad(min % 60);
}
export function parseHhmm(v: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(v.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const mi = Number(m[2]);
  return h < 24 && mi < 60 ? h * 60 + mi : null;
}

// ═══════════════ estado de la app guardado en la cuenta (B10) ═══════════════

export type Folder = { id: string; name: string; emoji: string; chats: string[] };
export type Reminder = { id: string; chatId: string; messageId: string; text: string; at: number };
export type AppState4 = {
  pinned: string[];
  folders: Folder[];
  unread: string[];
  tones: Record<string, string>;
  locks: Record<string, string>;
  saver: boolean;
  reminders: Reminder[];
};
export const EMPTY_STATE4: AppState4 = { pinned: [], folders: [], unread: [], tones: {}, locks: {}, saver: false, reminders: [] };
export const MAX_PINNED = 3;
export const MAX_FOLDERS = 8;

const strList = (v: unknown, max: number, each = 80) =>
  Array.isArray(v) ? Array.from(new Set(v.filter((s): s is string => typeof s === "string" && s.length > 0 && s.length <= each))).slice(0, max) : [];
function strMap(v: unknown, max: number, valRe: RegExp): Record<string, string> {
  const out: Record<string, string> = {};
  if (!v || typeof v !== "object") return out;
  for (const [k, val] of Object.entries(v as Record<string, unknown>).slice(0, max)) {
    if (k.length <= 80 && typeof val === "string" && valRe.test(val)) out[k] = val;
  }
  return out;
}

export function sanitizeState4(raw: unknown): AppState4 {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const folders = Array.isArray(r.folders)
    ? r.folders
        .filter((f): f is Record<string, unknown> => !!f && typeof f === "object")
        .map((f) => ({
          id: typeof f.id === "string" ? f.id.slice(0, 20) : Math.random().toString(36).slice(2, 8),
          name: typeof f.name === "string" ? f.name.trim().slice(0, 24) : "",
          emoji: typeof f.emoji === "string" && [...f.emoji].length <= 4 ? f.emoji : "📁",
          chats: strList(f.chats, 200),
        }))
        .filter((f) => f.name)
        .slice(0, MAX_FOLDERS)
    : [];
  const reminders = Array.isArray(r.reminders)
    ? r.reminders
        .filter((x): x is Record<string, unknown> => !!x && typeof x === "object")
        .map((x) => ({
          id: String(x.id ?? "").slice(0, 20),
          chatId: String(x.chatId ?? "").slice(0, 80),
          messageId: String(x.messageId ?? "").slice(0, 64),
          text: String(x.text ?? "").slice(0, 140),
          at: Number(x.at) || 0,
        }))
        .filter((x) => x.id && x.chatId && x.at > 0)
        .slice(0, 50)
    : [];
  return {
    pinned: strList(r.pinned, MAX_PINNED),
    folders,
    unread: strList(r.unread, 200),
    tones: strMap(r.tones, 200, /^[a-z]{2,12}$/),
    locks: strMap(r.locks, 50, /^[0-9a-f]{64}$/),
    saver: r.saver === true,
    reminders,
  };
}

export function togglePinned(s: AppState4, chatId: string): { next: AppState4; error?: string } {
  if (s.pinned.includes(chatId)) return { next: { ...s, pinned: s.pinned.filter((c) => c !== chatId) } };
  if (s.pinned.length >= MAX_PINNED) return { next: s, error: "Puedes fijar hasta 3 chats. Quita uno primero." };
  return { next: { ...s, pinned: [chatId, ...s.pinned] } };
}

/** Recordatorios que ya tocan (y los que siguen pendientes). */
export function dueReminders(list: Reminder[], now = Date.now()) {
  return { due: list.filter((r) => r.at <= now), rest: list.filter((r) => r.at > now) };
}

export function reminderPresets(now = Date.now()) {
  const tomorrow9 = new Date(now);
  tomorrow9.setDate(tomorrow9.getDate() + 1);
  tomorrow9.setHours(9, 0, 0, 0);
  const tonight = new Date(now);
  tonight.setHours(20, 0, 0, 0);
  const out = [
    { label: "En 1 hora", at: now + 3600_000 },
    { label: "En 3 horas", at: now + 3 * 3600_000 },
  ];
  if (tonight.getTime() > now + 30 * 60_000) out.push({ label: "Esta noche (8 PM)", at: tonight.getTime() });
  out.push({ label: "Mañana (9 AM)", at: tomorrow9.getTime() });
  return out;
}

// ═══════════════ ajustes de grupo en memoria ═══════════════

export function sanitizeGroupSettings(g: any): Required<Omit<ApiGroupSettings, "welcome">> & { welcome: string } {
  const slow = Number(g?.slow_seconds) || 0;
  return {
    send_policy: g?.send_policy === "admins" ? "admins" : "all",
    info_policy: g?.info_policy === "all" ? "all" : "admins",
    slow_seconds: (SLOW_OPTIONS as readonly number[]).includes(slow) ? slow : 0,
    welcome: typeof g?.welcome === "string" ? g.welcome.slice(0, 300) : "",
    join_approval: g?.join_approval === true,
  };
}

export function slowLabel(sec: number) {
  if (!sec) return "Apagado";
  if (sec < 60) return sec + " s";
  if (sec < 3600) return sec / 60 + " min";
  return "1 hora";
}

/** Segundos que faltan para poder escribir en modo lento (0 = ya puedes). */
export function slowWait(slowSeconds: number, lastMine: number | null, now = Date.now()) {
  if (!slowSeconds || !lastMine) return 0;
  return Math.max(0, Math.ceil((lastMine + slowSeconds * 1000 - now) / 1000));
}

// ═══════════════ referencia de un mensaje para "ver una vez" ═══════════════

export function onceRef(chatId: string, messageId: string) {
  return (chatId.startsWith("g:") ? "g:" : "dm:") + messageId;
}

// ═══════════════ link para que te agreguen ═══════════════

export function addMeLink(nick: string) {
  const base = typeof window === "undefined" ? "https://lospapusxdd.github.io/papuwhats-web/" : window.location.origin + window.location.pathname;
  return base + "?agregar=" + encodeURIComponent(nick);
}
export function addNickFromUrl(): string | null {
  if (typeof window === "undefined") return null;
  try {
    const v = new URL(window.location.href).searchParams.get("agregar");
    return v && NICK.test(v) ? v : null;
  } catch {
    return null;
  }
}

/** Ubicación → link de mapas (OpenStreetMap). */
export function mapsLink(lat: number, lng: number) {
  return `https://www.openstreetmap.org/?mlat=${lat.toFixed(6)}&mlon=${lng.toFixed(6)}#map=17/${lat.toFixed(6)}/${lng.toFixed(6)}`;
}
export function mapEmbed(lat: number, lng: number) {
  const d = 0.004;
  return `https://www.openstreetmap.org/export/embed.html?bbox=${(lng - d).toFixed(6)},${(lat - d).toFixed(6)},${(lng + d).toFixed(6)},${(lat + d).toFixed(6)}&layer=mapnik&marker=${lat.toFixed(6)},${lng.toFixed(6)}`;
}
