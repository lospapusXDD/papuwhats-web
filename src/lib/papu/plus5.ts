/**
 * PapuWhats · ideas 1-10 acordadas con Grok (reto 5).
 *
 * Lo que se guarda en la cuenta va en me/state con la clave "app5" (la misma
 * ruta del reto 4, así no hace falta nada nuevo en el servidor). Si el servidor
 * no está, se queda en este dispositivo y se sube cuando vuelva.
 */
import { create } from "zustand";
import { getBaseUrl } from "@/lib/papu/api";
import { Plus4 } from "@/lib/papu/plus4";
import { EMPTY_STATE5, netFromStatus, sanitizeState5, type AppState5, type NetState } from "@/lib/papu/plus5-pure";

export * from "@/lib/papu/plus5-pure";

const STATE_LS = "papuwhats_state_v5";
const STATE_KEY = "app5";

type Store5 = {
  state: AppState5;
  at: number;
  update: (fn: (s: AppState5) => AppState5) => Promise<string>;
  pull: () => Promise<void>;
};

function loadLocal(): { state: AppState5; at: number } {
  try {
    const raw = JSON.parse(localStorage.getItem(STATE_LS) || "null");
    if (raw && typeof raw === "object") return { state: sanitizeState5(raw.state), at: Number(raw.at) || 0 };
  } catch {
    /* nada */
  }
  return { state: EMPTY_STATE5, at: 0 };
}

function saveLocal(state: AppState5, at: number) {
  try {
    localStorage.setItem(STATE_LS, JSON.stringify({ state, at }));
  } catch {
    /* sin almacenamiento */
  }
}

let pushTimer: number | null = null;

export const useApp5 = create<Store5>((set, get) => {
  const initial = typeof window === "undefined" ? { state: EMPTY_STATE5, at: 0 } : loadLocal();
  const pushNow = async () => {
    const r = await Plus4.putState(STATE_KEY, { ...get().state, at: get().at });
    if (!r.ok) return r.notReady ? "" : r.error;
    return "";
  };
  return {
    state: initial.state,
    at: initial.at,
    update: async (fn) => {
      const state = sanitizeState5(fn(get().state));
      const at = Date.now();
      set({ state, at });
      saveLocal(state, at);
      if (typeof window === "undefined") return "";
      if (pushTimer) window.clearTimeout(pushTimer);
      return await new Promise<string>((resolve) => {
        pushTimer = window.setTimeout(() => {
          pushTimer = null;
          void pushNow().then(resolve);
        }, 600);
      });
    },
    pull: async () => {
      const r = await Plus4.getState();
      if (!r.ok) return;
      const row = r.data?.[STATE_KEY];
      if (!row || typeof row.value !== "object" || !row.value) {
        if (get().at > 0) void pushNow();
        return;
      }
      const remoteAt = Number((row.value as any).at) || 0;
      if (remoteAt > get().at) {
        const state = sanitizeState5(row.value);
        set({ state, at: remoteAt });
        saveLocal(state, remoteAt);
      } else if (get().at > remoteAt) {
        void pushNow();
      }
    },
  };
});

// ═══════════════ leer en voz alta ═══════════════

export function canSpeak() {
  return typeof window !== "undefined" && "speechSynthesis" in window && typeof (window as any).SpeechSynthesisUtterance === "function";
}

/** Quita el formato (*negrita*, _cursiva_, links) para que suene natural. */
export function speakableText(text: string) {
  return (text || "")
    .replace(/```([\s\S]*?)```/g, "$1")
    .replace(/https?:\/\/\S+/g, "un link")
    .replace(/[*_~]([^*_~\n]+)[*_~]/g, "$1")
    .slice(0, 1500);
}

let speakingId: string | null = null;
export const useSpeaking = create<{ id: string | null }>(() => ({ id: null }));

/** Lee un texto con la voz del celular o del PC. Si ya lo está leyendo, para. */
export function speak(id: string, text: string): string {
  if (!canSpeak()) return "Este navegador no puede leer en voz alta.";
  const synth = window.speechSynthesis;
  if (speakingId === id) {
    synth.cancel();
    speakingId = null;
    useSpeaking.setState({ id: null });
    return "";
  }
  synth.cancel();
  const u = new SpeechSynthesisUtterance(speakableText(text));
  u.lang = "es-CO";
  const voices = synth.getVoices();
  const voice = voices.find((v) => v.lang === "es-CO") || voices.find((v) => v.lang?.toLowerCase().startsWith("es"));
  if (voice) u.voice = voice;
  u.rate = 1;
  u.onend = u.onerror = () => {
    if (speakingId === id) {
      speakingId = null;
      useSpeaking.setState({ id: null });
    }
  };
  speakingId = id;
  useSpeaking.setState({ id });
  synth.speak(u);
  return "";
}

// ═══════════════ conexión con el servidor ═══════════════

export const useNet = create<{ state: NetState; since: number; check: () => Promise<void> }>((set, get) => ({
  state: "checking",
  since: Date.now(),
  check: async () => {
    if (typeof window === "undefined") return;
    const online = typeof navigator === "undefined" || navigator.onLine !== false;
    let status = 0;
    if (online) {
      const ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
      const t = window.setTimeout(() => ctrl?.abort(), 8000);
      try {
        const res = await fetch(getBaseUrl() + "/api/health", { cache: "no-store", signal: ctrl?.signal });
        status = res.status;
      } catch {
        status = 0;
      } finally {
        window.clearTimeout(t);
      }
      // /api/health pudo fallar solo por permisos del navegador (CORS): se
      // confirma con una ruta de PapuWhats que la app ya usa.
      if (status === 0) {
        const r = await Plus4.getState();
        status = r.ok ? 200 : r.status;
      }
    }
    const next = netFromStatus(online, status);
    if (next !== get().state) set({ state: next, since: Date.now() });
  },
}));

let netTimer: number | null = null;
export function startNet() {
  if (typeof window === "undefined" || netTimer != null) return;
  const run = () => void useNet.getState().check();
  window.addEventListener("online", run);
  window.addEventListener("offline", () => useNet.setState({ state: "offline", since: Date.now() }));
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") run();
  });
  run();
  // Si algo falla, se revisa más seguido para avisar en cuanto vuelva.
  const tick = () => {
    run();
    netTimer = window.setTimeout(tick, useNet.getState().state === "ok" ? 30_000 : 10_000);
  };
  netTimer = window.setTimeout(tick, 30_000);
}
