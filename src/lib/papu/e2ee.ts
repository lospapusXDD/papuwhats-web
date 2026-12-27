/**
 * Cifrado de extremo a extremo de PapusWhats (chats de dos y grupos).
 *
 * El núcleo es e2ee/papu-e2ee.mjs, el mismo archivo que usa papusbank, y comparten la clave porque
 * viven en el mismo dominio. Está apagado mientras el servidor no lo encienda: en ese caso se hace una
 * consulta y no se baja nada más. Diseño y límites: papubank/docs/e2ee-diseno.md
 */
import { create } from "zustand";
import { Plus2, call, groupIdOf, isGroupChatId, resolveMediaUrl } from "@/lib/papu/plus2";
import { getBaseUrl } from "@/lib/papu/api";
import { esMedioCifrado, opcionesDeSobre, partirMedio } from "@/lib/papu/e2ee-pure";

export type EstadoCuenta = "apagado" | "sin_activar" | "falta_codigo" | "otra_clave" | "activo";
export type EstadoChat = { modo: "cifrado" | "abierto" | "pausado"; motivo: string; faltan: string[]; cambiaron: string[]; fijo: boolean };
/** Cómo llegó un mensaje. Sin definir = mensaje normal de un chat sin cifrar. */
export type MarcaE2 = "ok" | "clave_nueva" | "plano" | "cerrado" | "falso";
type ChatE2 = { tipo: "dm"; con: string } | { tipo: "grupo"; id: number; miembros: string[]; canal: boolean };
type Fila = { id: number | string; from_nick: string; msg: string; created_at: string };

type Nucleo = {
  info(): { estado: EstadoCuenta; encendido: boolean; medios: boolean; nick: string };
  iniciar(nick: string): Promise<{ estado: EstadoCuenta }>;
  alCambiar(f: () => void): () => void;
  estadoChat(c: ChatE2): Promise<EstadoChat>;
  cifrar(c: ChatE2, texto: string, o?: object): Promise<{ texto: string; cifrado: boolean }>;
  leer(c: ChatE2, f: { id: string; de: string; texto: string; creado: number; suelto?: boolean }): Promise<{ texto: string; estado: string }>;
  cifrarArchivo(b: Blob): Promise<{ blob: Blob; direccion(ruta: string): string }>;
  abrirArchivo(url: string, bytes: Uint8Array): Promise<Blob>;
  pruebaDeReporte(texto: string): Promise<string | null>;
};
type Ventanas = { abrirPanel(): Promise<void>; abrirContacto(nick: string): Promise<void>; abrirReportes(): Promise<void> };

export const useE2ee = create<{
  cuenta: EstadoCuenta;
  chats: Record<string, EstadoChat>;
  /** Un texto que no salió porque el chat está en pausa: vuelve a la caja de escribir. */
  devuelto: { chatId: string; texto: string; aviso: string } | null;
}>(() => ({ cuenta: "apagado", chats: {}, devuelto: null }));

let cifrado: Nucleo | null = null;
let ventanas: Ventanas | null = null;
let apiE2: { reportar(d: object): Promise<unknown> } | null = null;
let para = "";
let revisado = 0;
let enCurso: Promise<boolean> | null = null;
const crudos = new Map<string, string>(); // chatId|id → texto cifrado, por si hay que reportarlo
const medios = new Map<string, Promise<string>>(); // dirección completa → blob:

async function pedir(metodo: string, ruta: string, cuerpo?: unknown) {
  const r = await call<unknown>(metodo, ruta, cuerpo);
  if (r.ok) return r.data;
  throw Object.assign(new Error(r.error), { status: r.status });
}
async function hayBaseLocal() {
  try {
    if (!indexedDB.databases) return false;
    return (await indexedDB.databases()).some((d) => d.name === "papu-e2ee");
  } catch {
    return false;
  }
}
async function cargar() {
  if (cifrado) return;
  const base = new URL("e2ee/", document.baseURI).href;
  const [n, ui, openpgp] = await Promise.all([
    import(/* @vite-ignore */ base + "papu-e2ee.mjs?v=1"),
    import(/* @vite-ignore */ base + "papu-e2ee-ui.mjs?v=1"),
    import(/* @vite-ignore */ base + "openpgp.min.mjs?v=6.3.3"),
  ]);
  const api = n.apiServidor(pedir);
  const c = n.crearCifrado({ openpgp, almacen: n.almacenIndexedDB(), api }) as Nucleo;
  const color = (v: string, d: string) => getComputedStyle(document.documentElement).getPropertyValue(v).trim() || d;
  ventanas = ui.crearVentanas({
    cifrado: c, openpgp, api,
    colores: { f: color("--color-panel", "#16140f"), t: color("--color-bone", "#f3efe6"), b: color("--color-line", "#3a342c"), a: color("--color-amber", "#e2a15a"), s: color("--color-ink", "#0c0b09"), r: color("--color-clay-bright", "#e7a89c"), v: "#8fd0a5" },
  });
  apiE2 = api;
  c.alCambiar(() => useE2ee.setState({ cuenta: c.info().estado, chats: {} }));
  cifrado = c;
}

/** Deja listo el cifrado para esta cuenta. false = apagado: todo sigue como siempre. */
export function e2Listo(nick: string | null): Promise<boolean> {
  if (!nick || typeof window === "undefined") return Promise.resolve(false);
  if (para === nick && Date.now() - revisado < 300_000) return Promise.resolve(!!cifrado);
  if (enCurso) return enCurso;
  enCurso = (async () => {
    try {
      if (!cifrado) {
        const r = await call<{ encendido?: boolean; clave?: unknown }>("GET", "/api/v4/e2ee/estado");
        const apagado = !(r.ok && (r.data.encendido || r.data.clave));
        if (apagado && !(await hayBaseLocal())) {
          if (r.ok || r.status === 404 || r.status === 503) {
            para = nick;
            revisado = Date.now();
          }
          return false;
        }
        await cargar();
      }
      await cifrado!.iniciar(nick);
      para = nick;
      revisado = Date.now();
      useE2ee.setState({ cuenta: cifrado!.info().estado });
      return true;
    } catch (e) {
      console.warn("[cifrado]", (e as Error)?.message);
      return !!cifrado;
    } finally {
      enCurso = null;
    }
  })();
  return enCurso;
}

/** Al salir: se olvidan los textos abiertos. La clave se queda en el equipo (se quita en Ajustes). */
export function e2Salir() {
  para = "";
  revisado = 0;
  crudos.clear();
  for (const p of medios.values()) void p.then((u) => URL.revokeObjectURL(u)).catch(() => {});
  medios.clear();
  useE2ee.setState({ cuenta: "apagado", chats: {}, devuelto: null });
  if (cifrado) void cifrado.iniciar("");
}

// ─────────────── quién está en el chat ───────────────

const miembros = new Map<number, { en: number; dato: Promise<{ nicks: string[]; canal: boolean } | null> }>();
async function chatE2(chatId: string): Promise<ChatE2> {
  if (!isGroupChatId(chatId)) return { tipo: "dm", con: chatId };
  const id = groupIdOf(chatId) ?? 0;
  let m = miembros.get(id);
  if (!m || Date.now() - m.en > 30_000) {
    const antes = m;
    m = { en: Date.now(), dato: Plus2.group(id).then((r) => (r.ok ? { nicks: r.data.members.map((x) => String(x.nick)), canal: r.data.group.kind === "channel" } : antes ? antes.dato : null)) };
    miembros.set(id, m);
  }
  const d = await m.dato;
  if (!d) miembros.delete(id);
  return { tipo: "grupo", id, miembros: d?.nicks ?? [], canal: !!d?.canal };
}

export async function e2EstadoChat(chatId: string): Promise<EstadoChat | null> {
  if (!cifrado) return null;
  const e = await cifrado.estadoChat(await chatE2(chatId));
  useE2ee.setState((s) => ({ chats: { ...s.chats, [chatId]: e } }));
  return e;
}

// ─────────────── mandar ───────────────

export class ErrorEnvio extends Error {}

/**
 * Cifra si el chat ya puede ir cifrado; si no, devuelve lo mismo.
 * Lanza ErrorEnvio si el chat ya iba cifrado y algo no cuadra: nunca se manda en texto normal.
 */
export async function e2Preparar(chatId: string, payload: string, nick: string | null): Promise<string> {
  if (!(await e2Listo(nick))) {
    if (await hayBaseLocal()) throw new ErrorEnvio("No pude cargar el cifrado. Revisa tu conexión y prueba otra vez.");
    return payload;
  }
  const chat = await chatE2(chatId);
  try {
    return (await cifrado!.cifrar(chat, payload, opcionesDeSobre(payload))).texto;
  } catch (e) {
    void e2EstadoChat(chatId).then((st) => {
      if (st?.motivo === "cambio" && st.cambiaron[0]) void ventanas?.abrirContacto(st.cambiaron[0]).then(() => e2EstadoChat(chatId));
      else if (st?.motivo === "yo") void ventanas?.abrirPanel();
    });
    throw new ErrorEnvio((e as Error).message || "No pude cifrar el mensaje.");
  }
}

// ─────────────── leer ───────────────

/** Avisos que escribe el servidor (alguien entró al grupo…). Todo lo demás sin cifrar lleva su marca. */
const automatico = (t: string) => /^\{"kind":"system"/.test(t);

/** Abre las filas de un chat. Quita las que el servidor haya repetido. `suelto`: no cuenta para repetidos. */
export async function e2Abrir<T extends Fila>(chatId: string, filas: T[], nick: string | null, suelto = false): Promise<(T & { e2?: MarcaE2 })[]> {
  const activo = await e2Listo(nick);
  if (!activo || !cifrado) return filas;
  const chat = await chatE2(chatId);
  const out: (T & { e2?: MarcaE2 })[] = [];
  for (const f of filas) {
    const texto = f.msg || "";
    const r = await cifrado.leer(chat, { id: String(f.id), de: f.from_nick, texto, creado: new Date(f.created_at).getTime(), suelto });
    if (r.estado === "repetido") continue;
    if (r.estado === "normal" || (r.estado === "plano" && automatico(texto))) {
      out.push(f);
      continue;
    }
    if (r.texto !== texto) {
      const k = chatId + "|" + f.id;
      crudos.set(k, texto);
      if (crudos.size > 4000) crudos.delete(crudos.keys().next().value as string);
    }
    out.push({ ...f, msg: r.texto, e2: r.estado as MarcaE2 });
  }
  return out;
}

/** Vista previa del último mensaje que me mandaron (no hay id ni autor: se prueba con el contacto). */
export async function e2Previa(contacto: string, texto: string | undefined, creado: string, nick: string | null): Promise<string | undefined> {
  if (!texto || !texto.includes('"e2ee"')) return texto;
  const [r] = await e2Abrir(contacto, [{ id: 0, from_nick: contacto, msg: texto, created_at: creado }], nick, true);
  return r && (r.e2 === "ok" || r.e2 === "clave_nueva") ? r.msg : "🔒 Mensaje cifrado";
}

// ─────────────── archivos ───────────────

/** null = este chat no va cifrado, súbelo como siempre. */
export async function e2Subir(chatId: string, blob: Blob, nick: string | null): Promise<{ url: string } | { error: string } | null> {
  if (!(await e2Listo(nick))) return null;
  const e = await e2EstadoChat(chatId);
  if (!e || e.modo === "abierto") return null;
  if (e.modo === "pausado") return { error: "Este chat está en pausa. Toca el aviso de arriba para revisarlo." };
  if (!cifrado!.info().medios) return { error: "Los archivos cifrados todavía no están listos en el servidor. Por ahora aquí solo se puede mandar texto." };
  const a = await cifrado!.cifrarArchivo(blob);
  const r = await Plus2.upload(a.blob, "cifrado.bin");
  return r.ok ? { url: a.direccion(r.data.url) } : { error: r.error };
}

/** Baja y abre un archivo cifrado. Devuelve una dirección blob: que solo existe en este equipo. */
export function e2Medio(url: string, desde?: string): Promise<string> {
  let p = medios.get(url);
  if (!p) {
    p = (async () => {
      if (!cifrado) throw new Error("Sin clave");
      const { ruta } = partirMedio(resolveMediaUrl(url) ?? url);
      const base = getBaseUrl();
      const real = desde ? resolveMediaUrl(desde) ?? desde : ruta;
      const res = await fetch(real.startsWith("/") ? base + real : real);
      if (!res.ok) throw new Error("No pude bajar el archivo");
      return URL.createObjectURL(await cifrado.abrirArchivo(url, new Uint8Array(await res.arrayBuffer())));
    })();
    medios.set(url, p);
    p.catch(() => medios.delete(url));
  }
  return p;
}
export { esMedioCifrado };

// ─────────────── reportes y ventanas ───────────────

/** Manda al administrador la llave de ese único mensaje. false = no era un mensaje cifrado. */
export async function e2Reportar(chatId: string, mensajeId: string, motivo: string): Promise<boolean> {
  const texto = crudos.get(chatId + "|" + mensajeId);
  if (!texto || !cifrado || !apiE2) return false;
  const prueba = await cifrado.pruebaDeReporte(texto).catch(() => null);
  if (!prueba) return false;
  await apiE2.reportar({ mensaje: Number(mensajeId), motivo, prueba, ...(isGroupChatId(chatId) ? { grupo: groupIdOf(chatId) } : {}) });
  return true;
}
export const e2AbrirPanel = async () => void (await ventanas?.abrirPanel());
export const e2AbrirContacto = async (nick: string) => void (await ventanas?.abrirContacto(nick));
