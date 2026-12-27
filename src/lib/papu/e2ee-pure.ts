/**
 * Cifrado de extremo a extremo · partes puras (sin imports de la app, para probarlas con node).
 */

/** Lo que va después del # en la dirección de un archivo cifrado. Nunca viaja al servidor. */
const LLAVE_RE = /#e2=[A-Za-z0-9_-]{43}&h=[A-Za-z0-9_-]{43}&m=[a-z]+\/[a-z0-9.+-]+$/i;

export const esMedioCifrado = (url: string | undefined | null): url is string => !!url && LLAVE_RE.test(url);

/** Separa la dirección de su llave. Si lo que sigue al # no es una llave, no se toca. */
export function partirMedio(url: string): { ruta: string; llave: string } {
  const m = LLAVE_RE.exec(url);
  return m ? { ruta: url.slice(0, m.index), llave: m[0] } : { ruta: url, llave: "" };
}

const CONTROL = new Set(["reaction", "vote", "edit"]);

/**
 * Lo único que el servidor necesita ver por fuera del sobre: si es una reacción, voto o edición
 * (para el modo lento), a quién avisar por mención y qué archivo es de ver una vez.
 */
export function opcionesDeSobre(payload: string): { control?: boolean; menciones?: string[]; una_vez?: { kind: string; ruta: string } } {
  let cuerpo = payload;
  const out: ReturnType<typeof opcionesDeSobre> = {};
  if (payload.startsWith("{")) {
    try {
      const j = JSON.parse(payload) as Record<string, unknown>;
      if (typeof j.kind === "string") {
        if (CONTROL.has(j.kind)) return { control: true };
        cuerpo = typeof j.body === "string" ? j.body : "";
        if (j.once === true && typeof j.mediaUrl === "string") {
          const { ruta } = partirMedio(j.mediaUrl);
          const i = ruta.indexOf("/papuwhats/media/");
          if (i >= 0) out.una_vez = { kind: j.kind === "video" ? "video" : "image", ruta: ruta.slice(i) };
        }
      }
    } catch {
      /* texto que empieza por llave */
    }
  }
  const m = new Set<string>();
  for (const x of cuerpo.matchAll(/(^|[^\w])@([A-Za-z0-9_.-]{2,30})/g)) m.add(x[2]);
  if (m.size) out.menciones = [...m].slice(0, 20);
  return out;
}

/** El último mensaje de un grupo viene cifrado: para «solo menciones» basta con a quién menciona. */
export function mencionesVisibles(texto: string | null | undefined): string | null | undefined {
  if (!texto || !texto.includes('"e2ee"')) return texto;
  try {
    const j = JSON.parse(texto) as { e2ee?: unknown; mentions?: unknown };
    if (!j.e2ee) return texto;
    const lista = Array.isArray(j.mentions) ? j.mentions.filter((x): x is string => typeof x === "string") : [];
    return lista.map((n) => "@" + n).join(" ");
  } catch {
    return texto;
  }
}

/** Junta una lectura corta (los últimos mensajes) con lo que ya se tenía. */
export function juntarMensajes<T extends { id: string }>(antes: T[], ultimos: T[]): T[] {
  const primero = Math.min(...ultimos.map((m) => Number(m.id)).filter(Number.isFinite));
  if (!Number.isFinite(primero)) return ultimos;
  return antes.filter((m) => /^\d+$/.test(m.id) && Number(m.id) < primero).concat(ultimos);
}
