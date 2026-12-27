import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { playConnect, playReceive, playSend, startRing, stopRing } from "@/lib/papu/audio";
import { craftReply } from "@/lib/papu/replies";
import { DEMO_EMAIL, DEMO_ID, DEMO_PASSWORD, demoAccount, demoData, freshData } from "@/lib/papu/seed";
import { PapuApi, getBaseUrl, type ApiMessage } from "@/lib/papu/api";
import { initCallPeer, cleanupCall, setLocalAudioMuted, setLocalCameraEnabled } from "@/lib/papu/webrtc";
import { notifyUser } from "@/lib/papu/notify";
import { isControl, isKnownKind, kindPreview, sanitizeExtraFields } from "@/lib/papu/extras";
import type { Account, AppView, Chat, LiveCall, Message, PendingAuth, Tone, UserData } from "@/lib/papu/types";
import { Plus2, groupChatId, groupIdOf, isGroupChatId, resolveMediaUrl, type ApiGroup } from "@/lib/papu/plus2";
import { isMutedNow } from "@/lib/papu/plus3";
import { skipByMentions, useApp5 } from "@/lib/papu/plus5";
import { ErrorEnvio, e2Abrir, e2Listo, e2Preparar, e2Previa, e2Salir, useE2ee } from "@/lib/papu/e2ee";
import { juntarMensajes, mencionesVisibles } from "@/lib/papu/e2ee-pure";
import { GUARDADO_LS, limpiarClavesGuardadas } from "@/lib/papu/guardado";

const lastSeenConvs = new Map<string, number>();
const lastSeenIncomingReqs = new Set<string>();
const lastSeenFriends = new Set<string>();
const lastSeenGroups = new Map<string, number>();
// Grupos del servidor: se piden cada 5 s (y cada 60 s si la ruta aún no existe)
let groupsCache: ApiGroup[] | null = null;
let groupsAt = 0;
/** Hace que la próxima sincronización vuelva a pedir los grupos (tras crear, renombrar o salir de uno). */
export function refreshGroupsNow() {
  groupsAt = 0;
}
let groupsNotReady = false;
const groupReadMarks = new Map<number, number>();

/** Envía el texto crudo (texto o JSON {kind,...}) al DM o al grupo. */
async function apiSend(chatId: string, claro: string): Promise<{ id: number | string } | null> {
  let payload: string;
  try {
    // Si el chat va cifrado, de aquí para allá solo sale el sobre.
    payload = await e2Preparar(chatId, claro, usePapu.getState().sessionUserId);
  } catch (e) {
    const texto = claro.startsWith('{"kind"') ? "" : claro;
    useE2ee.setState({ devuelto: { chatId, texto, aviso: e instanceof ErrorEnvio ? e.message : "No pude cifrar el mensaje." } });
    return null;
  }
  if (isGroupChatId(chatId)) {
    const gid = groupIdOf(chatId);
    if (!gid) return null;
    const r = await Plus2.sendGroupMessage(gid, payload);
    return r.ok && r.data && r.data.id != null ? { id: r.data.id } : null;
  }
  return await PapuApi.sendMessage(chatId, payload);
}

/** Reto 3: el texto que se manda al reenviar (siempre con fwd: true). */
export function forwardPayload(message: Message): string | null {
  const base = getBaseUrl();
  const path = (url?: string) => (url && base && url.startsWith(base + "/papuwhats/media/") ? url.slice(base.length) : url);
  if (message.once) return null;
  if (message.kind === "text") return JSON.stringify({ kind: "text", body: message.body, fwd: true, ...(message.p4 && (message.p4.t === "loc" || message.p4.t === "contact") ? { p4: message.p4 } : {}) });
  if (message.kind === "image" || message.kind === "video" || message.kind === "voice" || message.kind === "file") {
    if (!message.mediaUrl) return null;
    return JSON.stringify({
      kind: message.kind,
      body: message.body,
      mediaUrl: path(message.mediaUrl),
      mediaName: message.mediaName,
      durationMs: message.durationMs,
      ...(message.peaks?.length ? { peaks: message.peaks } : {}),
      ...(message.sticker ? { sticker: true } : {}),
      fwd: true,
    });
  }
  return null;
}

/** Trae los mensajes de un DM o de un grupo, ya convertidos. */
async function fetchChatMessages(chatId: string, myNick: string, limit = 150): Promise<Message[] | null> {
  if (isGroupChatId(chatId)) {
    const gid = groupIdOf(chatId);
    if (!gid) return null;
    const r = await Plus2.groupMessages(gid, limit);
    if (!r.ok) return null;
    const maxId = r.data.reduce((m, x) => Math.max(m, Number(x.id) || 0), 0);
    if (maxId > (groupReadMarks.get(gid) || 0)) {
      groupReadMarks.set(gid, maxId);
      void Plus2.markGroupRead(gid, maxId);
    }
    return (await e2Abrir(chatId, r.data, myNick)).map((m) => parseApiMessage({ ...m, to_nick: "", read: false }, myNick));
  }
  const apiMsgs = await e2Abrir(chatId, await PapuApi.getMessages(chatId, limit), myNick);
  return apiMsgs.map((m) => parseApiMessage(m, myNick));
}

/** Un chat cifrado pesa más: cada segundo se piden los últimos y cada 15 s la lista completa. */
let completoEn = { chatId: "", at: 0 };
function lecturaCorta(chat: Chat | undefined) {
  if (!chat || !chat.messages.some((m) => m.e2)) return false;
  if (completoEn.chatId === chat.id && Date.now() - completoEn.at < 15_000) return true;
  completoEn = { chatId: chat.id, at: Date.now() };
  return false;
}

function groupToChat(g: ApiGroup, existing: Chat | undefined): Chat {
  const id = groupChatId(g.id);
  const tone = existing?.tone || nickToTone(id);
  const count = Number(g.members_count) || existing?.members.length || 0;
  return {
    id,
    title: String(g.name || "Grupo").slice(0, 60),
    kind: "group",
    tone,
    presence: "away",
    pinned: existing ? existing.pinned : false,
    muted: existing ? existing.muted : false,
    about: g.about ? String(g.about).slice(0, 200) : "Grupo de PapuWhats",
    members: existing?.members ?? [],
    messages: existing ? existing.messages : [],
    lastReadAt: existing ? existing.lastReadAt : 0,
    presenceText: g.kind === "channel" ? (count ? "Canal · " + count + " miembros" : "Canal de anuncios") : count ? count + " miembros" : "Grupo",
    channel: g.kind === "channel",
    myRole: g.role === "admin" ? "admin" : "member",
    unread: Number(g.unread_count) || 0,
  };
}

type PapuState = {
  accounts: Account[];
  sessionUserId: string | null;
  pending: PendingAuth | null;
  data: Record<string, UserData>;
  view: AppView;
  activeChatId: string | null;
  infoOpen: boolean;
  replyId: string | null;
  typingId: string | null;
  call: LiveCall | null;
  beginAuth: (input: {
    mode: "login" | "register";
    name: string;
    email: string;
    password: string;
    confirm?: string;
  }) => Promise<{ ok: true } | { ok: false; error: string }>;
  resendCode: () => Promise<{ ok: boolean; message?: string; error?: string }>;
  cancelAuth: () => void;
  completeAuth: (code: string) => Promise<{ ok: true } | { ok: false; error: string }>;
  logout: () => void;
  setView: (view: AppView) => void;
  openChat: (id: string) => void;
  closeChat: () => void;
  setInfo: (open: boolean) => void;
  setReply: (id: string | null) => void;
  togglePin: (id: string) => void;
  toggleMute: (id: string) => void;
  toggleSound: () => void;
  updateProfile: (name: string, about: string) => void;
  setMyStatus: (text: string) => void;
  sendText: (body: string) => void;
  sendMedia: (input: { kind: "image" | "file" | "voice" | "video"; body: string; mediaUrl?: string; mediaName?: string; durationMs?: number; peaks?: number[]; sticker?: boolean; once?: boolean; p4?: Message["p4"] }) => void;
  deleteMessage: (chatId: string, messageId: string) => void;
  sendStructured: (input: StructuredInput) => Promise<boolean>;
  react: (targetId: string, emoji: string) => void;
  vote: (pollId: string, option: number, picks?: number[]) => void;
  closePoll: (pollId: string) => void;
  editMessage: (targetId: string, body: string) => void;
  createPoll: (question: string, options: string[], extra?: { multi?: boolean; closesAt?: number; anon?: boolean }) => void;
  /** Reto 5: manda el mismo texto a varios contactos, cada uno en su chat. Devuelve a cuántos llegó. */
  broadcastText: (body: string, nicks: string[], listName: string) => Promise<number>;
  /** Reto 3: reenvía un mensaje a otros chats. Devuelve cuántos se enviaron. */
  forwardTo: (message: Message, chatIds: string[]) => Promise<number>;
  sendPayment: (amount: number, note: string) => Promise<{ ok: true } | { ok: false; error: string }>;
  startOutgoing: (chatId: string, kind: "voice" | "video") => void;
  startIncoming: (chatId: string) => void;
  acceptCall: () => void;
  endCall: () => void;
  setCallMuted: (muted: boolean) => void;
  setCamera: (on: boolean) => void;
  resetDemo: () => void;
  syncFromApi: () => Promise<void>;
};

type StructuredInput = Partial<Omit<Message, "id" | "author" | "createdAt" | "status">> & {
  kind: Message["kind"];
  body: string;
};

/** Chats de la cuenta demo (sin servidor). */
function isLocalChat(chatId: string) {
  return chatId === "valeria" || chatId === "mateo";
}

limpiarClavesGuardadas();

const memory = new Map<string, string>();

const safeStorage = {
  getItem: (name: string) => {
    if (typeof window === "undefined") return memory.get(name) ?? null;
    try {
      return localStorage.getItem(name);
    } catch {
      return null;
    }
  },
  setItem: (name: string, value: string) => {
    if (typeof window === "undefined") {
      memory.set(name, value);
      return;
    }
    try {
      localStorage.setItem(name, value);
    } catch {}
  },
  removeItem: (name: string) => {
    if (typeof window === "undefined") {
      memory.delete(name);
      return;
    }
    localStorage.removeItem(name);
  },
};

export function nickToTone(nick: string): Tone {
  const tones: Tone[] = ["amber", "clay", "moss", "bone"];
  let hash = 0;
  for (let i = 0; i < nick.length; i++) hash = (hash << 5) - hash + nick.charCodeAt(i);
  return tones[Math.abs(hash) % tones.length];
}

export function parseApiMessage(m: ApiMessage, myNick: string): Message {
  let kind: Message["kind"] = "text";
  let body = m.msg || "";
  let mediaUrl: string | undefined = undefined;
  let mediaName: string | undefined = undefined;
  let durationMs: number | undefined = undefined;
  let callKind: Message["callKind"] = undefined;
  let callResult: Message["callResult"] = undefined;
  let replyId: string | undefined = undefined;
  let extra: ReturnType<typeof sanitizeExtraFields> = {};

  const raw = (m.msg || "").trim();
  if (raw.startsWith("{") && raw.endsWith("}")) {
    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object" && isKnownKind(parsed.kind)) {
        kind = parsed.kind;
        extra = sanitizeExtraFields(parsed);
        body = (typeof parsed.body === "string" ? parsed.body : "") || (kind === "voice" ? "Nota de voz" : kind === "image" ? "Imagen" : "");
        if (kind === "system") body = String(parsed.text ?? parsed.body ?? "").slice(0, 300);
        mediaUrl = resolveMediaUrl(parsed.mediaUrl);
        mediaName = parsed.mediaName;
        durationMs = parsed.durationMs;
        callKind = parsed.callKind;
        callResult = parsed.callResult;
        replyId = parsed.replyId;
      }
    } catch {
      // no es JSON válido
    }
  }

  if (kind === "text") {
    if (raw.startsWith("data:audio/") || /\.webm$|\.ogg$|\.mp3$|\.wav$/i.test(raw)) {
      kind = "voice";
      mediaUrl = raw;
      body = "Nota de voz";
    } else if (raw.startsWith("data:image/") || /^https?:\/\/.*\.(png|jpe?g|gif|webp)(\?.*)?$/i.test(raw)) {
      kind = "image";
      mediaUrl = raw;
      body = "Imagen";
    }
  }

  return {
    id: String(m.id),
    author: m.from_nick === myNick ? "me" : "them",
    senderName: m.from_nick,
    kind,
    body,
    mediaUrl,
    mediaName,
    durationMs,
    callKind,
    callResult,
    replyId,
    ...extra,
    createdAt: new Date(m.created_at).getTime(),
    status: m.read ? "read" : "delivered",
    ...(m.e2 ? { e2: m.e2 } : {}),
  };
}

function six() {
  return String(Math.floor(100000 + Math.random() * 900000));
}

function uid(prefix: string) {
  return prefix + "_" + Math.random().toString(36).slice(2, 10);
}

function current(get: () => PapuState) {
  const id = get().sessionUserId;
  if (!id) return null;
  const data = get().data[id];
  if (!data) return null;
  return { id, data };
}

function patchUser(set: (fn: (s: PapuState) => Partial<PapuState>) => void, get: () => PapuState, recipe: (data: UserData) => UserData) {
  const cur = current(get);
  if (!cur) return;
  const next = recipe(cur.data);
  set((s) => ({
    data: {
      ...s.data,
      [cur.id]: next,
    },
  }));
}

function soundOn(get: () => PapuState) {
  return current(get)?.data.sound ?? true;
}

function finishCall(set: (fn: (s: PapuState) => Partial<PapuState>) => void, get: () => PapuState) {
  const call = get().call;
  if (!call) return;
  stopRing();
  const result = call.phase === "active" ? "ended" : call.phase === "incoming" ? "declined" : "canceled";
  const durationMs = call.startedAt ? Math.max(1000, Date.now() - call.startedAt) : 0;
  const cur = current(get);
  const chat = cur?.data.chats.find((c) => c.id === call.chatId);
  if (cur && chat) {
    const at = Date.now();
    const label =
      result === "declined" ? "Llamada rechazada" : result === "canceled" ? "Llamada cancelada" : call.kind === "video" ? "Videollamada" : "Llamada de voz";
    const entry: Message = {
      id: uid("m"),
      author: call.direction === "out" ? "me" : "them",
      kind: "call",
      body: label,
      createdAt: at,
      status: "read",
      callKind: call.kind,
      callResult: result,
      durationMs,
    };
    patchUser(set, get, (data) => ({
      ...data,
      calls: [
        {
          id: uid("call"),
          chatId: chat.id,
          title: chat.title,
          tone: chat.tone,
          kind: call.kind,
          direction: call.direction,
          result,
          at,
          durationMs,
        },
        ...data.calls,
      ],
      chats: data.chats.map((c) => (c.id === chat.id ? { ...c, messages: c.messages.concat(entry) } : c)),
    }));
  }
  set(() => ({ call: null }));
}

export const usePapu = create<PapuState>()(
  persist(
    (set, get) => ({
      accounts: [demoAccount()],
      sessionUserId: null,
      pending: null,
      data: { [DEMO_ID]: demoData() },
      view: "chats",
      activeChatId: null,
      infoOpen: false,
      replyId: null,
      typingId: null,
      call: null,

      beginAuth: async (input) => {
        const cleanIdentifier = input.email.trim();
        const password = input.password;
        const name = input.name.trim();

        if (!cleanIdentifier) return { ok: false, error: "Ingresa tu usuario o correo." };
        if (password.length < 4) return { ok: false, error: "La clave necesita al menos 4 caracteres." };

        // Caso cuenta de demostración local
        if (cleanIdentifier.toLowerCase() === DEMO_EMAIL && password === DEMO_PASSWORD) {
          set({
            pending: {
              mode: input.mode,
              name: DEMO_ID,
              email: DEMO_EMAIL,
              code: six(),
            },
          });
          return { ok: true };
        }

        // Registro en la base de datos real
        if (input.mode === "register") {
          if (name.length < 2) return { ok: false, error: "El nombre queda muy corto." };
          if (password !== (input.confirm ?? "")) return { ok: false, error: "Las claves no coinciden." };

          const reg = await PapuApi.register(name, password, cleanIdentifier);
          if (!reg.ok) return { ok: false, error: reg.error };
        }

        // Login en la API real de PapusBank
        const loginRes = await PapuApi.login(input.mode === "register" ? name : cleanIdentifier, password);
        if (!loginRes.ok) {
          if (loginRes.twofaRequired) {
            set({
              pending: {
                mode: "login",
                name: cleanIdentifier,
                email: loginRes.email || cleanIdentifier,
                code: "",
                tempToken: loginRes.tempToken,
              },
            });
            return { ok: true };
          }
          return { ok: false, error: loginRes.error };
        }

        // Login completado exitosamente sin 2FA
        const nick = loginRes.nick;
        const userAccount: Account = {
          id: nick,
          name: nick,
          email: cleanIdentifier.includes("@") ? cleanIdentifier : nick + "@papusbank.app",
          password: "",
          about: "En PapuWhats.",
        };

        const existingData = get().data[nick] || {
          ...freshData(),
          chats: [],
          calls: [],
          about: "En PapuWhats.",
        };

        set((s) => ({
          accounts: s.accounts.some((a) => a.id === nick) ? s.accounts : s.accounts.concat(userAccount),
          data: { ...s.data, [nick]: existingData },
          sessionUserId: nick,
          pending: null,
          view: "chats",
          activeChatId: null,
          infoOpen: false,
        }));

        void get().syncFromApi();
        return { ok: true };
      },

      resendCode: async () => {
        const pending = get().pending;
        if (!pending) return { ok: false, error: "No hay una verificación abierta." };
        if (pending.tempToken) {
          return await PapuApi.resend2FA(pending.tempToken);
        }
        return { ok: true, message: "Código actualizado." };
      },

      cancelAuth: () => set({ pending: null }),

      completeAuth: async (code) => {
        const pending = get().pending;
        if (!pending) return { ok: false, error: "No hay una verificación abierta." };

        // Verificación 2FA con API real
        if (pending.tempToken) {
          const res = await PapuApi.confirm2FA(pending.tempToken, code);
          if (!res.ok) return { ok: false, error: res.error };

          const nick = res.nick;
          const userAccount: Account = {
            id: nick,
            name: nick,
            email: pending.email,
            password: "",
            about: "En PapuWhats.",
          };

          const existingData = get().data[nick] || {
            ...freshData(),
            chats: [],
            calls: [],
            about: "En PapuWhats.",
          };

          set((s) => ({
            accounts: s.accounts.some((a) => a.id === nick) ? s.accounts : s.accounts.concat(userAccount),
            data: { ...s.data, [nick]: existingData },
            sessionUserId: nick,
            pending: null,
            view: "chats",
            activeChatId: null,
            infoOpen: false,
          }));

          void get().syncFromApi();
          return { ok: true };
        }

        // Verificación de cuenta demo local
        if (code.trim() !== pending.code) return { ok: false, error: "El código no coincide." };
        const id = DEMO_ID;
        set((s) => ({
          sessionUserId: id,
          pending: null,
          view: "chats",
          activeChatId: null,
          infoOpen: false,
        }));
        return { ok: true };
      },

      logout: () => {
        stopRing();
        cleanupCall();
        PapuApi.clearToken();
        // Lo que se abrió de chats cifrados no se queda escrito en este equipo.
        patchUser(set, get, (data) => ({ ...data, chats: data.chats.map((c) => (c.messages.some((m) => m.e2) ? { ...c, messages: c.messages.filter((m) => !m.e2) } : c)) }));
        e2Salir();
        set({
          sessionUserId: null,
          pending: null,
          call: null,
          typingId: null,
          activeChatId: null,
          infoOpen: false,
          view: "chats",
          replyId: null,
        });
      },

      setView: (view) => set({ view, infoOpen: false, ...(view !== "chats" ? { activeChatId: null } : {}) }),

      openChat: (id) => {
        const now = Date.now();
        if (isGroupChatId(id) && !current(get)?.data.chats.some((c) => c.id === id)) return;
        patchUser(set, get, (data) => {
          const exists = data.chats.some((c) => c.id === id);
          const tone = nickToTone(id);
          const chats = exists
            ? data.chats.map((c) =>
                c.id !== id
                  ? c
                  : {
                      ...c,
                      lastReadAt: now,
                      messages: c.messages.map((m) => (m.author === "me" ? { ...m, status: "read" as const } : m)),
                    },
              )
            : [
                {
                  id,
                  title: id,
                  kind: "dm" as const,
                  tone,
                  presence: "online" as const,
                  pinned: false,
                  muted: false,
                  about: "Usuario de PapusBank",
                  members: [{ id, name: id, about: "Usuario de PapusBank", tone }],
                  messages: [],
                  lastReadAt: now,
                },
                ...data.chats,
              ];
          return { ...data, chats };
        });
        set({ activeChatId: id, view: "chats", replyId: null });

        // Sincronizar mensajes inmediatamente para este chat
        const token = PapuApi.getToken();
        if (token && id !== "valeria" && id !== "mateo") {
          void (async () => {
            const myNick = get().sessionUserId || "";
            const formattedMsgs = await fetchChatMessages(id, myNick);
            if (formattedMsgs && formattedMsgs.length > 0) {
              patchUser(set, get, (data) => ({
                ...data,
                chats: data.chats.map((c) => (c.id === id ? { ...c, messages: formattedMsgs, lastReadAt: Date.now() } : c)),
              }));
            }
          })();
        }
      },

      closeChat: () => set({ activeChatId: null, infoOpen: false, replyId: null }),
      setInfo: (open) => set({ infoOpen: open }),
      setReply: (id) => set({ replyId: id }),
      togglePin: (id) =>
        patchUser(set, get, (data) => ({
          ...data,
          chats: data.chats.map((c) => (c.id === id ? { ...c, pinned: !c.pinned } : c)),
        })),
      toggleMute: (id) =>
        patchUser(set, get, (data) => ({
          ...data,
          chats: data.chats.map((c) => (c.id === id ? { ...c, muted: !c.muted } : c)),
        })),
      toggleSound: () => patchUser(set, get, (data) => ({ ...data, sound: !data.sound })),

      updateProfile: (name, about) => {
        const id = get().sessionUserId;
        if (!id) return;
        const clean = name.trim();
        const aboutClean = about.trim();
        if (clean.length < 2) return;
        set((s) => ({
          accounts: s.accounts.map((a) => (a.id === id ? { ...a, name: clean, about: aboutClean } : a)),
        }));
        patchUser(set, get, (data) => ({ ...data, about: aboutClean }));
      },

      setMyStatus: (text) => {
        const clean = text.trim();
        if (!clean) return;
        patchUser(set, get, (data) => ({ ...data, myStatus: { text: clean, at: Date.now() } }));
      },

      sendText: async (body) => {
        const clean = body.trim();
        if (!clean) return;
        const chatId = get().activeChatId;
        const cur = current(get);
        if (!cur || !chatId) return;

        const replyId = get().replyId ?? undefined;
        const tempId = uid("m");
        const tempMsg: Message = {
          id: tempId,
          author: "me",
          kind: "text",
          body: clean,
          createdAt: Date.now(),
          status: "sent",
          replyId,
        };

        // Mostrar de inmediato en UI
        patchUser(set, get, (data) => ({
          ...data,
          chats: data.chats.map((c) => (c.id === chatId ? { ...c, messages: c.messages.concat(tempMsg) } : c)),
        }));
        set(() => ({ replyId: null }));
        if (soundOn(get)) playSend();

        // Enviar a la base de datos de PapusBank
        const token = PapuApi.getToken();
        if (token) {
          const apiMsg = await apiSend(chatId, clean);
          if (apiMsg) {
            patchUser(set, get, (data) => ({
              ...data,
              chats: data.chats.map((c) =>
                c.id !== chatId
                  ? c
                  : {
                      ...c,
                      messages: c.messages.map((m) =>
                        m.id === tempId ? { ...m, id: String(apiMsg.id), status: "delivered" } : m,
                      ),
                    },
              ),
            }));
            void get().syncFromApi();
          } else if (useE2ee.getState().devuelto?.chatId === chatId) {
            // No salió porque el chat cifrado está en pausa: se quita y el texto vuelve a la caja.
            patchUser(set, get, (data) => ({
              ...data,
              chats: data.chats.map((c) => (c.id === chatId ? { ...c, messages: c.messages.filter((m) => m.id !== tempId) } : c)),
            }));
          }
        } else {
          // Si es cuenta de demostración local, simular respuesta
          const chat = cur.data.chats.find((c) => c.id === chatId);
          if (chat) {
            window.setTimeout(() => {
              const reply = craftReply(chat, tempMsg);
              const incoming: Message = {
                id: uid("m"),
                author: "them",
                senderName: reply.senderName,
                kind: "text",
                body: reply.body,
                createdAt: Date.now(),
                status: "delivered",
              };
              patchUser(set, get, (data) => ({
                ...data,
                chats: data.chats.map((c) => (c.id === chatId ? { ...c, messages: c.messages.concat(incoming) } : c)),
              }));
              if (soundOn(get) && !chat.muted && !isMutedNow(chat.id)) playReceive(chat.id);
            }, 1200);
          }
        }
      },

      sendMedia: async (input) => {
        const cur = current(get);
        const chatId = get().activeChatId;
        if (!cur || !chatId) return;

        const replyId = get().replyId ?? undefined;
        const tempId = uid("m");
        const message: Message = {
          ...input,
          mediaUrl: resolveMediaUrl(input.mediaUrl) ?? input.mediaUrl,
          id: tempId,
          author: "me",
          createdAt: Date.now(),
          status: "sent",
          replyId,
        };

        patchUser(set, get, (data) => ({
          ...data,
          chats: data.chats.map((c) => (c.id === chatId ? { ...c, messages: c.messages.concat(message) } : c)),
        }));
        set(() => ({ replyId: null }));
        if (soundOn(get)) playSend();

        const token = PapuApi.getToken();
        if (token && chatId !== "valeria" && chatId !== "mateo") {
          const payload = JSON.stringify({
            kind: input.kind,
            body: input.body,
            mediaUrl: input.mediaUrl,
            mediaName: input.mediaName,
            durationMs: input.durationMs,
            ...(input.peaks && input.peaks.length ? { peaks: input.peaks } : {}),
            ...(input.sticker ? { sticker: true } : {}),
            ...(input.once ? { once: true } : {}),
            ...(input.p4 ? { p4: input.p4 } : {}),
            replyId,
          });
          const apiMsg = await apiSend(chatId, payload);
          if (apiMsg) {
            patchUser(set, get, (data) => ({
              ...data,
              chats: data.chats.map((c) =>
                c.id !== chatId
                  ? c
                  : {
                      ...c,
                      messages: c.messages.map((m) =>
                        m.id === tempId ? { ...m, id: String(apiMsg.id), status: "delivered" } : m,
                      ),
                    },
              ),
            }));
            void get().syncFromApi();
          } else if (useE2ee.getState().devuelto?.chatId === chatId) {
            patchUser(set, get, (data) => ({
              ...data,
              chats: data.chats.map((c) => (c.id === chatId ? { ...c, messages: c.messages.filter((m) => m.id !== tempId) } : c)),
            }));
          }
        }
      },

      sendStructured: async (input) => {
        const cur = current(get);
        const chatId = get().activeChatId;
        if (!cur || !chatId) return false;
        const control = isControl({ ...input, id: "", author: "me", createdAt: 0, status: "sent" } as Message);
        const replyId = control ? undefined : (get().replyId ?? undefined);
        const tempId = uid("m");
        const message: Message = {
          ...input,
          id: tempId,
          author: "me",
          createdAt: Date.now(),
          status: "sent",
          replyId,
        };
        patchUser(set, get, (data) => ({
          ...data,
          chats: data.chats.map((c) => (c.id === chatId ? { ...c, messages: c.messages.concat(message) } : c)),
        }));
        if (!control) {
          set(() => ({ replyId: null }));
          if (soundOn(get)) playSend();
        }

        const token = PapuApi.getToken();
        if (!token || isLocalChat(chatId)) return true;
        const payload: Record<string, unknown> = { kind: input.kind, body: input.body };
        for (const key of ["targetId", "emoji", "options", "option", "amount", "multi", "closesAt", "picks", "p4", "fx", "once", "mediaUrl", "mediaName", "durationMs"] as const) {
          if (input[key] !== undefined) payload[key] = input[key];
        }
        if (replyId) payload.replyId = replyId;
        const apiMsg = await apiSend(chatId, JSON.stringify(payload));
        if (!apiMsg) {
          // No llegó al servidor: lo quitamos para no mostrar algo que el otro no ve.
          patchUser(set, get, (data) => ({
            ...data,
            chats: data.chats.map((c) => (c.id === chatId ? { ...c, messages: c.messages.filter((m) => m.id !== tempId) } : c)),
          }));
          return false;
        }
        patchUser(set, get, (data) => ({
          ...data,
          chats: data.chats.map((c) =>
            c.id !== chatId
              ? c
              : { ...c, messages: c.messages.map((m) => (m.id === tempId ? { ...m, id: String(apiMsg.id), status: "delivered" } : m)) },
          ),
        }));
        void get().syncFromApi();
        return true;
      },

      react: (targetId, emoji) => {
        void get().sendStructured({ kind: "reaction", body: "", targetId, emoji });
      },

      vote: (pollId, option, picks) => {
        void get().sendStructured({ kind: "vote", body: "", targetId: pollId, option, ...(picks ? { picks } : {}) });
      },

      closePoll: (pollId) => {
        void get().sendStructured({ kind: "vote", body: "", targetId: pollId, option: -2 });
      },

      forwardTo: async (message, chatIds) => {
        const me = get().sessionUserId;
        if (!me || !PapuApi.getToken()) return 0;
        const payload = forwardPayload(message);
        if (!payload) return 0;
        let sent = 0;
        for (const chatId of chatIds.slice(0, 5)) {
          if (isLocalChat(chatId)) continue;
          const r = await apiSend(chatId, payload);
          if (r) sent += 1;
        }
        if (sent) void get().syncFromApi();
        return sent;
      },

      editMessage: (targetId, body) => {
        const clean = body.trim();
        if (!clean) return;
        void get().sendStructured({ kind: "edit", body: clean, targetId });
      },

      createPoll: (question, options, extra) => {
        void get().sendStructured({
          kind: "poll",
          body: question,
          options,
          ...(extra?.multi ? { multi: true } : {}),
          ...(extra?.closesAt ? { closesAt: extra.closesAt } : {}),
          ...(extra?.anon ? { p4: { t: "anon" as const } } : {}),
        });
      },

      broadcastText: async (body, nicks, listName) => {
        const me = get().sessionUserId;
        const clean = body.trim().slice(0, 4000);
        if (!me || !clean || !PapuApi.getToken()) return 0;
        const payload = JSON.stringify({ kind: "text", body: clean, p4: { t: "bc", list: listName.slice(0, 40) } });
        let sent = 0;
        for (const nick of Array.from(new Set<string>(nicks)).slice(0, 50)) {
          if (isLocalChat(nick) || isGroupChatId(nick) || nick.toLowerCase() === me.toLowerCase()) continue;
          const r = await apiSend(nick, payload);
          if (r) sent += 1;
        }
        if (sent) void get().syncFromApi();
        return sent;
      },

      sendPayment: async (amount, note) => {
        const chatId = get().activeChatId;
        const me = get().sessionUserId;
        const amt = Math.floor(amount);
        if (!chatId || !me) return { ok: false, error: "Abre un chat primero." };
        if (!Number.isFinite(amt) || amt < 1) return { ok: false, error: "Escribe una cantidad válida." };
        if (chatId.toLowerCase() === me.toLowerCase()) return { ok: false, error: "No puedes enviarte PPC a ti mismo." };
        const cleanNote = note.trim().slice(0, 120);
        if (!PapuApi.getToken() || isLocalChat(chatId) || me === DEMO_ID) {
          // Cuenta demo: solo se muestra la tarjeta, no se mueve dinero.
          await get().sendStructured({ kind: "payment", body: cleanNote, amount: amt });
          return { ok: true };
        }
        const res = await PapuApi.transfer(chatId, amt, cleanNote || `Enviado por PapuWhats`);
        if (!res.ok) return { ok: false, error: res.error };
        // El dinero ya se movió: ahora avisamos en el chat.
        await get().sendStructured({ kind: "payment", body: cleanNote, amount: amt });
        return { ok: true };
      },

      deleteMessage: async (chatId, messageId) => {
        const token = PapuApi.getToken();
        if (token) {
          const gid = isGroupChatId(chatId) ? groupIdOf(chatId) : null;
          if (gid) void Plus2.deleteGroupMessage(gid, messageId);
          else void PapuApi.deleteMessage(messageId);
        }
        patchUser(set, get, (data) => ({
          ...data,
          chats: data.chats.map((c) => (c.id === chatId ? { ...c, messages: c.messages.filter((m) => m.id !== messageId) } : c)),
        }));
      },

      startOutgoing: async (chatId, kind) => {
        if (isGroupChatId(chatId)) return;
        stopRing();
        cleanupCall();
        const token = PapuApi.getToken();
        if (token && chatId !== "valeria" && chatId !== "mateo") {
          const res = await PapuApi.startCall(chatId, kind);
          if (!res.ok || !res.call) {
            return;
          }
          const callSession = res.call;
          set({
            call: {
              id: callSession.id,
              chatId,
              kind,
              direction: "out",
              phase: "outgoing",
              startedAt: null,
              muted: false,
              cameraOn: kind === "video",
            },
          });
          if (soundOn(get)) startRing();
          void initCallPeer(callSession.id, true, kind);
        } else {
          const id = uid("live");
          set({
            call: { id, chatId, kind, direction: "out", phase: "outgoing", startedAt: null, muted: false, cameraOn: false },
          });
          if (soundOn(get)) startRing();
          window.setTimeout(() => {
            const call = get().call;
            if (!call || call.id !== id || call.phase !== "outgoing") return;
            stopRing();
            playConnect();
            set({ call: { ...call, phase: "active", startedAt: Date.now() } });
          }, 1700);
        }
      },

      startIncoming: (chatId) => {
        stopRing();
        const id = uid("live");
        set({
          call: { id, chatId, kind: "voice", direction: "in", phase: "incoming", startedAt: null, muted: false, cameraOn: false },
        });
        if (soundOn(get)) startRing();
        window.setTimeout(() => {
          const call = get().call;
          if (!call || call.id !== id || call.phase !== "incoming") return;
          stopRing();
          const cur = current(get);
          const chat = cur?.data.chats.find((c) => c.id === chatId);
          if (cur && chat) {
            const at = Date.now();
            patchUser(set, get, (data) => ({
              ...data,
              calls: [
                { id: uid("call"), chatId, title: chat.title, tone: chat.tone, kind: "voice", direction: "in", result: "missed", at, durationMs: 0 },
                ...data.calls,
              ],
              chats: data.chats.map((c) =>
                c.id !== chatId
                  ? c
                  : {
                      ...c,
                      messages: c.messages.concat({
                        id: uid("m"),
                        author: "them",
                        kind: "call",
                        body: "Llamada perdida",
                        createdAt: at,
                        status: "delivered",
                        callKind: "voice",
                        callResult: "missed",
                        durationMs: 0,
                      }),
                    },
              ),
            }));
            if (soundOn(get) && !chat.muted && !isMutedNow(chat.id)) playReceive(chat.id);
          }
          set({ call: null });
        }, 20000);
      },

      acceptCall: async () => {
        const call = get().call;
        if (!call) return;
        stopRing();
        playConnect();
        set({ call: { ...call, phase: "active", startedAt: Date.now() } });

        const token = PapuApi.getToken();
        if (token && call.chatId !== "valeria" && call.chatId !== "mateo") {
          void PapuApi.respondCall(call.id, "accept");
          void initCallPeer(call.id, false, call.kind);
        }
      },

      endCall: async () => {
        const call = get().call;
        if (!call) return;
        stopRing();
        cleanupCall();
        const token = PapuApi.getToken();
        if (token && call.chatId !== "valeria" && call.chatId !== "mateo") {
          const action = call.phase === "incoming" ? "decline" : "end";
          void PapuApi.respondCall(call.id, action);
        }
        finishCall(set, get);
      },

      setCallMuted: (muted) => {
        const call = get().call;
        if (!call) return;
        setLocalAudioMuted(muted);
        set({ call: { ...call, muted } });
      },

      setCamera: (on) => {
        const call = get().call;
        if (!call) return;
        setLocalCameraEnabled(on);
        set({ call: { ...call, cameraOn: on } });
      },

      resetDemo: () => {
        const id = get().sessionUserId;
        if (!id) return;
        const account = get().accounts.find((a) => a.id === id);
        const next = id === DEMO_ID ? demoData() : freshData();
        if (account) next.about = account.about;
        set((s) => ({
          data: { ...s.data, [id]: next },
          activeChatId: null,
          infoOpen: false,
          replyId: null,
          typingId: null,
          call: null,
        }));
      },

      syncFromApi: async () => {
        const token = PapuApi.getToken();
        const myNick = get().sessionUserId;
        if (!token || !myNick || myNick === DEMO_ID) return;
        const activeChat = get().activeChatId;

        try {
          const [convs, friendsData, callInfo] = await Promise.all([
            PapuApi.getConversations(),
            PapuApi.getFriends(),
            PapuApi.checkCalls(),
          ]);

          if (await e2Listo(myNick)) {
            for (const c of convs) if ((Number(c.unread_count) || 0) > 0) c.last_message = await e2Previa(c.contact, c.last_message, c.last_message_at, myNick);
          }

          // Señalización de llamadas en tiempo real
          const currentCall = get().call;
          if (callInfo?.incoming) {
            const inc = callInfo.incoming;
            if (!currentCall || currentCall.id !== inc.id) {
              set({
                call: {
                  id: inc.id,
                  chatId: inc.from,
                  kind: inc.kind || "voice",
                  direction: "in",
                  phase: "incoming",
                  startedAt: null,
                  muted: false,
                  cameraOn: false,
                },
              });
              if (soundOn(get)) startRing();
              void notifyUser(`📞 Llamada de ${inc.from}`, {
                body: `Llamada de ${inc.kind === "video" ? "video" : "voz"} entrante en PapuWhats`,
                tag: "call",
                requireInteraction: true,
              });
            }
          } else if (currentCall) {
            if (currentCall.phase === "outgoing") {
              if (callInfo?.active && callInfo.active.id === currentCall.id) {
                if (callInfo.active.status === "active") {
                  stopRing();
                  playConnect();
                  set({
                    call: {
                      ...currentCall,
                      phase: "active",
                      startedAt: callInfo.active.startedAt || Date.now(),
                    },
                  });
                } else if (callInfo.active.status === "declined" || callInfo.active.status === "ended") {
                  stopRing();
                  cleanupCall();
                  finishCall(set, get);
                }
              } else if (!callInfo?.active) {
                stopRing();
                cleanupCall();
                set({ call: null });
              }
            } else if (currentCall.phase === "incoming") {
              if (!callInfo?.incoming || callInfo.incoming.id !== currentCall.id) {
                stopRing();
                cleanupCall();
                set({ call: null });
                void notifyUser(`📞 Llamada perdida`, {
                  body: `Llamada perdida de ${currentCall.chatId}`,
                  tag: `missed-${currentCall.id}`,
                });
              }
            } else if (currentCall.phase === "active") {
              if (!callInfo?.active || callInfo.active.id !== currentCall.id || callInfo.active.status === "ended" || callInfo.active.status === "declined") {
                stopRing();
                cleanupCall();
                finishCall(set, get);
              }
            }
          }

          // Notificar solicitudes de amistad entrantes nuevas ("alguien te envió solicitud")
          if (Array.isArray(friendsData?.incoming)) {
            friendsData.incoming.forEach((req: any) => {
              const reqId = String(req.id || req.from_nick);
              if (!lastSeenIncomingReqs.has(reqId) && lastSeenIncomingReqs.size > 0) {
                if (soundOn(get)) playReceive();
                void notifyUser(`👋 Solicitud de amistad`, {
                  body: `${req.from_nick} quiere agregarte en PapuWhats`,
                  tag: `friend-req-${reqId}`,
                });
              }
              lastSeenIncomingReqs.add(reqId);
            });
          }

          // Notificar cuando alguien aceptó tu solicitud ("alguien aceptó tu amistad")
          if (Array.isArray(friendsData?.friends)) {
            friendsData.friends.forEach((fr: any) => {
              const fNick = String(fr.friend_nick);
              if (!lastSeenFriends.has(fNick) && lastSeenFriends.size > 0) {
                if (soundOn(get)) playReceive();
                void notifyUser(`🎉 ¡Amistad aceptada!`, {
                  body: `Ahora eres amigo de ${fNick} en PapuWhats`,
                  tag: `friend-acc-${fNick}`,
                });
              }
              lastSeenFriends.add(fNick);
            });
          }

          const nowMs = Date.now();
          if (nowMs - groupsAt > (groupsNotReady ? 60000 : 5000)) {
            groupsAt = nowMs;
            const gr = await Plus2.groups();
            if (gr.ok) {
              groupsCache = gr.data.filter((g) => g && Number.isInteger(Number(g.id)) && Number(g.id) > 0);
              groupsNotReady = false;
            } else if (gr.notReady) {
              groupsNotReady = true;
            }
          }

          const contactNicks = new Set<string>();
          convs.forEach((c) => contactNicks.add(c.contact));
          friendsData.friends.forEach((f) => contactNicks.add(f.friend_nick));
          if (callInfo?.incoming?.from) contactNicks.add(callInfo.incoming.from);

          patchUser(set, get, (data) => {
            const existingMap = new Map(data.chats.map((c) => [c.id, c]));

            const nextChats: Chat[] = Array.from(contactNicks).map((nick) => {
              const existing = existingMap.get(nick);
              const tone = existing?.tone || nickToTone(nick);
              return {
                id: nick,
                title: nick,
                kind: "dm",
                tone,
                presence: existing?.presence ?? "online",
                presenceText: existing?.presenceText,
                pinned: existing ? existing.pinned : false,
                muted: existing ? existing.muted : false,
                about: "Usuario de PapusBank",
                members: [{ id: nick, name: nick, about: "Usuario de PapusBank", tone }],
                messages: existing ? existing.messages : [],
                lastReadAt: existing ? existing.lastReadAt : 0,
              };
            });

            const groupChats: Chat[] = groupsCache
              ? groupsCache.map((g) => groupToChat(g, existingMap.get(groupChatId(g.id))))
              : data.chats.filter((c) => isGroupChatId(c.id));
            const merged = nextChats.concat(groupChats);

            return {
              ...data,
              chats: merged.length > 0 ? merged : data.chats,
            };
          });

          // Avisos de mensajes nuevos en grupos (fuera del chat abierto y sin silenciar)
          (groupsCache || []).forEach((g) => {
            const cid = groupChatId(g.id);
            const lastAt = g.last_message_at ? new Date(g.last_message_at).getTime() : 0;
            const prevAt = lastSeenGroups.get(cid) || 0;
            const chatState = current(get)?.data.chats.find((c) => c.id === cid);
            const quiet = skipByMentions(useApp5.getState().state, cid, mencionesVisibles(g.last_message), myNick);
            if (cid !== activeChat && (Number(g.unread_count) || 0) > 0 && lastAt > prevAt && prevAt > 0 && !chatState?.muted && !isMutedNow(cid) && !quiet) {
              if (soundOn(get)) playReceive(cid);
              void notifyUser("👥 " + String(g.name || "Grupo"), { body: "Nuevo mensaje en el grupo", tag: "grp-" + g.id });
            }
            lastSeenGroups.set(cid, lastAt);
          });

          // Notificar mensajes nuevos de otros contactos en segundo plano con vista previa
          convs.forEach((c) => {
            const unread = Number(c.unread_count) || 0;
            const lastAt = new Date(c.last_message_at).getTime();
            const prevAt = lastSeenConvs.get(c.contact) || 0;
            const dmState = current(get)?.data.chats.find((x) => x.id === c.contact);
            const dmMuted = !!dmState?.muted || isMutedNow(c.contact);
            if (c.contact !== activeChat && unread > 0 && lastAt > prevAt && prevAt > 0 && !dmMuted) {
              if (soundOn(get)) playReceive(c.contact);
              let bodyPreview = `Nuevo mensaje de ${c.contact}`;
              if (c.last_message) {
                try {
                  const parsed = JSON.parse(c.last_message);
                  const pBody = typeof parsed.body === "string" ? parsed.body : "";
                  if (parsed.kind === "file") bodyPreview = "📄 " + (parsed.mediaName || "Archivo");
                  else if (isKnownKind(parsed.kind) && parsed.kind !== "text") bodyPreview = kindPreview(parsed.kind, pBody, sanitizeExtraFields(parsed));
                  else if (pBody) bodyPreview = pBody;
                } catch {
                  bodyPreview = c.last_message.slice(0, 80);
                }
              }
              void notifyUser(`💬 ${c.contact}`, {
                body: bodyPreview,
                tag: `msg-${c.contact}`,
              });
            }
            lastSeenConvs.set(c.contact, lastAt);
          });

          // Si hay chat activo, traer los mensajes de inmediato
          if (activeChat && activeChat !== "valeria" && activeChat !== "mateo") {
            const corta = lecturaCorta(current(get)?.data.chats.find((c) => c.id === activeChat));
            const leidos = await fetchChatMessages(activeChat, myNick, corta ? 25 : 150);
            const curChat = current(get)?.data.chats.find((c) => c.id === activeChat);
            const formattedMsgs = leidos && corta && curChat ? juntarMensajes(curChat.messages, leidos) : leidos;
            if (formattedMsgs && formattedMsgs.length > 0) {
              const prevMsgCount = curChat?.messages.length || 0;
              const lastPrev = curChat?.messages[prevMsgCount - 1];
              const lastNew = formattedMsgs[formattedMsgs.length - 1];

              if (lastNew && lastNew.author === "them" && (!lastPrev || String(lastPrev.id) !== String(lastNew.id))) {
                if (soundOn(get) && !curChat?.muted && !isMutedNow(activeChat)) {
                  playReceive(activeChat);
                }
                void notifyUser(curChat?.title || lastNew.senderName || "PapuWhats", {
                  body: kindPreview(lastNew.kind, lastNew.body, lastNew) || "Nuevo mensaje",
                  tag: `msg-${activeChat}`,
                });
              }

              patchUser(set, get, (data) => ({
                ...data,
                chats: data.chats.map((c) =>
                  c.id === activeChat
                    ? {
                        ...c,
                        messages: formattedMsgs,
                        lastReadAt: Date.now(),
                      }
                    : c,
                ),
              }));
            }
          }
        } catch {}
      },
    }),
    {
      name: GUARDADO_LS,
      storage: createJSONStorage(() => safeStorage),
      skipHydration: true,
      partialize: (s) => ({
        accounts: s.accounts,
        sessionUserId: s.sessionUserId,
        pending: s.pending,
        data: s.data,
        view: s.view,
        activeChatId: s.activeChatId,
      }),
    },
  ),
);

// Polling en segundo plano con Web Worker (no se congela al minimizar o bloquear pantalla)
if (typeof window !== "undefined") {
  const poll = () => {
    const state = usePapu.getState();
    if (state.sessionUserId) {
      void state.syncFromApi();
    }
  };

  try {
    const workerBlob = new Blob(
      [
        `setInterval(function() { postMessage('tick'); }, 1000);`,
      ],
      { type: "application/javascript" },
    );
    const workerUrl = URL.createObjectURL(workerBlob);
    const worker = new Worker(workerUrl);
    worker.onmessage = () => {
      poll();
    };
  } catch {
    setInterval(poll, 1000);
  }
}
