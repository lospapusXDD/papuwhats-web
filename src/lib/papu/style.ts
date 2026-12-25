/**
 * PapuWhats · personalización (reto 3).
 *
 * Temas de color, modo claro/oscuro/negro/automático, burbujas, tamaño de letra,
 * fuente, tonos, lista de chats y reacciones rápidas. Se aplica con variables CSS
 * en <html> y se guarda en este dispositivo y en la cuenta (/papuwhats/me/prefs).
 */
import { create } from "zustand";
import { setToneConfig, type CallToneId, type MsgToneId, CALL_TONES, MSG_TONES } from "@/lib/papu/audio";
import { Plus3 } from "@/lib/papu/plus3";
import { PapuApi } from "@/lib/papu/api";

export const PALETTES = [
  { id: "ambar", label: "Ámbar", accent: "#e2a15a", bubble: "#1b5c3d" },
  { id: "neon", label: "Neón", accent: "#39d0ff", bubble: "#12406b" },
  { id: "sakura", label: "Sakura", accent: "#ff8fc8", bubble: "#6b1f4a" },
  { id: "oceano", label: "Océano", accent: "#4fd1c5", bubble: "#134e4a" },
  { id: "bosque", label: "Bosque", accent: "#8bd450", bubble: "#2d4a1b" },
  { id: "lava", label: "Lava", accent: "#ff6b4a", bubble: "#6b2414" },
  { id: "uva", label: "Uva", accent: "#b18cff", bubble: "#3f2a78" },
  { id: "oro", label: "Oro", accent: "#ffd166", bubble: "#5a4512" },
  { id: "navidad", label: "Navidad", accent: "#f2c14e", bubble: "#8f1d24" },
] as const;

export const MODES = [
  { id: "dark", label: "Oscuro" },
  { id: "light", label: "Claro" },
  { id: "amoled", label: "Negro puro" },
  { id: "auto", label: "Oscuro de noche" },
  { id: "system", label: "Como el celular" },
] as const;

export const BUBBLES = [
  { id: "round", label: "Redondas" },
  { id: "classic", label: "Clásicas" },
  { id: "square", label: "Cuadradas" },
] as const;

export const FONT_SCALES = [
  { id: "s", label: "Chica", scale: 0.9 },
  { id: "m", label: "Normal", scale: 1 },
  { id: "l", label: "Grande", scale: 1.1 },
  { id: "xl", label: "Enorme", scale: 1.22 },
] as const;

export const FONTS = [
  { id: "modern", label: "Moderna", css: '"Outfit", ui-sans-serif, system-ui, sans-serif' },
  { id: "classic", label: "Clásica", css: 'Georgia, "Times New Roman", ui-serif, serif' },
  { id: "rounded", label: "Redondeada", css: 'ui-rounded, "SF Pro Rounded", "Nunito", "Varela Round", "Arial Rounded MT Bold", system-ui, sans-serif' },
  { id: "hacker", label: "Hacker", css: 'ui-monospace, "SFMono-Regular", "JetBrains Mono", Menlo, Consolas, monospace' },
] as const;

export const DEFAULT_QUICK = ["👍", "❤️", "😂", "😮", "😢", "🙏"];

export type StylePrefs = {
  palette: (typeof PALETTES)[number]["id"];
  /** Color de acento propio (#rrggbb) o "" para el de la paleta. */
  accent: string;
  mode: (typeof MODES)[number]["id"];
  bubble: (typeof BUBBLES)[number]["id"];
  /** Color propio de mis burbujas o "" para el de la paleta. */
  bubbleColor: string;
  fontScale: (typeof FONT_SCALES)[number]["id"];
  font: (typeof FONTS)[number]["id"];
  msgTone: MsgToneId;
  callTone: CallToneId;
  /** 0-100 */
  volume: number;
  listDensity: "comfy" | "compact";
  listPreview: boolean;
  quick: string[];
  /** Reto 5 · oscuro de noche: desde qué hora (0-23) y hasta qué hora. */
  nightFrom: number;
  nightTo: number;
  /** De noche usar negro puro en vez del oscuro normal. */
  nightAmoled: boolean;
};

export const DEFAULT_STYLE: StylePrefs = {
  palette: "ambar",
  accent: "",
  mode: "dark",
  bubble: "round",
  bubbleColor: "",
  fontScale: "m",
  font: "modern",
  msgTone: "clasico",
  callTone: "clasico",
  volume: 80,
  listDensity: "comfy",
  listPreview: true,
  quick: DEFAULT_QUICK,
  nightFrom: 19,
  nightTo: 7,
  nightAmoled: false,
};

const HEX = /^#[0-9a-fA-F]{6}$/;
const hour = (v: unknown, d: number) => (typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= 23 ? v : d);
const pick = <T extends { id: string }>(list: readonly T[], v: unknown, d: T["id"]): T["id"] =>
  typeof v === "string" && list.some((x) => x.id === v) ? (v as T["id"]) : d;

/** Valida lo que llega del servidor o del almacenamiento. Nada se usa sin revisar. */
export function sanitizeStyle(raw: unknown): StylePrefs {
  const r = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const quick = Array.isArray(r.quick)
    ? [...new Set(r.quick.filter((e): e is string => typeof e === "string" && e.length > 0 && [...e].length <= 8))].slice(0, 6)
    : [];
  return {
    palette: pick(PALETTES, r.palette, DEFAULT_STYLE.palette),
    accent: typeof r.accent === "string" && HEX.test(r.accent) ? r.accent.toLowerCase() : "",
    mode: pick(MODES, r.mode, DEFAULT_STYLE.mode),
    bubble: pick(BUBBLES, r.bubble, DEFAULT_STYLE.bubble),
    bubbleColor: typeof r.bubbleColor === "string" && HEX.test(r.bubbleColor) ? r.bubbleColor.toLowerCase() : "",
    fontScale: pick(FONT_SCALES, r.fontScale, DEFAULT_STYLE.fontScale),
    font: pick(FONTS, r.font, DEFAULT_STYLE.font),
    msgTone: pick(MSG_TONES, r.msgTone, DEFAULT_STYLE.msgTone),
    callTone: pick(CALL_TONES, r.callTone, DEFAULT_STYLE.callTone),
    volume: typeof r.volume === "number" && Number.isFinite(r.volume) ? Math.max(0, Math.min(100, Math.round(r.volume))) : DEFAULT_STYLE.volume,
    listDensity: r.listDensity === "compact" ? "compact" : "comfy",
    listPreview: r.listPreview !== false,
    quick: quick.length === 6 ? quick : DEFAULT_QUICK,
    nightFrom: hour(r.nightFrom, DEFAULT_STYLE.nightFrom),
    nightTo: hour(r.nightTo, DEFAULT_STYLE.nightTo),
    nightAmoled: r.nightAmoled === true,
  };
}

// ─────────────── colores ───────────────

function hexToRgb(h: string): [number, number, number] {
  const n = parseInt(h.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function rgbToHex(r: number, g: number, b: number) {
  return "#" + [r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("");
}
/** Mezcla a con b (t = cuánto de b). */
export function mix(a: string, b: string, t: number) {
  const [r1, g1, b1] = hexToRgb(a);
  const [r2, g2, b2] = hexToRgb(b);
  return rgbToHex(r1 + (r2 - r1) * t, g1 + (g2 - g1) * t, b1 + (b2 - b1) * t);
}
function luminance(h: string) {
  const [r, g, b] = hexToRgb(h).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
export function contrast(a: string, b: string) {
  const l1 = luminance(a);
  const l2 = luminance(b);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

/** ¿Estamos en el horario de noche? (de nightFrom a nightTo, puede cruzar la medianoche) */
export function isNightHour(h: number, from: number, to: number) {
  if (from === to) return true;
  return from < to ? h >= from && h < to : h >= from || h < to;
}

/** ¿El celular o PC pide modo oscuro? */
function systemDark() {
  return typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia("(prefers-color-scheme: dark)").matches;
}

/** ¿Toca modo claro ahora? (oscuro de noche: claro fuera del horario elegido) */
export function isLightNow(p: Pick<StylePrefs, "mode"> & Partial<Pick<StylePrefs, "nightFrom" | "nightTo">>, now = new Date()) {
  if (p.mode === "light") return true;
  if (p.mode === "auto") return !isNightHour(now.getHours(), p.nightFrom ?? 19, p.nightTo ?? 7);
  if (p.mode === "system") return !systemDark();
  return false;
}

/** ¿Va negro puro ahora? */
export function isAmoledNow(p: StylePrefs, now = new Date()) {
  if (p.mode === "amoled") return true;
  return p.nightAmoled && (p.mode === "auto" || p.mode === "system") && !isLightNow(p, now);
}

/** Variables CSS que corresponden a unas preferencias. */
export function styleVars(p: StylePrefs, now = new Date()): Record<string, string> {
  const pal = PALETTES.find((x) => x.id === p.palette) ?? PALETTES[0];
  const light = isLightNow(p, now);
  let accent: string = p.accent || pal.accent;
  let bubble: string = p.bubbleColor || (p.accent ? mix(p.accent, "#000000", 0.62) : pal.bubble);
  const vars: Record<string, string> = {};
  if (light) {
    Object.assign(vars, {
      "--color-ink": "#f4f1ea",
      "--color-panel": "#ffffff",
      "--color-panel-2": "#ebe6db",
      "--color-line": "#d6cebf",
      "--color-bone": "#1c1a16",
      "--color-bone-dim": "#48423a",
      "--color-mute": "#776f63",
      "--color-clay": "#e9a597",
      "--color-clay-bright": "#b3261e",
    });
    // En claro el acento necesita más contraste sobre blanco y las burbujas van claras.
    while (contrast(accent, "#ffffff") < 3 && luminance(accent) > 0.02) accent = mix(accent, "#000000", 0.12);
    bubble = p.bubbleColor && luminance(p.bubbleColor) > 0.35 ? p.bubbleColor : mix(accent, "#ffffff", 0.78);
  } else if (isAmoledNow(p, now)) {
    Object.assign(vars, {
      "--color-ink": "#000000",
      "--color-panel": "#050505",
      "--color-panel-2": "#141414",
      "--color-line": "#262626",
    });
  }
  if (!light && p.bubbleColor && luminance(p.bubbleColor) > 0.35) bubble = mix(p.bubbleColor, "#000000", 0.55);
  vars["--color-amber"] = accent;
  vars["--color-moss"] = bubble;
  const font = FONTS.find((f) => f.id === p.font) ?? FONTS[0];
  if (font.id !== "modern") vars["--font-sans"] = font.css;
  return vars;
}

const APPLIED_VARS = [
  "--color-ink",
  "--color-panel",
  "--color-panel-2",
  "--color-line",
  "--color-bone",
  "--color-bone-dim",
  "--color-mute",
  "--color-clay",
  "--color-clay-bright",
  "--color-amber",
  "--color-moss",
  "--font-sans",
];

export function applyStyle(p: StylePrefs) {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  const vars = styleVars(p);
  for (const v of APPLIED_VARS) {
    if (vars[v]) root.style.setProperty(v, vars[v]);
    else root.style.removeProperty(v);
  }
  const scale = FONT_SCALES.find((f) => f.id === p.fontScale)?.scale ?? 1;
  root.style.fontSize = scale === 1 ? "" : scale * 100 + "%";
  root.dataset.pwBubble = p.bubble;
  root.dataset.pwMode = isLightNow(p) ? "light" : isAmoledNow(p) ? "amoled" : "dark";
  root.style.colorScheme = isLightNow(p) ? "light" : "dark";
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", vars["--color-panel"] || "#16140f");
  setToneConfig({ msg: p.msgTone, call: p.callTone, volume: p.volume / 100 });
}

// ─────────────── store ───────────────

const LS = "papuwhats_style_v1";

function loadLocal(): { prefs: StylePrefs; at: number } {
  try {
    const raw = JSON.parse(localStorage.getItem(LS) || "null");
    if (raw && typeof raw === "object") return { prefs: sanitizeStyle(raw.prefs), at: Number(raw.at) || 0 };
  } catch {
    /* sin almacenamiento */
  }
  return { prefs: DEFAULT_STYLE, at: 0 };
}

type StyleState = {
  prefs: StylePrefs;
  /** Cuándo cambió por última vez (ms). */
  at: number;
  /** null = sin probar, false = el servidor aún no tiene la ruta. */
  synced: boolean | null;
  update: (patch: Partial<StylePrefs>) => void;
  reset: () => void;
  pull: () => Promise<void>;
};

let pushTimer: number | null = null;

function persist(prefs: StylePrefs, at: number) {
  try {
    localStorage.setItem(LS, JSON.stringify({ prefs, at }));
  } catch {
    /* sin almacenamiento */
  }
}

export const useStyle = create<StyleState>((set, get) => {
  const initial = typeof window === "undefined" ? { prefs: DEFAULT_STYLE, at: 0 } : loadLocal();
  const schedulePush = () => {
    if (!PapuApi.getToken()) return;
    if (pushTimer != null) window.clearTimeout(pushTimer);
    pushTimer = window.setTimeout(async () => {
      pushTimer = null;
      const r = await Plus3.putPrefs({ ...get().prefs, at: get().at });
      set({ synced: r.ok ? true : r.notReady ? false : get().synced });
    }, 1200);
  };
  return {
    prefs: initial.prefs,
    at: initial.at,
    synced: null,
    update: (patch) => {
      const prefs = sanitizeStyle({ ...get().prefs, ...patch });
      const at = Date.now();
      set({ prefs, at });
      persist(prefs, at);
      applyStyle(prefs);
      schedulePush();
    },
    reset: () => {
      const at = Date.now();
      set({ prefs: DEFAULT_STYLE, at });
      persist(DEFAULT_STYLE, at);
      applyStyle(DEFAULT_STYLE);
      schedulePush();
    },
    pull: async () => {
      if (!PapuApi.getToken()) return;
      const r = await Plus3.getPrefs();
      if (!r.ok) {
        if (r.notReady) set({ synced: false });
        return;
      }
      const remote = r.data?.prefs && typeof r.data.prefs === "object" ? r.data.prefs : null;
      const remoteAt = remote ? Number((remote as Record<string, unknown>).at) || 0 : 0;
      if (remote && Object.keys(remote).length && remoteAt > get().at) {
        const prefs = sanitizeStyle(remote);
        set({ prefs, at: remoteAt, synced: true });
        persist(prefs, remoteAt);
        applyStyle(prefs);
      } else {
        set({ synced: true });
        // Este dispositivo tiene algo más nuevo (o el servidor nada): se sube.
        if (get().at > remoteAt) schedulePush();
      }
    },
  };
});

let started = false;
/** Aplica el estilo al cargar y revisa el modo automático cada minuto. */
export function startStyle() {
  if (started || typeof window === "undefined") return;
  started = true;
  applyStyle(useStyle.getState().prefs);
  window.setInterval(() => {
    const m = useStyle.getState().prefs.mode;
    if (m === "auto" || m === "system") applyStyle(useStyle.getState().prefs);
  }, 60_000);
  if (typeof window.matchMedia === "function") {
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => {
      if (useStyle.getState().prefs.mode === "system") applyStyle(useStyle.getState().prefs);
    };
    if (typeof mq.addEventListener === "function") mq.addEventListener("change", onChange);
    else if (typeof (mq as any).addListener === "function") (mq as any).addListener(onChange);
  }
}
