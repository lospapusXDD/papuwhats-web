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
} from "lucide-react";
import { cn } from "@/lib/cn";
import { unlockAudio } from "@/lib/papu/audio";
import { clock, dayLabel, formatDuration, presenceLabel, previewText } from "@/lib/papu/format";
import { blobToDataUrl, fileToDataUrl, fileToImageUrl, formatBytes } from "@/lib/papu/media";
import { usePapu } from "@/lib/papu/store";
import type { Message } from "@/lib/papu/types";
import { Avatar } from "@/components/papu/avatar";
import { canEdit, foldMessages, myReaction, pollTally, searchMessages, type FoldedChat } from "@/lib/papu/extras";
import { PapuApi } from "@/lib/papu/api";
import { Plus2, canUpload, isGroupChatId } from "@/lib/papu/plus2";
import { loadChatExtras, notifyTyping, starKey, toggleStar, togglePinMessage, useLive } from "@/lib/papu/plus2-live";
import { BlockedNotice, EphemeralBanner, EphemeralDialog, PinnedBar, ReportDialog, ScheduleDialog } from "@/components/papu/plus2";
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
      return null;
    }
    const r = await Plus2.upload(blob, name);
    if (r.ok) return { url: r.data.url };
    if (r.notReady) return null;
    return { error: r.error };
  }

  useEffect(() => {
    setText("");
    setSelected(null);
    setMenu(false);
    setAttach(false);
    setSearchOpen(false);
    setSearchQuery("");
    setEditingId(null);
    setEmojiOpen(false);
    setReactFor(null);
  }, [activeChatId]);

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

  const reply = folded.visible.find((message) => message.id === replyId);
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
    sendMedia({ kind: "voice", body: "Nota de voz", mediaUrl, durationMs });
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
          <Avatar name={chat.title} tone={chat.tone} size="sm" online={chat.presence === "online"} />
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
            <div className="absolute right-0 z-20 w-56 rounded-2xl border border-line bg-panel-2 p-1 shadow-lg">
              <MenuItem label="Datos del chat" onClick={() => { setInfo(true); setMenu(false); }} />
              <MenuItem label="Buscar en el chat" icon={<Search className="size-4 text-amber" />} onClick={() => { setSearchOpen(true); setMenu(false); }} />
              <MenuItem label={chat.pinned ? "Quitar fijado" : "Fijar chat"} onClick={() => { togglePin(chat.id); setMenu(false); }} />
              <MenuItem label={chat.muted ? "Activar sonido" : "Silenciar"} onClick={() => { toggleMute(chat.id); setMenu(false); }} />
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

      <div ref={scroller} className="thread-bg min-h-0 flex-1 overflow-y-auto px-3 py-4 md:px-8">
        <div className="mx-auto flex max-w-3xl flex-col gap-2">
          {!isDemo ? <EphemeralBanner chatId={chat.id} onOpen={() => setEphOpen(true)} /> : null}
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
                  onVote={(option) => vote(message.id, option)}
                  starred={!!starredKeys[starKey(chat.id, message.id)]}
                  pinned={!!pinsHere?.some((p) => String(p.message_id) === message.id)}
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
          <button type="button" className="inline-flex h-10 items-center gap-2 rounded-full px-3 text-sm text-bone" onClick={() => { setReply(selected); setSelected(null); }}>
            <CornerUpLeft className="size-4" aria-hidden="true" />
            Responder
          </button>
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
        <div className="mx-auto flex max-w-3xl items-end gap-2">
          {recording ? (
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
                  <div className="absolute bottom-14 left-0 z-20 w-48 rounded-2xl border border-line bg-panel-2 p-1 shadow-2xl">
                    <MenuItem label="Foto o Imagen" icon={<ImageIcon className="size-4 text-amber" />} onClick={() => { setAttach(false); imageRef.current?.click(); }} />
                    <MenuItem label="Video" icon={<Video className="size-4 text-amber" />} onClick={() => { setAttach(false); videoRef.current?.click(); }} />
                    <MenuItem label="Audio / MP3" icon={<Music className="size-4 text-amber" />} onClick={() => { setAttach(false); audioRef.current?.click(); }} />
                    <MenuItem label="Archivo" icon={<FileText className="size-4 text-amber" />} onClick={() => { setAttach(false); fileRef.current?.click(); }} />
                    <MenuItem label="Cámara" icon={<Camera className="size-4 text-amber" />} onClick={() => { setAttach(false); cameraRef.current?.click(); }} />
                    <MenuItem label="Encuesta" icon={<BarChart3 className="size-4 text-amber" />} onClick={() => { setAttach(false); setPollOpen(true); }} />
                    {!isDemo ? <MenuItem label="Programar mensaje" icon={<CalendarClock className="size-4 text-amber" />} onClick={() => { setAttach(false); setSchedOpen(true); }} /> : null}
                    {chat.kind === "dm" ? (
                      <MenuItem label="Enviar PPC" icon={<Coins className="size-4 text-amber" />} onClick={() => { setAttach(false); setPayOpen(true); }} />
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
                  if (event.target.value.trim() && !isDemo) notifyTyping(chat.id);
                }}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                    event.preventDefault();
                    sendText(text);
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
                    sendText(text);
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
      {pollOpen ? <PollComposer onCreate={createPoll} onClose={() => setPollOpen(false)} /> : null}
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
      {reportFor ? <ReportDialog nick={reportFor.nick} messageId={reportFor.messageId} onClose={() => setReportFor(null)} /> : null}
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
  message,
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
}: {
  starred?: boolean;
  pinned?: boolean;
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
  onVote: (option: number) => void;
}) {
  const edited = folded.edits.has(message.id);
  return (
    <div className={cn("flex transition-opacity duration-150", mine ? "justify-end" : "justify-start")}>
      <div
        role="button"
        tabIndex={0}
        onClick={onSelect}
        onKeyDown={(event) => {
          if (event.key === "Enter") onSelect();
        }}
        className={cn(
          "max-w-xs rounded-2xl px-3 py-2 text-left sm:max-w-sm",
          mine ? "rounded-br-md bg-moss text-bone" : "rounded-bl-md bg-panel-2 text-bone",
          selected && "ring-2 ring-amber",
          current && !selected && "ring-2 ring-bone",
        )}
      >
        {message.senderName && !mine ? <span className="mb-1 block text-xs font-semibold text-amber">{message.senderName}</span> : null}
        {quoted ? (
          <span className="mb-2 block rounded-lg border-l-2 border-amber bg-ink/40 px-2 py-1 text-xs text-bone-dim">
            {previewText(quoted)}
          </span>
        ) : null}
        {message.kind === "image" && message.mediaUrl ? (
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
        ) : null}
        {message.kind === "video" && message.mediaUrl ? (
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
        ) : null}
        {message.kind === "voice" ? <VoiceNote message={message} /> : null}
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
        {message.kind === "poll" ? <PollCard poll={message} tally={pollTally(folded, message)} onVote={onVote} /> : null}
        {message.kind === "payment" ? <PaymentCard message={message} chatTitle={chatTitle} myNick={myNick} /> : null}
        {message.kind === "text" ? <FormattedText text={message.body} highlight={highlight} /> : null}
        <ReactionChips reactions={folded.reactions.get(message.id) ?? []} onToggle={onToggleReaction} />
        <span className="mt-1 flex items-center justify-end gap-1 text-xs text-bone-dim tabular-nums">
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
  const bars = useRef<number[]>([]);
  if (!bars.current.length) {
    let seed = 0;
    for (const char of message.id) seed += char.charCodeAt(0);
    bars.current = Array.from({ length: 18 }, (_, index) => 30 + Math.round(Math.abs(Math.sin(seed + index)) * 70));
  }

  function toggle(event: MouseEvent) {
    event.stopPropagation();
    if (!message.mediaUrl) return;
    unlockAudio();
    if (!audio.current) {
      const node = new Audio(message.mediaUrl);
      node.onloadedmetadata = () => {
        if (node.duration && !Number.isNaN(node.duration)) {
          setDuration(Math.round(node.duration * 1000));
        }
      };
      node.onended = () => {
        setPlaying(false);
        setProgress(0);
      };
      node.ontimeupdate = () => {
        if (node.duration) setProgress(node.currentTime / node.duration);
      };
      audio.current = node;
    }
    if (playing) {
      audio.current.pause();
      setPlaying(false);
      return;
    }
    void audio.current.play();
    setPlaying(true);
  }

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
      <span className="flex h-8 items-end gap-0.5">
        {bars.current.map((height, index) => (
          <span
            key={index}
            className={cn("w-0.5 rounded-full", index / bars.current.length < progress ? "bg-amber" : "bg-bone-dim")}
            style={{ height: `${height}%` }}
          />
        ))}
      </span>
      <span className="text-xs tabular-nums text-bone-dim">{formatDuration(duration)}</span>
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
