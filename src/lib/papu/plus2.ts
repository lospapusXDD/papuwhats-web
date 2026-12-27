/**
 * PapuWhats Plus 2 — cliente de las rutas nuevas del servidor (reto 2) y utilidades puras.
 *
 * Grupos, presencia ("escribiendo…" y "última vez"), archivos en el servidor,
 * mensajes programados, temporales, fijados, destacados, bloqueos/reportes,
 * estados con foto + vistas, y notificaciones push.
 *
 * Si una ruta todavía no existe en el servidor (Express responde 404 con HTML),
 * las funciones devuelven { ok: false, notReady: true } y la interfaz lo dice
 * sin romper el resto de la app.
 */
import { PapuApi, getBaseUrl } from "@/lib/papu/api";

export type Res<T> = { ok: true; data: T } | { ok: false; error: string; status: number; notReady?: boolean };

const NOT_READY = "Esto se está activando en el servidor. Prueba en un rato.";

export async function call<T>(method: string, path: string, body?: unknown, extraHeaders?: Record<string, string>): Promise<Res<T>> {
  let res: Response;
  try {
    const headers = { ...(PapuApi.getHeaders() as Record<string, string>), ...(extraHeaders || {}) };
    res = await fetch(getBaseUrl() + path, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    return { ok: false, error: "Sin conexión al servidor", status: 0 };
  }
  const text = await res.text().catch(() => "");
  let data: any = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { error: text };
  }
  if (!res.ok) {
    const htmlNotFound = res.status === 404 && /<html|Cannot (GET|POST|PUT|DELETE|PATCH)/i.test(String(data?.error ?? text));
    if (htmlNotFound) return { ok: false, error: NOT_READY, status: 404, notReady: true };
    return { ok: false, error: String(data?.error || "Error " + res.status), status: res.status };
  }
  return { ok: true, data: data as T };
}

// ─────────────── utilidades puras ───────────────

export const GROUP_PREFIX = "g:";
export const isGroupChatId = (chatId: string) => chatId.startsWith(GROUP_PREFIX);
export const groupIdOf = (chatId: string) => {
  const n = Number(chatId.slice(GROUP_PREFIX.length));
  return Number.isInteger(n) && n > 0 ? n : null;
};
export const groupChatId = (id: number | string) => GROUP_PREFIX + String(id);

/** Parámetros de chat para las rutas: DM → with=nick, grupo → group_id=id. */
export function chatParams(chatId: string): { with?: string; group_id?: number } {
  const gid = isGroupChatId(chatId) ? groupIdOf(chatId) : null;
  return gid ? { group_id: gid } : { with: chatId };
}
export function chatQuery(chatId: string) {
  const p = chatParams(chatId);
  return p.group_id ? "group_id=" + p.group_id : "with=" + encodeURIComponent(p.with || "");
}

const MEDIA_PATH_RE = /^\/papuwhats\/media\/[A-Za-z0-9_-]{16,64}$/;
/** Un archivo cifrado lleva su llave después del #; esa parte nunca viaja al servidor. */
const MEDIA_LLAVE_RE = /#e2=[A-Za-z0-9_-]{43}&h=[A-Za-z0-9_-]{43}&m=[a-z]+\/[a-z0-9.+-]+$/i;

/**
 * URL segura para mostrar un archivo: las rutas del servidor se completan con la
 * dirección del servidor; solo se aceptan data:, blob:, https: y esas rutas.
 */
export function resolveMediaUrl(url: unknown): string | undefined {
  if (typeof url !== "string" || !url) return undefined;
  if (MEDIA_PATH_RE.test(url.replace(MEDIA_LLAVE_RE, ""))) return getBaseUrl() + url;
  if (/^data:(image|audio|video|application)\/[a-z0-9.+-]+(;[a-z0-9=.+-]+)*;base64,/i.test(url)) return url;
  if (/^blob:/i.test(url)) return url;
  if (/^https:\/\//i.test(url)) return url;
  return undefined;
}

export const EPHEMERAL_OPTIONS = [
  { seconds: 0, label: "Desactivados" },
  { seconds: 86400, label: "24 horas" },
  { seconds: 604800, label: "7 días" },
  { seconds: 7776000, label: "90 días" },
] as const;
export function ephemeralLabel(seconds: number) {
  return EPHEMERAL_OPTIONS.find((o) => o.seconds === seconds)?.label ?? (seconds > 0 ? Math.round(seconds / 3600) + " horas" : "Desactivados");
}

/** "en línea" / "últ. vez hoy a las 3:10 p. m." / "" si la persona la oculta. */
export function lastSeenLabel(p: { online?: boolean; last_seen?: string | null } | undefined, now = Date.now()) {
  if (!p) return "";
  if (p.online) return "en línea";
  if (!p.last_seen) return "";
  const t = new Date(p.last_seen).getTime();
  if (!Number.isFinite(t)) return "";
  const d = new Date(t);
  const time = d.toLocaleTimeString("es-CO", { hour: "numeric", minute: "2-digit" });
  const startToday = new Date(now);
  startToday.setHours(0, 0, 0, 0);
  if (t >= startToday.getTime()) return "últ. vez hoy a las " + time;
  if (t >= startToday.getTime() - 864e5) return "últ. vez ayer a las " + time;
  return "últ. vez el " + d.toLocaleDateString("es-CO", { day: "numeric", month: "short" });
}

/** Valida la hora de un mensaje programado: entre 1 minuto y 30 días. */
export function validateScheduleTime(when: Date, now = Date.now()): string | null {
  const t = when.getTime();
  if (!Number.isFinite(t)) return "Elige una fecha y hora.";
  if (t < now + 60_000) return "Tiene que ser al menos dentro de 1 minuto.";
  if (t > now + 30 * 864e5) return "Máximo 30 días hacia adelante.";
  return null;
}

export const MEDIA_MAX_BYTES = 15 * 1024 * 1024;
export const MEDIA_TYPES = [
  "image/jpeg", "image/png", "image/webp", "image/gif",
  "audio/webm", "audio/ogg", "audio/mpeg", "audio/mp4",
  "video/mp4", "video/webm",
  "application/pdf",
];
export function canUpload(type: string, size: number) {
  const base = String(type || "").split(";")[0].trim().toLowerCase();
  return MEDIA_TYPES.includes(base) && size > 0 && size <= MEDIA_MAX_BYTES;
}

/** Clave VAPID (base64url) → bytes para PushManager.subscribe. */
export function urlBase64ToUint8Array(base64: string) {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const b64 = (base64 + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(b64);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

// ─────────────── tipos del servidor ───────────────

export type ApiGroup = {
  id: number;
  name: string;
  about?: string | null;
  avatar_url?: string | null;
  role?: "admin" | "member";
  members_count?: number;
  last_message?: string | null;
  last_message_at?: string | null;
  unread_count?: number;
  /** Reto 3: "channel" = canal de anuncios. */
  kind?: "group" | "channel";
};
export type ApiGroupMember = { nick: string; role: "admin" | "member"; joined_at?: string };
export type ApiGroupMessage = { id: number; from_nick: string; msg: string; created_at: string };
export type ApiPresence = { nick: string; online: boolean; last_seen: string | null; typing: boolean };
export type ApiScheduled = { id: number; to_nick?: string | null; group_id?: number | null; msg: string; send_at: string; status: string; error?: string | null };
export type ApiPin = { message_id: number; pinned_by: string; pinned_at: string; msg: string; from_nick: string; created_at: string };
export type ApiStarred = { chat_key: string; message_id: number; msg: string; from_nick: string; created_at: string; starred_at: string };
export type ApiStatus = {
  id: number | string;
  nick: string;
  text: string;
  created_at: string;
  media_url?: string | null;
  media_mime?: string | null;
  bg_color?: string | null;
  viewed_by_me?: boolean;
  views_count?: number;
  expires_at?: string | null;
};

const list = <T,>(d: any, key: string): T[] => (Array.isArray(d) ? d : Array.isArray(d?.[key]) ? d[key] : []);

// ─────────────── API ───────────────

export const Plus2 = {
  // PW1 · grupos
  async groups(): Promise<Res<ApiGroup[]>> {
    const r = await call<any>("GET", "/papuwhats/groups");
    return r.ok ? { ok: true, data: list<ApiGroup>(r.data, "groups") } : r;
  },
  async group(id: number): Promise<Res<{ group: ApiGroup; members: ApiGroupMember[] }>> {
    const r = await call<any>("GET", "/papuwhats/groups/" + id);
    return r.ok ? { ok: true, data: { group: r.data.group ?? r.data, members: list<ApiGroupMember>(r.data, "members") } } : r;
  },
  createGroup: (name: string, members: string[], about = "", kind: "group" | "channel" = "group") =>
    call<any>("POST", "/papuwhats/groups", kind === "channel" ? { name, about, members, kind } : { name, about, members }),
  updateGroup: (id: number, patch: { name?: string; about?: string }) => call<any>("PATCH", "/papuwhats/groups/" + id, patch),
  addMember: (id: number, nick: string) => call<any>("POST", "/papuwhats/groups/" + id + "/members", { nick }),
  removeMember: (id: number, nick: string) => call<any>("DELETE", "/papuwhats/groups/" + id + "/members/" + encodeURIComponent(nick)),
  setAdmin: (id: number, nick: string, admin: boolean) => call<any>("POST", "/papuwhats/groups/" + id + "/admins", { nick, admin }),
  async groupMessages(id: number, limit = 150): Promise<Res<ApiGroupMessage[]>> {
    const r = await call<any>("GET", "/papuwhats/groups/" + id + "/messages?limit=" + limit);
    return r.ok ? { ok: true, data: list<ApiGroupMessage>(r.data, "messages").slice().reverse() } : r;
  },
  sendGroupMessage: (id: number, msg: string) => call<ApiGroupMessage>("POST", "/papuwhats/groups/" + id + "/messages", { msg }),
  deleteGroupMessage: (id: number, mid: number | string) => call<any>("DELETE", "/papuwhats/groups/" + id + "/messages/" + encodeURIComponent(String(mid))),
  markGroupRead: (id: number, lastId: number) => call<any>("POST", "/papuwhats/groups/" + id + "/read", { last_id: lastId }),

  // PW2 · presencia
  ping: (typingTo?: string) => call<any>("POST", "/papuwhats/presence/ping", typingTo ? { typing_to: typingTo } : {}),
  async presence(nicks: string[]): Promise<Res<ApiPresence[]>> {
    const clean = nicks.filter(Boolean).slice(0, 50);
    if (!clean.length) return { ok: true, data: [] };
    const r = await call<any>("GET", "/papuwhats/presence?nicks=" + clean.map(encodeURIComponent).join(","));
    return r.ok ? { ok: true, data: list<ApiPresence>(r.data, "presence") } : r;
  },
  async groupTyping(id: number): Promise<Res<string[]>> {
    const r = await call<any>("GET", "/papuwhats/groups/" + id + "/typing");
    return r.ok ? { ok: true, data: list<string>(r.data, "typing").filter((x) => typeof x === "string") } : r;
  },
  presenceSettings: (showLastSeen: boolean) => call<any>("PUT", "/papuwhats/presence/settings", { show_last_seen: showLastSeen }),

  // PW3 · archivos
  async upload(blob: Blob, name: string): Promise<Res<{ id: string; url: string; mime: string; size: number }>> {
    const fd = new FormData();
    fd.append("file", blob, name.slice(0, 120) || "archivo");
    const headers = { ...(PapuApi.getHeaders() as Record<string, string>) };
    delete headers["Content-Type"];
    let res: Response;
    try {
      res = await fetch(getBaseUrl() + "/papuwhats/media", { method: "POST", headers, body: fd });
    } catch {
      return { ok: false, error: "Sin conexión al servidor", status: 0 };
    }
    const text = await res.text().catch(() => "");
    let data: any = {};
    try { data = text ? JSON.parse(text) : {}; } catch { data = { error: text }; }
    if (!res.ok) {
      if (res.status === 404 && /<html|Cannot POST/i.test(String(data?.error ?? text))) return { ok: false, error: NOT_READY, status: 404, notReady: true };
      return { ok: false, error: String(data?.error || "Error " + res.status), status: res.status };
    }
    const url = typeof data.url === "string" && MEDIA_PATH_RE.test(data.url) ? data.url : typeof data.id === "string" ? "/papuwhats/media/" + data.id : "";
    if (!MEDIA_PATH_RE.test(url)) return { ok: false, error: "El servidor no devolvió un archivo válido", status: 500 };
    return { ok: true, data: { id: String(data.id || url.split("/").pop()), url, mime: String(data.mime || blob.type), size: Number(data.size || blob.size) } };
  },

  // PW4 · programados
  schedule: (chatId: string, msg: string, sendAt: Date) => {
    const p = chatParams(chatId);
    return call<ApiScheduled>("POST", "/papuwhats/scheduled", { ...(p.group_id ? { group_id: p.group_id } : { to: p.with }), msg, send_at: sendAt.toISOString() });
  },
  async scheduled(chatId?: string): Promise<Res<ApiScheduled[]>> {
    const r = await call<any>("GET", "/papuwhats/scheduled" + (chatId ? "?" + chatQuery(chatId) : ""));
    return r.ok ? { ok: true, data: list<ApiScheduled>(r.data, "scheduled") } : r;
  },
  cancelScheduled: (id: number) => call<any>("DELETE", "/papuwhats/scheduled/" + id),

  // PW5 · temporales
  async ephemeral(chatId: string): Promise<Res<{ seconds: number; set_by?: string; set_at?: string }>> {
    const r = await call<any>("GET", "/papuwhats/ephemeral?" + chatQuery(chatId));
    return r.ok ? { ok: true, data: { seconds: Number(r.data?.seconds) || 0, set_by: r.data?.set_by, set_at: r.data?.set_at } } : r;
  },
  setEphemeral: (chatId: string, seconds: number) => call<any>("PUT", "/papuwhats/ephemeral", { ...chatParams(chatId), seconds }),

  // PW6 · fijados
  async pins(chatId: string): Promise<Res<ApiPin[]>> {
    const r = await call<any>("GET", "/papuwhats/pins?" + chatQuery(chatId));
    return r.ok ? { ok: true, data: list<ApiPin>(r.data, "pins") } : r;
  },
  pin: (chatId: string, messageId: number) => call<any>("POST", "/papuwhats/pins", { ...chatParams(chatId), message_id: messageId }),
  unpin: (chatId: string, messageId: number) => call<any>("DELETE", "/papuwhats/pins", { ...chatParams(chatId), message_id: messageId }),

  // PW7 · destacados
  async starred(): Promise<Res<ApiStarred[]>> {
    const r = await call<any>("GET", "/papuwhats/starred?limit=200");
    return r.ok ? { ok: true, data: list<ApiStarred>(r.data, "starred") } : r;
  },
  star: (chatId: string, messageId: number) => call<any>("POST", "/papuwhats/starred", { ...chatParams(chatId), message_id: messageId }),
  unstar: (chatId: string, messageId: number) => call<any>("DELETE", "/papuwhats/starred", { ...chatParams(chatId), message_id: messageId }),

  // PW8 · bloqueos y reportes
  async blocks(): Promise<Res<{ nick: string; created_at?: string }[]>> {
    const r = await call<any>("GET", "/papuwhats/blocks");
    return r.ok ? { ok: true, data: list<{ nick: string }>(r.data, "blocks") } : r;
  },
  block: (nick: string) => call<any>("POST", "/papuwhats/blocks", { nick }),
  unblock: (nick: string) => call<any>("DELETE", "/papuwhats/blocks/" + encodeURIComponent(nick)),
  report: (nick: string, reason: string, messageId?: number) =>
    call<any>("POST", "/papuwhats/reports", { nick, reason, ...(messageId ? { message_id: messageId } : {}) }),

  // PW9 · estados
  async statuses(): Promise<Res<ApiStatus[]>> {
    const r = await call<any>("GET", "/papuwhats/statuses");
    return r.ok ? { ok: true, data: list<ApiStatus>(r.data, "statuses") } : r;
  },
  postStatus: (text: string, mediaId?: string, bgColor?: string) =>
    call<any>("POST", "/papuwhats/status", { text, ...(mediaId ? { media_id: mediaId } : {}), ...(bgColor ? { bg_color: bgColor } : {}) }),
  viewStatus: (id: number | string) => call<any>("POST", "/papuwhats/statuses/" + encodeURIComponent(String(id)) + "/view", {}),
  async statusViews(id: number | string): Promise<Res<{ nick: string; viewed_at: string }[]>> {
    const r = await call<any>("GET", "/papuwhats/statuses/" + encodeURIComponent(String(id)) + "/views");
    return r.ok ? { ok: true, data: list<{ nick: string; viewed_at: string }>(r.data, "views") } : r;
  },
  deleteStatus: (id: number | string) => call<any>("DELETE", "/papuwhats/statuses/" + encodeURIComponent(String(id))),

  // PW10 · push
  async pushKey(): Promise<Res<string>> {
    const r = await call<any>("GET", "/papuwhats/push/key");
    if (!r.ok) return r;
    const key = String(r.data?.publicKey || "");
    return /^[A-Za-z0-9_-]{40,200}$/.test(key) ? { ok: true, data: key } : { ok: false, error: "Clave del servidor no válida", status: 500 };
  },
  subscribePush: (subscription: PushSubscriptionJSON) => call<any>("POST", "/papuwhats/push/subscribe", { subscription }),
  unsubscribePush: (endpoint: string) => call<any>("DELETE", "/papuwhats/push/subscribe", { endpoint }),
};
