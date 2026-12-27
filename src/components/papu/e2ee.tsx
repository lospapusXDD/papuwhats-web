/** Piezas visibles del cifrado de extremo a extremo. Si está apagado en el servidor, no dibujan nada. */
import { useEffect, useState, type ImgHTMLAttributes, type VideoHTMLAttributes } from "react";
import { Loader2, Lock, LockOpen, TriangleAlert } from "lucide-react";
import { cn } from "@/lib/cn";
import { usePapu } from "@/lib/papu/store";
import { e2AbrirContacto, e2AbrirPanel, e2EstadoChat, e2Listo, e2Medio, esMedioCifrado, useE2ee, type EstadoChat } from "@/lib/papu/e2ee";
import { isGroupChatId } from "@/lib/papu/plus2";
import type { Chat, Message } from "@/lib/papu/types";

function textoLinea(e: EstadoChat, chat: Chat, me: string | null) {
  if (e.modo === "pausado") return e.motivo === "yo" ? "En pausa: escribe tu código para seguir aquí" : e.cambiaron.length ? `En pausa: la clave de ${e.cambiaron[0]} cambió. Toca para revisar` : "En pausa: toca para revisar";
  if (e.modo === "cifrado") {
    if (e.faltan.length) return `Cifrado. ${e.faltan.join(", ")} no podrá leer hasta que lo active`;
    return isGroupChatId(chat.id) ? "Cifrado: lo nuevo solo lo leen las personas del grupo" : chat.id === me ? "Cifrado: lo nuevo solo lo lees tú" : "Cifrado: lo nuevo solo lo leen ustedes dos";
  }
  if (e.motivo === "yo") return "Sin cifrar: toca para activarlo";
  if (e.motivo === "canal") return "Los canales no van cifrados";
  return e.faltan.length ? `Sin cifrar: falta que lo active ${e.faltan.slice(0, 3).join(", ")}${e.faltan.length > 3 ? " y otros" : ""}` : "Sin cifrar";
}

/** Línea con el candado, arriba de los mensajes. */
export function LineaCifrado({ chat }: { chat: Chat }) {
  const me = usePapu((s) => s.sessionUserId);
  const cuenta = useE2ee((s) => s.cuenta);
  const e = useE2ee((s) => s.chats[chat.id]);
  useEffect(() => {
    let vivo = true;
    const mirar = () => void e2Listo(me).then((ok) => (ok && vivo ? e2EstadoChat(chat.id) : null));
    mirar();
    const t = window.setInterval(mirar, 30000);
    return () => {
      vivo = false;
      window.clearInterval(t);
    };
  }, [chat.id, me, cuenta]);
  if (!e || (e.motivo === "apagado" && !e.fijo)) return null;
  const Icono = e.modo === "cifrado" ? Lock : e.modo === "pausado" ? TriangleAlert : LockOpen;
  const tocar = () => {
    if (e.motivo === "yo") return void e2AbrirPanel();
    const quien = e.cambiaron[0] ?? (isGroupChatId(chat.id) ? null : chat.id);
    if (quien && quien !== me) void e2AbrirContacto(quien).then(() => e2EstadoChat(chat.id));
    else void e2AbrirPanel();
  };
  return (
    <button
      type="button"
      onClick={tocar}
      className={cn(
        "flex w-full items-center justify-center gap-2 border-b border-line px-4 py-2 text-center text-xs",
        e.modo === "cifrado" ? "bg-panel text-bone-dim" : e.modo === "pausado" ? "bg-amber/20 font-semibold text-amber" : "bg-panel text-mute",
      )}
    >
      <Icono className={cn("size-3.5 shrink-0", e.modo === "cifrado" && "text-amber")} aria-hidden="true" />
      {textoLinea(e, chat, me)}
    </button>
  );
}

/** Invitación en la lista de chats: activar, o escribir el código en un equipo nuevo. */
export function InvitaCifrado() {
  const cuenta = useE2ee((s) => s.cuenta);
  const me = usePapu((s) => s.sessionUserId);
  const [oculto, setOculto] = useState(() => {
    try {
      return Number(localStorage.getItem("pw_e2_luego") || 0) > Date.now();
    } catch {
      return false;
    }
  });
  useEffect(() => void e2Listo(me), [me]);
  const falta = cuenta === "falta_codigo" || cuenta === "otra_clave";
  if (!falta && (cuenta !== "sin_activar" || oculto)) return null;
  return (
    <div className="flex items-center gap-3 border-b border-line bg-panel-2 px-4 py-3">
      <Lock className="size-5 shrink-0 text-amber" aria-hidden="true" />
      <p className="min-w-0 flex-1 text-sm">{falta ? "Escribe tu código para leer tus chats cifrados en este equipo." : "Cifra tus chats para que solo los lean tú y con quien hablas."}</p>
      {!falta ? (
        <button
          type="button"
          className="shrink-0 px-2 py-2 text-xs text-mute"
          onClick={() => {
            try {
              localStorage.setItem("pw_e2_luego", String(Date.now() + 3 * 864e5));
            } catch {
              /* da igual */
            }
            setOculto(true);
          }}
        >
          Luego
        </button>
      ) : null}
      <button type="button" className="h-10 shrink-0 rounded-full bg-amber px-4 text-sm font-semibold text-ink active:scale-[0.96]" onClick={() => void e2AbrirPanel()}>
        {falta ? "Escribir" : "Activar"}
      </button>
    </div>
  );
}

export function AjusteCifrado() {
  const cuenta = useE2ee((s) => s.cuenta);
  if (cuenta === "apagado") return null;
  const sub = { sin_activar: "Sin activar", falta_codigo: "Falta tu código en este equipo", otra_clave: "Cambiaste tu clave en otro equipo", activo: "Activo. Tu huella y tu código" }[cuenta];
  return (
    <button type="button" className="flex w-full items-center gap-3 rounded-3xl border border-line bg-ink p-4 text-left" onClick={() => void e2AbrirPanel()}>
      <Lock className="size-5 text-amber" aria-hidden="true" />
      <span>
        <span className="block font-semibold">Cifrado de tus chats</span>
        <span className="block text-sm text-mute">{sub}</span>
      </span>
    </button>
  );
}

const MARCAS: Record<string, string> = { plano: "Llegó sin cifrar", clave_nueva: "Clave nueva sin comprobar", falso: "No se pudo comprobar" };
export function MarcaCifrado({ message }: { message: Message }) {
  const t = message.e2 ? MARCAS[message.e2] : "";
  return t ? <span className="mt-1 flex items-center gap-1 text-xs text-amber"><TriangleAlert className="size-3" aria-hidden="true" />{t}</span> : null;
}

// ─────────────── archivos cifrados ───────────────

/** Dirección que se puede pintar. Lo que no está cifrado pasa igual, sin esperar. */
export function useMedio(url: string | undefined, bajar = true) {
  const cifrada = esMedioCifrado(url);
  const [r, setR] = useState<{ de?: string; src?: string; error?: boolean }>({});
  useEffect(() => {
    if (!cifrada || !bajar || !url) return;
    let vivo = true;
    e2Medio(url).then((src) => vivo && setR({ de: url, src }), () => vivo && setR({ de: url, error: true }));
    return () => {
      vivo = false;
    };
  }, [url, cifrada, bajar]);
  if (!cifrada) return { src: url, cargando: false, error: false };
  const mio = r.de === url ? r : {};
  return { src: mio.src, cargando: bajar && !mio.src && !mio.error, error: !!mio.error };
}

/**
 * El mismo mensaje, con sus archivos ya abiertos. Fotos y audios se abren solos;
 * videos y documentos esperan a que los toques, para no gastar datos.
 */
export function useMensajeAbierto(m: Message, ahorro: boolean) {
  const [tocado, setTocado] = useState(false);
  const solo = !m.once && (m.kind === "voice" || (m.kind === "image" && !ahorro));
  const cifrado = esMedioCifrado(m.mediaUrl) && !m.once;
  const uno = useMedio(cifrado ? m.mediaUrl : undefined, solo || tocado);
  const album = m.p4?.t === "album" && m.p4.urls.some(esMedioCifrado) ? m.p4.urls : null;
  const [fotos, setFotos] = useState<string[] | null>(null);
  const clave = album?.join("|");
  useEffect(() => {
    if (!album || !(solo || tocado)) return;
    let vivo = true;
    void Promise.all(album.map((u) => (esMedioCifrado(u) ? e2Medio(u).catch(() => "") : u))).then((l) => vivo && setFotos(l.filter(Boolean)));
    return () => {
      vivo = false;
    };
  }, [clave, solo, tocado]);
  if (!cifrado && !album) return { message: m, espera: null as null | "cargando" | "tocar" | "error", abrir: () => {} };
  const message: Message = {
    ...m,
    mediaUrl: cifrado ? uno.src : m.mediaUrl,
    ...(album ? { p4: fotos && fotos.length >= 2 ? { t: "album" as const, urls: fotos } : undefined } : {}),
  };
  const listo = album ? !!fotos : !!uno.src;
  const espera = listo ? null : uno.error ? ("error" as const) : solo || tocado ? ("cargando" as const) : ("tocar" as const);
  return { message, espera, abrir: () => setTocado(true) };
}

export function EsperaMedio({ kind, espera, abrir }: { kind: Message["kind"]; espera: "cargando" | "tocar" | "error"; abrir: () => void }) {
  const que = kind === "video" ? "video" : kind === "file" ? "archivo" : kind === "voice" ? "audio" : "foto";
  return (
    <button
      type="button"
      disabled={espera !== "tocar"}
      onClick={(e) => {
        e.stopPropagation();
        abrir();
      }}
      className="mb-1 flex min-h-16 w-56 items-center justify-center gap-2 rounded-lg bg-ink/50 px-3 text-sm text-bone-dim"
    >
      {espera === "cargando" ? <Loader2 className="size-4 animate-spin text-amber" aria-hidden="true" /> : <Lock className="size-4 text-amber" aria-hidden="true" />}
      {espera === "cargando" ? `Abriendo ${que}…` : espera === "error" ? `No pude abrir est${que === "foto" ? "a" : "e"} ${que}` : `Toca para abrir el ${que}`}
    </button>
  );
}

export function ImgMedio({ src, onAbierta, ...p }: Omit<ImgHTMLAttributes<HTMLImageElement>, "src"> & { src?: string; onAbierta?: (src: string) => void }) {
  const r = useMedio(src);
  if (!r.src) return <span className={cn("inline-flex items-center justify-center bg-ink/50 text-mute", p.className)}><Lock className="size-4" aria-hidden="true" /></span>;
  return <img {...p} src={r.src} onClick={onAbierta ? () => onAbierta(r.src!) : p.onClick} />;
}
export function VideoMedio({ src, ...p }: Omit<VideoHTMLAttributes<HTMLVideoElement>, "src"> & { src?: string }) {
  return esMedioCifrado(src) ? <span className={cn("inline-flex items-center justify-center bg-ink/50 text-mute", p.className)}><Lock className="size-4" aria-hidden="true" /></span> : <video {...p} src={src} />;
}
export function BajarMedio({ url, nombre }: { url: string; nombre: string }) {
  if (!esMedioCifrado(url)) return <a href={url} download className="text-xs text-amber">Bajar</a>;
  return (
    <button
      type="button"
      className="text-xs text-amber"
      onClick={() =>
        void e2Medio(url).then((u) => {
          const a = document.createElement("a");
          a.href = u;
          a.download = nombre;
          a.click();
        }).catch(() => {})
      }
    >
      Bajar
    </button>
  );
}
