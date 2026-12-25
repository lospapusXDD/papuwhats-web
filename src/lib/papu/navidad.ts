/**
 * Navidad Papu · lógica compartida (24 dic – 6 ene).
 *
 * Guarda el progreso en la clave compartida con PapusBank (mismo origen
 * lospapusxdd.github.io):
 *   papu_navidad_2026 = {"esferas":["pb1","pw3"], "nieve":true}
 * Siempre se lee lo que haya, se mezcla y se vuelve a guardar sin borrar
 * las esferas de PapusBank (pb1..pb6) ni otros campos.
 */

export const NAVIDAD_KEY = "papu_navidad_2026";
export const PW_SPHERES = ["pw1", "pw2", "pw3", "pw4", "pw5", "pw6"] as const;
export type PwSphere = (typeof PW_SPHERES)[number];
export const TOTAL_SPHERES = 12;
export const TREE_URL = "https://lospapusxdd.github.io/papubank/#navidad";

export type NavidadState = { esferas: string[]; nieve: boolean; [k: string]: unknown };

/** Lee el JSON guardado sin romperse si está dañado o tiene otra forma. */
export function parseNavidad(raw: string | null | undefined): NavidadState {
  let obj: Record<string, unknown> = {};
  try {
    const v = raw ? JSON.parse(raw) : null;
    if (v && typeof v === "object" && !Array.isArray(v)) obj = v as Record<string, unknown>;
  } catch {
    obj = {};
  }
  const list = Array.isArray(obj.esferas) ? obj.esferas : [];
  const esferas = [...new Set(list.filter((x): x is string => typeof x === "string" && x.length > 0 && x.length <= 16))];
  return { ...obj, esferas, nieve: obj.nieve !== false };
}

export function readNavidad(storage: Pick<Storage, "getItem"> | null = safeStorage()): NavidadState {
  try {
    return parseNavidad(storage?.getItem(NAVIDAD_KEY));
  } catch {
    return parseNavidad(null);
  }
}

function safeStorage(): Storage | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

/** Vuelve a leer justo antes de escribir, mezcla el cambio y guarda. */
function writeMerged(patch: (s: NavidadState) => NavidadState): NavidadState {
  const storage = safeStorage();
  const current = readNavidad(storage);
  const next = patch(current);
  try {
    storage?.setItem(NAVIDAD_KEY, JSON.stringify(next));
  } catch {
    /* sin almacenamiento */
  }
  return next;
}

export function collectSphere(id: string): NavidadState {
  return writeMerged((s) => ({ ...s, esferas: s.esferas.includes(id) ? s.esferas : [...s.esferas, id] }));
}

export function setSnow(on: boolean): NavidadState {
  return writeMerged((s) => ({ ...s, nieve: on }));
}

/** Cuántas esferas distintas hay, de las 12 del árbol (pb1..pb6 y pw1..pw6). */
export function countSpheres(esferas: string[]): number {
  const valid = new Set<string>();
  for (const e of esferas) if (/^(pb|pw)[1-6]$/.test(e)) valid.add(e);
  return Math.min(valid.size, TOTAL_SPHERES);
}

/** Fecha (mes y día) en hora de Bogotá. */
export function bogotaMonthDay(now = new Date()): { m: number; d: number } {
  try {
    const parts = new Intl.DateTimeFormat("en-US", { timeZone: "America/Bogota", month: "numeric", day: "numeric" }).formatToParts(now);
    const m = Number(parts.find((p) => p.type === "month")?.value);
    const d = Number(parts.find((p) => p.type === "day")?.value);
    if (m && d) return { m, d };
  } catch {
    /* sin zona horaria: se usa la fecha local */
  }
  return { m: now.getMonth() + 1, d: now.getDate() };
}

export function inSeason(now = new Date()): boolean {
  const { m, d } = bogotaMonthDay(now);
  return (m === 12 && d >= 24) || (m === 1 && d <= 6);
}

/** ?navidad=1 lo enciende para probar, ?navidad=0 lo apaga. */
export function isNavidadActive(search = typeof location === "undefined" ? "" : location.search, now = new Date()): boolean {
  const flag = new URLSearchParams(search).get("navidad");
  if (flag === "1") return true;
  if (flag === "0") return false;
  return inSeason(now);
}
