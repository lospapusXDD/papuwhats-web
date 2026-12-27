import { useEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode } from "react";
import {
  ArrowLeft,
  Camera,
  Check,
  CheckCheck,
  Coins,
  Copy,
  CornerUpLeft,
  BarChart3,
  Download,
  FileText,
  Image as ImageIcon,
  Mic,
  MoreVertical,
  Pencil,
  Music,
  Paperclip,
  Pause,
  Phone,
  Play,
  Search,
  Send,
  Smile,
  Square,
  Star,
  Pin,
  Timer,
  CalendarClock,
  Flag,
  Trash2,
  Video,
  X,
  Forward,
  Sticker,
  Palette,
  Link2,
  BellOff,
  Archive,
  Megaphone,
  Info,
  Bell,
  Lock,
  Gamepad2,
  Images,
  Brush,
  MapPin,
  UserRound,
  CalendarDays,
  HandCoins,
  Eye,
  Sparkles,
  Settings2,
  FileDown,
  CircleDot,
  MailWarning,
  MessageCircleReply,
  ListChecks,
  AtSign,
  BellRing,
  Zap,
  Radio,
} from "lucide-react";
import { cn } from "@/lib/cn";
import { unlockAudio } from "@/lib/papu/audio";
import { clock, dayLabel, formatDuration, presenceLabel, previewText } from "@/lib/papu/format";
import { blobToDataUrl, fileToDataUrl, fileToImageUrl, formatBytes } from "@/lib/papu/media";
import { usePapu } from "@/lib/papu/store";
import type { Chat, Message } from "@/lib/papu/types";
import { Avatar } from "@/components/papu/avatar";
import { canEdit, foldMessages, myReaction, pollTally, searchMessages, type FoldedChat } from "@/lib/papu/extras";
import { PapuApi } from "@/lib/papu/api";
import { Plus2, canUpload, isGroupChatId } from "@/lib/papu/plus2";
import { loadChatExtras, notifyTyping, starKey, toggleStar, togglePinMessage, useLive } from "@/lib/papu/plus2-live";
import { BlockedNotice, EphemeralBanner, EphemeralDialog, PinnedBar, ReportDialog, ScheduleDialog } from "@/components/papu/plus2";
import { ChatLookDialog, ForwardDialog, InviteDialog, MentionSuggest, MuteDialog, StickerSheet, canInvite, saveStickerFrom } from "@/components/papu/plus3";
import {
  DEFAULT_CHAT_PREFS,
  applyMention,
  chatSurfaceStyle,
  mentionAt,
  mentionSuggestions,
  muteLabel,
  nextSpeed,
  peaksFor,
  prefKey,
  saveSpeed,
  savedSpeed,
  useChatPrefs,
} from "@/lib/papu/plus3";
import { ensureAvatars } from "@/lib/papu/plus3-live";
import { groupIdOf } from "@/lib/papu/plus2";
import { forwardPayload } from "@/lib/papu/store";
import { e2Subir, useE2ee } from "@/lib/papu/e2ee";
import { EsperaMedio, LineaCifrado, MarcaCifrado, useMensajeAbierto } from "@/components/papu/e2ee";
import {
  ContactSheet,
  DrawPad,
  EVENT_OPTIONS,
  EventCard,
  EventComposer,
  FxPicker,
  GallerySheet,
  GamesSheet,
  GroupSettingsSheet,
  GroupSummarySheet,
  LinkPreview,
  LocationSheet,
  LockGate,
  LockSheet,
  OnceBubble,
  P4Content,
  PhotoEditor,
  PpcRequestComposer,
  QuizCard,
  QuizComposer,
  ReceiptsSheet,
  ReminderSheet,
  RoundVideo,
  SaverGate,
  ToneSheet,
  VideoNoteRecorder,
  controlMarks,
  whoOf,
  downloadChat,
  gameMessage,
  playFx,
  togglePin4,
  useIncomingFx,
  type GroupSettings,
} from "@/components/papu/plus4";
import { Plus4, getDraft, jumboCount, mapsLink, onceRef, sanitizeGroupSettings, setDraft, slowWait, useApp4, type FxId } from "@/lib/papu/plus4";
import { formatPPC } from "@/lib/papu/extras";
import {
  BroadcastSheet,
  BroadcastTag,
  GroupReminderSheet,
  ImportantCard,
  ImportantComposer,
  JumpDateSheet,
  MentionsOnlyBadge,
  PollVoters,
  QuickRepliesSheet,
  QuickReplyMenu,
  ReadAloudButton,
  ReminderCard,
  useMentionsOnly,
  useScheduleReminder,
} from "@/components/papu/plus5";
import { matchQuick, quickQuery, useApp5 } from "@/lib/papu/plus5";
import {
  ChatSearchBar,
  EditBar,
  EmojiPicker,
  FormattedText,
  PaymentCard,
  PaymentComposer,
  PollCard,
  PollComposer,
  QuickReactions,
  ReactionChips,
} from "@/components/papu/thread-extras";

export function Thread() {
  const sessionUserId = usePapu((s) => s.sessionUserId);
  const data = usePapu((s) => (sessionUserId ? s.data[sessionUserId] : undefined));
  const activeChatId = usePapu((s) => s.activeChatId);
  const typingId = usePapu((s) => s.typingId);
  const replyId = usePapu((s) => s.replyId);
  const infoOpen = usePapu((s) => s.infoOpen);
  const closeChat = usePapu((s) => s.closeChat);
  const setInfo = usePapu((s) => s.setInfo);
  const setReply = usePapu((s) => s.setReply);
  const sendText = usePapu((s) => s.sendText);
  const sendMedia = usePapu((s) => s.sendMedia);
  const deleteMessage = usePapu((s) => s.deleteMessage);
  const startOutgoing = usePapu((s) => s.startOutgoing);
  const startIncoming = usePapu((s) => s.startIncoming);
  const togglePin = usePapu((s) => s.togglePin);
  const toggleMute = usePapu((s) => s.toggleMute);
  const react = usePapu((s) => s.react);
  const vote = usePapu((s) => s.vote);
  const closePoll = usePapu((s) => s.closePoll);
  const editMessage = usePapu((s) => s.editMessage);
  const createPoll = usePapu((s) => s.createPoll);
  const sendPayment = usePapu((s) => s.sendPayment);
  const chat = data?.chats.find((item) => item.id === activeChatId);
  const folded = useMemo(() => foldMessages(chat?.messages ?? []), [chat?.messages]);
  const scroller = useRef<HTMLDivElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const imageRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLInputElement>(null);
  const audioRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [text, setText] = useState("");
  const [menu, setMenu] = useState(false);
  const [attach, setAttach] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [zoom, setZoom] = useState<string | null>(null);
  const devuelto = useE2ee((s) => s.devuelto);
  const chatE2ee = useE2ee((s) => (activeChatId ? s.chats[activeChatId] : undefined));
  const [notice, setNotice] = useState("");
  const [recording, setRecording] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const recorder = useRef<{ stop: () => Promise<Blob | null>; cancel: () => void } | null>(null);
  const startedAt = useRef(0);
  const textRef = useRef<HTMLTextAreaElement>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchIdx, setSearchIdx] = useState(0);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [pollOpen, setPollOpen] = useState(false);
  const [payOpen, setPayOpen] = useState(false);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [reactFor, setReactFor] = useState<string | null>(null);
  const matches = useMemo(() => (searchOpen ? searchMessages(folded.visible, searchQuery) : []), [folded.visible, searchOpen, searchQuery]);
  const currentMatch = matches.length ? matches[Math.min(searchIdx, matches.length - 1)] : null;
  const isDemo = !PapuApi.getToken();
  const [ephOpen, setEphOpen] = useState(false);
  const [schedOpen, setSchedOpen] = useState(false);
  const [reportFor, setReportFor] = useState<{ nick: string; messageId?: string } | null>(null);
  const groupTyping = useLive((s) => (activeChatId ? s.groupTyping[activeChatId] : undefined));
  const pinsHere = useLive((s) => (activeChatId ? s.pins[activeChatId] : undefined));
  const starredKeys = useLive((s) => s.starredKeys);
  const isGroup = !!activeChatId && isGroupChatId(activeChatId);
  // Reto 3
  const [forwardFor, setForwardFor] = useState<Message | null>(null);
  const [stickerOpen, setStickerOpen] = useState(false);
  const [lookOpen, setLookOpen] = useState(false);
  const [muteOpen, setMuteOpen] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [members, setMembers] = useState<{ nick: string; role: string }[]>([]);
  const [caret, setCaret] = useState(0);
  const [flashId, setFlashId] = useState<string | null>(null);
  const chatPrefs = useChatPrefs((s) => (activeChatId ? s.prefs[prefKey(activeChatId)] : undefined)) ?? DEFAULT_CHAT_PREFS;
  const setChatPrefs = useChatPrefs((s) => s.set);
  const surface = useMemo(() => chatSurfaceStyle(chatPrefs), [chatPrefs]);
  // Reto 4
  const sendStructured = usePapu((s) => s.sendStructured);
  const openChat = usePapu((s) => s.openChat);
  const albumRef = useRef<HTMLInputElement>(null);
  const onceRefInput = useRef<HTMLInputElement>(null);
  const editRef = useRef<HTMLInputElement>(null);
  const [fx, setFx] = useState<FxId | null>(null);
  const [fxOpen, setFxOpen] = useState(false);
  const [editFile, setEditFile] = useState<File | null>(null);
  const [sheet4, setSheet4] = useState<null | "draw" | "vnote" | "loc" | "contact" | "event" | "quiz" | "games" | "ppcreq" | "groupSettings" | "summary" | "gallery" | "lock" | "tone">(null);
  const [receiptsFor, setReceiptsFor] = useState<Message | null>(null);
  const [reminderFor, setReminderFor] = useState<Message | null>(null);
  const [groupSettings, setGroupSettings] = useState<GroupSettings>(() => sanitizeGroupSettings({}));
  const [onceOpened, setOnceOpened] = useState<Record<string, string[]>>({});
  const [, setTick] = useState(0);
  const app4 = useApp4((s) => s.state);
  const unlocked = useApp4((s) => (activeChatId ? !!s.unlocked[activeChatId] : false));
  const privateQuote = useApp4((s) => (s.privateQuote && s.privateQuote.chatId === activeChatId ? s.privateQuote : null));
  const updateApp4 = useApp4((s) => s.update);
  const marks = useMemo(() => controlMarks(chat?.messages ?? [], sessionUserId, activeChatId || ""), [chat?.messages, sessionUserId, activeChatId]);
  // Reto 5 (ideas con Grok)
  const [sheet5, setSheet5] = useState<null | "quick" | "reminder" | "jump" | "important" | "broadcast">(null);
  const [quickSeed, setQuickSeed] = useState("");
  const quickList = useApp5((s) => s.state.quick);
  const mentionsOnly = useMentionsOnly(activeChatId);
  const scheduleReminder = useScheduleReminder(chat, sendStructured);
  useIncomingFx(chat?.messages ?? []);

  useEffect(() => {
    setMembers([]);
    setGroupSettings(sanitizeGroupSettings({}));
    if (!activeChatId || isDemo || !isGroupChatId(activeChatId)) return;
    const gid = groupIdOf(activeChatId);
    if (!gid) return;
    let alive = true;
    void Plus2.group(gid).then((r) => {
      if (!alive || !r.ok) return;
      const list = (r.data.members || []).map((m) => ({ nick: m.nick, role: m.role }));
      setMembers(list);
      setGroupSettings(sanitizeGroupSettings((r.data as any).group ?? r.data));
      ensureAvatars(list.map((m) => m.nick));
    });
    return () => {
      alive = false;
    };
  }, [activeChatId, isDemo]);

  useEffect(() => {
    if (!activeChatId || isDemo) return;
    void loadChatExtras(activeChatId, true);
    const t = window.setInterval(() => void loadChatExtras(activeChatId), 15000);
    return () => window.clearInterval(t);
  }, [activeChatId, isDemo]);

  /** Sube el archivo al servidor. null = usar el modo viejo (dentro del mensaje). */
  async function uploadToServer(blob: Blob, name: string): Promise<{ url: string } | { error: string } | null> {
    if (isDemo || !activeChatId || activeChatId === "valeria" || activeChatId === "mateo") return null;
    if (!canUpload(blob.type, blob.size)) {
      if (blob.size > 15 * 1024 * 1024) return { error: "El archivo pesa más de 15 MB." };
      if (chatE2ee && chatE2ee.modo !== "abierto") return { error: "Ese tipo de archivo no se puede mandar en un chat cifrado." };
      return null;
    }
    const cifrado = await e2Subir(activeChatId, blob, sessionUserId);
    if (cifrado) return cifrado;
    const r = await Plus2.upload(blob, name);
    if (r.ok) return { url: r.data.url };
    if (r.notReady) return null;
    return { error: r.error };
  }

  useEffect(() => {
    setText(activeChatId ? getDraft(activeChatId) : "");
    setFx(null);
    setFxOpen(false);
    if (activeChatId && useApp4.getState().state.unread.includes(activeChatId)) {
      void useApp4.getState().update((s) => ({ ...s, unread: s.unread.filter((c) => c !== activeChatId) }));
    }
    setSelected(null);
    setMenu(false);
    setAttach(false);
    setSearchOpen(false);
    setSearchQuery("");
    setEditingId(null);
    setEmojiOpen(false);
    setReactFor(null);
  }, [activeChatId]);

  // Un texto que no salió (el chat cifrado quedó en pausa) vuelve a la caja, con el motivo.
  useEffect(() => {
    if (!devuelto || devuelto.chatId !== activeChatId) return;
    if (devuelto.texto) setText((t) => t || devuelto.texto);
    setNotice(devuelto.aviso);
    useE2ee.setState({ devuelto: null });
  }, [devuelto, activeChatId]);

  const hasOnce = !!chat?.messages.some((m) => m.once && m.author === "me");
  useEffect(() => {
    if (!activeChatId || isDemo || !hasOnce) return;
    let alive = true;
    const load = () =>
      void Plus4.onceStatus(activeChatId).then((r) => {
        if (!alive || !r.ok) return;
        const map: Record<string, string[]> = {};
        for (const row of r.data) map[String(row.ref)] = Array.isArray(row.opened_by) ? row.opened_by : [];
        setOnceOpened(map);
      });
    load();
    const t = window.setInterval(load, 30000);
    return () => {
      alive = false;
      window.clearInterval(t);
    };
  }, [activeChatId, isDemo, hasOnce]);

  useEffect(() => {
    if (!groupSettings.slow_seconds) return;
    const t = window.setInterval(() => setTick((n) => n + 1), 1000);
    return () => window.clearInterval(t);
  }, [groupSettings.slow_seconds]);

  useEffect(() => {
    const node = scroller.current;
    if (!node) return;
    node.scrollTop = node.scrollHeight;
  }, [folded.visible.length, typingId, activeChatId]);

  useEffect(() => {
    // Al buscar, empezar por el resultado más reciente.
    setSearchIdx(Math.max(0, matches.length - 1));
  }, [searchQuery]);

  useEffect(() => {
    if (!currentMatch) return;
    document.getElementById("msg-" + currentMatch)?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [currentMatch]);

  useEffect(() => {
    if (!recording) return;
    const started = Date.now();
    const timer = window.setInterval(() => setElapsed(Date.now() - started), 200);
    return () => window.clearInterval(timer);
  }, [recording]);

  if (!chat) {
    return (
      <div className="thread-bg flex h-full flex-col items-center justify-center px-8 text-center">
        <p className="font-display text-4xl text-balance">PapuWhats</p>
        <p className="mt-3 max-w-sm text-bone-dim">Selecciona una conversación para comenzar a chatear o inicia una nueva con el botón +.</p>
      </div>
    );
  }

  if (app4.locks[chat.id] && !unlocked) return <LockGate chat={chat} onBack={closeChat} />;

  const reply = folded.visible.find((message) => message.id === replyId);
  const amAdmin = chat.myRole === "admin";
  const adminsOnly = isGroup && groupSettings.send_policy === "admins" && !amAdmin && !isDemo;
  const channelLocked = (!!chat.channel || adminsOnly) && !amAdmin && !isDemo;
  const lastMine = isGroup && groupSettings.slow_seconds && !amAdmin ? Math.max(0, ...chat.messages.filter((m) => m.author === "me" && !["reaction", "vote", "edit"].includes(m.kind)).map((m) => m.createdAt)) : 0;
  const slowLeft = slowWait(groupSettings.slow_seconds, lastMine || null);
  const pinned4 = app4.pinned.includes(chat.id) || chat.pinned;

  /** Envía el texto del cuadro (con respuesta privada o efecto si los hay). */
  function sendNow(value: string) {
    const clean = value.trim();
    if (!clean || !chat) return;
    if (slowLeft > 0) {
      setNotice("Modo lento: espera " + slowLeft + " s para escribir otra vez.");
      return;
    }
    if (privateQuote) {
      void sendStructured({ kind: "text", body: clean, p4: { t: "pq", g: privateQuote.g, q: privateQuote.q } });
      useApp4.setState({ privateQuote: null });
    } else if (fx) {
      void sendStructured({ kind: "text", body: clean, fx });
      playFx(fx);
      setFx(null);
      setFxOpen(false);
    } else {
      sendText(clean);
    }
    setDraft(chat.id, "");
  }

  async function uploadAndSend(blob: Blob, name: string, build: (url: string) => Parameters<typeof sendMedia>[0], needServer = false) {
    setNotice("");
    const up = await uploadToServer(blob, name);
    if (up && "error" in up) return setNotice(up.error);
    if (!up) {
      if (needServer) return setNotice("Esto necesita el servidor de PapuWhats. Inicia sesión con tu cuenta.");
      const url = await blobToDataUrl(blob);
      return sendMedia(build(url));
    }
    sendMedia(build(up.url));
  }

  async function sendAlbum(files: File[]) {
    const imgs = files.filter((f) => f.type.startsWith("image/")).slice(0, 10);
    if (imgs.length < 2) {
      if (imgs[0]) void handleFile(imgs[0]);
      return;
    }
    setNotice("Subiendo " + imgs.length + " fotos…");
    const urls: string[] = [];
    for (const f of imgs) {
      const up = await uploadToServer(f, f.name);
      if (up && "error" in up) return setNotice(up.error);
      urls.push(up ? up.url : await fileToImageUrl(f));
    }
    setNotice("");
    sendMedia({ kind: "image", body: "📷 Álbum de " + urls.length + " fotos", mediaUrl: urls[0], p4: { t: "album", urls } });
  }

  function sendGame(game: "ttt" | "rps" | "dice" | "coin") {
    const m = gameMessage(game, sessionUserId || "Yo", !isGroup && chat ? chat.id : undefined);
    void sendStructured(m);
  }
  const mention = isGroup && !channelLocked ? mentionAt(text, caret) : null;
  const mentionOptions = mention
    ? [...(amAdmin && "todos".startsWith(mention.query.toLowerCase()) ? ["todos"] : []), ...mentionSuggestions(members.map((m) => m.nick), mention.query, sessionUserId || "")].slice(0, 6)
    : [];
  const timedMute = muteLabel(chatPrefs.mutedUntil);
  const quickQ = quickQuery(text);
  const quickHits = quickQ !== null ? matchQuick(quickList, quickQ) : [];
  function pickQuick(body: string) {
    if (!chat) return;
    setText(body);
    setDraft(chat.id, body);
    window.requestAnimationFrame(() => {
      const node = textRef.current;
      if (!node) return;
      node.focus();
      node.setSelectionRange(body.length, body.length);
    });
  }

  function jumpTo(id: string) {
    const node = document.getElementById("msg-" + id);
    if (!node) {
      setNotice("Ese mensaje es más viejo que los que se ven aquí.");
      return;
    }
    node.scrollIntoView({ block: "center", behavior: "smooth" });
    setFlashId(id);
    window.setTimeout(() => setFlashId((cur) => (cur === id ? null : cur)), 1600);
  }

  function pickMention(nick: string) {
    const next = applyMention(text, caret, nick);
    setText(next.text);
    setCaret(next.caret);
    window.requestAnimationFrame(() => {
      const node = textRef.current;
      if (!node) return;
      node.focus();
      node.setSelectionRange(next.caret, next.caret);
    });
  }
  const selectedMsg = selected ? folded.visible.find((m) => m.id === selected) : undefined;
  const editingMsg = editingId ? folded.visible.find((m) => m.id === editingId) : undefined;

  function toggleReaction(targetId: string, emoji: string) {
    react(targetId, myReaction(folded, targetId) === emoji ? "" : emoji);
  }

  function insertEmoji(emoji: string) {
    const node = textRef.current;
    if (!node) {
      setText((value) => value + emoji);
      return;
    }
    const start = node.selectionStart ?? text.length;
    const end = node.selectionEnd ?? text.length;
    const next = text.slice(0, start) + emoji + text.slice(end);
    setText(next);
    window.requestAnimationFrame(() => {
      node.focus();
      const pos = start + emoji.length;
      node.setSelectionRange(pos, pos);
    });
  }

  async function handleFile(file: File | undefined) {
    if (!file) return;
    setNotice("");
    try {
      const up = await uploadToServer(file, file.name);
      if (up && "error" in up) {
        setNotice(up.error);
        return;
      }
      if (up) {
        const kind = file.type.startsWith("image/") ? "image" : file.type.startsWith("video/") ? "video" : file.type.startsWith("audio/") ? "voice" : "file";
        sendMedia({
          kind,
          body: kind === "image" ? "Imagen" : file.name,
          mediaUrl: up.url,
          mediaName: kind === "file" ? `${file.name} · ${formatBytes(file.size)}` : file.name,
          ...(kind === "voice" ? { durationMs: 0 } : {}),
        });
        return;
      }
      if (file.type.startsWith("image/")) {
        const mediaUrl = await fileToImageUrl(file);
        sendMedia({ kind: "image", body: "Imagen", mediaUrl, mediaName: file.name });
      } else if (file.type.startsWith("video/")) {
        const mediaUrl = await fileToDataUrl(file);
        sendMedia({ kind: "video", body: file.name, mediaUrl, mediaName: file.name });
      } else if (file.type.startsWith("audio/") || file.name.endsWith(".mp3") || file.name.endsWith(".wav") || file.name.endsWith(".ogg") || file.name.endsWith(".m4a")) {
        const mediaUrl = await fileToDataUrl(file);
        sendMedia({ kind: "voice", body: file.name, mediaUrl, mediaName: file.name, durationMs: 0 });
      } else {
        const mediaUrl = await fileToDataUrl(file);
        sendMedia({ kind: "file", body: file.name, mediaUrl, mediaName: `${file.name} · ${formatBytes(file.size)}` });
      }
    } catch (err: any) {
      console.warn("[Media upload error]:", err);
      setNotice("No pude procesar el archivo seleccionado.");
    }
  }

  async function startRecording() {
    unlockAudio();
    setNotice("");
    try {
      const getMedia =
        navigator.mediaDevices?.getUserMedia?.bind(navigator.mediaDevices) ||
        (navigator as any).getUserMedia?.bind(navigator) ||
        (navigator as any).webkitGetUserMedia?.bind(navigator) ||
        (navigator as any).mozGetUserMedia?.bind(navigator);

      if (!getMedia || typeof MediaRecorder === "undefined") {
        setNotice("Este dispositivo no admite grabación de audio.");
        return;
      }

      const stream: MediaStream = await getMedia({ audio: true });
      let mimeType: string | undefined = undefined;
      if (typeof MediaRecorder.isTypeSupported === "function") {
        if (MediaRecorder.isTypeSupported("audio/webm;codecs=opus")) mimeType = "audio/webm;codecs=opus";
        else if (MediaRecorder.isTypeSupported("audio/webm")) mimeType = "audio/webm";
        else if (MediaRecorder.isTypeSupported("audio/mp4")) mimeType = "audio/mp4";
        else if (MediaRecorder.isTypeSupported("audio/ogg")) mimeType = "audio/ogg";
      }
      const media = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      const chunks: Blob[] = [];
      media.ondataavailable = (event) => {
        if (event.data.size) chunks.push(event.data);
      };
      media.start();
      startedAt.current = Date.now();
      recorder.current = {
        cancel: () => {
          media.onstop = () => stream.getTracks().forEach((track) => track.stop());
          if (media.state !== "inactive") media.stop();
        },
        stop: () =>
          new Promise((resolve) => {
            media.onstop = () => {
              stream.getTracks().forEach((track) => track.stop());
              if (!chunks.length) {
                resolve(null);
                return;
              }
              resolve(new Blob(chunks, { type: media.mimeType || "audio/webm" }));
            };
            if (media.state !== "inactive") media.stop();
            else resolve(null);
          }),
      };
      setElapsed(0);
      setRecording(true);
      window.setTimeout(() => {
        if (Date.now() - startedAt.current > 59000) void finishRecording();
      }, 60000);
    } catch (err: any) {
      console.warn("[Mic] Error accediendo al micrófono:", err);
      if (err?.name === "NotAllowedError" || err?.name === "PermissionDeniedError") {
        setNotice("Permiso denegado: haz clic en el candado 🔒 de tu navegador y permite el micrófono.");
      } else if (err?.name === "NotFoundError" || err?.name === "DevicesNotFoundError") {
        setNotice("No se detectó ningún micrófono conectado a tu equipo.");
      } else {
        setNotice("Error de micrófono: " + (err?.message || "comprueba los permisos del navegador"));
      }
    }
  }

  async function finishRecording() {
    const current = recorder.current;
    recorder.current = null;
    setRecording(false);
    if (!current) return;
    const blob = await current.stop();
    if (!blob) return;
    const durationMs = Math.max(Date.now() - startedAt.current, 600);
    const up = await uploadToServer(blob, "nota-de-voz." + (blob.type.includes("mp4") ? "m4a" : blob.type.includes("ogg") ? "ogg" : "webm"));
    if (up && "error" in up) {
      setNotice(up.error);
      return;
    }
    const mediaUrl = up ? up.url : await blobToDataUrl(blob);
    let peaks: number[] = [];
    try {
      peaks = await peaksFor(blob, 40);
    } catch {
      /* sin onda: se dibuja una genérica */
    }
    sendMedia({ kind: "voice", body: "Nota de voz", mediaUrl, durationMs, peaks });
  }

  function cancelRecording() {
    recorder.current?.cancel();
    recorder.current = null;
    setRecording(false);
  }

  return (
    <div
      key={chat.id}
      className="animate-thread-in flex h-full min-h-0 flex-col"
      style={surface.vars as React.CSSProperties}
      onDragOver={(event) => event.preventDefault()}
      onDrop={(event) => {
        event.preventDefault();
        const file = event.dataTransfer.files?.[0];
        if (file) void handleFile(file);
      }}
    >
      <header className="flex items-center gap-1 border-b border-line bg-panel px-2 py-2">
        <button type="button" className="inline-flex size-11 items-center justify-center rounded-full text-bone md:hidden" aria-label="Volver" onClick={closeChat}>
          <ArrowLeft className="size-5" />
        </button>
        <button type="button" className="flex min-w-0 flex-1 items-center gap-3 rounded-2xl px-1 py-1 text-left" onClick={() => setInfo(!infoOpen)}>
          <Avatar name={chat.title} tone={chat.tone} size="sm" online={chat.presence === "online"} nick={chat.kind === "dm" ? chat.id : undefined} />
          <span className="min-w-0">
            <span className="block truncate font-semibold">{chat.title}</span>
            <span className={cn("block truncate text-xs", chat.presence === "online" ? "text-amber" : "text-mute")}>
              {typingId === chat.id
                ? "escribiendo…"
                : groupTyping && groupTyping.length
                  ? groupTyping.slice(0, 2).join(", ") + (groupTyping.length > 2 ? " y otros" : "") + (groupTyping.length > 1 ? " están escribiendo…" : " está escribiendo…")
                  : presenceLabel(chat)}
            </span>
          </span>
        </button>
        {!isGroup ? (
          <>
            <button type="button" className="inline-flex size-11 items-center justify-center rounded-full text-bone-dim hover:text-bone" aria-label="Llamada de voz" onClick={() => startOutgoing(chat.id, "voice")}>
              <Phone className="size-5" />
            </button>
            <button type="button" className="inline-flex size-11 items-center justify-center rounded-full text-bone-dim hover:text-bone" aria-label="Videollamada" onClick={() => startOutgoing(chat.id, "video")}>
              <Video className="size-5" />
            </button>
          </>
        ) : null}
        <div className="relative">
          <button
            type="button"
            className="inline-flex size-11 items-center justify-center rounded-full text-bone-dim hover:text-bone"
            aria-label="Más opciones"
            onClick={() => setMenu((value) => !value)}
          >
            <MoreVertical className="size-5" />
          </button>
          {menu ? (
            <div className="absolute right-0 z-20 max-h-[75vh] w-60 overflow-y-auto rounded-2xl border border-line bg-panel-2 p-1 shadow-lg">
              <MenuItem label="Datos del chat" onClick={() => { setInfo(true); setMenu(false); }} />
              <MenuItem label="Buscar en el chat" icon={<Search className="size-4 text-amber" />} onClick={() => { setSearchOpen(true); setMenu(false); }} />
              <MenuItem
                label={pinned4 ? "Quitar fijado" : "Fijar chat"}
                icon={<Pin className="size-4 text-amber" />}
                onClick={() => {
                  setMenu(false);
                  if (pinned4) {
                    if (app4.pinned.includes(chat.id)) void togglePin4(chat.id);
                    if (chat.pinned) togglePin(chat.id);
                    return;
                  }
                  void togglePin4(chat.id).then((err) => {
                    if (err) return setNotice(err);
                    if (!chat.pinned) togglePin(chat.id);
                  });
                }}
              />
              <MenuItem label="Archivos, fotos y links" icon={<Images className="size-4 text-amber" />} onClick={() => { setSheet4("gallery"); setMenu(false); }} />
              <MenuItem label="Ir a una fecha" icon={<CalendarDays className="size-4 text-amber" />} onClick={() => { setSheet5("jump"); setMenu(false); }} />
              {isGroup && !isDemo ? (
                <MenuItem
                  label={mentionsOnly.on ? "Avisarme de todo" : "Solo avisar menciones"}
                  icon={<AtSign className="size-4 text-amber" />}
                  onClick={() => {
                    setMenu(false);
                    const was = mentionsOnly.on;
                    void mentionsOnly.toggle().then((err) => setNotice(err || (was ? "Ahora te aviso de todos los mensajes del grupo." : "Listo: de este grupo solo te aviso cuando te mencionen o usen @todos.")));
                  }}
                />
              ) : null}
              {isGroup ? <MenuItem label="Ajustes del grupo" icon={<Settings2 className="size-4 text-amber" />} onClick={() => { setSheet4("groupSettings"); setMenu(false); }} /> : null}
              {isGroup ? <MenuItem label="Resumen del grupo" icon={<BarChart3 className="size-4 text-amber" />} onClick={() => { setSheet4("summary"); setMenu(false); }} /> : null}
              <MenuItem label="Tono de este chat" icon={<Bell className="size-4 text-amber" />} onClick={() => { setSheet4("tone"); setMenu(false); }} />
              <MenuItem label={app4.locks[chat.id] ? "Quitar PIN" : "Bloquear con PIN"} icon={<Lock className="size-4 text-amber" />} onClick={() => { setSheet4("lock"); setMenu(false); }} />
              <MenuItem
                label="Marcar como no leído"
                icon={<MailWarning className="size-4 text-amber" />}
                onClick={() => {
                  setMenu(false);
                  void updateApp4((st) => ({ ...st, unread: [...st.unread.filter((c) => c !== chat.id), chat.id] }));
                  closeChat();
                }}
              />
              <MenuItem label="Exportar chat (.txt)" icon={<FileDown className="size-4 text-amber" />} onClick={() => { setMenu(false); downloadChat(chat, folded.visible, sessionUserId); }} />
              {isDemo ? (
                <MenuItem label={chat.muted ? "Activar sonido" : "Silenciar"} onClick={() => { toggleMute(chat.id); setMenu(false); }} />
              ) : (
                <MenuItem label={timedMute || chat.muted ? "Silenciado…" : "Silenciar"} icon={<BellOff className="size-4 text-amber" />} onClick={() => { setMuteOpen(true); setMenu(false); }} />
              )}
              <MenuItem label="Tema y fondo" icon={<Palette className="size-4 text-amber" />} onClick={() => { setLookOpen(true); setMenu(false); }} />
              {!isDemo ? (
                <MenuItem
                  label={chatPrefs.archived ? "Desarchivar chat" : "Archivar chat"}
                  icon={<Archive className="size-4 text-amber" />}
                  onClick={() => {
                    setMenu(false);
                    const archived = !chatPrefs.archived;
                    void setChatPrefs(chat.id, { archived }).then((err) => setNotice(err || (archived ? "Chat archivado. Está arriba en tu lista, en Archivados." : "Chat desarchivado.")));
                  }}
                />
              ) : null}
              {canInvite(chat) ? <MenuItem label="Invitar con link o QR" icon={<Link2 className="size-4 text-amber" />} onClick={() => { setInviteOpen(true); setMenu(false); }} /> : null}
              {!isDemo ? (
                <>
                  <MenuItem label="Mensajes temporales" icon={<Timer className="size-4 text-amber" />} onClick={() => { setEphOpen(true); setMenu(false); }} />
                  <MenuItem label="Mensajes programados" icon={<CalendarClock className="size-4 text-amber" />} onClick={() => { setSchedOpen(true); setMenu(false); }} />
                  {!isGroup ? <MenuItem label="Reportar" icon={<Flag className="size-4 text-clay-bright" />} onClick={() => { setReportFor({ nick: chat.id }); setMenu(false); }} /> : null}
                </>
              ) : null}
              {!isGroup ? <MenuItem label="Probar llamada entrante" onClick={() => { startIncoming(chat.id); setMenu(false); }} /> : null}
            </div>
          ) : null}
        </div>
      </header>

      {!isDemo ? <LineaCifrado chat={chat} /> : null}

      {searchOpen ? (
        <ChatSearchBar
          query={searchQuery}
          onQuery={setSearchQuery}
          index={Math.min(searchIdx, Math.max(0, matches.length - 1))}
          total={matches.length}
          onPrev={() => setSearchIdx((i) => (matches.length ? (i - 1 + matches.length) % matches.length : 0))}
          onNext={() => setSearchIdx((i) => (matches.length ? (i + 1) % matches.length : 0))}
          onClose={() => {
            setSearchOpen(false);
            setSearchQuery("");
          }}
        />
      ) : null}

      {!isDemo ? (
        <PinnedBar
          chatId={chat.id}
          onJump={(id) => {
            const node = document.getElementById("msg-" + id);
            if (node) node.scrollIntoView({ block: "center", behavior: "smooth" });
            else setNotice("Ese mensaje fijado es más viejo que los que se ven aquí.");
          }}
        />
      ) : null}

      <div ref={scroller} className="thread-bg min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-3 py-4 md:px-8" style={surface.background ? { background: surface.background } : undefined}>
        <div className="mx-auto flex max-w-3xl flex-col gap-2">
          {!isDemo ? <EphemeralBanner chatId={chat.id} onOpen={() => setEphOpen(true)} /> : null}
          {isGroup && mentionsOnly.on ? <MentionsOnlyBadge /> : null}
          {folded.visible.map((message, index) => {
            const prev = folded.visible[index - 1];
            const showDay = !prev || dayLabel(prev.createdAt) !== dayLabel(message.createdAt);
            return (
              <div key={message.id} id={"msg-" + message.id}>
                {showDay ? (
                  <p className="mx-auto my-3 w-fit rounded-full bg-panel px-3 py-1 text-xs text-bone-dim">{dayLabel(message.createdAt)}</p>
                ) : null}
                {message.kind === "system" ? (
                  <p className="mx-auto my-1 w-fit max-w-[90%] rounded-full bg-panel px-3 py-1 text-center text-xs text-bone-dim">{message.body}</p>
                ) : (
                <Bubble
                  message={message}
                  mine={message.author === "me"}
                  quoted={folded.visible.find((item) => item.id === message.replyId)}
                  selected={selected === message.id}
                  onSelect={() => setSelected((id) => (id === message.id ? null : message.id))}
                  onZoom={setZoom}
                  folded={folded}
                  chatTitle={chat.title}
                  myNick={sessionUserId}
                  highlight={searchOpen ? searchQuery : ""}
                  current={currentMatch === message.id}
                  onToggleReaction={(emoji) => toggleReaction(message.id, emoji)}
                  onVote={(option, picks) => vote(message.id, option, picks)}
                  onClosePoll={() => closePoll(message.id)}
                  starred={!!starredKeys[starKey(chat.id, message.id)]}
                  pinned={!!pinsHere?.some((p) => String(p.message_id) === message.id)}
                  onSwipeReply={channelLocked ? undefined : () => { setReply(message.id); textRef.current?.focus(); }}
                  onJump={jumpTo}
                  flash={flashId === message.id}
                  chat={chat}
                  marks={marks.get(message.id) ?? []}
                  onceOpenedBy={onceOpened[onceRef(chat.id, message.id)]}
                  onMove={(targetId, option, t) => void sendStructured({ kind: "vote", body: "", targetId, option, p4: { t } })}
                  onPaid={async (amount, note) => {
                    const r = await sendPayment(amount, note);
                    return r.ok ? "" : r.error;
                  }}
                  onDoubleTap={() => toggleReaction(message.id, "❤️")}
                />
                )}
              </div>
            );
          })}
          {typingId === chat.id ? (
            <div className="w-fit rounded-2xl rounded-bl-md bg-panel-2 px-4 py-3 text-sm text-mute">escribiendo…</div>
          ) : null}
        </div>
      </div>

      {selected && selectedMsg ? (
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-line bg-panel px-3 py-2">
          {selectedMsg.kind !== "call" ? (
            <QuickReactions
              current={myReaction(folded, selected)}
              onPick={(emoji) => {
                toggleReaction(selected, emoji);
                setSelected(null);
              }}
              onMore={() => setReactFor(selected)}
            />
          ) : null}
          {!channelLocked ? (
            <button type="button" className="inline-flex h-10 items-center gap-2 rounded-full px-3 text-sm text-bone" onClick={() => { setReply(selected); setSelected(null); }}>
              <CornerUpLeft className="size-4" aria-hidden="true" />
              Responder
            </button>
          ) : null}
          {isGroup && selectedMsg.author !== "me" && selectedMsg.senderName && selectedMsg.senderName !== sessionUserId ? (
            <button
              type="button"
              className="inline-flex h-10 items-center gap-2 rounded-full px-3 text-sm text-bone"
              onClick={() => {
                const who = selectedMsg.senderName!;
                useApp4.setState({ privateQuote: { chatId: who, g: chat.title, q: previewText(selectedMsg).slice(0, 160) } });
                setSelected(null);
                openChat(who);
              }}
            >
              <MessageCircleReply className="size-4" aria-hidden="true" />
              Responder en privado
            </button>
          ) : null}
          {selectedMsg.kind !== "call" && selectedMsg.kind !== "system" ? (
            <button type="button" className="inline-flex h-10 items-center gap-2 rounded-full px-3 text-sm text-bone" onClick={() => { setReminderFor(selectedMsg); setSelected(null); }}>
              <Bell className="size-4" aria-hidden="true" />
              Recordarme
            </button>
          ) : null}
          {isGroup && !isDemo && selectedMsg.author === "me" && /^\d+$/.test(selectedMsg.id) ? (
            <button type="button" className="inline-flex h-10 items-center gap-2 rounded-full px-3 text-sm text-bone" onClick={() => { setReceiptsFor(selectedMsg); setSelected(null); }}>
              <Info className="size-4" aria-hidden="true" />
              Quién lo leyó
            </button>
          ) : null}
          {!isDemo && forwardPayload(selectedMsg) ? (
            <button type="button" className="inline-flex h-10 items-center gap-2 rounded-full px-3 text-sm text-bone" onClick={() => { setForwardFor(selectedMsg); setSelected(null); }}>
              <Forward className="size-4" aria-hidden="true" />
              Reenviar
            </button>
          ) : null}
          {!isDemo && selectedMsg.sticker && selectedMsg.author !== "me" ? (
            <button
              type="button"
              className="inline-flex h-10 items-center gap-2 rounded-full px-3 text-sm text-bone"
              onClick={() => {
                const msg = selectedMsg;
                setSelected(null);
                void saveStickerFrom(msg).then((err) => setNotice(err || "Sticker guardado en Mis stickers ✅"));
              }}
            >
              <Sticker className="size-4" aria-hidden="true" />
              Guardar sticker
            </button>
          ) : null}
          {selectedMsg.kind === "text" && selectedMsg.body.trim() ? (
            <ReadAloudButton message={selectedMsg} onDone={(err) => { if (err) setNotice(err); setSelected(null); }} />
          ) : null}
          {selectedMsg.kind === "text" || selectedMsg.kind === "poll" ? (
            <button
              type="button"
              className="inline-flex h-10 items-center gap-2 rounded-full px-3 text-sm text-bone"
              onClick={() => {
                const textToCopy = selectedMsg.kind === "poll" ? [selectedMsg.body, ...(selectedMsg.options ?? []).map((o) => "• " + o)].join("\n") : selectedMsg.body;
                void navigator.clipboard?.writeText(textToCopy).then(
                  () => setNotice("Copiado."),
                  () => setNotice("No pude copiar el texto."),
                );
                setSelected(null);
              }}
            >
              <Copy className="size-4" aria-hidden="true" />
              Copiar
            </button>
          ) : null}
          {canEdit(selectedMsg, Date.now(), isDemo) ? (
            <button type="button" className="inline-flex h-10 items-center gap-2 rounded-full px-3 text-sm text-bone" onClick={() => { setEditingId(selected); setSelected(null); }}>
              <Pencil className="size-4" aria-hidden="true" />
              Editar
            </button>
          ) : null}
          {!isDemo && /^\d+$/.test(selectedMsg.id) ? (
            <>
              <button
                type="button"
                className="inline-flex h-10 items-center gap-2 rounded-full px-3 text-sm text-bone"
                onClick={() => {
                  const id = selectedMsg.id;
                  setSelected(null);
                  void toggleStar(chat.id, id).then((err) => setNotice(err || ""));
                }}
              >
                <Star className={cn("size-4", starredKeys[starKey(chat.id, selectedMsg.id)] && "fill-amber text-amber")} aria-hidden="true" />
                {starredKeys[starKey(chat.id, selectedMsg.id)] ? "Quitar destacado" : "Destacar"}
              </button>
              <button
                type="button"
                className="inline-flex h-10 items-center gap-2 rounded-full px-3 text-sm text-bone"
                onClick={() => {
                  const id = selectedMsg.id;
                  setSelected(null);
                  void togglePinMessage(chat.id, id).then((err) => setNotice(err || ""));
                }}
              >
                <Pin className="size-4" aria-hidden="true" />
                {pinsHere?.some((p) => String(p.message_id) === selectedMsg.id) ? "Desfijar" : "Fijar"}
              </button>
              {selectedMsg.author !== "me" && selectedMsg.senderName ? (
                <button type="button" className="inline-flex h-10 items-center gap-2 rounded-full px-3 text-sm text-clay-bright" onClick={() => { setReportFor({ nick: selectedMsg.senderName!, messageId: selectedMsg.id }); setSelected(null); }}>
                  <Flag className="size-4" aria-hidden="true" />
                  Reportar
                </button>
              ) : null}
            </>
          ) : null}
          <button type="button" className="inline-flex h-10 items-center gap-2 rounded-full px-3 text-sm text-clay-bright" onClick={() => { deleteMessage(chat.id, selected); setSelected(null); }}>
            <Trash2 className="size-4" aria-hidden="true" />
            Eliminar
          </button>
        </div>
      ) : null}

      <footer className="border-t border-line bg-panel px-3 py-3">
        {editingMsg ? (
          <EditBar
            key={editingMsg.id}
            original={editingMsg.body}
            onCancel={() => setEditingId(null)}
            onSave={(body) => {
              editMessage(editingMsg.id, body);
              setEditingId(null);
            }}
          />
        ) : null}
        {reply ? (
          <div className="mx-auto mb-2 flex max-w-3xl items-center gap-3 rounded-xl border-l-4 border-amber bg-ink px-3 py-2">
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold text-amber">{reply.author === "me" ? "Tú" : reply.senderName || chat.title}</p>
              <p className="truncate text-sm text-bone-dim">{previewText(reply)}</p>
            </div>
            <button type="button" aria-label="Cancelar respuesta" onClick={() => setReply(null)}>
              <X className="size-4 text-mute" />
            </button>
          </div>
        ) : null}
        {!isDemo ? <BlockedNotice chat={chat} /> : null}
        {notice ? <p className="mx-auto mb-2 max-w-3xl text-sm text-clay-bright">{notice}</p> : null}
        {privateQuote ? (
          <div className="mx-auto mb-2 flex max-w-3xl items-center gap-3 rounded-xl border-l-4 border-moss bg-ink px-3 py-2">
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold text-amber">Respuesta privada · {privateQuote.g}</p>
              <p className="truncate text-sm text-bone-dim">{privateQuote.q}</p>
            </div>
            <button type="button" aria-label="Cancelar respuesta privada" onClick={() => useApp4.setState({ privateQuote: null })}>
              <X className="size-4 text-mute" />
            </button>
          </div>
        ) : null}
        {fxOpen ? <FxPicker value={fx} onPick={setFx} /> : null}
        {slowLeft > 0 ? <p className="mx-auto mb-2 max-w-3xl text-center text-xs text-amber">🐢 Modo lento: puedes escribir en {slowLeft} s</p> : groupSettings.slow_seconds && !amAdmin && isGroup ? <p className="mx-auto mb-2 max-w-3xl text-center text-xs text-mute">🐢 Modo lento: 1 mensaje cada {groupSettings.slow_seconds < 60 ? groupSettings.slow_seconds + " s" : groupSettings.slow_seconds / 60 + " min"}</p> : null}
        <MentionSuggest options={mentionOptions} onPick={pickMention} />
        {quickQ !== null && !channelLocked ? (
          <QuickReplyMenu
            query={quickQ}
            onPick={(r) => pickQuick(r.t)}
            onManage={() => { setQuickSeed(""); setSheet5("quick"); }}
          />
        ) : null}
        <div className="mx-auto flex max-w-3xl items-end gap-2">
          {channelLocked ? (
            <p className="flex h-12 flex-1 items-center justify-center gap-2 rounded-full bg-ink px-4 text-center text-sm text-bone-dim">
              <Megaphone className="size-4 shrink-0 text-amber" aria-hidden="true" />
              {chat.channel ? "Solo los admins escriben en este canal." : "Solo los admins escriben en este grupo."} Puedes reaccionar y votar.
            </p>
          ) : recording ? (
            <div className="flex h-12 flex-1 items-center gap-3 rounded-full bg-ink px-4">
              <span className="rec-dot size-2.5 rounded-full bg-clay-bright" />
              <span className="text-sm tabular-nums">{formatDuration(elapsed)}</span>
              <span className="text-sm text-mute">Grabando</span>
              <button type="button" className="ml-auto text-sm text-bone-dim" onClick={cancelRecording}>
                Cancelar
              </button>
              <button type="button" className="inline-flex size-10 items-center justify-center rounded-full bg-amber text-ink" aria-label="Enviar nota" onClick={() => void finishRecording()}>
                <Square className="size-4" />
              </button>
            </div>
          ) : (
            <>
              <div className="relative">
                <button type="button" className="inline-flex size-12 items-center justify-center rounded-full text-bone-dim hover:text-bone" aria-label="Adjuntar" onClick={() => setAttach((value) => !value)}>
                  <Paperclip className="size-5" />
                </button>
                {attach ? (
                  <div className="absolute bottom-14 left-0 z-20 max-h-[65vh] w-52 overflow-y-auto rounded-2xl border border-line bg-panel-2 p-1 shadow-2xl">
                    <MenuItem label="Foto o Imagen" icon={<ImageIcon className="size-4 text-amber" />} onClick={() => { setAttach(false); imageRef.current?.click(); }} />
                    <MenuItem label="Video" icon={<Video className="size-4 text-amber" />} onClick={() => { setAttach(false); videoRef.current?.click(); }} />
                    <MenuItem label="Audio / MP3" icon={<Music className="size-4 text-amber" />} onClick={() => { setAttach(false); audioRef.current?.click(); }} />
                    <MenuItem label="Archivo" icon={<FileText className="size-4 text-amber" />} onClick={() => { setAttach(false); fileRef.current?.click(); }} />
                    <MenuItem label="Cámara" icon={<Camera className="size-4 text-amber" />} onClick={() => { setAttach(false); cameraRef.current?.click(); }} />
                    <MenuItem label="Encuesta" icon={<BarChart3 className="size-4 text-amber" />} onClick={() => { setAttach(false); setPollOpen(true); }} />
                    <MenuItem label="Álbum (varias fotos)" icon={<Images className="size-4 text-amber" />} onClick={() => { setAttach(false); albumRef.current?.click(); }} />
                    <MenuItem label="Editar foto y enviar" icon={<Pencil className="size-4 text-amber" />} onClick={() => { setAttach(false); editRef.current?.click(); }} />
                    {!isDemo ? <MenuItem label="Ver una vez" icon={<Eye className="size-4 text-amber" />} onClick={() => { setAttach(false); onceRefInput.current?.click(); }} /> : null}
                    <MenuItem label="Video nota" icon={<CircleDot className="size-4 text-amber" />} onClick={() => { setAttach(false); setSheet4("vnote"); }} />
                    <MenuItem label="Dibujo" icon={<Brush className="size-4 text-amber" />} onClick={() => { setAttach(false); setSheet4("draw"); }} />
                    <MenuItem label="Ubicación" icon={<MapPin className="size-4 text-amber" />} onClick={() => { setAttach(false); setSheet4("loc"); }} />
                    <MenuItem label="Contacto" icon={<UserRound className="size-4 text-amber" />} onClick={() => { setAttach(false); setSheet4("contact"); }} />
                    <MenuItem label="Evento" icon={<CalendarDays className="size-4 text-amber" />} onClick={() => { setAttach(false); setSheet4("event"); }} />
                    <MenuItem label="Quiz" icon={<ListChecks className="size-4 text-amber" />} onClick={() => { setAttach(false); setSheet4("quiz"); }} />
                    <MenuItem label="Mensaje importante" icon={<Zap className="size-4 text-amber" />} onClick={() => { setAttach(false); setSheet5("important"); }} />
                    {!isDemo ? <MenuItem label={isGroup ? "Recordatorio para el grupo" : "Recordatorio para los dos"} icon={<BellRing className="size-4 text-amber" />} onClick={() => { setAttach(false); setSheet5("reminder"); }} /> : null}
                    <MenuItem label="Respuestas rápidas" icon={<Zap className="size-4 text-amber" />} onClick={() => { setAttach(false); setQuickSeed(text.trim()); setSheet5("quick"); }} />
                    {!isDemo ? <MenuItem label="Lista de difusión" icon={<Radio className="size-4 text-amber" />} onClick={() => { setAttach(false); setSheet5("broadcast"); }} /> : null}
                    <MenuItem label="Juegos" icon={<Gamepad2 className="size-4 text-amber" />} onClick={() => { setAttach(false); setSheet4("games"); }} />
                    <MenuItem label={fxOpen ? "Quitar efecto" : "Efecto al enviar"} icon={<Sparkles className="size-4 text-amber" />} onClick={() => { setAttach(false); setFxOpen((v) => !v); if (fxOpen) setFx(null); }} />
                    {!isDemo ? <MenuItem label="Sticker" icon={<Sticker className="size-4 text-amber" />} onClick={() => { setAttach(false); setStickerOpen(true); }} /> : null}
                    {!isDemo ? <MenuItem label="Programar mensaje" icon={<CalendarClock className="size-4 text-amber" />} onClick={() => { setAttach(false); setSchedOpen(true); }} /> : null}
                    {chat.kind === "dm" && chat.id !== sessionUserId ? (
                      <>
                        <MenuItem label="Enviar PPC" icon={<Coins className="size-4 text-amber" />} onClick={() => { setAttach(false); setPayOpen(true); }} />
                        <MenuItem label="Pedir PPC" icon={<HandCoins className="size-4 text-amber" />} onClick={() => { setAttach(false); setSheet4("ppcreq"); }} />
                      </>
                    ) : null}
                  </div>
                ) : null}
              </div>
              <div className="relative">
                <button
                  type="button"
                  className="inline-flex size-12 items-center justify-center rounded-full text-bone-dim hover:text-bone"
                  aria-label="Emojis"
                  aria-expanded={emojiOpen}
                  onClick={() => setEmojiOpen((value) => !value)}
                >
                  <Smile className="size-5" />
                </button>
                {emojiOpen ? <EmojiPicker onPick={insertEmoji} onClose={() => setEmojiOpen(false)} /> : null}
              </div>
              <textarea
                ref={textRef}
                value={text}
                rows={1}
                placeholder="Escribe un mensaje"
                aria-label="Mensaje"
                onChange={(event) => {
                  setText(event.target.value);
                  setDraft(chat.id, event.target.value);
                  setCaret(event.target.selectionStart ?? event.target.value.length);
                  if (event.target.value.trim() && !isDemo) notifyTyping(chat.id);
                }}
                onSelect={(event) => setCaret((event.target as HTMLTextAreaElement).selectionStart ?? 0)}
                onKeyDown={(event) => {
                  if (quickHits.length && (event.key === "Enter" || event.key === "Tab") && !event.shiftKey) {
                    event.preventDefault();
                    pickQuick(quickHits[0].t);
                    return;
                  }
                  if (mentionOptions.length && (event.key === "Enter" || event.key === "Tab") && !event.shiftKey) {
                    event.preventDefault();
                    pickMention(mentionOptions[0]);
                    return;
                  }
                  if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                    event.preventDefault();
                    if (slowLeft > 0) return setNotice("Modo lento: espera " + slowLeft + " s.");
                    sendNow(text);
                    setText("");
                  }
                }}
                className="max-h-32 min-h-12 flex-1 resize-none rounded-3xl border border-line bg-ink px-4 py-3 text-base text-bone outline-none placeholder:text-mute focus:border-amber"
              />
              {text.trim() ? (
                <button
                  type="button"
                  className="inline-flex size-12 items-center justify-center rounded-full bg-amber text-ink transition duration-150 active:scale-[0.96]"
                  aria-label="Enviar"
                  onClick={() => {
                    if (slowLeft > 0) return setNotice("Modo lento: espera " + slowLeft + " s.");
                    sendNow(text);
                    setText("");
                  }}
                >
                  <Send className="size-5" />
                </button>
              ) : (
                <button type="button" className="inline-flex size-12 items-center justify-center rounded-full bg-amber text-ink transition duration-150 active:scale-[0.96]" aria-label="Nota de voz" onClick={() => void startRecording()}>
                  <Mic className="size-5" />
                </button>
              )}
            </>
          )}
        </div>
        <input ref={imageRef} type="file" accept="image/*" className="hidden" onChange={(event) => { void handleFile(event.target.files?.[0]); event.target.value = ""; }} />
        <input ref={videoRef} type="file" accept="video/*" className="hidden" onChange={(event) => { void handleFile(event.target.files?.[0]); event.target.value = ""; }} />
        <input ref={audioRef} type="file" accept="audio/*,.mp3,.wav,.ogg,.m4a" className="hidden" onChange={(event) => { void handleFile(event.target.files?.[0]); event.target.value = ""; }} />
        <input ref={cameraRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={(event) => { void handleFile(event.target.files?.[0]); event.target.value = ""; }} />
        <input ref={albumRef} type="file" accept="image/*" multiple className="hidden" onChange={(event) => { void sendAlbum(Array.from(event.target.files ?? [])); event.target.value = ""; }} />
        <input ref={editRef} type="file" accept="image/*" className="hidden" onChange={(event) => { const f = event.target.files?.[0]; if (f) setEditFile(f); event.target.value = ""; }} />
        <input
          ref={onceRefInput}
          type="file"
          accept="image/*,video/*"
          className="hidden"
          onChange={(event) => {
            const f = event.target.files?.[0];
            event.target.value = "";
            if (!f) return;
            const kind = f.type.startsWith("video/") ? "video" : "image";
            void uploadAndSend(f, f.name, (url) => ({ kind, body: kind === "video" ? "🎬 Video de ver una vez" : "📸 Foto de ver una vez", mediaUrl: url, once: true }), true);
          }}
        />
        <input
          ref={fileRef}
          type="file"
          className="hidden"
          onChange={(event) => {
            void handleFile(event.target.files?.[0]);
            event.target.value = "";
          }}
        />
      </footer>
      {pollOpen ? <PollComposer onCreate={(q, o, extra) => createPoll(q, o, extra)} onClose={() => setPollOpen(false)} /> : null}
      {ephOpen ? <EphemeralDialog chat={chat} onClose={() => setEphOpen(false)} /> : null}
      {schedOpen ? (
        <ScheduleDialog
          chat={chat}
          initialText={text}
          onClose={() => setSchedOpen(false)}
          onScheduled={() => {
            setText("");
            setNotice("Mensaje programado ✅");
          }}
        />
      ) : null}
      {editFile ? (
        <PhotoEditor
          file={editFile}
          onClose={() => setEditFile(null)}
          onDone={(blob) => {
            setEditFile(null);
            void uploadAndSend(blob, "foto.jpg", (url) => ({ kind: "image", body: "Imagen", mediaUrl: url }));
          }}
        />
      ) : null}
      {sheet4 === "draw" ? <DrawPad onClose={() => setSheet4(null)} onDone={(blob) => { setSheet4(null); void uploadAndSend(blob, "dibujo.png", (url) => ({ kind: "image", body: "🎨 Dibujo", mediaUrl: url, p4: { t: "draw" } })); }} /> : null}
      {sheet4 === "vnote" ? (
        <VideoNoteRecorder
          onClose={() => setSheet4(null)}
          onDone={(blob, ms) => {
            setSheet4(null);
            void uploadAndSend(blob, "video-nota." + (blob.type.includes("mp4") ? "mp4" : "webm"), (url) => ({ kind: "video", body: "🎥 Video nota", mediaUrl: url, durationMs: ms, p4: { t: "round" } }));
          }}
        />
      ) : null}
      {sheet4 === "loc" ? <LocationSheet onClose={() => setSheet4(null)} onSend={(lat, lng, label) => void sendStructured({ kind: "text", body: "📍 " + (label || "Ubicación") + ": " + mapsLink(lat, lng), p4: { t: "loc", lat, lng, ...(label ? { label } : {}) } })} /> : null}
      {sheet4 === "contact" ? <ContactSheet exclude={chat.id} onClose={() => setSheet4(null)} onSend={(nick) => void sendStructured({ kind: "text", body: "👤 Contacto: " + nick, p4: { t: "contact", nick } })} /> : null}
      {sheet4 === "event" ? <EventComposer onClose={() => setSheet4(null)} onCreate={(title, at, place) => void sendStructured({ kind: "poll", body: "📅 " + title, options: EVENT_OPTIONS, p4: { t: "event", at, ...(place ? { place } : {}) } })} /> : null}
      {sheet4 === "quiz" ? <QuizComposer onClose={() => setSheet4(null)} onCreate={(q, options, correct) => void sendStructured({ kind: "poll", body: q, options, p4: { t: "quiz", correct } })} /> : null}
      {sheet4 === "games" ? <GamesSheet onClose={() => setSheet4(null)} onPick={sendGame} /> : null}
      {sheet4 === "ppcreq" ? <PpcRequestComposer to={chat.title} onClose={() => setSheet4(null)} onSend={(amount, note) => void sendStructured({ kind: "text", body: "💸 Te pido " + formatPPC(amount) + (note ? ": " + note : ""), p4: { t: "ppcreq", amount, ...(note ? { note } : {}) } })} /> : null}
      {sheet4 === "groupSettings" ? <GroupSettingsSheet chat={chat} settings={groupSettings} onSaved={setGroupSettings} onClose={() => setSheet4(null)} /> : null}
      {sheet4 === "summary" ? <GroupSummarySheet chat={chat} messages={folded.visible} myNick={sessionUserId} onClose={() => setSheet4(null)} /> : null}
      {sheet4 === "gallery" ? <GallerySheet chat={chat} messages={folded.visible} onZoom={setZoom} onJump={jumpTo} onClose={() => setSheet4(null)} /> : null}
      {sheet4 === "lock" ? <LockSheet chat={chat} onClose={() => setSheet4(null)} onDone={setNotice} /> : null}
      {sheet4 === "tone" ? <ToneSheet chat={chat} onClose={() => setSheet4(null)} /> : null}
      {sheet5 === "quick" ? <QuickRepliesSheet initialText={quickSeed} onClose={() => setSheet5(null)} /> : null}
      {sheet5 === "jump" ? <JumpDateSheet messages={folded.visible} onJump={jumpTo} onClose={() => setSheet5(null)} /> : null}
      {sheet5 === "important" ? <ImportantComposer onClose={() => setSheet5(null)} onSend={(body) => void sendStructured({ kind: "text", body: "❗ " + body, p4: { t: "imp" } })} /> : null}
      {sheet5 === "reminder" ? <GroupReminderSheet chat={chat} onClose={() => setSheet5(null)} onSend={async (t, at) => { const err = await scheduleReminder(t, at); if (!err) setNotice("Recordatorio creado ✅ Llega el " + new Date(at).toLocaleString("es-CO", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) + "."); return err; }} /> : null}
      {sheet5 === "broadcast" ? <BroadcastSheet onClose={() => setSheet5(null)} /> : null}
      {receiptsFor ? <ReceiptsSheet chat={chat} message={receiptsFor} onClose={() => setReceiptsFor(null)} /> : null}
      {reminderFor ? <ReminderSheet chat={chat} message={reminderFor} onClose={() => setReminderFor(null)} onDone={setNotice} /> : null}
      {forwardFor ? <ForwardDialog message={forwardFor} onClose={() => setForwardFor(null)} onDone={(t) => setNotice(t)} /> : null}
      {stickerOpen ? <StickerSheet onClose={() => setStickerOpen(false)} onSend={(url) => sendMedia({ kind: "image", body: "Sticker", mediaUrl: url, sticker: true })} /> : null}
      {lookOpen ? <ChatLookDialog chat={chat} onClose={() => setLookOpen(false)} /> : null}
      {muteOpen ? <MuteDialog chat={chat} onClose={() => setMuteOpen(false)} /> : null}
      {inviteOpen ? <InviteDialog chat={chat} onClose={() => setInviteOpen(false)} /> : null}
      {reportFor ? <ReportDialog nick={reportFor.nick} messageId={reportFor.messageId} chatId={chat.id} onClose={() => setReportFor(null)} /> : null}
      {payOpen ? <PaymentComposer to={chat.title} onSend={sendPayment} onClose={() => setPayOpen(false)} /> : null}
      {reactFor ? (
        <div className="fixed inset-0 z-40 flex items-end justify-center bg-ink/70 p-3 sm:items-center" onClick={() => setReactFor(null)} role="presentation">
          <div className="relative h-0 w-72">
            <EmojiPicker
              onPick={(emoji) => {
                toggleReaction(reactFor, emoji);
                setReactFor(null);
                setSelected(null);
              }}
              onClose={() => setReactFor(null)}
            />
          </div>
        </div>
      ) : null}
      {zoom ? (
        <div className="fixed inset-0 z-30 flex flex-col items-center justify-center bg-ink/90 p-4">
          <img src={zoom} alt="Imagen ampliada" className="max-h-[80vh] max-w-full rounded-2xl object-contain shadow-2xl" />
          <div className="mt-4 flex items-center gap-3">
            <a
              href={zoom}
              download="imagen.jpg"
              className="inline-flex items-center gap-2 rounded-full bg-amber px-5 py-2.5 text-sm font-semibold text-ink shadow hover:bg-amber-light active:scale-95"
            >
              <Download className="size-4" />
              Descargar
            </a>
            <button
              type="button"
              className="inline-flex items-center gap-2 rounded-full border border-line bg-panel-2 px-5 py-2.5 text-sm font-medium text-bone hover:bg-ink active:scale-95"
              onClick={() => setZoom(null)}
            >
              <X className="size-4" />
              Cerrar
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function MenuItem({ label, onClick, icon }: { label: string; onClick: () => void; icon?: ReactNode }) {
  return (
    <button type="button" onClick={onClick} className="flex h-11 w-full items-center gap-2 rounded-xl px-3 text-left text-sm text-bone hover:bg-ink">
      {icon}
      {label}
    </button>
  );
}

function Bubble({
  message: crudo,
  mine,
  quoted,
  selected,
  onSelect,
  onZoom,
  folded,
  chatTitle,
  myNick,
  highlight,
  current,
  onToggleReaction,
  onVote,
  starred,
  pinned,
  onClosePoll,
  onSwipeReply,
  onJump,
  flash,
  chat,
  marks,
  onceOpenedBy,
  onMove,
  onPaid,
  onDoubleTap,
}: {
  chat: Chat;
  marks: { who: string; option: number; t: string; at: number }[];
  onceOpenedBy?: string[];
  onMove: (targetId: string, option: number, t: "mv" | "paid" | "ack") => void;
  onPaid: (amount: number, note: string) => Promise<string>;
  onDoubleTap: () => void;
  starred?: boolean;
  pinned?: boolean;
  onClosePoll?: () => void;
  onSwipeReply?: () => void;
  onJump?: (id: string) => void;
  flash?: boolean;
  message: Message;
  mine: boolean;
  quoted?: Message;
  selected: boolean;
  onSelect: () => void;
  onZoom: (src: string) => void;
  folded: FoldedChat;
  chatTitle: string;
  myNick: string | null;
  highlight: string;
  current: boolean;
  onToggleReaction: (emoji: string) => void;
  onVote: (option: number, picks?: number[]) => void;
}) {
  const ahorro = useApp4((s) => s.state.saver);
  const { message, espera, abrir } = useMensajeAbierto(crudo, ahorro);
  const edited = folded.edits.has(message.id);
  const sticker = message.kind === "image" && !!message.sticker && !!message.mediaUrl;
  // Reto 3 · deslizar a la derecha para responder (dedo o lápiz, no ratón).
  const [dx, setDx] = useState(0);
  const drag = useRef<{ x: number; y: number; id: number; locked: boolean | null; moved: boolean } | null>(null);
  const swiped = useRef(false);
  const SWIPE = 56;
  const lastTap = useRef(0);
  const p4t = message.p4?.t;
  const hideBody = p4t === "loc" || p4t === "contact" || p4t === "ttt" || p4t === "rps" || p4t === "dice" || p4t === "coin" || p4t === "ppcreq" || p4t === "imp" || p4t === "rem";
  const jumbo = message.kind === "text" && !message.p4 ? jumboCount(message.body) : 0;
  const album = message.kind === "image" && p4t === "album";
  const round = message.kind === "video" && p4t === "round" && !!message.mediaUrl;
  const once = !!message.once && (message.kind === "image" || message.kind === "video");
  const bare = sticker || jumbo > 0 || round;
  return (
    <div
      className={cn("relative flex transition-opacity duration-150", mine ? "justify-end" : "justify-start")}
      style={{ touchAction: "pan-y" }}
      onPointerDown={(e) => {
        if (!onSwipeReply || e.pointerType === "mouse") return;
        drag.current = { x: e.clientX, y: e.clientY, id: e.pointerId, locked: null, moved: false };
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        if (!d || d.id !== e.pointerId) return;
        const mx = e.clientX - d.x;
        const my = e.clientY - d.y;
        if (d.locked === null && (Math.abs(mx) > 8 || Math.abs(my) > 8)) d.locked = Math.abs(mx) > Math.abs(my) && mx > 0;
        if (!d.locked) return;
        d.moved = true;
        setDx(Math.max(0, Math.min(90, mx)));
      }}
      onPointerUp={() => {
        const d = drag.current;
        drag.current = null;
        if (d?.moved) {
          swiped.current = true;
          window.setTimeout(() => (swiped.current = false), 50);
          if (dx >= SWIPE) onSwipeReply?.();
        }
        setDx(0);
      }}
      onPointerCancel={() => {
        drag.current = null;
        setDx(0);
      }}
      onClickCapture={(e) => {
        // Un deslizamiento no debe contar como toque.
        if (swiped.current) e.stopPropagation();
      }}
    >
      {dx > 0 ? (
        <span
          className={cn("absolute left-1 top-1/2 inline-flex size-8 -translate-y-1/2 items-center justify-center rounded-full bg-panel-2 text-amber transition-opacity", dx >= SWIPE ? "opacity-100" : "opacity-50")}
          aria-hidden="true"
        >
          <CornerUpLeft className="size-4" />
        </span>
      ) : null}
      <div
        role="button"
        tabIndex={0}
        onClick={() => {
          // Reto 4 · doble toque = ❤️ (el primer toque selecciona; el segundo lo deshace y reacciona).
          const now = Date.now();
          if (now - lastTap.current < 320 && message.kind !== "call") {
            lastTap.current = 0;
            onSelect();
            onDoubleTap();
            return;
          }
          lastTap.current = now;
          onSelect();
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter") onSelect();
        }}
        style={dx ? { transform: `translateX(${dx}px)` } : undefined}
        className={cn(
          "max-w-xs text-left sm:max-w-sm",
          !dx && "transition-transform duration-150",
          bare ? "rounded-2xl p-1" : cn("pw-bubble rounded-2xl px-3 py-2", mine ? "pw-mine rounded-br-md bg-moss text-bone" : "rounded-bl-md bg-panel-2 text-bone"),
          selected && "ring-2 ring-amber",
          current && !selected && "ring-2 ring-bone",
          flash && "pw-flash",
        )}
      >
        {message.senderName && !mine ? <span className="mb-1 block text-xs font-semibold text-amber">{message.senderName}</span> : null}
        {message.fwd ? (
          <span className="mb-1 flex items-center gap-1 text-xs italic text-bone-dim">
            <Forward className="size-3" aria-hidden="true" />
            Reenviado
          </span>
        ) : null}
        {quoted ? (
          <span
            role="button"
            tabIndex={0}
            title="Ir al mensaje"
            onClick={(event) => {
              if (!onJump) return;
              event.stopPropagation();
              onJump(quoted.id);
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter" && onJump) {
                event.stopPropagation();
                onJump(quoted.id);
              }
            }}
            className="mb-2 block cursor-pointer rounded-lg border-l-2 border-amber bg-ink/40 px-2 py-1 text-xs text-bone-dim hover:bg-ink/60"
          >
            <span className="block font-semibold text-amber">{quoted.author === "me" ? "Tú" : quoted.senderName || chatTitle}</span>
            <span className="line-clamp-2">{previewText(quoted)}</span>
          </span>
        ) : null}
        {message.auto ? <span className="mb-1 block text-xs italic text-bone-dim">🤖 Respuesta automática</span> : null}
        {sticker ? (
          <img src={message.mediaUrl} alt="Sticker" loading="lazy" className="size-36 object-contain drop-shadow-lg sm:size-40" />
        ) : null}
        {once ? <OnceBubble message={message} chatId={chat.id} mine={mine} openedBy={onceOpenedBy} /> : null}
        {round ? <SaverGate kind="video"><RoundVideo src={message.mediaUrl!} /></SaverGate> : null}
        {message.kind === "text" && message.p4?.t === "imp" ? (
          <ImportantCard
            message={message}
            chat={chat}
            author={whoOf(message, myNick, chat.id)}
            me={myNick || "__me__"}
            marks={marks}
            highlight={highlight}
            onAck={() => onMove(message.id, 1, "ack")}
          />
        ) : null}
        {message.kind === "text" && message.p4?.t === "rem" ? <ReminderCard message={message} at={message.p4.at} text={message.p4.text} go={message.p4.go} /> : null}
        {message.p4?.t === "bc" ? <BroadcastTag /> : null}
        {message.p4 && message.kind !== "poll" ? (
          <P4Content message={message} chat={chat} myNick={myNick} marks={marks} onZoom={onZoom} onMove={onMove} onPaid={onPaid} />
        ) : null}
        {message.kind === "image" && message.mediaUrl && !sticker && !once && !album ? (
          <SaverGate kind="image">
          <div className="group relative mb-1">
            <img
              src={message.mediaUrl}
              alt={message.body || "Imagen"}
              className="max-h-64 w-full cursor-pointer rounded-lg object-cover"
              onClick={(event) => {
                event.stopPropagation();
                onZoom(message.mediaUrl!);
              }}
            />
            <a
              href={message.mediaUrl}
              download={message.mediaName || `imagen-${message.id}.jpg`}
              onClick={(event) => event.stopPropagation()}
              className="absolute bottom-2 right-2 flex size-8 items-center justify-center rounded-full bg-ink/80 text-bone shadow backdrop-blur hover:bg-amber hover:text-ink transition"
              title="Descargar imagen"
            >
              <Download className="size-4" />
            </a>
          </div>
          </SaverGate>
        ) : null}
        {message.kind === "video" && message.mediaUrl && !once && !round ? (
          <SaverGate kind="video">
          <div className="relative mb-1">
            <video
              src={message.mediaUrl}
              controls
              playsInline
              className="max-h-64 w-full rounded-lg bg-black"
              onClick={(event) => event.stopPropagation()}
            />
            <div className="mt-1 flex items-center justify-between gap-2 text-xs text-bone-dim">
              <span className="truncate">{message.mediaName || "Video"}</span>
              <a
                href={message.mediaUrl}
                download={message.mediaName || `video-${message.id}.mp4`}
                onClick={(event) => event.stopPropagation()}
                className="flex items-center gap-1 rounded px-1.5 py-0.5 text-bone hover:bg-ink hover:text-amber"
                title="Descargar video"
              >
                <Download className="size-3.5" />
                <span>Descargar</span>
              </a>
            </div>
          </div>
          </SaverGate>
        ) : null}
        {espera ? <EsperaMedio kind={message.kind} espera={espera} abrir={abrir} /> : null}
        {message.kind === "voice" && !espera ? <VoiceNote message={message} /> : null}
        {message.kind === "file" ? (
          <div className="mb-1 flex items-center justify-between gap-3 rounded-xl bg-ink/30 p-2 text-sm">
            <span className="flex min-w-0 items-center gap-2">
              <FileText className="size-5 shrink-0 text-amber" aria-hidden="true" />
              <span className="truncate">{message.mediaName || message.body}</span>
            </span>
            {message.mediaUrl ? (
              <a
                href={message.mediaUrl}
                download={message.mediaName || message.body || `archivo-${message.id}`}
                onClick={(event) => event.stopPropagation()}
                className="flex size-8 shrink-0 items-center justify-center rounded-full bg-ink text-bone hover:bg-amber hover:text-ink transition"
                title="Descargar archivo"
              >
                <Download className="size-4" />
              </a>
            ) : null}
          </div>
        ) : null}
        {message.kind === "call" ? (
          <span className="mb-1 flex items-center gap-2 text-sm">
            <Phone className="size-4" aria-hidden="true" />
            {previewText(message)}
          </span>
        ) : null}
        {message.kind === "poll" && p4t === "event" ? (
          <EventCard poll={message} folded={folded} onVote={(o) => onVote(o)} />
        ) : message.kind === "poll" && p4t === "quiz" ? (
          <QuizCard poll={message} folded={folded} onVote={(o) => onVote(o)} />
        ) : message.kind === "poll" ? (
          <PollCard poll={message} tally={pollTally(folded, message)} onVote={onVote} onClosePoll={onClosePoll} votersSlot={<PollVoters options={message.options ?? []} votes={folded.votes.get(message.id)} />} />
        ) : null}
        {message.kind === "payment" ? <PaymentCard message={message} chatTitle={chatTitle} myNick={myNick} /> : null}
        {message.kind === "text" && jumbo ? (
          <span className={cn("block leading-tight", jumbo === 1 ? "text-6xl" : jumbo === 2 ? "text-5xl" : "text-4xl")}>{message.body.trim()}</span>
        ) : message.kind === "text" && !hideBody ? (
          <>
            <FormattedText text={message.body} highlight={highlight} me={myNick} />
            {/* La vista previa la pide el servidor: en un chat cifrado se enteraría del link. */}
            {message.e2 ? null : <LinkPreview text={message.body} />}
          </>
        ) : null}
        <MarcaCifrado message={message} />
        <ReactionChips reactions={folded.reactions.get(message.id) ?? []} onToggle={onToggleReaction} />
        <span className={cn("mt-1 flex items-center justify-end gap-1 text-xs text-bone-dim tabular-nums", bare && "w-fit ml-auto rounded-full bg-ink/70 px-2 py-0.5")}>
          {pinned ? <Pin className="size-3 text-amber" aria-label="Fijado" /> : null}
          {starred ? <Star className="size-3 fill-amber text-amber" aria-label="Destacado" /> : null}
          {edited ? <span className="italic">editado</span> : null}
          {clock(message.createdAt)}
          {mine && message.kind !== "call" ? (
            message.status === "read" ? <CheckCheck className="size-3.5 text-amber" /> : message.status === "delivered" ? <CheckCheck className="size-3.5" /> : <Check className="size-3.5" />
          ) : null}
        </span>
      </div>
    </div>
  );
}

function VoiceNote({ message }: { message: Message }) {
  const audio = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [duration, setDuration] = useState(message.durationMs ?? 0);
  const [speed, setSpeed] = useState(savedSpeed);
  const [peaks, setPeaks] = useState<number[]>(() => (message.peaks && message.peaks.length >= 8 ? message.peaks : []));
  const fallback = useRef<number[]>([]);
  if (!fallback.current.length) {
    let seed = 0;
    for (const char of message.id) seed += char.charCodeAt(0);
    fallback.current = Array.from({ length: 32 }, (_, index) => 30 + Math.round(Math.abs(Math.sin(seed + index)) * 70));
  }
  const bars = peaks.length ? resample(peaks, 32) : fallback.current;

  function ensure(): HTMLAudioElement | null {
    if (!message.mediaUrl) return null;
    if (!audio.current) {
      const node = new Audio(message.mediaUrl);
      node.preload = "metadata";
      node.playbackRate = speed;
      node.onloadedmetadata = () => {
        if (node.duration && Number.isFinite(node.duration)) setDuration(Math.round(node.duration * 1000));
      };
      node.onended = () => {
        setPlaying(false);
        setProgress(0);
      };
      node.ontimeupdate = () => {
        if (node.duration && Number.isFinite(node.duration)) setProgress(node.currentTime / node.duration);
      };
      audio.current = node;
      // Onda real la primera vez que se usa (si el mensaje no la trajo).
      if (!peaks.length) {
        void peaksFor(message.mediaUrl, 40)
          .then((p) => {
            if (p.length) setPeaks(p);
          })
          .catch(() => {});
      }
    }
    return audio.current;
  }

  useEffect(() => () => audio.current?.pause(), []);

  function toggle(event: MouseEvent) {
    event.stopPropagation();
    const node = ensure();
    if (!node) return;
    unlockAudio();
    if (playing) {
      node.pause();
      setPlaying(false);
      return;
    }
    node.playbackRate = speed;
    void node.play().catch(() => setPlaying(false));
    setPlaying(true);
  }

  function seek(event: MouseEvent<HTMLSpanElement>) {
    event.stopPropagation();
    const node = ensure();
    if (!node) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
    const apply = () => {
      if (node.duration && Number.isFinite(node.duration)) {
        node.currentTime = ratio * node.duration;
        setProgress(ratio);
      }
    };
    if (node.readyState >= 1) apply();
    else node.addEventListener("loadedmetadata", apply, { once: true });
  }

  function cycleSpeed(event: MouseEvent) {
    event.stopPropagation();
    const n = nextSpeed(speed);
    setSpeed(n);
    saveSpeed(n);
    if (audio.current) audio.current.playbackRate = n;
  }

  const shown = playing || progress > 0 ? (duration * progress) / 1 : duration;
  return (
    <span className="flex items-center gap-2">
      <span
        role="button"
        tabIndex={0}
        aria-label={playing ? "Pausar nota" : "Reproducir nota"}
        onClick={toggle}
        onKeyDown={(event) => {
          if (event.key === "Enter") toggle(event as unknown as MouseEvent);
        }}
        className="inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-ink text-amber hover:bg-amber hover:text-ink transition active:scale-95 cursor-pointer"
      >
        {playing ? <Pause className="size-4" /> : <Play className="size-4" />}
      </span>
      <span className="flex min-w-0 flex-col gap-0.5">
        <span className="flex h-8 cursor-pointer items-center gap-[2px]" role="slider" aria-label="Posición de la nota" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress * 100)} tabIndex={-1} onClick={seek}>
          {bars.map((height, index) => (
            <span
              key={index}
              className={cn("w-[3px] shrink-0 rounded-full transition-colors", index / bars.length < progress ? "bg-amber" : "bg-bone-dim/60")}
              style={{ height: `${Math.max(12, height)}%` }}
            />
          ))}
        </span>
        <span className="text-[11px] tabular-nums text-bone-dim">{formatDuration(Math.round(shown))}</span>
      </span>
      <button
        type="button"
        onClick={cycleSpeed}
        aria-label={"Velocidad " + speed + "x"}
        className={cn("inline-flex h-7 min-w-10 shrink-0 items-center justify-center rounded-full px-2 text-xs font-bold tabular-nums", speed === 1 ? "bg-ink text-bone-dim" : "bg-amber text-ink")}
      >
        {speed}x
      </button>
      {message.mediaUrl ? (
        <a
          href={message.mediaUrl}
          download={message.mediaName || `audio-${message.id}.mp3`}
          onClick={(event) => event.stopPropagation()}
          className="inline-flex size-7 shrink-0 items-center justify-center rounded-full text-bone-dim hover:bg-ink hover:text-amber"
          title="Descargar audio"
        >
          <Download className="size-3.5" />
        </a>
      ) : null}
    </span>
  );
}

/** Lleva una lista de picos a n barras. */
function resample(list: number[], n: number) {
  if (list.length === n) return list;
  return Array.from({ length: n }, (_, i) => list[Math.min(list.length - 1, Math.floor((i * list.length) / n))]);
}
