/**
 * PapuWhats Plus 3 (reto 3) — rutas nuevas del servidor y utilidades.
 *
 * Invitaciones con link/QR, archivar y silenciar, temas y fondos por chat,
 * stickers propios, canales, menciones, notas de voz con onda, foto de perfil
 * y estilo guardado en la cuenta.
 *
 * Si una ruta todavía no existe (404 con HTML), todo sigue funcionando con lo
 * que se guarda en este dispositivo.
 */
import { create } from "zustand";
import { call, chatParams, groupIdOf, isGroupChatId, resolveMediaUrl, type Res } from "@/lib/papu/plus2";

// ─────────────── tipos del servidor ───────────────

export type ApiInvite = { code: string; expires_at?: string | null; max_uses?: number | null };
export type ApiInvitePeek = {
  group: { id: number; name: string; about?: string | null; avatar_url?: string | null; kind?: "group" | "channel"; members_count?: number };
  already_member?: boolean;
};
export type ApiChatPrefs = {
  chat_key: string;
  archived?: boolean;
  muted_until?: string | null;
  theme?: string | null;
  wallpaper?: string | null;
  wallpaper_dim?: number | null;
  updated_at?: string;
};
export type ApiSticker = { id: number; url: string; created_at?: string };
export type ApiAvatar = { nick: string; avatar_url?: string | null; avatar_emoji?: string | null; avatar_color?: string | null };

function list<T>(data: any, key: string): T[] {
  if (Array.isArray(data)) return data as T[];
  if (data && Array.isArray(data[key])) return data[key] as T[];
  return [];
}

export const Plus3 = {
  // F5 · invitaciones
  createInvite: (groupId: number, opts: { expires_hours?: number | null; max_uses?: number | null; new?: boolean } = {}) =>
    call<ApiInvite>("POST", `/papuwhats/groups/${groupId}/invite`, opts),
  revokeInvites: (groupId: number) => call<any>("DELETE", `/papuwhats/groups/${groupId}/invite`),
  peekInvite: (code: string) => call<ApiInvitePeek>("GET", `/papuwhats/invites/${encodeURIComponent(code)}`),
  joinInvite: (code: string) => call<any>("POST", `/papuwhats/invites/${encodeURIComponent(code)}/join`),

  // F7 + F10 · preferencias por chat
  async chatPrefs(): Promise<Res<ApiChatPrefs[]>> {
    const r = await call<any>("GET", "/papuwhats/chat-prefs");
    return r.ok ? { ok: true, data: list<ApiChatPrefs>(r.data, "prefs") } : r;
  },
  putChatPrefs: (chatId: string, patch: Partial<Omit<ApiChatPrefs, "chat_key" | "updated_at">> & { muted_until?: string | null }) =>
    call<ApiChatPrefs>("PUT", "/papuwhats/chat-prefs", { ...chatParams(chatId), ...patch }),

  // F8 · stickers
  async stickers(): Promise<Res<ApiSticker[]>> {
    const r = await call<any>("GET", "/papuwhats/stickers");
    return r.ok ? { ok: true, data: list<ApiSticker>(r.data, "stickers") } : r;
  },
  addSticker: (mediaId: string) => call<ApiSticker>("POST", "/papuwhats/stickers", { media_id: mediaId }),
  removeSticker: (id: number) => call<any>("DELETE", `/papuwhats/stickers/${id}`),

  // R1 · estilo en la cuenta
  getPrefs: () => call<{ prefs: Record<string, unknown>; updated_at?: string | null }>("GET", "/papuwhats/me/prefs"),
  putPrefs: (prefs: Record<string, unknown>) => call<{ updated_at?: string }>("PUT", "/papuwhats/me/prefs", { prefs }),

  // R2 · foto de perfil
  putAvatar: (patch: { avatar_url?: string | null; avatar_emoji?: string | null; avatar_color?: string | null }) =>
    call<ApiAvatar>("PUT", "/papuwhats/me/avatar", patch),
  async avatars(nicks: string[]): Promise<Res<ApiAvatar[]>> {
    const clean = nicks.filter((n) => NICK_RE.test(n)).slice(0, 100);
    if (!clean.length) return { ok: true, data: [] };
    const r = await call<any>("GET", "/papuwhats/avatars?nicks=" + clean.map(encodeURIComponent).join(","));
    return r.ok ? { ok: true, data: list<ApiAvatar>(r.data, "avatars") } : r;
  },
};

export const NICK_RE = /^[A-Za-z0-9_.-]{2,30}$/;

// ─────────────── utilidades puras ───────────────

/** "/papuwhats/media/<id>" o la URL completa → id, si es un archivo del servidor. */
export function mediaIdOf(url: string | undefined | null): string | null {
  if (!url) return null;
  const m = /\/papuwhats\/media\/([A-Za-z0-9_-]{16,64})(?:$|[?#])/.exec(url);
  return m ? m[1] : null;
}

/** Ruta relativa "/papuwhats/media/<id>" (lo que se guarda en el servidor). */
export function mediaPath(url: string | undefined | null): string | null {
  const id = mediaIdOf(url);
  return id ? "/papuwhats/media/" + id : null;
}

// F4 · menciones
export const MENTION_RE = /(^|[^\w])@([A-Za-z0-9_.-]{2,30})/g;

/** Nicks mencionados en un texto (sin repetir, en minúscula). */
export function parseMentions(text: string): string[] {
  const out = new Set<string>();
  for (const m of text.matchAll(MENTION_RE)) out.add(m[2].toLowerCase());
  return [...out].slice(0, 20);
}

/** Si el cursor está escribiendo una mención, devuelve lo escrito tras la @ y dónde empieza. */
export function mentionAt(text: string, caret: number): { query: string; start: number } | null {
  const before = text.slice(0, caret);
  const m = /(^|\s)@([A-Za-z0-9_.-]{0,30})$/.exec(before);
  if (!m) return null;
  return { query: m[2], start: caret - m[2].length - 1 };
}

/** Pone "@nick " en lugar de la mención a medio escribir. */
export function applyMention(text: string, caret: number, nick: string): { text: string; caret: number } {
  const at = mentionAt(text, caret);
  if (!at) return { text, caret };
  const insert = "@" + nick + " ";
  const next = text.slice(0, at.start) + insert + text.slice(caret);
  return { text: next, caret: at.start + insert.length };
}

/** Sugerencias de miembros para una mención (máx. 6). */
export function mentionSuggestions(members: string[], query: string, me: string): string[] {
  const q = query.toLowerCase();
  const pool = members.filter((n) => n.toLowerCase() !== me.toLowerCase());
  const starts = pool.filter((n) => n.toLowerCase().startsWith(q));
  const inside = pool.filter((n) => !n.toLowerCase().startsWith(q) && n.toLowerCase().includes(q));
  return [...starts, ...inside].slice(0, 6);
}

// F7 · silenciar
export const MUTE_OPTIONS = [
  { id: "8h", label: "8 horas", ms: 8 * 3600_000 },
  { id: "1w", label: "1 semana", ms: 7 * 86400_000 },
  { id: "forever", label: "Siempre", ms: Infinity },
] as const;

export function muteUntilFor(id: (typeof MUTE_OPTIONS)[number]["id"], now = Date.now()): number {
  const opt = MUTE_OPTIONS.find((o) => o.id === id);
  if (!opt || opt.ms === Infinity) return FOREVER;
  return now + opt.ms;
}
/** "Siempre" = año 9999. */
export const FOREVER = Date.UTC(9999, 11, 31);

export function muteLabel(until: number | null | undefined, now = Date.now()): string {
  if (!until || until <= now) return "";
  if (until >= FOREVER - 86400_000) return "Silenciado siempre";
  const d = new Date(until);
  const sameDay = new Date(now).toDateString() === d.toDateString();
  const hm = d.toLocaleTimeString("es-CO", { hour: "numeric", minute: "2-digit" });
  return "Silenciado hasta " + (sameDay ? hm : d.toLocaleDateString("es-CO", { day: "numeric", month: "short" }) + ", " + hm);
}

// F10 · temas y fondos por chat
export const CHAT_THEMES = [
  { id: "", label: "El de la app", accent: "", bubble: "" },
  { id: "ambar", label: "Ámbar", accent: "#e2a15a", bubble: "#1b5c3d" },
  { id: "neon", label: "Neón", accent: "#39d0ff", bubble: "#12406b" },
  { id: "sakura", label: "Sakura", accent: "#ff8fc8", bubble: "#6b1f4a" },
  { id: "oceano", label: "Océano", accent: "#4fd1c5", bubble: "#134e4a" },
  { id: "bosque", label: "Bosque", accent: "#8bd450", bubble: "#2d4a1b" },
  { id: "lava", label: "Lava", accent: "#ff6b4a", bubble: "#6b2414" },
  { id: "uva", label: "Uva", accent: "#b18cff", bubble: "#3f2a78" },
  { id: "oro", label: "Oro", accent: "#ffd166", bubble: "#5a4512" },
] as const;
export type ChatThemeId = (typeof CHAT_THEMES)[number]["id"];

export const WALLPAPERS = [
  { id: "", label: "Puntos (el de siempre)", css: "" },
  { id: "noche", label: "Noche", css: "radial-gradient(120% 80% at 20% 0%, #1d2a4a 0%, #0b0f1c 55%, #05070d 100%)" },
  { id: "atardecer", label: "Atardecer", css: "linear-gradient(160deg, #3b1d3a 0%, #6b2b2b 45%, #c06b3a 100%)" },
  { id: "aurora", label: "Aurora", css: "linear-gradient(135deg, #0b3d3a 0%, #102a4c 50%, #3b1d5a 100%)" },
  { id: "sakura", label: "Sakura", css: "radial-gradient(90% 70% at 80% 10%, #5a2340 0%, #2a1020 60%, #12060d 100%)" },
  { id: "bosque", label: "Bosque", css: "linear-gradient(180deg, #11261a 0%, #0b1a12 60%, #060d09 100%)" },
  { id: "rayas", label: "Rayas", css: "repeating-linear-gradient(45deg, #15130f 0 14px, #1c1913 14px 28px)" },
  { id: "cuadros", label: "Cuadros", css: "conic-gradient(from 90deg at 1px 1px, #0c0b09 90deg, #221f19 0) 0 0 / 28px 28px" },
  { id: "papu", label: "Papu", css: "radial-gradient(circle at 25% 25%, rgba(226,161,90,.18) 0 2px, transparent 3px) 0 0 / 26px 26px, linear-gradient(180deg, #16140f, #0c0b09)" },
] as const;

export type ChatPrefs = {
  archived: boolean;
  /** ms; 0 = no silenciado */
  mutedUntil: number;
  theme: string;
  /** "", "preset:<id>" o URL de una foto del servidor */
  wallpaper: string;
  /** 0-90 */
  dim: number;
};
export const DEFAULT_CHAT_PREFS: ChatPrefs = { archived: false, mutedUntil: 0, theme: "", wallpaper: "", dim: 35 };

/** Clave local de un chat: grupo "g:<id>", DM el nick en minúscula. */
export const prefKey = (chatId: string) => (isGroupChatId(chatId) ? chatId : chatId.toLowerCase());

/** chat_key del servidor → clave local. */
export function prefKeyFromServer(chatKey: string, me: string): string | null {
  if (chatKey.startsWith("g:")) return groupIdOf(chatKey) ? chatKey : null;
  if (!chatKey.startsWith("dm:")) return null;
  const [a, b] = chatKey.slice(3).split("|");
  const mine = me.toLowerCase();
  const other = a === mine ? b : b === mine ? a : null;
  return other && NICK_RE.test(other) ? other.toLowerCase() : null;
}

export function sanitizeChatPrefs(raw: Partial<ApiChatPrefs> | null | undefined): ChatPrefs {
  const out: ChatPrefs = { ...DEFAULT_CHAT_PREFS };
  if (!raw) return out;
  out.archived = raw.archived === true;
  if (raw.muted_until) {
    const t = new Date(raw.muted_until).getTime();
    if (Number.isFinite(t)) out.mutedUntil = t;
  }
  if (typeof raw.theme === "string" && CHAT_THEMES.some((t) => t.id === raw.theme)) out.theme = raw.theme;
  if (typeof raw.wallpaper === "string") {
    if (/^preset:[a-z0-9-]{1,24}$/.test(raw.wallpaper) && WALLPAPERS.some((w) => "preset:" + w.id === raw.wallpaper)) out.wallpaper = raw.wallpaper;
    else if (mediaPath(raw.wallpaper)) out.wallpaper = mediaPath(raw.wallpaper)!;
  }
  if (typeof raw.wallpaper_dim === "number" && Number.isFinite(raw.wallpaper_dim)) out.dim = Math.max(0, Math.min(90, Math.round(raw.wallpaper_dim)));
  return out;
}

/** Estilos del hilo para el tema y fondo de un chat. */
export function chatSurfaceStyle(p: ChatPrefs): { vars: Record<string, string>; background?: string } {
  const theme = CHAT_THEMES.find((t) => t.id === p.theme);
  const vars: Record<string, string> = {};
  if (theme && theme.accent) {
    vars["--color-amber"] = theme.accent;
    vars["--color-moss"] = theme.bubble;
  }
  let background: string | undefined;
  if (p.wallpaper.startsWith("preset:")) {
    const w = WALLPAPERS.find((x) => "preset:" + x.id === p.wallpaper);
    if (w && w.css) background = `linear-gradient(rgba(0,0,0,${(p.dim / 100).toFixed(2)}), rgba(0,0,0,${(p.dim / 100).toFixed(2)})), ${w.css}`;
  } else if (p.wallpaper) {
    const url = resolveMediaUrl(p.wallpaper);
    if (url) background = `linear-gradient(rgba(0,0,0,${(p.dim / 100).toFixed(2)}), rgba(0,0,0,${(p.dim / 100).toFixed(2)})), url("${url.replace(/["\\]/g, "")}") center / cover no-repeat`;
  }
  return { vars, background };
}

// ─────────────── store de preferencias por chat ───────────────

const CHAT_PREFS_LS = "papuwhats_chat_prefs_v1";

function loadLocalChatPrefs(): Record<string, ChatPrefs> {
  try {
    const raw = JSON.parse(localStorage.getItem(CHAT_PREFS_LS) || "{}");
    const out: Record<string, ChatPrefs> = {};
    for (const [k, v] of Object.entries(raw || {})) {
      if (typeof k !== "string" || k.length > 70 || !v || typeof v !== "object") continue;
      const p = v as Partial<ChatPrefs>;
      out[k] = {
        archived: p.archived === true,
        mutedUntil: typeof p.mutedUntil === "number" ? p.mutedUntil : 0,
        theme: typeof p.theme === "string" && CHAT_THEMES.some((t) => t.id === p.theme) ? p.theme : "",
        wallpaper: typeof p.wallpaper === "string" && (/^preset:[a-z0-9-]{1,24}$/.test(p.wallpaper) || !!mediaPath(p.wallpaper)) ? p.wallpaper : "",
        dim: typeof p.dim === "number" ? Math.max(0, Math.min(90, p.dim)) : DEFAULT_CHAT_PREFS.dim,
      };
    }
    return out;
  } catch {
    return {};
  }
}

type ChatPrefsState = {
  prefs: Record<string, ChatPrefs>;
  serverReady: boolean | null;
  get: (chatId: string) => ChatPrefs;
  set: (chatId: string, patch: Partial<ChatPrefs>) => Promise<string>;
  load: (me: string) => Promise<void>;
};

export const useChatPrefs = create<ChatPrefsState>((set, get) => ({
  prefs: typeof window === "undefined" ? {} : loadLocalChatPrefs(),
  serverReady: null,
  get: (chatId) => get().prefs[prefKey(chatId)] ?? DEFAULT_CHAT_PREFS,
  set: async (chatId, patch) => {
    const key = prefKey(chatId);
    const next = { ...(get().prefs[key] ?? DEFAULT_CHAT_PREFS), ...patch };
    const all = { ...get().prefs, [key]: next };
    set({ prefs: all });
    try {
      localStorage.setItem(CHAT_PREFS_LS, JSON.stringify(all));
    } catch {
      /* sin almacenamiento */
    }
    if (chatId === "valeria" || chatId === "mateo") return "";
    const body: Record<string, unknown> = {};
    if ("archived" in patch) body.archived = next.archived;
    if ("mutedUntil" in patch) body.muted_until = !next.mutedUntil ? null : next.mutedUntil >= FOREVER - 86400_000 ? "forever" : new Date(next.mutedUntil).toISOString();
    if ("theme" in patch) body.theme = next.theme || null;
    if ("wallpaper" in patch) body.wallpaper = next.wallpaper || null;
    if ("dim" in patch) body.wallpaper_dim = next.dim;
    const r = await Plus3.putChatPrefs(chatId, body);
    if (!r.ok) {
      if (r.notReady) {
        set({ serverReady: false });
        return "";
      }
      return r.error;
    }
    set({ serverReady: true });
    return "";
  },
  load: async (me) => {
    const r = await Plus3.chatPrefs();
    if (!r.ok) {
      if (r.notReady) set({ serverReady: false });
      return;
    }
    const all = { ...get().prefs };
    for (const row of r.data) {
      const key = prefKeyFromServer(String(row.chat_key || ""), me);
      if (key) all[key] = sanitizeChatPrefs(row);
    }
    set({ prefs: all, serverReady: true });
    try {
      localStorage.setItem(CHAT_PREFS_LS, JSON.stringify(all));
    } catch {
      /* sin almacenamiento */
    }
  },
}));

/** Para el store de mensajes: ¿este chat está silenciado ahora (por tiempo)? */
export function isMutedNow(chatId: string, now = Date.now()): boolean {
  const p = useChatPrefs.getState().prefs[prefKey(chatId)];
  return !!p && p.mutedUntil > now;
}

// ─────────────── fotos de perfil ───────────────

export type AvatarInfo = { url?: string; emoji?: string; color?: string };

export function sanitizeAvatar(a: ApiAvatar): AvatarInfo {
  const out: AvatarInfo = {};
  const url = resolveMediaUrl(mediaPath(a.avatar_url ?? "") ?? "");
  if (url) out.url = url;
  if (typeof a.avatar_emoji === "string" && a.avatar_emoji && [...a.avatar_emoji].length <= 8) out.emoji = a.avatar_emoji;
  if (typeof a.avatar_color === "string" && /^#[0-9a-fA-F]{6}$/.test(a.avatar_color)) out.color = a.avatar_color;
  return out;
}

type AvatarState = {
  byNick: Record<string, AvatarInfo>;
  fetchedAt: Record<string, number>;
  setMine: (me: string, info: AvatarInfo) => void;
  ensure: (nicks: string[]) => Promise<void>;
};

export const useAvatars = create<AvatarState>((set, get) => ({
  byNick: {},
  fetchedAt: {},
  setMine: (me, info) => set({ byNick: { ...get().byNick, [me.toLowerCase()]: info } }),
  ensure: async (nicks: string[]) => {
    const now = Date.now();
    const want = [...new Set<string>(nicks.map((n) => n.toLowerCase()))].filter((n) => NICK_RE.test(n) && now - (get().fetchedAt[n] ?? 0) > 5 * 60_000);
    if (!want.length) return;
    const fetchedAt = { ...get().fetchedAt };
    for (const n of want) fetchedAt[n] = now;
    set({ fetchedAt });
    const r = await Plus3.avatars(want);
    if (!r.ok) return;
    const byNick = { ...get().byNick };
    for (const a of r.data) if (a && typeof a.nick === "string") byNick[a.nick.toLowerCase()] = sanitizeAvatar(a);
    set({ byNick });
  },
}));

// ─────────────── stickers y fotos ───────────────

function loadImage(file: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("No pude abrir la imagen."));
    };
    img.src = url;
  });
}

function canvasBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("No pude preparar la imagen."))), type, quality);
  });
}

export type StickerShape = "square" | "round" | "rounded";

/** Recorta una foto al centro y la deja en 512×512 WebP (con texto opcional abajo). */
export async function makeStickerBlob(file: Blob, opts: { shape: StickerShape; text?: string; zoom?: number }): Promise<Blob> {
  const img = await loadImage(file);
  const size = 512;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Tu navegador no deja crear stickers.");
  const zoom = Math.max(1, Math.min(3, opts.zoom ?? 1));
  const side = Math.min(img.width, img.height) / zoom;
  const sx = (img.width - side) / 2;
  const sy = (img.height - side) / 2;
  ctx.save();
  ctx.beginPath();
  if (opts.shape === "round") ctx.arc(size / 2, size / 2, size / 2 - 8, 0, Math.PI * 2);
  else if (opts.shape === "rounded") roundRect(ctx, 8, 8, size - 16, size - 16, 72);
  else ctx.rect(0, 0, size, size);
  ctx.closePath();
  ctx.clip();
  ctx.drawImage(img, sx, sy, side, side, 0, 0, size, size);
  ctx.restore();
  if (opts.shape !== "square") {
    ctx.lineWidth = 12;
    ctx.strokeStyle = "#ffffff";
    ctx.beginPath();
    if (opts.shape === "round") ctx.arc(size / 2, size / 2, size / 2 - 8, 0, Math.PI * 2);
    else roundRect(ctx, 8, 8, size - 16, size - 16, 72);
    ctx.stroke();
  }
  const text = (opts.text || "").trim().slice(0, 28);
  if (text) {
    ctx.font = "800 64px Outfit, system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "bottom";
    ctx.lineJoin = "round";
    ctx.lineWidth = 12;
    ctx.strokeStyle = "#000000";
    ctx.fillStyle = "#ffffff";
    let fs = 64;
    while (fs > 28 && ctx.measureText(text).width > size - 40) {
      fs -= 4;
      ctx.font = `800 ${fs}px Outfit, system-ui, sans-serif`;
    }
    ctx.strokeText(text, size / 2, size - 28);
    ctx.fillText(text, size / 2, size - 28);
  }
  try {
    const webp = await canvasBlob(canvas, "image/webp", 0.86);
    if (webp.type === "image/webp") return webp;
  } catch {
    /* Safari viejo: PNG */
  }
  return canvasBlob(canvas, "image/png", 0.92);
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
}

/** Foto de perfil: recorte cuadrado al centro, 320×320 WebP/JPEG. */
export async function makeAvatarBlob(file: Blob): Promise<Blob> {
  const img = await loadImage(file);
  const size = 320;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Tu navegador no deja preparar la foto.");
  const side = Math.min(img.width, img.height);
  ctx.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, size, size);
  try {
    const webp = await canvasBlob(canvas, "image/webp", 0.85);
    if (webp.type === "image/webp") return webp;
  } catch {
    /* sin WebP */
  }
  return canvasBlob(canvas, "image/jpeg", 0.88);
}

/** Fondo de chat: la foto reducida a 1280 px de lado como máximo. */
export async function makeWallpaperBlob(file: Blob): Promise<Blob> {
  const img = await loadImage(file);
  const scale = Math.min(1, 1280 / Math.max(img.width, img.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(img.width * scale));
  canvas.height = Math.max(1, Math.round(img.height * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Tu navegador no deja preparar la foto.");
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvasBlob(canvas, "image/jpeg", 0.82);
}

type StickerState = {
  list: ApiSticker[];
  loaded: boolean;
  notReady: boolean;
  load: () => Promise<void>;
};

export const useStickers = create<StickerState>((set) => ({
  list: [],
  loaded: false,
  notReady: false,
  load: async () => {
    const r = await Plus3.stickers();
    if (!r.ok) {
      set({ loaded: true, notReady: !!r.notReady });
      return;
    }
    set({
      list: r.data.filter((s) => s && Number.isInteger(s.id) && mediaPath(s.url)),
      loaded: true,
      notReady: false,
    });
  },
}));

// ─────────────── notas de voz ───────────────

export const VOICE_SPEEDS = [1, 1.5, 2] as const;
const SPEED_LS = "papuwhats_voice_speed";

export function savedSpeed(): number {
  try {
    const n = Number(localStorage.getItem(SPEED_LS));
    return (VOICE_SPEEDS as readonly number[]).includes(n) ? n : 1;
  } catch {
    return 1;
  }
}
export function saveSpeed(n: number) {
  try {
    localStorage.setItem(SPEED_LS, String(n));
  } catch {
    /* sin almacenamiento */
  }
}
export function nextSpeed(n: number): number {
  const i = (VOICE_SPEEDS as readonly number[]).indexOf(n);
  return VOICE_SPEEDS[(i + 1) % VOICE_SPEEDS.length];
}

/** Reduce muestras de audio a N picos de 4 a 100. */
export function peaksFromSamples(samples: Float32Array, count = 40): number[] {
  if (!samples.length) return [];
  const step = Math.max(1, Math.floor(samples.length / count));
  const raw: number[] = [];
  for (let i = 0; i < count; i++) {
    let max = 0;
    const start = i * step;
    const end = Math.min(samples.length, start + step);
    for (let j = start; j < end; j += 4) {
      const v = Math.abs(samples[j]);
      if (v > max) max = v;
    }
    raw.push(max);
  }
  const top = Math.max(...raw, 0.0001);
  return raw.map((v) => Math.max(4, Math.min(100, Math.round((v / top) * 100))));
}

const peaksCache = new Map<string, number[]>();

/** Calcula la onda real de un audio (se guarda en memoria por URL). */
export async function peaksFor(source: Blob | string, count = 40): Promise<number[]> {
  const key = typeof source === "string" ? source : "";
  if (key && peaksCache.has(key)) return peaksCache.get(key)!;
  const Ctx: typeof AudioContext | undefined = (window as any).AudioContext || (window as any).webkitAudioContext;
  if (!Ctx) return [];
  const buf = typeof source === "string" ? await (await fetch(source)).arrayBuffer() : await source.arrayBuffer();
  const ctx = new Ctx();
  try {
    const audio = await ctx.decodeAudioData(buf.slice(0));
    const peaks = peaksFromSamples(audio.getChannelData(0), count);
    if (key) peaksCache.set(key, peaks);
    return peaks;
  } finally {
    void ctx.close?.();
  }
}

// ─────────────── QR (qrcodejs desde jsDelivr, igual que papusbank) ───────────────

let qrLoading: Promise<boolean> | null = null;

export function loadQrLib(): Promise<boolean> {
  if ((window as any).QRCode) return Promise.resolve(true);
  if (qrLoading) return qrLoading;
  qrLoading = new Promise((resolve) => {
    const s = document.createElement("script");
    s.src = "https://cdn.jsdelivr.net/npm/qrcodejs@1.0.0/qrcode.min.js?pb=2";
    s.integrity = "sha384-3zSEDfvllQohrq0PHL1fOXJuC/jSOO34H46t6UQfobFOmxE5BpjjaIJY5F2/bMnU";
    s.crossOrigin = "anonymous";
    s.async = true;
    s.onload = () => resolve(!!(window as any).QRCode);
    s.onerror = () => {
      qrLoading = null;
      resolve(false);
    };
    document.head.appendChild(s);
  });
  return qrLoading;
}

/** Link de invitación que abre PapuWhats con el código. */
export function inviteLink(code: string): string {
  const base = typeof window === "undefined" ? "https://lospapusxdd.github.io/papuwhats-web/" : window.location.origin + window.location.pathname;
  return base + "?unirse=" + encodeURIComponent(code);
}

export const INVITE_CODE_RE = /^[A-Za-z0-9_-]{6,40}$/;

/** Lee el código de ?unirse= (o de un link pegado). */
export function inviteCodeFrom(input: string): string | null {
  const s = input.trim();
  if (INVITE_CODE_RE.test(s)) return s;
  try {
    const u = new URL(s, "https://x.invalid/");
    const c = u.searchParams.get("unirse");
    return c && INVITE_CODE_RE.test(c) ? c : null;
  } catch {
    return null;
  }
}
