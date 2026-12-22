/**
 * Funciones extra de PapuWhats: reacciones, encuestas, ediciones, búsqueda,
 * formato de texto y pagos en PPC.
 *
 * Las reacciones, los votos y las ediciones viajan como mensajes normales
 * (JSON en el texto), así funcionan con el servidor actual sin tocar la base
 * de datos. Aquí se "doblan" sobre el mensaje al que apuntan.
 */
import type { Message } from "@/lib/papu/types";

/** Tipos de mensaje que no se muestran como burbuja propia. */
export const CONTROL_KINDS: ReadonlySet<Message["kind"]> = new Set(["reaction", "vote", "edit"]);

export const QUICK_REACTIONS = ["👍", "❤️", "😂", "😮", "😢", "🙏"] as const;

/** Tiempo para editar un mensaje propio (como en otras apps de chat). */
export const EDIT_WINDOW_MS = 15 * 60 * 1000;

export const POLL_MAX_OPTIONS = 12;
export const POLL_OPTION_MAX_LEN = 100;

export function isControl(message: Message) {
  return CONTROL_KINDS.has(message.kind);
}

/** Quién mandó el mensaje, como clave estable para contar reacciones y votos. */
export function senderKey(message: Message) {
  return message.author === "me" ? "__me__" : message.senderName || "__them__";
}

export type ReactionSummary = { emoji: string; count: number; mine: boolean; who: string[] };

export type FoldedChat = {
  visible: Message[];
  reactions: Map<string, ReactionSummary[]>;
  /** pollId → (sender → opciones elegidas) */
  votes: Map<string, Map<string, number[]>>;
  /** pollId → momento en que el creador la cerró */
  closed: Map<string, number>;
  edits: Map<string, { body: string; at: number }>;
};

/**
 * Convierte la lista cruda de mensajes en lo que se pinta: quita los mensajes
 * de control y aplica reacciones, votos y ediciones (el más reciente gana).
 */
export function foldMessages(messages: Message[]): FoldedChat {
  const byId = new Map<string, Message>();
  for (const m of messages) byId.set(m.id, m);

  const reactionBySender = new Map<string, Map<string, string>>(); // target → sender → emoji
  const votes = new Map<string, Map<string, number[]>>();
  const closed = new Map<string, number>();
  const edits = new Map<string, { body: string; at: number }>();

  const ordered = messages.slice().sort((a, b) => a.createdAt - b.createdAt);
  for (const m of ordered) {
    if (!isControl(m) || !m.targetId) continue;
    const target = byId.get(m.targetId);
    if (!target || isControl(target)) continue;
    const who = senderKey(m);
    if (m.kind === "reaction") {
      const map = reactionBySender.get(target.id) ?? new Map<string, string>();
      if (m.emoji) map.set(who, m.emoji);
      else map.delete(who);
      reactionBySender.set(target.id, map);
    } else if (m.kind === "vote") {
      if (target.kind !== "poll") continue;
      const opts = target.options ?? [];
      const opt = typeof m.option === "number" ? m.option : -1;
      // Cerrar: solo quien creó la encuesta, con la opción -2.
      if (opt === -2) {
        if (senderKey(target) === who && !closed.has(target.id)) closed.set(target.id, m.createdAt);
        continue;
      }
      // Votos que llegan después del cierre no cuentan.
      const closedAt = Math.min(closed.get(target.id) ?? Infinity, target.closesAt ?? Infinity);
      if (m.createdAt > closedAt) continue;
      const map = votes.get(target.id) ?? new Map<string, number[]>();
      let picks: number[] = [];
      if (target.multi && Array.isArray(m.picks)) picks = m.picks;
      else if (opt >= 0) picks = [opt];
      picks = Array.from(new Set(picks.filter((n) => Number.isInteger(n) && n >= 0 && n < opts.length))).sort((a, b) => a - b);
      if (!target.multi) picks = picks.slice(0, 1);
      if (picks.length) map.set(who, picks);
      else map.delete(who);
      votes.set(target.id, map);
    } else if (m.kind === "edit") {
      // Solo quien escribió el mensaje puede editarlo, y solo si es texto.
      if (target.kind !== "text" || senderKey(target) !== who) continue;
      const body = (m.body || "").trim();
      if (body) edits.set(target.id, { body, at: m.createdAt });
    }
  }

  const reactions = new Map<string, ReactionSummary[]>();
  reactionBySender.forEach((map, targetId) => {
    const groups = new Map<string, ReactionSummary>();
    map.forEach((emoji, who) => {
      const g = groups.get(emoji) ?? { emoji, count: 0, mine: false, who: [] };
      g.count += 1;
      if (who === "__me__") g.mine = true;
      g.who.push(who === "__me__" ? "Tú" : who === "__them__" ? "Contacto" : who);
      groups.set(emoji, g);
    });
    const list = Array.from(groups.values()).sort((a, b) => b.count - a.count);
    if (list.length) reactions.set(targetId, list);
  });

  const visible = messages
    .filter((m) => !isControl(m))
    .map((m) => {
      const edit = edits.get(m.id);
      return edit ? { ...m, body: edit.body } : m;
    });

  return { visible, reactions, votes, closed, edits };
}

/** Mi reacción actual a un mensaje ("" si no hay). */
export function myReaction(folded: FoldedChat, targetId: string) {
  const list = folded.reactions.get(targetId) ?? [];
  return list.find((r) => r.mine)?.emoji ?? "";
}

export type PollTally = {
  counts: number[];
  /** Votos sumados (en varias respuestas, cada opción cuenta). */
  total: number;
  /** Personas que votaron. */
  voters: number;
  /** Mi primera opción, o -1 si no voté. */
  mine: number;
  minePicks: number[];
  closed: boolean;
  /** Cuándo se cierra o se cerró (ms), si tiene cierre. */
  closesAt?: number;
};

/** Recuento de una encuesta: votos por opción, total, mi voto y si ya cerró. */
export function pollTally(folded: FoldedChat, poll: Message, now = Date.now()): PollTally {
  const opts = poll.options ?? [];
  const counts = opts.map(() => 0);
  const map = folded.votes.get(poll.id) ?? new Map<string, number[]>();
  let minePicks: number[] = [];
  map.forEach((picks, who) => {
    for (const p of picks) counts[p] += 1;
    if (who === "__me__") minePicks = picks;
  });
  const total = counts.reduce((a, b) => a + b, 0);
  const closedBy = folded.closed?.get(poll.id);
  const closesAt = Math.min(closedBy ?? Infinity, poll.closesAt ?? Infinity);
  return {
    counts,
    total,
    voters: map.size,
    mine: minePicks.length ? minePicks[0] : -1,
    minePicks,
    closed: now >= closesAt,
    closesAt: Number.isFinite(closesAt) ? closesAt : undefined,
  };
}

/**
 * Se puede editar un texto propio durante 15 minutos. Con servidor, el mensaje
 * necesita su id definitivo (los temporales empiezan por "m_").
 */
export function canEdit(message: Message, now = Date.now(), allowTempId = false) {
  if (message.author !== "me" || message.kind !== "text") return false;
  if (now - message.createdAt > EDIT_WINDOW_MS) return false;
  return allowTempId || !message.id.startsWith("m_");
}

/** Limpia la pregunta y opciones de una encuesta. Devuelve null si no sirve. */
export function cleanPoll(question: string, options: string[]) {
  const q = question.trim().slice(0, 200);
  const seen = new Set<string>();
  const opts: string[] = [];
  for (const raw of options) {
    const o = raw.trim().slice(0, POLL_OPTION_MAX_LEN);
    if (!o || seen.has(o.toLowerCase())) continue;
    seen.add(o.toLowerCase());
    opts.push(o);
    if (opts.length >= POLL_MAX_OPTIONS) break;
  }
  if (!q || opts.length < 2) return null;
  return { question: q, options: opts };
}

// ─────────────────────────── Datos que llegan del servidor ───────────────────────────

/**
 * Valida los campos extra que llegan dentro del JSON de un mensaje.
 * El texto lo escribe otra persona, así que nada se usa sin revisar.
 */
export function sanitizeExtraFields(parsed: Record<string, unknown>) {
  const out: Pick<Message, "targetId" | "emoji" | "options" | "option" | "amount" | "fwd" | "sticker" | "multi" | "closesAt" | "picks" | "peaks"> = {};
  if (parsed.fwd === true) out.fwd = true;
  if (parsed.sticker === true) out.sticker = true;
  if (parsed.multi === true) out.multi = true;
  if (typeof parsed.closesAt === "number" && Number.isFinite(parsed.closesAt) && parsed.closesAt > 0) out.closesAt = Math.floor(parsed.closesAt);
  if (Array.isArray(parsed.picks)) {
    out.picks = parsed.picks.filter((n): n is number => typeof n === "number" && Number.isInteger(n) && n >= 0 && n < POLL_MAX_OPTIONS).slice(0, POLL_MAX_OPTIONS);
  }
  if (Array.isArray(parsed.peaks)) {
    out.peaks = parsed.peaks.filter((n): n is number => typeof n === "number" && Number.isFinite(n)).slice(0, 64).map((n) => Math.max(4, Math.min(100, Math.round(n))));
  }
  if (typeof parsed.targetId === "string" || typeof parsed.targetId === "number") {
    out.targetId = String(parsed.targetId).slice(0, 64);
  }
  if (typeof parsed.emoji === "string" && [...parsed.emoji].length <= 8) out.emoji = parsed.emoji;
  if (Array.isArray(parsed.options)) {
    out.options = parsed.options
      .filter((o): o is string => typeof o === "string")
      .slice(0, POLL_MAX_OPTIONS)
      .map((o) => o.slice(0, POLL_OPTION_MAX_LEN));
  }
  if (typeof parsed.option === "number" && Number.isInteger(parsed.option)) out.option = parsed.option;
  if (typeof parsed.amount === "number" && Number.isFinite(parsed.amount) && parsed.amount > 0) {
    out.amount = Math.floor(parsed.amount);
  }
  return out;
}

const KNOWN_KINDS = new Set(["text", "image", "file", "voice", "call", "video", "poll", "payment", "reaction", "vote", "edit", "system"]);

export function isKnownKind(kind: unknown): kind is Message["kind"] {
  return typeof kind === "string" && KNOWN_KINDS.has(kind);
}

/** Texto corto para notificaciones y la lista de chats. */
export function kindPreview(kind: string, body: string, extra: { amount?: number; emoji?: string } = {}) {
  switch (kind) {
    case "image":
      return body === "Sticker" ? "🌟 Sticker" : "📷 Foto";
    case "video":
      return "🎬 Video";
    case "voice":
      return "🎙️ Nota de voz";
    case "poll":
      return "📊 Encuesta: " + body;
    case "payment":
      return "💸 " + formatPPC(extra.amount ?? 0) + (body ? " · " + body : "");
    case "reaction":
      return extra.emoji ? "Reaccionó " + extra.emoji : "Quitó su reacción";
    case "vote":
      return "Votó en una encuesta";
    case "edit":
      return "✏️ " + body;
    default:
      return body;
  }
}

export function formatPPC(n: number) {
  return Math.floor(n || 0).toLocaleString("es") + " PPC";
}

// ─────────────────────────── Búsqueda dentro del chat ───────────────────────────

function fold(s: string) {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

/** Ids de los mensajes visibles que contienen el texto (sin importar tildes ni mayúsculas). */
export function searchMessages(messages: Message[], query: string) {
  const q = fold(query.trim());
  if (!q) return [] as string[];
  return messages
    .filter((m) => {
      const hay = [m.body, m.mediaName, ...(m.options ?? [])].filter(Boolean).join(" ");
      return fold(hay).includes(q);
    })
    .map((m) => m.id);
}

// ─────────────────────────── Formato de texto ───────────────────────────

export type TextToken =
  | { t: "text"; v: string }
  | { t: "bold" | "italic" | "strike" | "mono"; v: string }
  | { t: "link"; v: string; href: string };

const LINK_RE = /\bhttps?:\/\/[^\s<>"']+/gi;

/** Solo enlaces http/https bien formados (nada de javascript: ni data:). */
export function safeHref(raw: string) {
  const trimmed = raw.replace(/[),.;:!?]+$/, "");
  try {
    const url = new URL(trimmed);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    return { href: url.href, text: trimmed };
  } catch {
    return null;
  }
}

function splitLinks(text: string, out: TextToken[]) {
  let last = 0;
  for (const match of text.matchAll(LINK_RE)) {
    const start = match.index ?? 0;
    const safe = safeHref(match[0]);
    if (!safe) continue;
    if (start > last) out.push({ t: "text", v: text.slice(last, start) });
    out.push({ t: "link", v: safe.text, href: safe.href });
    last = start + safe.text.length;
  }
  if (last < text.length) out.push({ t: "text", v: text.slice(last) });
}

const MARKS: Array<{ re: RegExp; t: "bold" | "italic" | "strike" | "mono" }> = [
  { re: /```([\s\S]+?)```/, t: "mono" },
  { re: /(?<![\w*])\*(?!\s)([^*\n]+?)(?<!\s)\*(?![\w*])/, t: "bold" },
  { re: /(?<![\w_])_(?!\s)([^_\n]+?)(?<!\s)_(?![\w_])/, t: "italic" },
  { re: /(?<![\w~])~(?!\s)([^~\n]+?)(?<!\s)~(?![\w~])/, t: "strike" },
];

/**
 * Formato como en otras apps de chat: *negrita*, _cursiva_, ~tachado~ y
 * ```monoespaciado```. Los enlaces http(s) se vuelven tocables.
 */
export function formatText(text: string): TextToken[] {
  const out: TextToken[] = [];
  let rest = text;
  while (rest) {
    let best: { index: number; length: number; inner: string; t: (typeof MARKS)[number]["t"] } | null = null;
    for (const mark of MARKS) {
      const m = mark.re.exec(rest);
      if (m && (best === null || m.index < best.index)) {
        best = { index: m.index, length: m[0].length, inner: m[1], t: mark.t };
      }
    }
    if (!best) {
      splitLinks(rest, out);
      break;
    }
    // No partir un enlace por la mitad: si la marca cae dentro de un enlace, tratar el texto como plano.
    const before = rest.slice(0, best.index);
    const linkInside = [...rest.matchAll(LINK_RE)].some((l) => {
      const s = l.index ?? 0;
      return s < best!.index + best!.length && s + l[0].length > best!.index;
    });
    if (linkInside) {
      splitLinks(rest, out);
      break;
    }
    if (before) splitLinks(before, out);
    out.push({ t: best.t, v: best.inner });
    rest = rest.slice(best.index + best.length);
  }
  return out;
}
