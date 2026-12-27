/**
 * Estado en vivo de las funciones nuevas: presencia, "escribiendo…", mensajes
 * fijados, temporales, destacados, bloqueos y notificaciones push.
 * Vive aparte del store principal para no tocar su forma guardada.
 */
import { create } from "zustand";
import { PapuApi } from "@/lib/papu/api";
import { usePapu } from "@/lib/papu/store";
import {
  Plus2,
  groupIdOf,
  isGroupChatId,
  lastSeenLabel,
  urlBase64ToUint8Array,
  type ApiPin,
  type ApiPresence,
  type ApiStarred,
} from "@/lib/papu/plus2";
import type { Chat } from "@/lib/papu/types";
import { e2Abrir } from "@/lib/papu/e2ee";

type LiveState = {
  presence: Record<string, ApiPresence>;
  groupTyping: Record<string, string[]>;
  pins: Record<string, ApiPin[]>;
  ephemeral: Record<string, number>;
  starred: ApiStarred[];
  starredKeys: Record<string, true>;
  blocked: string[];
  notReady: Record<string, boolean>;
  push: "unsupported" | "off" | "on" | "denied" | "working";
};

export const useLive = create<LiveState>(() => ({
  presence: {},
  groupTyping: {},
  pins: {},
  ephemeral: {},
  starred: [],
  starredKeys: {},
  blocked: [],
  notReady: {},
  push: "off",
}));

const lc = (s: string) => String(s || "").toLowerCase();
export const starKey = (chatId: string, messageId: string | number) => lc(chatId) + "|" + String(messageId);
const isServerId = (id: string) => /^\d+$/.test(id);

function loggedIn() {
  const s = usePapu.getState();
  return !!(s.sessionUserId && s.sessionUserId !== "demo" && PapuApi.getToken());
}
function markNotReady(key: string, notReady?: boolean) {
  if (notReady) useLive.setState((s) => ({ notReady: { ...s.notReady, [key]: true } }));
}

/** Cambia los chats DM del usuario según la presencia (sin tocar mensajes). */
function applyPresence(map: Record<string, ApiPresence>) {
  usePapu.setState((s) => {
    const id = s.sessionUserId;
    if (!id || !s.data[id]) return {};
    const data = s.data[id];
    let changed = false;
    const chats: Chat[] = data.chats.map((c) => {
      if (c.kind !== "dm") return c;
      const p = map[lc(c.id)];
      if (!p) return c;
      const presence: Chat["presence"] = p.online ? "online" : "away";
      const presenceText = lastSeenLabel(p);
      if (presence === c.presence && presenceText === c.presenceText) return c;
      changed = true;
      return { ...c, presence, presenceText };
    });
    const active = s.activeChatId;
    const typingId = active && !isGroupChatId(active) && map[lc(active)]?.typing ? active : null;
    if (!changed && typingId === s.typingId) return {};
    return { typingId, ...(changed ? { data: { ...s.data, [id]: { ...data, chats } } } : {}) };
  });
}

// ─────────────── presencia ───────────────
let lastPing = 0;
let lastTypingPing = 0;
let lastAllPresence = 0;
let loopTimer: number | null = null;

async function tick() {
  if (!loggedIn() || (typeof document !== "undefined" && document.hidden)) return;
  const now = Date.now();
  if (now - lastPing > 20000) {
    lastPing = now;
    const r = await Plus2.ping();
    if (!r.ok) markNotReady("presence", r.notReady);
  }
  if (useLive.getState().notReady.presence) return;
  const st = usePapu.getState();
  const chats = st.sessionUserId ? st.data[st.sessionUserId]?.chats ?? [] : [];
  const active = st.activeChatId;
  let nicks: string[] = [];
  if (now - lastAllPresence > 15000) {
    lastAllPresence = now;
    nicks = chats.filter((c) => c.kind === "dm").map((c) => c.id);
  } else if (active && !isGroupChatId(active)) {
    nicks = [active];
  }
  if (nicks.length) {
    const r = await Plus2.presence(nicks);
    if (r.ok) {
      const map = { ...useLive.getState().presence };
      r.data.forEach((p) => { if (p && p.nick) map[lc(p.nick)] = p; });
      useLive.setState({ presence: map });
      applyPresence(map);
    } else markNotReady("presence", r.notReady);
  }
  if (active && isGroupChatId(active)) {
    const gid = groupIdOf(active);
    if (gid) {
      const r = await Plus2.groupTyping(gid);
      if (r.ok) {
        const me = lc(st.sessionUserId || "");
        useLive.setState((s) => ({ groupTyping: { ...s.groupTyping, [active]: r.data.filter((n) => lc(n) !== me) } }));
      }
    }
  }
}

/** Avisa que estoy escribiendo (como mucho cada 3 s). */
export function notifyTyping(chatId: string) {
  if (!loggedIn() || useLive.getState().notReady.presence) return;
  const now = Date.now();
  if (now - lastTypingPing < 3000) return;
  lastTypingPing = now;
  lastPing = now;
  void Plus2.ping(chatId);
}

export async function setShowLastSeen(show: boolean) {
  return Plus2.presenceSettings(show);
}

// ─────────────── fijados y temporales del chat abierto ───────────────
let extrasFor: string | null = null;
let extrasAt = 0;
export async function loadChatExtras(chatId: string, force = false) {
  if (!loggedIn() || chatId === "valeria" || chatId === "mateo") return;
  const now = Date.now();
  if (!force && extrasFor === chatId && now - extrasAt < 15000) return;
  extrasFor = chatId;
  extrasAt = now;
  const [pins, eph] = await Promise.all([Plus2.pins(chatId), Plus2.ephemeral(chatId)]);
  if (pins.ok) {
    const filas = pins.data.slice(0, 3).map((p) => ({ ...p, id: p.message_id }));
    const abiertos = await e2Abrir(chatId, filas, usePapu.getState().sessionUserId, true);
    useLive.setState((s) => ({ pins: { ...s.pins, [chatId]: abiertos } }));
  }
  else markNotReady("pins", pins.notReady);
  if (eph.ok) useLive.setState((s) => ({ ephemeral: { ...s.ephemeral, [chatId]: eph.data.seconds } }));
  else markNotReady("ephemeral", eph.notReady);
}

export async function togglePinMessage(chatId: string, messageId: string): Promise<string | null> {
  if (!isServerId(messageId)) return "Espera a que el mensaje se envíe.";
  const pinned = (useLive.getState().pins[chatId] || []).some((p) => String(p.message_id) === messageId);
  const r = pinned ? await Plus2.unpin(chatId, Number(messageId)) : await Plus2.pin(chatId, Number(messageId));
  if (!r.ok) return r.error;
  await loadChatExtras(chatId, true);
  return null;
}

export async function setEphemeral(chatId: string, seconds: number): Promise<string | null> {
  const r = await Plus2.setEphemeral(chatId, seconds);
  if (!r.ok) return r.error;
  useLive.setState((s) => ({ ephemeral: { ...s.ephemeral, [chatId]: seconds } }));
  void usePapu.getState().syncFromApi();
  return null;
}

// ─────────────── destacados ───────────────
export async function loadStarred() {
  if (!loggedIn()) return;
  const r = await Plus2.starred();
  if (!r.ok) return markNotReady("starred", r.notReady);
  const keys: Record<string, true> = {};
  const abiertos: ApiStarred[] = [];
  for (const it of r.data) {
    const key = String(it.chat_key || "");
    // chat_key del servidor: "dm:a|b" o "g:id" → id de chat local
    let chatId = key;
    if (key.startsWith("dm:")) {
      const me = lc(usePapu.getState().sessionUserId || "");
      chatId = key.slice(3).split("|").find((n) => lc(n) !== me) || key;
    }
    keys[starKey(chatId, it.message_id)] = true;
    const [a] = await e2Abrir(chatId, [{ ...it, id: it.message_id }], usePapu.getState().sessionUserId, true);
    abiertos.push(a ?? it);
  }
  useLive.setState({ starred: abiertos, starredKeys: keys });
}
export async function toggleStar(chatId: string, messageId: string): Promise<string | null> {
  if (!isServerId(messageId)) return "Espera a que el mensaje se envíe.";
  const on = !!useLive.getState().starredKeys[starKey(chatId, messageId)];
  const r = on ? await Plus2.unstar(chatId, Number(messageId)) : await Plus2.star(chatId, Number(messageId));
  if (!r.ok) return r.error;
  await loadStarred();
  return null;
}

// ─────────────── bloqueos ───────────────
export async function loadBlocked() {
  if (!loggedIn()) return;
  const r = await Plus2.blocks();
  if (!r.ok) return markNotReady("blocks", r.notReady);
  useLive.setState({ blocked: r.data.map((b) => String(b.nick)) });
}
export const isBlocked = (nick: string) => useLive.getState().blocked.some((b) => lc(b) === lc(nick));
export async function setBlocked(nick: string, block: boolean): Promise<string | null> {
  const r = block ? await Plus2.block(nick) : await Plus2.unblock(nick);
  if (!r.ok) return r.error;
  await loadBlocked();
  return null;
}

// ─────────────── notificaciones push ───────────────
function pushSupported() {
  return typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
}
async function swRegistration() {
  const reg = (await navigator.serviceWorker.getRegistration()) || (await navigator.serviceWorker.register("./sw.js"));
  await navigator.serviceWorker.ready;
  return reg;
}
export async function refreshPushState() {
  if (!pushSupported()) return useLive.setState({ push: "unsupported" });
  if (Notification.permission === "denied") return useLive.setState({ push: "denied" });
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    const sub = reg ? await reg.pushManager.getSubscription() : null;
    useLive.setState({ push: sub ? "on" : "off" });
  } catch {
    useLive.setState({ push: "off" });
  }
}
export async function enablePush(): Promise<string | null> {
  if (!pushSupported()) return "Este navegador no admite notificaciones push. En iPhone, primero instala PapuWhats en la pantalla de inicio.";
  useLive.setState({ push: "working" });
  try {
    const perm = await Notification.requestPermission();
    if (perm !== "granted") {
      useLive.setState({ push: perm === "denied" ? "denied" : "off" });
      return "Necesito permiso de notificaciones para avisarte.";
    }
    const key = await Plus2.pushKey();
    if (!key.ok) {
      useLive.setState({ push: "off" });
      return key.error;
    }
    const reg = await swRegistration();
    let sub = await reg.pushManager.getSubscription();
    if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(key.data) });
    const r = await Plus2.subscribePush(sub.toJSON());
    if (!r.ok) {
      useLive.setState({ push: "off" });
      return r.error;
    }
    useLive.setState({ push: "on" });
    return null;
  } catch (e: any) {
    useLive.setState({ push: "off" });
    return "No pude activar las notificaciones: " + (e?.message || "error");
  }
}
export async function disablePush(): Promise<string | null> {
  if (!pushSupported()) return null;
  useLive.setState({ push: "working" });
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    const sub = reg ? await reg.pushManager.getSubscription() : null;
    if (sub) {
      await Plus2.unsubscribePush(sub.endpoint);
      await sub.unsubscribe();
    }
    useLive.setState({ push: "off" });
    return null;
  } catch (e: any) {
    void refreshPushState();
    return "No pude apagarlas: " + (e?.message || "error");
  }
}

// ─────────────── arranque ───────────────
export function startLive() {
  if (typeof window === "undefined" || loopTimer != null) return;
  loopTimer = window.setInterval(() => void tick(), 4000);
  let lastUser: string | null = null;
  const onUser = () => {
    const u = usePapu.getState().sessionUserId;
    if (u === lastUser) return;
    lastUser = u;
    useLive.setState({ presence: {}, groupTyping: {}, pins: {}, ephemeral: {}, starred: [], starredKeys: {}, blocked: [], notReady: {} });
    lastPing = 0;
    lastAllPresence = 0;
    if (loggedIn()) {
      void loadStarred();
      void loadBlocked();
      void refreshPushState();
      void tick();
    }
  };
  usePapu.subscribe(onUser);
  onUser();
}
