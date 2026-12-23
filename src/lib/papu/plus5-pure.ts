/**
 * Reto 5 (ideas con Grok) · utilidades puras de PapuWhats, sin imports de la app,
 * para poder probarlas con node.
 *
 * - Respuestas rápidas guardadas (/atajo)
 * - Grupos en modo «solo menciones»
 * - Listas de difusión
 * - Saltar a una fecha
 * - Confirmaciones de «mensaje importante»
 * - Estado de la conexión con el servidor
 */

// ═══════════════ estado guardado en la cuenta (me/state "app5") ═══════════════

export type QuickReply = { k: string; t: string };
export type BroadcastList = { id: string; name: string; members: string[] };
export type AppState5 = {
  quick: QuickReply[];
  /** Chats de grupo (g:ID) donde solo avisan las menciones. */
  mentionsOnly: string[];
  lists: BroadcastList[];
};
export const EMPTY_STATE5: AppState5 = { quick: [], mentionsOnly: [], lists: [] };

export const QUICK_MAX = 30;
export const QUICK_TEXT_MAX = 1000;
export const LIST_MAX = 10;
export const LIST_MEMBERS_MAX = 50;

const KEY_RE = /^[a-z0-9ñáéíóúü_-]{1,20}$/;
const NICK_RE = /^[A-Za-z0-9_.\-áéíóúÁÉÍÓÚñÑüÜ]{1,40}$/;
const GROUP_RE = /^g:\d{1,12}$/;

/** El atajo se guarda en minúsculas, sin "/" ni espacios. "" si no sirve. */
export function cleanQuickKey(raw: string): string {
  const k = (raw || "").trim().replace(/^\/+/, "").toLowerCase().replace(/\s+/g, "-");
  return KEY_RE.test(k) ? k : "";
}

export function sanitizeState5(raw: unknown): AppState5 {
  const r = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const quick: QuickReply[] = [];
  const seen = new Set<string>();
  if (Array.isArray(r.quick)) {
    for (const q of r.quick) {
      if (!q || typeof q !== "object") continue;
      const k = cleanQuickKey(String((q as any).k ?? ""));
      const t = typeof (q as any).t === "string" ? (q as any).t.slice(0, QUICK_TEXT_MAX) : "";
      if (!k || !t.trim() || seen.has(k)) continue;
      seen.add(k);
      quick.push({ k, t });
      if (quick.length >= QUICK_MAX) break;
    }
  }
  const mentionsOnly = Array.isArray(r.mentionsOnly)
    ? [...new Set(r.mentionsOnly.filter((c): c is string => typeof c === "string" && GROUP_RE.test(c)))].slice(0, 200)
    : [];
  const lists: BroadcastList[] = [];
  if (Array.isArray(r.lists)) {
    for (const l of r.lists) {
      if (!l || typeof l !== "object") continue;
      const id = typeof (l as any).id === "string" && /^[a-z0-9]{1,16}$/.test((l as any).id) ? (l as any).id : "";
      const name = typeof (l as any).name === "string" ? (l as any).name.trim().slice(0, 40) : "";
      const members = Array.isArray((l as any).members)
        ? [...new Set(((l as any).members as unknown[]).filter((n): n is string => typeof n === "string" && NICK_RE.test(n)))].slice(0, LIST_MEMBERS_MAX)
        : [];
      if (!id || !name || !members.length || lists.some((x) => x.id === id)) continue;
      lists.push({ id, name, members });
      if (lists.length >= LIST_MAX) break;
    }
  }
  return { quick, mentionsOnly, lists };
}

// ═══════════════ respuestas rápidas ═══════════════

/**
 * Si el cuadro empieza con "/" y todavía no tiene espacios, devuelve lo que va
 * después de la barra (puede ser ""). Si no, null.
 */
export function quickQuery(text: string): string | null {
  const m = /^\/([^\s/]{0,20})$/.exec(text || "");
  return m ? m[1].toLowerCase() : null;
}

/** Respuestas que empiezan por la búsqueda primero, luego las que la contienen. */
export function matchQuick(list: QuickReply[], query: string): QuickReply[] {
  const q = query.toLowerCase();
  const starts = list.filter((r) => r.k.startsWith(q));
  const rest = q ? list.filter((r) => !r.k.startsWith(q) && (r.k.includes(q) || r.t.toLowerCase().includes(q))) : [];
  return starts.concat(rest).slice(0, 8);
}

// ═══════════════ solo menciones ═══════════════

function escapeRe(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\-]/g, "\\$&");
}

/** ¿El texto menciona a este nick (o a @todos)? */
export function mentionsMe(text: string, me: string): boolean {
  if (!text || !me) return false;
  const re = new RegExp("(^|[^A-Za-z0-9_.\\-])@(" + escapeRe(me) + "|todos)(?![A-Za-z0-9_áéíóúñü])", "i");
  return re.test(text);
}

/**
 * Saca el texto de un mensaje tal como llega del servidor (JSON o texto plano).
 * Sirve para revisar menciones en el último mensaje de un grupo.
 */
export function rawBody(msg: string | null | undefined): string {
  if (!msg) return "";
  try {
    const p = JSON.parse(msg);
    if (p && typeof p === "object" && typeof p.body === "string") return p.body;
  } catch {
    /* texto plano */
  }
  return msg;
}

/** ¿Hay que callar este aviso de grupo por estar en «solo menciones»? */
export function skipByMentions(state: AppState5, chatId: string, lastMessage: string | null | undefined, me: string | null): boolean {
  if (!state.mentionsOnly.includes(chatId)) return false;
  if (!me) return true;
  return !mentionsMe(rawBody(lastMessage), me);
}

// ═══════════════ saltar a una fecha ═══════════════

/** Fecha local (yyyy-mm-dd) → inicio de ese día en ms. null si no sirve. */
export function dayStart(value: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value || "");
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return Number.isFinite(d.getTime()) ? d.getTime() : null;
}

/**
 * Primer mensaje desde ese día. Si el día es más viejo que lo cargado, el más
 * viejo (y `older: true`). Si es más nuevo que todo, el último.
 */
export function findByDate<T extends { id: string; createdAt: number }>(messages: T[], start: number): { id: string; older: boolean; exact: boolean } | null {
  if (!messages.length) return null;
  const sorted = messages.slice().sort((a, b) => a.createdAt - b.createdAt);
  if (start < sorted[0].createdAt) {
    const sameDay = sorted[0].createdAt < start + 86400_000;
    return { id: sorted[0].id, older: !sameDay, exact: sameDay };
  }
  const hit = sorted.find((m) => m.createdAt >= start);
  if (!hit) return { id: sorted[sorted.length - 1].id, older: false, exact: false };
  return { id: hit.id, older: false, exact: hit.createdAt < start + 86400_000 };
}

// ═══════════════ mensaje importante ═══════════════

/** Quién confirmó un mensaje importante (sin repetir y sin el autor). */
export function ackList(marks: { who: string; t: string; at: number }[], author: string): { who: string; at: number }[] {
  const out = new Map<string, number>();
  for (const m of marks) {
    if (m.t !== "ack" || m.who === author || out.has(m.who)) continue;
    out.set(m.who, m.at);
  }
  return [...out.entries()].map(([who, at]) => ({ who, at }));
}

// ═══════════════ recordatorio para todos ═══════════════

export const REMINDER_MIN_MS = 5 * 60_000;
export const REMINDER_MAX_MS = 60 * 86400_000;

/** Revisa texto y hora de un recordatorio. Devuelve el error o "". */
export function checkReminder(text: string, at: number, now = Date.now()): string {
  if (!text.trim()) return "Escribe de qué es el recordatorio.";
  if (!Number.isFinite(at)) return "Elige la fecha y la hora.";
  if (at < now + REMINDER_MIN_MS) return "Elige una hora al menos 5 minutos más tarde.";
  if (at > now + REMINDER_MAX_MS) return "El recordatorio puede ser hasta 60 días adelante.";
  return "";
}

// ═══════════════ conexión ═══════════════

export type NetState = "ok" | "offline" | "server" | "checking";

/** Resultado de un chequeo: sin internet, servidor/túnel caído o bien. */
export function netFromStatus(online: boolean, status: number): NetState {
  if (!online) return "offline";
  if (status === 0 || status === 502 || status === 503 || status === 504 || status === 521 || status === 522 || status === 523 || status === 530) return "server";
  return "ok";
}

export function newListId(): string {
  return Math.random().toString(36).slice(2, 10) || "l" + Date.now().toString(36);
}
