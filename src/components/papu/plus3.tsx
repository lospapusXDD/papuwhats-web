/**
 * Pantallas de las funciones nuevas de PapuWhats (reto 3).
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { BellOff, Camera, Check, Copy, Forward, Image as ImageIcon, Link2, Loader2, Palette, RotateCcw, Share2, Smile, Sticker, Trash2, Upload, X } from "lucide-react";
import { cn } from "@/lib/cn";
import { PapuApi } from "@/lib/papu/api";
import { refreshGroupsNow, usePapu } from "@/lib/papu/store";
import { Plus2, groupChatId, groupIdOf, isGroupChatId, resolveMediaUrl } from "@/lib/papu/plus2";
import {
  CHAT_THEMES,
  DEFAULT_CHAT_PREFS,
  MUTE_OPTIONS,
  Plus3,
  WALLPAPERS,
  chatSurfaceStyle,
  inviteCodeFrom,
  inviteLink,
  loadQrLib,
  makeAvatarBlob,
  makeStickerBlob,
  makeWallpaperBlob,
  mediaIdOf,
  mediaPath,
  muteLabel,
  muteUntilFor,
  prefKey,
  useAvatars,
  useChatPrefs,
  useStickers,
  type ApiInvitePeek,
  type StickerShape,
} from "@/lib/papu/plus3";
import { isNavidadActive } from "@/lib/papu/navidad";
import { BUBBLES, DEFAULT_QUICK, FONTS, FONT_SCALES, MODES, PALETTES, useStyle } from "@/lib/papu/style";

const HOURS = Array.from({ length: 24 }, (_, h) => h);
function hourLabel(h: number) {
  const ampm = h < 12 ? "a. m." : "p. m.";
  const v = h % 12 === 0 ? 12 : h % 12;
  return v + " " + ampm;
}
import { CALL_TONES, MSG_TONES, previewTone } from "@/lib/papu/audio";
import { Avatar } from "@/components/papu/avatar";
import { Sheet } from "@/components/papu/plus2";
import { forwardPayload } from "@/lib/papu/store";
import type { Chat, Message } from "@/lib/papu/types";

const btn = "inline-flex h-11 items-center justify-center gap-2 rounded-full px-5 text-sm font-semibold transition active:scale-[0.96] disabled:opacity-50";
const btnMain = cn(btn, "bg-amber text-ink");
const btnSoft = cn(btn, "border border-line bg-ink text-bone hover:border-amber");
const input = "h-12 w-full rounded-xl border border-line bg-ink px-4 text-base text-bone outline-none placeholder:text-mute focus:border-amber";
const chip = (on: boolean) =>
  cn("h-9 rounded-full px-3.5 text-sm font-semibold transition active:scale-[0.96]", on ? "bg-amber text-ink" : "border border-line bg-ink text-bone-dim hover:text-bone");

const NAVIDAD_QUICK = typeof window !== "undefined" && isNavidadActive() ? ["🎄", "🎅", "🎁", "❄️", "⭐", "🔔"] : null;

export const AVATAR_EMOJIS = "😎 🤠 👻 💀 🤖 👽 🐱 🐶 🦊 🐼 🐸 🐵 🦁 🐯 🐺 🦄 🐲 🐙 🦈 🐝 🍕 🍔 🌮 🍩 🎮 🎧 🎸 ⚽ 🏀 🏆 🔥 ⚡ 🌙 ⭐ 🌈 💎 👑 🎩 🧠 💸".split(" ");
export const AVATAR_COLORS = ["#e2a15a", "#a34132", "#1b5c3d", "#2563eb", "#7c3aed", "#db2777", "#0d9488", "#ca8a04", "#475569", "#111827"];
const QUICK_POOL = "👍 ❤️ 😂 😮 😢 🙏 🔥 💀 😍 🤣 😭 😡 👏 🎉 💯 🤔 😎 🥺 👀 🙌 💸 🫡 🤝 ✅".split(" ");

function useBusy() {
  const [busy, setBusy] = useState(false);
  const run = async (fn: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    try {
      await fn();
    } finally {
      setBusy(false);
    }
  };
  return [busy, run] as const;
}

// ═══════════════ F6 · Reenviar ═══════════════
export function ForwardDialog({ message, onClose, onDone }: { message: Message; onClose: () => void; onDone: (text: string) => void }) {
  const me = usePapu((s) => s.sessionUserId);
  const chats = usePapu((s) => (s.sessionUserId ? s.data[s.sessionUserId]?.chats ?? [] : []));
  const forwardTo = usePapu((s) => s.forwardTo);
  const [picked, setPicked] = useState<string[]>([]);
  const [filter, setFilter] = useState("");
  const [error, setError] = useState("");
  const [busy, run] = useBusy();
  const targets = useMemo(
    () =>
      chats
        .filter((c) => c.id !== "valeria" && c.id !== "mateo" && c.id !== me)
        .filter((c) => !c.channel || c.myRole === "admin")
        .filter((c) => c.title.toLowerCase().includes(filter.trim().toLowerCase())),
    [chats, filter, me],
  );
  if (!forwardPayload(message)) {
    return (
      <Sheet title="Reenviar" onClose={onClose} icon={<Forward className="size-5 text-amber" />}>
        <p className="text-sm text-bone-dim">Este tipo de mensaje no se puede reenviar.</p>
      </Sheet>
    );
  }
  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : p.length >= 5 ? p : [...p, id]));
  return (
    <Sheet title="Reenviar a…" onClose={onClose} icon={<Forward className="size-5 text-amber" />}>
      <p className="text-sm text-bone-dim">Hasta 5 chats. Les llega con la etiqueta "Reenviado".</p>
      <input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Buscar chat" className={cn(input, "mt-3 h-10")} aria-label="Buscar chat" />
      <ul className="mt-2 max-h-72 overflow-y-auto">
        {targets.length === 0 ? <li className="py-3 text-sm text-mute">No hay chats para reenviar.</li> : null}
        {targets.map((c) => (
          <li key={c.id}>
            <label className="flex cursor-pointer items-center gap-3 rounded-xl px-2 py-2 hover:bg-ink">
              <input type="checkbox" checked={picked.includes(c.id)} onChange={() => toggle(c.id)} className="size-4 accent-amber" />
              <Avatar name={c.title} tone={c.tone} size="sm" nick={c.kind === "dm" ? c.id : undefined} />
              <span className="min-w-0 truncate text-sm font-semibold">{c.title}</span>
            </label>
          </li>
        ))}
      </ul>
      {error ? <p className="mt-3 text-sm text-clay-bright">{error}</p> : null}
      <div className="mt-4 flex justify-end gap-2">
        <button type="button" className={btnSoft} onClick={onClose}>
          Cancelar
        </button>
        <button
          type="button"
          className={btnMain}
          disabled={busy || picked.length === 0}
          onClick={() =>
            run(async () => {
              const sent = await forwardTo(message, picked);
              if (!sent) return setError("No pude reenviarlo. Revisa tu conexión.");
              onDone(sent === 1 ? "Reenviado a 1 chat ✅" : `Reenviado a ${sent} chats ✅`);
              onClose();
            })
          }
        >
          {busy ? <Loader2 className="size-4 animate-spin" /> : <Forward className="size-4" />}
          Reenviar
        </button>
      </div>
    </Sheet>
  );
}

// ═══════════════ F5 · Invitar con link o QR ═══════════════
export function InviteDialog({ chat, onClose }: { chat: Chat; onClose: () => void }) {
  const gid = groupIdOf(chat.id);
  const [code, setCode] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, run] = useBusy();
  const qrBox = useRef<HTMLDivElement>(null);
  const amAdmin = chat.myRole === "admin";
  const link = code ? inviteLink(code) : "";

  useEffect(() => {
    if (!gid || !amAdmin) return;
    void run(async () => {
      const r = await Plus3.createInvite(gid);
      if (!r.ok) return setError(r.error);
      if (r.data?.code) setCode(String(r.data.code));
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gid, amAdmin]);

  useEffect(() => {
    if (!link || !qrBox.current) return;
    const box = qrBox.current;
    void loadQrLib().then((ok) => {
      box.innerHTML = "";
      const QR = (window as any).QRCode;
      if (!ok || !QR) {
        box.textContent = "No pude dibujar el QR, pero el link funciona.";
        return;
      }
      try {
        new QR(box, { text: link, width: 200, height: 200, colorDark: "#000000", colorLight: "#ffffff", correctLevel: QR.CorrectLevel?.M });
      } catch {
        box.textContent = "No pude dibujar el QR, pero el link funciona.";
      }
    });
  }, [link]);

  if (!amAdmin) {
    return (
      <Sheet title="Invitar al grupo" onClose={onClose} icon={<Link2 className="size-5 text-amber" />}>
        <p className="text-sm text-bone-dim">Solo los admins pueden crear el link de invitación.</p>
      </Sheet>
    );
  }
  return (
    <Sheet title={chat.channel ? "Invitar al canal" : "Invitar al grupo"} onClose={onClose} icon={<Link2 className="size-5 text-amber" />}>
      <p className="text-sm text-bone-dim">Quien abra el link o escanee el QR entra sin que tengas que añadirlo.</p>
      {busy && !code ? <Loader2 className="mx-auto mt-6 size-6 animate-spin text-amber" /> : null}
      {code ? (
        <>
          <div ref={qrBox} className="mx-auto mt-4 flex size-[216px] items-center justify-center rounded-2xl bg-white p-2 text-center text-xs text-ink" aria-label="Código QR del link" />
          <p className="mt-3 break-all rounded-xl border border-line bg-ink px-3 py-2 text-xs text-bone-dim">{link}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              className={btnSoft}
              onClick={() =>
                void navigator.clipboard?.writeText(link).then(
                  () => setMsg("Link copiado ✅"),
                  () => setMsg("No pude copiar el link."),
                )
              }
            >
              <Copy className="size-4" />
              Copiar
            </button>
            {typeof navigator !== "undefined" && "share" in navigator ? (
              <button type="button" className={btnSoft} onClick={() => void navigator.share({ title: chat.title, text: "Únete a " + chat.title + " en PapuWhats", url: link }).catch(() => {})}>
                <Share2 className="size-4" />
                Compartir
              </button>
            ) : null}
            <button
              type="button"
              className={cn(btnSoft, "text-clay-bright")}
              disabled={busy}
              onClick={() =>
                run(async () => {
                  if (!gid) return;
                  const r = await Plus3.revokeInvites(gid);
                  if (!r.ok) return setError(r.error);
                  const n = await Plus3.createInvite(gid, { new: true });
                  if (!n.ok) return setError(n.error);
                  setCode(String(n.data.code));
                  setMsg("El link anterior ya no sirve. Este es el nuevo.");
                })
              }
            >
              <RotateCcw className="size-4" />
              Cambiar link
            </button>
          </div>
        </>
      ) : null}
      {msg ? <p className="mt-3 text-sm text-amber">{msg}</p> : null}
      {error ? <p className="mt-3 text-sm text-clay-bright">{error}</p> : null}
    </Sheet>
  );
}

/** Abre el aviso para unirse si la página llegó con ?unirse=CODIGO. */
export function JoinFromUrl() {
  const [code, setCode] = useState<string | null>(null);
  useEffect(() => {
    if (!PapuApi.getToken()) return;
    try {
      const u = new URL(window.location.href);
      const c = inviteCodeFrom(u.searchParams.get("unirse") || "");
      if (c) {
        setCode(c);
        u.searchParams.delete("unirse");
        window.history.replaceState(null, "", u.pathname + (u.search || "") + u.hash);
      }
    } catch {
      /* URL rara */
    }
  }, []);
  if (!code) return null;
  return <JoinDialog code={code} onClose={() => setCode(null)} />;
}

export function JoinDialog({ code: initial, onClose }: { code?: string; onClose: () => void }) {
  const openChat = usePapu((s) => s.openChat);
  const syncFromApi = usePapu((s) => s.syncFromApi);
  const [code, setCode] = useState(initial ?? "");
  const [paste, setPaste] = useState("");
  const [peek, setPeek] = useState<ApiInvitePeek | null>(null);
  const [error, setError] = useState("");
  const [busy, run] = useBusy();

  useEffect(() => {
    if (!code) return;
    setPeek(null);
    setError("");
    void run(async () => {
      const r = await Plus3.peekInvite(code);
      if (!r.ok) return setError(r.status === 404 && !r.notReady ? "Ese link ya no sirve o no existe." : r.error);
      setPeek(r.data);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code]);

  const g = peek?.group;
  return (
    <Sheet title="Unirse con link" onClose={onClose} icon={<Link2 className="size-5 text-amber" />}>
      {!code ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const c = inviteCodeFrom(paste);
            if (!c) return setError("Pega el link de invitación completo.");
            setCode(c);
          }}
        >
          <input value={paste} onChange={(e) => setPaste(e.target.value)} placeholder="Pega aquí el link" className={input} aria-label="Link de invitación" />
          <button type="submit" className={cn(btnMain, "mt-3 w-full")}>
            Ver grupo
          </button>
        </form>
      ) : null}
      {busy && !g ? <Loader2 className="mx-auto mt-4 size-6 animate-spin text-amber" /> : null}
      {g ? (
        <div className="flex flex-col items-center text-center">
          <Avatar name={g.name} tone="amber" size="lg" />
          <p className="mt-3 font-display text-2xl text-balance">{g.name}</p>
          <p className="mt-1 text-sm text-mute">
            {g.kind === "channel" ? "Canal de anuncios" : "Grupo"}
            {g.members_count ? " · " + g.members_count + " miembros" : ""}
          </p>
          {g.about ? <p className="mt-2 text-sm text-bone-dim text-pretty">{g.about}</p> : null}
          <button
            type="button"
            className={cn(btnMain, "mt-5 w-full")}
            disabled={busy}
            onClick={() =>
              run(async () => {
                const id = g.id;
                if (!peek?.already_member) {
                  const r = await Plus3.joinInvite(code);
                  if (!r.ok && r.status !== 409) return setError(r.error);
                  if (r.ok && (r.data as any)?.pending) return setError("Pediste entrar a " + g.name + ". Un admin tiene que aceptarte; te llegará un aviso.");
                }
                refreshGroupsNow();
                await syncFromApi();
                onClose();
                window.setTimeout(() => openChat(groupChatId(id)), 300);
              })
            }
          >
            {peek?.already_member ? "Abrir chat" : (peek as any)?.request_pending ? "Ya lo pediste, esperando a un admin" : (peek as any)?.needs_approval ? "Pedir entrar" : g.kind === "channel" ? "Unirme al canal" : "Unirme al grupo"}
          </button>
        </div>
      ) : null}
      {error ? <p className="mt-3 text-sm text-clay-bright">{error}</p> : null}
    </Sheet>
  );
}

// ═══════════════ F8 · Stickers ═══════════════
export function StickerSheet({ onSend, onClose }: { onSend: (url: string) => void; onClose: () => void }) {
  const { list, loaded, notReady, load } = useStickers();
  const [tab, setTab] = useState<"mine" | "make">("mine");
  const [error, setError] = useState("");
  const [busy, run] = useBusy();
  useEffect(() => {
    void load();
  }, [load]);
  return (
    <Sheet title="Stickers" onClose={onClose} icon={<Sticker className="size-5 text-amber" />}>
      <div className="mb-3 flex gap-2">
        <button type="button" className={chip(tab === "mine")} onClick={() => setTab("mine")}>
          Mis stickers
        </button>
        <button type="button" className={chip(tab === "make")} onClick={() => setTab("make")}>
          Crear desde foto
        </button>
      </div>
      {tab === "mine" ? (
        <>
          {!loaded ? <Loader2 className="mx-auto my-6 size-6 animate-spin text-amber" /> : null}
          {loaded && notReady ? <p className="text-sm text-mute">Esto se está activando en el servidor. Prueba en un rato.</p> : null}
          {loaded && !notReady && list.length === 0 ? <p className="text-sm text-mute">Aún no tienes stickers. Crea uno desde una foto.</p> : null}
          <div className="grid grid-cols-4 gap-2">
            {list.map((s) => (
              <div key={s.id} className="group relative">
                <button type="button" className="block aspect-square w-full rounded-xl hover:bg-ink" onClick={() => { onSend(s.url); onClose(); }} aria-label="Enviar sticker">
                  <img src={Plus2Url(s.url)} alt="" loading="lazy" className="size-full object-contain" />
                </button>
                <button
                  type="button"
                  aria-label="Borrar sticker"
                  disabled={busy}
                  className="absolute -top-1 -right-1 hidden size-6 items-center justify-center rounded-full bg-clay text-bone group-hover:inline-flex group-focus-within:inline-flex"
                  onClick={() =>
                    run(async () => {
                      const r = await Plus3.removeSticker(s.id);
                      if (!r.ok) return setError(r.error);
                      await load();
                    })
                  }
                >
                  <X className="size-3.5" />
                </button>
              </div>
            ))}
          </div>
        </>
      ) : (
        <StickerMaker
          onMade={async (url) => {
            await load();
            onSend(url);
            onClose();
          }}
        />
      )}
      {error ? <p className="mt-3 text-sm text-clay-bright">{error}</p> : null}
    </Sheet>
  );
}

function Plus2Url(url: string) {
  // Las rutas del servidor llegan relativas.
  return resolveMediaUrl(url) ?? url;
}

function StickerMaker({ onMade }: { onMade: (url: string) => Promise<void> }) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [shape, setShape] = useState<StickerShape>("rounded");
  const [text, setText] = useState("");
  const [zoom, setZoom] = useState(1);
  const [preview, setPreview] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [busy, run] = useBusy();

  useEffect(() => {
    if (!file) return;
    let url: string | null = null;
    let alive = true;
    void makeStickerBlob(file, { shape, text, zoom })
      .then((b) => {
        if (!alive) return;
        url = URL.createObjectURL(b);
        setPreview(url);
      })
      .catch((e) => setError(String(e?.message || e)));
    return () => {
      alive = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [file, shape, text, zoom]);

  return (
    <div>
      <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) setFile(f); e.target.value = ""; }} />
      {!file ? (
        <button type="button" className={cn(btnMain, "w-full")} onClick={() => fileRef.current?.click()}>
          <ImageIcon className="size-4" />
          Elegir foto
        </button>
      ) : (
        <>
          <div className="mx-auto flex size-44 items-center justify-center rounded-2xl bg-[repeating-conic-gradient(#2a2620_0_25%,#1c1a16_0_50%)] bg-[length:20px_20px]">
            {preview ? <img src={preview} alt="Vista previa del sticker" className="size-40 object-contain" /> : <Loader2 className="size-6 animate-spin text-amber" />}
          </div>
          <div className="mt-3 flex flex-wrap justify-center gap-2">
            {([
              ["rounded", "Esquinas"],
              ["round", "Círculo"],
              ["square", "Cuadrado"],
            ] as const).map(([id, label]) => (
              <button key={id} type="button" className={chip(shape === id)} onClick={() => setShape(id)}>
                {label}
              </button>
            ))}
          </div>
          <label className="mt-3 flex items-center gap-3 text-sm">
            <span className="w-14 text-bone-dim">Zoom</span>
            <input type="range" min={1} max={3} step={0.1} value={zoom} onChange={(e) => setZoom(Number(e.target.value))} className="flex-1 accent-amber" />
          </label>
          <input value={text} onChange={(e) => setText(e.target.value)} maxLength={28} placeholder="Texto (opcional)" className={cn(input, "mt-3 h-10")} aria-label="Texto del sticker" />
          <div className="mt-4 flex justify-end gap-2">
            <button type="button" className={btnSoft} onClick={() => fileRef.current?.click()}>
              Otra foto
            </button>
            <button
              type="button"
              className={btnMain}
              disabled={busy || !preview}
              onClick={() =>
                run(async () => {
                  setError("");
                  const blob = await makeStickerBlob(file, { shape, text, zoom });
                  const up = await Plus2.upload(blob, "sticker." + (blob.type === "image/webp" ? "webp" : "png"));
                  if (!up.ok) return setError(up.error);
                  const id = mediaIdOf(up.data.url) || up.data.id;
                  const r = await Plus3.addSticker(id);
                  if (!r.ok && !r.notReady) return setError(r.error);
                  await onMade(mediaPath(up.data.url) || up.data.url);
                })
              }
            >
              {busy ? <Loader2 className="size-4 animate-spin" /> : <Sticker className="size-4" />}
              Guardar y enviar
            </button>
          </div>
        </>
      )}
      {error ? <p className="mt-3 text-sm text-clay-bright">{error}</p> : null}
    </div>
  );
}

/** Guarda en "Mis stickers" un sticker que te mandaron. */
export async function saveStickerFrom(message: Message): Promise<string> {
  const id = mediaIdOf(message.mediaUrl);
  if (!id) return "Este sticker no se puede guardar.";
  const r = await Plus3.addSticker(id);
  if (!r.ok) return r.error;
  void useStickers.getState().load();
  return "";
}

// ═══════════════ F7 · Silenciar ═══════════════
export function MuteDialog({ chat, onClose }: { chat: Chat; onClose: () => void }) {
  const prefs = useChatPrefs((s) => s.prefs[prefKey(chat.id)] ?? DEFAULT_CHAT_PREFS);
  const setPrefs = useChatPrefs((s) => s.set);
  const toggleMute = usePapu((s) => s.toggleMute);
  const [error, setError] = useState("");
  const [busy, run] = useBusy();
  const active = prefs.mutedUntil > Date.now() || chat.muted;
  return (
    <Sheet title="Silenciar chat" onClose={onClose} icon={<BellOff className="size-5 text-amber" />}>
      <p className="text-sm text-bone-dim">{active ? muteLabel(prefs.mutedUntil) || "Silenciado" : "No te sonará ni te avisará. Las menciones @ sí te avisan."}</p>
      <div className="mt-4 flex flex-col gap-2">
        {MUTE_OPTIONS.map((o) => (
          <button
            key={o.id}
            type="button"
            className={btnSoft}
            disabled={busy}
            onClick={() =>
              run(async () => {
                const err = await setPrefs(chat.id, { mutedUntil: muteUntilFor(o.id) });
                if (err) return setError(err);
                if (!chat.muted) toggleMute(chat.id);
                onClose();
              })
            }
          >
            {o.label}
          </button>
        ))}
        {active ? (
          <button
            type="button"
            className={cn(btnSoft, "text-amber")}
            disabled={busy}
            onClick={() =>
              run(async () => {
                const err = await setPrefs(chat.id, { mutedUntil: 0 });
                if (err) return setError(err);
                if (chat.muted) toggleMute(chat.id);
                onClose();
              })
            }
          >
            Quitar silencio
          </button>
        ) : null}
      </div>
      {error ? <p className="mt-3 text-sm text-clay-bright">{error}</p> : null}
    </Sheet>
  );
}

// ═══════════════ F10 · Tema y fondo del chat ═══════════════
export function ChatLookDialog({ chat, onClose }: { chat: Chat; onClose: () => void }) {
  const prefs = useChatPrefs((s) => s.prefs[prefKey(chat.id)] ?? DEFAULT_CHAT_PREFS);
  const setPrefs = useChatPrefs((s) => s.set);
  const fileRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState("");
  const [busy, run] = useBusy();
  const save = (patch: Parameters<typeof setPrefs>[1]) =>
    run(async () => {
      const err = await setPrefs(chat.id, patch);
      setError(err);
    });
  const surface = chatSurfaceStyle(prefs);
  return (
    <Sheet title="Tema y fondo del chat" onClose={onClose} icon={<Palette className="size-5 text-amber" />}>
      <div
        className="thread-bg flex h-32 flex-col justify-end gap-1.5 rounded-2xl border border-line p-3"
        style={{ ...(surface.vars as React.CSSProperties), ...(surface.background ? { background: surface.background } : {}) }}
      >
        <span className="w-fit max-w-[70%] rounded-2xl rounded-bl-md bg-panel-2 px-3 py-1.5 text-xs text-bone">¿Qué más, papu?</span>
        <span className="ml-auto w-fit max-w-[70%] rounded-2xl rounded-br-md bg-moss px-3 py-1.5 text-xs text-bone">Todo bien 😎</span>
      </div>
      <p className="mt-4 text-sm font-semibold">Colores</p>
      <div className="mt-2 flex flex-wrap gap-2">
        {CHAT_THEMES.map((t) => (
          <button
            key={t.id || "app"}
            type="button"
            onClick={() => save({ theme: t.id })}
            className={cn("flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-semibold", prefs.theme === t.id ? "border-amber text-bone" : "border-line text-bone-dim")}
          >
            {t.accent ? (
              <span className="flex">
                <span className="size-3.5 rounded-full" style={{ background: t.accent }} />
                <span className="-ml-1 size-3.5 rounded-full" style={{ background: t.bubble }} />
              </span>
            ) : null}
            {t.label}
          </button>
        ))}
      </div>
      <p className="mt-4 text-sm font-semibold">Fondo</p>
      <div className="mt-2 grid grid-cols-3 gap-2">
        {WALLPAPERS.map((w) => {
          const val = w.id ? "preset:" + w.id : "";
          return (
            <button
              key={w.id || "dots"}
              type="button"
              onClick={() => save({ wallpaper: val })}
              className={cn("thread-bg flex h-16 items-end rounded-xl border p-1.5 text-left text-[11px] font-semibold text-bone", prefs.wallpaper === val ? "border-amber ring-1 ring-amber" : "border-line")}
              style={w.css ? { background: w.css } : undefined}
            >
              <span className="rounded bg-ink/70 px-1">{w.label}</span>
            </button>
          );
        })}
        <button
          type="button"
          disabled={busy}
          onClick={() => fileRef.current?.click()}
          className={cn("flex h-16 flex-col items-center justify-center gap-1 rounded-xl border text-[11px] font-semibold", prefs.wallpaper && !prefs.wallpaper.startsWith("preset:") ? "border-amber text-amber" : "border-dashed border-line text-bone-dim")}
        >
          {busy ? <Loader2 className="size-4 animate-spin" /> : <Upload className="size-4" />}
          Mi foto
        </button>
      </div>
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (!f) return;
          void run(async () => {
            const blob = await makeWallpaperBlob(f);
            const up = await Plus2.upload(blob, "fondo.jpg");
            if (!up.ok) return setError(up.error);
            const path = mediaPath(up.data.url);
            if (!path) return setError("No pude guardar la foto.");
            setError(await setPrefs(chat.id, { wallpaper: path }));
          });
        }}
      />
      {prefs.wallpaper ? (
        <label className="mt-4 flex items-center gap-3 text-sm">
          <span className="w-20 text-bone-dim">Oscurecer</span>
          <input
            type="range"
            min={0}
            max={90}
            value={prefs.dim}
            onChange={(e) => useChatPrefs.setState((s) => ({ prefs: { ...s.prefs, [prefKey(chat.id)]: { ...prefs, dim: Number(e.target.value) } } }))}
            onPointerUp={(e) => save({ dim: Number((e.target as HTMLInputElement).value) })}
            onKeyUp={(e) => save({ dim: Number((e.target as HTMLInputElement).value) })}
            className="flex-1 accent-amber"
          />
          <b className="w-10 text-right tabular-nums">{prefs.dim}%</b>
        </label>
      ) : null}
      <p className="mt-3 text-xs text-mute">Solo lo ves tú. Se guarda en tu cuenta.</p>
      {error ? <p className="mt-3 text-sm text-clay-bright">{error}</p> : null}
    </Sheet>
  );
}

// ═══════════════ F4 · sugerencias de mención ═══════════════
export function MentionSuggest({ options, onPick }: { options: string[]; onPick: (nick: string) => void }) {
  if (!options.length) return null;
  return (
    <ul className="mx-auto mb-2 max-w-3xl overflow-hidden rounded-2xl border border-line bg-panel-2" role="listbox" aria-label="Mencionar">
      {options.map((nick) => (
        <li key={nick}>
          <button
            type="button"
            role="option"
            aria-selected={false}
            className="flex w-full items-center gap-3 px-3 py-2 text-left text-sm hover:bg-ink"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => onPick(nick)}
          >
            {nick === "todos" ? <span className="inline-flex size-8 items-center justify-center rounded-full bg-amber text-ink">@</span> : <Avatar name={nick} tone="amber" size="sm" nick={nick} />}
            <span className="font-semibold">@{nick}</span>
            {nick === "todos" ? <span className="text-xs text-mute">avisa a todo el grupo</span> : null}
          </button>
        </li>
      ))}
    </ul>
  );
}

// ═══════════════ R2 · foto de perfil ═══════════════
export function AvatarEditor({ name, onClose }: { name: string; onClose: () => void }) {
  const me = usePapu((s) => s.sessionUserId) || "";
  const mine = useAvatars((s) => s.byNick[me.toLowerCase()]) ?? {};
  const setMine = useAvatars((s) => s.setMine);
  const fileRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState("");
  const [busy, run] = useBusy();
  const save = (patch: { avatar_url?: string | null; avatar_emoji?: string | null; avatar_color?: string | null }, local: typeof mine) =>
    run(async () => {
      setError("");
      const r = await Plus3.putAvatar(patch);
      if (!r.ok) return setError(r.error);
      setMine(me, local);
    });
  return (
    <Sheet title="Tu foto de perfil" onClose={onClose} icon={<Camera className="size-5 text-amber" />}>
      <div className="flex flex-col items-center">
        <Avatar name={name} tone="amber" size="xl" nick={me} />
        <p className="mt-2 text-xs text-mute">La ven tus amigos y la gente de tus grupos.</p>
      </div>
      <div className="mt-4 flex flex-wrap justify-center gap-2">
        <button type="button" className={btnMain} disabled={busy} onClick={() => fileRef.current?.click()}>
          {busy ? <Loader2 className="size-4 animate-spin" /> : <Upload className="size-4" />}
          Subir foto
        </button>
        {mine.url ? (
          <button type="button" className={cn(btnSoft, "text-clay-bright")} disabled={busy} onClick={() => save({ avatar_url: null }, { ...mine, url: undefined })}>
            <Trash2 className="size-4" />
            Quitar foto
          </button>
        ) : null}
      </div>
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (!f) return;
          void run(async () => {
            setError("");
            const blob = await makeAvatarBlob(f);
            const up = await Plus2.upload(blob, "perfil." + (blob.type === "image/webp" ? "webp" : "jpg"));
            if (!up.ok) return setError(up.error);
            const path = mediaPath(up.data.url);
            if (!path) return setError("No pude guardar la foto.");
            const r = await Plus3.putAvatar({ avatar_url: path });
            if (!r.ok) return setError(r.error);
            setMine(me, { ...mine, url: Plus2Url(path) });
          });
        }}
      />
      <p className="mt-5 text-sm font-semibold">Sin foto: tu emoji</p>
      <div className="mt-2 grid grid-cols-8 gap-1">
        <button
          type="button"
          aria-label="Sin emoji"
          className={cn("inline-flex aspect-square items-center justify-center rounded-lg text-xs text-mute", !mine.emoji && "ring-1 ring-amber")}
          onClick={() => save({ avatar_emoji: null }, { ...mine, emoji: undefined })}
        >
          Aa
        </button>
        {AVATAR_EMOJIS.map((e) => (
          <button
            key={e}
            type="button"
            className={cn("inline-flex aspect-square items-center justify-center rounded-lg text-xl hover:bg-ink", mine.emoji === e && "bg-amber/20 ring-1 ring-amber")}
            onClick={() => save({ avatar_emoji: e }, { ...mine, emoji: e })}
          >
            {e}
          </button>
        ))}
      </div>
      <p className="mt-4 text-sm font-semibold">Color de fondo</p>
      <div className="mt-2 flex flex-wrap gap-2">
        {AVATAR_COLORS.map((c) => (
          <button
            key={c}
            type="button"
            aria-label={"Color " + c}
            className={cn("size-8 rounded-full ring-offset-2 ring-offset-panel", mine.color === c && "ring-2 ring-amber")}
            style={{ background: c }}
            onClick={() => save({ avatar_color: c }, { ...mine, color: c })}
          />
        ))}
        {mine.color ? (
          <button type="button" className="text-xs text-bone-dim underline" onClick={() => save({ avatar_color: null }, { ...mine, color: undefined })}>
            Quitar color
          </button>
        ) : null}
      </div>
      {error ? <p className="mt-3 text-sm text-clay-bright">{error}</p> : null}
    </Sheet>
  );
}

// ═══════════════ R1 · personalizar ═══════════════
export function PersonalizeButton() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="flex items-center justify-between gap-3 rounded-3xl border border-line bg-ink p-4 text-left" onClick={() => setOpen(true)}>
        <span className="flex items-center gap-3">
          <Palette className="size-5 text-amber" />
          <span>
            <span className="block font-semibold">Personalizar</span>
            <span className="block text-sm text-mute">Colores, modo claro, burbujas, letra, tonos y más</span>
          </span>
        </span>
      </button>
      {open ? <PersonalizeSheet onClose={() => setOpen(false)} /> : null}
    </>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="border-t border-line py-4 first:border-t-0 first:pt-0">
      <p className="mb-2 text-sm font-semibold">{label}</p>
      {children}
    </div>
  );
}

export function PersonalizeSheet({ onClose }: { onClose: () => void }) {
  const prefs = useStyle((s) => s.prefs);
  const synced = useStyle((s) => s.synced);
  const update = useStyle((s) => s.update);
  const reset = useStyle((s) => s.reset);
  const [slot, setSlot] = useState<number | null>(null);
  return (
    <Sheet title="Personalizar" onClose={onClose} icon={<Palette className="size-5 text-amber" />}>
      <Row label="Tema de color">
        <div className="grid grid-cols-4 gap-2">
          {PALETTES.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => update({ palette: p.id, accent: "", bubbleColor: "" })}
              className={cn("flex flex-col items-center gap-1 rounded-xl border p-2 text-xs", prefs.palette === p.id && !prefs.accent ? "border-amber" : "border-line")}
            >
              <span className="flex">
                <span className="size-5 rounded-full" style={{ background: p.accent }} />
                <span className="-ml-1.5 size-5 rounded-full ring-2 ring-panel" style={{ background: p.bubble }} />
              </span>
              {p.label}
            </button>
          ))}
        </div>
        <label className="mt-3 flex items-center justify-between gap-3 text-sm">
          <span className="text-bone-dim">Tu propio color de acento</span>
          <span className="flex items-center gap-2">
            {prefs.accent ? (
              <button type="button" className="text-xs text-bone-dim underline" onClick={() => update({ accent: "" })}>
                Quitar
              </button>
            ) : null}
            <input type="color" value={prefs.accent || PALETTES.find((p) => p.id === prefs.palette)?.accent || "#e2a15a"} onChange={(e) => update({ accent: e.target.value })} className="h-9 w-12 cursor-pointer rounded-lg border border-line bg-ink" aria-label="Color de acento" />
          </span>
        </label>
      </Row>
      <Row label="Modo de pantalla">
        <div className="flex flex-wrap gap-2">
          {MODES.map((m) => (
            <button key={m.id} type="button" className={chip(prefs.mode === m.id)} onClick={() => update({ mode: m.id })}>
              {m.label}
            </button>
          ))}
        </div>
        {prefs.mode === "auto" ? (
          <div className="mt-3 flex flex-col gap-2 text-sm">
            <p className="text-xs text-mute">Se pone oscuro solo en este horario y claro el resto del día.</p>
            <div className="flex items-center gap-2">
              <label className="flex flex-1 flex-col gap-1">
                <span className="text-xs text-bone-dim">Desde</span>
                <select value={prefs.nightFrom} onChange={(e) => update({ nightFrom: Number(e.target.value) })} className="h-10 rounded-xl border border-line bg-ink px-2 text-sm outline-none focus:border-amber" aria-label="Oscuro desde">
                  {HOURS.map((h) => <option key={h} value={h}>{hourLabel(h)}</option>)}
                </select>
              </label>
              <label className="flex flex-1 flex-col gap-1">
                <span className="text-xs text-bone-dim">Hasta</span>
                <select value={prefs.nightTo} onChange={(e) => update({ nightTo: Number(e.target.value) })} className="h-10 rounded-xl border border-line bg-ink px-2 text-sm outline-none focus:border-amber" aria-label="Oscuro hasta">
                  {HOURS.map((h) => <option key={h} value={h}>{hourLabel(h)}</option>)}
                </select>
              </label>
            </div>
          </div>
        ) : null}
        {prefs.mode === "system" ? <p className="mt-2 text-xs text-mute">Cambia solo cuando el celular o el PC pasa a modo oscuro.</p> : null}
        {prefs.mode === "auto" || prefs.mode === "system" ? (
          <label className="mt-2 flex items-center justify-between gap-3 text-sm">
            <span className="text-bone-dim">De noche, negro puro (gasta menos batería)</span>
            <input type="checkbox" checked={prefs.nightAmoled} onChange={(e) => update({ nightAmoled: e.target.checked })} className="size-4 accent-amber" />
          </label>
        ) : null}
      </Row>
      <Row label="Burbujas">
        <div className="flex flex-wrap gap-2">
          {BUBBLES.map((b) => (
            <button key={b.id} type="button" className={chip(prefs.bubble === b.id)} onClick={() => update({ bubble: b.id })}>
              {b.label}
            </button>
          ))}
        </div>
        <label className="mt-3 flex items-center justify-between gap-3 text-sm">
          <span className="text-bone-dim">Color de tus mensajes</span>
          <span className="flex items-center gap-2">
            {prefs.bubbleColor ? (
              <button type="button" className="text-xs text-bone-dim underline" onClick={() => update({ bubbleColor: "" })}>
                Quitar
              </button>
            ) : null}
            <input type="color" value={prefs.bubbleColor || "#1b5c3d"} onChange={(e) => update({ bubbleColor: e.target.value })} className="h-9 w-12 cursor-pointer rounded-lg border border-line bg-ink" aria-label="Color de tus burbujas" />
          </span>
        </label>
        <div className="mt-3 flex flex-col gap-1.5 rounded-2xl bg-ink p-3">
          <span className="pw-bubble w-fit max-w-[75%] rounded-2xl rounded-bl-md bg-panel-2 px-3 py-1.5 text-sm">Así se ven</span>
          <span className="pw-bubble pw-mine ml-auto w-fit max-w-[75%] rounded-2xl rounded-br-md bg-moss px-3 py-1.5 text-sm text-bone">tus burbujas 😎</span>
        </div>
      </Row>
      <Row label="Tamaño de letra">
        <div className="flex flex-wrap gap-2">
          {FONT_SCALES.map((f) => (
            <button key={f.id} type="button" className={chip(prefs.fontScale === f.id)} onClick={() => update({ fontScale: f.id })}>
              {f.label}
            </button>
          ))}
        </div>
      </Row>
      <Row label="Fuente">
        <div className="grid grid-cols-2 gap-2">
          {FONTS.map((f) => (
            <button key={f.id} type="button" className={cn("rounded-xl border px-3 py-2 text-left", prefs.font === f.id ? "border-amber" : "border-line")} style={{ fontFamily: f.css }} onClick={() => update({ font: f.id })}>
              <span className="block text-sm font-semibold">{f.label}</span>
              <span className="block text-xs text-bone-dim">Hola papus 123</span>
            </button>
          ))}
        </div>
      </Row>
      <Row label="Tonos">
        <label className="flex items-center justify-between gap-3 text-sm">
          <span className="text-bone-dim">Mensajes</span>
          <span className="flex items-center gap-2">
            <select value={prefs.msgTone} onChange={(e) => { update({ msgTone: e.target.value as typeof prefs.msgTone }); window.setTimeout(() => previewTone("msg"), 50); }} className="h-9 rounded-xl border border-line bg-ink px-2 text-sm">
              {MSG_TONES.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.label}
                </option>
              ))}
            </select>
            <button type="button" className="text-xs font-semibold text-amber" onClick={() => previewTone("msg")}>
              Probar
            </button>
          </span>
        </label>
        <label className="mt-2 flex items-center justify-between gap-3 text-sm">
          <span className="text-bone-dim">Llamadas</span>
          <span className="flex items-center gap-2">
            <select value={prefs.callTone} onChange={(e) => { update({ callTone: e.target.value as typeof prefs.callTone }); window.setTimeout(() => previewTone("call"), 50); }} className="h-9 rounded-xl border border-line bg-ink px-2 text-sm">
              {CALL_TONES.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.label}
                </option>
              ))}
            </select>
            <button type="button" className="text-xs font-semibold text-amber" onClick={() => previewTone("call")}>
              Probar
            </button>
          </span>
        </label>
        <label className="mt-3 flex items-center gap-3 text-sm">
          <span className="w-16 text-bone-dim">Volumen</span>
          <input type="range" min={0} max={100} value={prefs.volume} onChange={(e) => update({ volume: Number(e.target.value) })} onPointerUp={() => previewTone("msg")} className="flex-1 accent-amber" />
          <b className="w-10 text-right tabular-nums">{prefs.volume}%</b>
        </label>
      </Row>
      <Row label="Lista de chats">
        <div className="flex flex-wrap gap-2">
          <button type="button" className={chip(prefs.listDensity === "comfy")} onClick={() => update({ listDensity: "comfy" })}>
            Cómoda
          </button>
          <button type="button" className={chip(prefs.listDensity === "compact")} onClick={() => update({ listDensity: "compact" })}>
            Compacta
          </button>
          <button type="button" className={chip(prefs.listPreview)} onClick={() => update({ listPreview: !prefs.listPreview })}>
            {prefs.listPreview ? "Con vista previa" : "Sin vista previa"}
          </button>
        </div>
      </Row>
      <Row label="Reacciones rápidas">
        <p className="mb-2 text-xs text-mute">Toca uno y elige el emoji que quieres en su lugar.</p>
        <div className="flex gap-1.5">
          {prefs.quick.map((e, i) => (
            <button key={i} type="button" className={cn("inline-flex size-10 items-center justify-center rounded-full border text-xl", slot === i ? "border-amber bg-amber/20" : "border-line")} onClick={() => setSlot(slot === i ? null : i)}>
              {e}
            </button>
          ))}
        </div>
        {slot !== null ? (
          <div className="mt-2 grid grid-cols-8 gap-1">
            {QUICK_POOL.map((e) => (
              <button
                key={e}
                type="button"
                disabled={prefs.quick.includes(e)}
                className="inline-flex aspect-square items-center justify-center rounded-lg text-xl hover:bg-ink disabled:opacity-30"
                onClick={() => {
                  const q = prefs.quick.slice();
                  q[slot] = e;
                  update({ quick: q });
                  setSlot(null);
                }}
              >
                {e}
              </button>
            ))}
          </div>
        ) : null}
        {NAVIDAD_QUICK && prefs.quick.join() !== NAVIDAD_QUICK.join() ? (
          <button
            type="button"
            className="mt-3 inline-flex items-center gap-2 rounded-full border border-line px-3 py-1.5 text-xs font-semibold"
            onClick={() => update({ quick: NAVIDAD_QUICK })}
          >
            🎄 Usar reacciones navideñas
          </button>
        ) : null}
        {prefs.quick.join() !== DEFAULT_QUICK.join() ? (
          <button type="button" className="mt-2 block text-xs text-bone-dim underline" onClick={() => update({ quick: DEFAULT_QUICK })}>
            Volver a las de siempre
          </button>
        ) : null}
      </Row>
      <div className="flex items-center justify-between gap-3 border-t border-line pt-4">
        <p className="flex items-center gap-1.5 text-xs text-mute">
          {synced === true ? <Check className="size-3.5 text-amber" /> : <Smile className="size-3.5" />}
          {synced === true ? "Guardado en tu cuenta" : synced === false ? "Guardado en este dispositivo (la cuenta se activa pronto)" : PapuApi.getToken() ? "Se guarda en tu cuenta" : "Guardado en este dispositivo"}
        </p>
        <button type="button" className="text-xs font-semibold text-clay-bright" onClick={reset}>
          Restablecer todo
        </button>
      </div>
    </Sheet>
  );
}

/** Para el menú del chat: ¿se puede invitar con link? */
export const canInvite = (chat: Chat) => isGroupChatId(chat.id) && chat.myRole === "admin";
