/**
 * PapuWhats Plus 4 (reto 4) — rutas nuevas del servidor, estado de la app
 * guardado en la cuenta y utilidades puras.
 *
 * Mensajes: ver una vez, efectos, emojis grandes, álbum, video nota, dibujo,
 * ubicación, contacto, eventos, quiz, juegos, pedir PPC, respuesta privada y
 * respuesta a estados (todo viaja en el campo `p4` de mensajes JSON normales).
 * Chats: fijados, carpetas, no leídos marcados, borradores, búsqueda global,
 * recordatorios, tono y PIN por chat, ahorro de datos.
 * Grupos: permisos, modo lento, bienvenida, aprobación y quién leyó.
 * Privacidad, no molestar y respuesta automática de ausente.
 *
 * Si una ruta todavía no existe (404 con HTML), todo sigue funcionando con lo
 * que se guarda en este dispositivo.
 */
import { create } from "zustand";
import { call, chatParams, chatQuery, type Res } from "@/lib/papu/plus2";

// ═══════════════ tipos del servidor ═══════════════

import type { ApiGroupSettings } from "@/lib/papu/plus4-pure";
export type ApiJoinRequest = { nick: string; created_at?: string };
export type ApiReceipts = { read: { nick: string; read_at?: string | null }[]; pending: string[] };
export type ApiSearchHit = { chat_key?: string; with?: string | null; group_id?: number | null; id: number | string; from_nick: string; msg: string; created_at: string };
export type ApiPrivacy = {
  avatar: "all" | "contacts" | "nobody";
  about: "all" | "contacts" | "nobody";
  online: "all" | "nobody";
  statuses: "contacts" | "except" | "nobody";
  statuses_except: string[];
  read_receipts: boolean;
};
export type ApiNotify = {
  dnd_on: boolean;
  dnd_start: number;
  dnd_end: number;
  away_on: boolean;
  away_text: string | null;
  away_until: string | null;
};
export type ApiLinkPreview = { url: string; title?: string | null; description?: string | null; image?: string | null; site?: string | null };

export const DEFAULT_PRIVACY: ApiPrivacy = { avatar: "all", about: "all", online: "all", statuses: "contacts", statuses_except: [], read_receipts: true };
export const DEFAULT_NOTIFY: ApiNotify = { dnd_on: false, dnd_start: 1320, dnd_end: 420, away_on: false, away_text: null, away_until: null };

function list<T>(data: any, key: string): T[] {
  if (Array.isArray(data)) return data as T[];
  if (data && Array.isArray(data[key])) return data[key] as T[];
  return [];
}

export const Plus4 = {
  // B1 · ver una vez
  openOnce: (ref: string) => call<{ url: string; expires_in?: number }>("POST", "/papuwhats/once/open", { ref }),
  async onceStatus(chatId: string): Promise<Res<{ ref: string; opened_by: string[] }[]>> {
    const r = await call<any>("GET", "/papuwhats/once?" + chatQuery(chatId));
    return r.ok ? { ok: true, data: list(r.data, "once") } : r;
  },
  // B2 · buscar en todos los chats
  async search(q: string): Promise<Res<ApiSearchHit[]>> {
    const r = await call<any>("GET", "/papuwhats/search?limit=50&q=" + encodeURIComponent(q));
    return r.ok ? { ok: true, data: list<ApiSearchHit>(r.data, "results") } : r;
  },
  // B4 · ajustes del grupo
  putGroupSettings: (groupId: number, patch: ApiGroupSettings) => call<any>("PUT", `/papuwhats/groups/${groupId}/settings`, patch),
  // B5 · solicitudes para entrar
  async joinRequests(groupId: number): Promise<Res<ApiJoinRequest[]>> {
    const r = await call<any>("GET", `/papuwhats/groups/${groupId}/requests`);
    return r.ok ? { ok: true, data: list<ApiJoinRequest>(r.data, "requests") } : r;
  },
  decideRequest: (groupId: number, nick: string, approve: boolean) =>
    call<any>("POST", `/papuwhats/groups/${groupId}/requests/${encodeURIComponent(nick)}`, { approve }),
  // B6 · quién leyó
  receipts: (groupId: number, messageId: string) => call<ApiReceipts>("GET", `/papuwhats/groups/${groupId}/messages/${encodeURIComponent(messageId)}/receipts`),
  // B7 · privacidad
  getPrivacy: () => call<Partial<ApiPrivacy>>("GET", "/papuwhats/me/privacy"),
  putPrivacy: (patch: Partial<ApiPrivacy>) => call<Partial<ApiPrivacy>>("PUT", "/papuwhats/me/privacy", patch),
  // B8 · no molestar y ausente
  getNotify: () => call<Partial<ApiNotify>>("GET", "/papuwhats/me/notify"),
  putNotify: (patch: Partial<ApiNotify>) => call<Partial<ApiNotify>>("PUT", "/papuwhats/me/notify", patch),
  // B9 · vista previa de links
  linkPreview: (url: string) => call<ApiLinkPreview>("GET", "/papuwhats/link-preview?url=" + encodeURIComponent(url)),
  // B10 · estado de la app en la cuenta
  getState: () => call<Record<string, { value: unknown; updated_at?: string }>>("GET", "/papuwhats/me/state"),
  putState: (key: string, value: unknown) => call<{ updated_at?: string }>("PUT", "/papuwhats/me/state/" + key, { value }),
};

export { chatParams };

export * from "@/lib/papu/plus4-pure";
export { sanitizeP4, sanitizeFx, FX, FX_LABEL, type P4, type FxId } from "@/lib/papu/extras";
import { sanitizeState4, EMPTY_STATE4, type AppState4 } from "@/lib/papu/plus4-pure";

export function rollDice(): number {
  const b = new Uint8Array(1);
  do crypto.getRandomValues(b);
  while (b[0] >= 252);
  return (b[0] % 6) + 1;
}
export function flipCoin(): 0 | 1 {
  const b = new Uint8Array(1);
  crypto.getRandomValues(b);
  return (b[0] & 1) as 0 | 1;
}

// ═══════════════ PIN por chat ═══════════════

export async function pinHash(me: string, chatId: string, pin: string) {
  const data = new TextEncoder().encode("papu4:" + me.toLowerCase() + ":" + chatId.toLowerCase() + ":" + pin);
  const buf = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
}
export const PIN_RE = /^\d{4,6}$/;

// ═══════════════ borradores (solo en este dispositivo) ═══════════════

const DRAFT_LS = "papuwhats_drafts_v4";
function readDrafts(): Record<string, string> {
  try {
    const raw = JSON.parse(localStorage.getItem(DRAFT_LS) || "{}");
    return raw && typeof raw === "object" ? raw : {};
  } catch {
    return {};
  }
}
export function getDraft(chatId: string) {
  return readDrafts()[chatId] || "";
}
export function setDraft(chatId: string, text: string) {
  try {
    const all = readDrafts();
    if (text.trim()) all[chatId] = text.slice(0, 4000);
    else delete all[chatId];
    localStorage.setItem(DRAFT_LS, JSON.stringify(all));
  } catch {
    /* sin almacenamiento */
  }
}

const STATE_LS = "papuwhats_state_v4";
const STATE_KEY = "app4";

type Store4 = {
  state: AppState4;
  at: number;
  serverReady: boolean | null;
  /** Chats con PIN abiertos en esta sesión. */
  unlocked: Record<string, true>;
  /** Respuesta privada pendiente: al abrir el DM, el próximo mensaje lleva la cita. */
  privateQuote: { chatId: string; g: string; q: string } | null;
  update: (fn: (s: AppState4) => AppState4) => Promise<string>;
  pull: () => Promise<void>;
  reset: () => void;
};

function loadLocal(): { state: AppState4; at: number } {
  try {
    const raw = JSON.parse(localStorage.getItem(STATE_LS) || "null");
    if (raw && typeof raw === "object") return { state: sanitizeState4(raw.state), at: Number(raw.at) || 0 };
  } catch {
    /* nada */
  }
  return { state: EMPTY_STATE4, at: 0 };
}

let pushTimer: number | null = null;

export const useApp4 = create<Store4>((set, get) => {
  const initial = typeof window === "undefined" ? { state: EMPTY_STATE4, at: 0 } : loadLocal();
  const pushNow = async () => {
    const r = await Plus4.putState(STATE_KEY, { ...get().state, at: get().at });
    if (!r.ok) {
      if (r.notReady) set({ serverReady: false });
      return r.notReady ? "" : r.error;
    }
    set({ serverReady: true });
    return "";
  };
  return {
    state: initial.state,
    at: initial.at,
    serverReady: null,
    unlocked: {},
    privateQuote: null,
    update: async (fn) => {
      const state = sanitizeState4(fn(get().state));
      const at = Date.now();
      set({ state, at });
      try {
        localStorage.setItem(STATE_LS, JSON.stringify({ state, at }));
      } catch {
        /* sin almacenamiento */
      }
      if (typeof window === "undefined") return "";
      if (pushTimer) window.clearTimeout(pushTimer);
      return await new Promise<string>((resolve) => {
        pushTimer = window.setTimeout(() => {
          pushTimer = null;
          void pushNow().then(resolve);
        }, 600);
      });
    },
    pull: async () => {
      const r = await Plus4.getState();
      if (!r.ok) {
        if (r.notReady) set({ serverReady: false });
        return;
      }
      set({ serverReady: true });
      const row = r.data?.[STATE_KEY];
      if (!row || typeof row.value !== "object" || !row.value) {
        if (get().at > 0) void pushNow();
        return;
      }
      const remoteAt = Number((row.value as any).at) || 0;
      if (remoteAt > get().at) {
        const state = sanitizeState4(row.value);
        set({ state, at: remoteAt });
        try {
          localStorage.setItem(STATE_LS, JSON.stringify({ state, at: remoteAt }));
        } catch {
          /* sin almacenamiento */
        }
      } else if (get().at > remoteAt) {
        void pushNow();
      }
    },
    reset: () => set({ unlocked: {}, privateQuote: null }),
  };
});

