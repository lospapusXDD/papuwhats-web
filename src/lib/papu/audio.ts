let ctx: AudioContext | null = null;
let ringTimer: number | null = null;

// ─────────────── Reto 3: tonos elegibles y volumen ───────────────
export const MSG_TONES = [
  { id: "clasico", label: "Clásico" },
  { id: "burbuja", label: "Burbuja" },
  { id: "campana", label: "Campana" },
  { id: "pop", label: "Pop" },
  { id: "digital", label: "Digital" },
  { id: "ninguno", label: "Sin sonido" },
] as const;
export const CALL_TONES = [
  { id: "clasico", label: "Clásico" },
  { id: "suave", label: "Suave" },
  { id: "retro", label: "Retro" },
  { id: "urgente", label: "Urgente" },
] as const;
export type MsgToneId = (typeof MSG_TONES)[number]["id"];
export type CallToneId = (typeof CALL_TONES)[number]["id"];

const toneCfg: { msg: MsgToneId; call: CallToneId; volume: number } = { msg: "clasico", call: "clasico", volume: 0.8 };
export function setToneConfig(cfg: Partial<typeof toneCfg>) {
  Object.assign(toneCfg, cfg);
  toneCfg.volume = Math.max(0, Math.min(1, toneCfg.volume));
}

function msgTone(at: number, outgoing: boolean) {
  switch (toneCfg.msg) {
    case "ninguno":
      return;
    case "burbuja":
      tone(outgoing ? 700 : 520, at, 0.05, "sine", 0.05);
      tone(outgoing ? 1050 : 900, at + 0.04, 0.08, "sine", 0.04);
      return;
    case "campana":
      tone(outgoing ? 1175 : 988, at, 0.35, "sine", 0.045);
      tone(outgoing ? 2350 : 1976, at, 0.2, "sine", 0.012);
      return;
    case "pop":
      tone(outgoing ? 330 : 260, at, 0.06, "square", 0.02);
      tone(outgoing ? 660 : 520, at + 0.03, 0.05, "triangle", 0.04);
      return;
    case "digital":
      tone(outgoing ? 1320 : 990, at, 0.05, "square", 0.018);
      tone(outgoing ? 1760 : 1320, at + 0.07, 0.05, "square", 0.018);
      tone(outgoing ? 1320 : 1760, at + 0.14, 0.05, "square", 0.015);
      return;
    default:
      if (outgoing) {
        tone(620, at, 0.07, "sine", 0.04);
        tone(880, at + 0.06, 0.09, "sine", 0.035);
      } else {
        tone(494, at, 0.08, "triangle", 0.04);
        tone(740, at + 0.08, 0.12, "sine", 0.03);
      }
  }
}

function ringTick(at: number) {
  switch (toneCfg.call) {
    case "suave":
      tone(392, at, 0.4, "sine", 0.035);
      tone(523, at + 0.35, 0.5, "sine", 0.03);
      return;
    case "retro":
      for (let i = 0; i < 8; i++) tone(i % 2 ? 480 : 440, at + i * 0.05, 0.05, "square", 0.02);
      return;
    case "urgente":
      tone(880, at, 0.12, "sawtooth", 0.02);
      tone(880, at + 0.2, 0.12, "sawtooth", 0.02);
      tone(880, at + 0.4, 0.12, "sawtooth", 0.02);
      return;
    default:
      tone(440, at, 0.16, "sine", 0.045);
      tone(554, at + 0.16, 0.2, "sine", 0.04);
  }
}

/** Para probar un tono desde Ajustes. */
export function previewTone(kind: "msg" | "call") {
  unlockAudio();
  const t = getCtx().currentTime;
  if (kind === "msg") msgTone(t, false);
  else ringTick(t);
}

function getCtx() {
  if (!ctx) ctx = new AudioContext();
  return ctx;
}

export function unlockAudio() {
  try {
    const c = getCtx();
    if (c.state === "suspended") void c.resume();
  } catch {
    /* autoplay policies vary */
  }
}

function tone(freq: number, at: number, dur: number, type: OscillatorType, gain: number) {
  const c = getCtx();
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  o.frequency.value = freq;
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(Math.max(gain * toneCfg.volume * 1.25, 0.0002), at + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  o.connect(g);
  g.connect(c.destination);
  o.start(at);
  o.stop(at + dur + 0.02);
}

export function playSend() {
  unlockAudio();
  if (toneCfg.volume <= 0) return;
  msgTone(getCtx().currentTime, true);
}

// Reto 4: tono propio por chat y "no molestar" (los decide plus4).
let receiveResolver: ((chatId?: string) => MsgToneId | null) | null = null;
export function setReceiveToneResolver(fn: ((chatId?: string) => MsgToneId | null) | null) {
  receiveResolver = fn;
}

export function playReceive(chatId?: string) {
  unlockAudio();
  if (toneCfg.volume <= 0) return;
  const override = receiveResolver ? receiveResolver(chatId) : null;
  if (override === "ninguno") return;
  if (override && override !== toneCfg.msg) {
    const prev = toneCfg.msg;
    toneCfg.msg = override;
    try {
      msgTone(getCtx().currentTime, false);
    } finally {
      toneCfg.msg = prev;
    }
    return;
  }
  msgTone(getCtx().currentTime, false);
}

export function playSuccess() {
  unlockAudio();
  const t = getCtx().currentTime;
  tone(523, t, 0.1, "sine", 0.04);
  tone(659, t + 0.09, 0.1, "sine", 0.04);
  tone(784, t + 0.18, 0.18, "sine", 0.045);
}

export function playError() {
  unlockAudio();
  const t = getCtx().currentTime;
  tone(196, t, 0.12, "triangle", 0.04);
  tone(164, t + 0.1, 0.16, "triangle", 0.035);
}

export function playConnect() {
  unlockAudio();
  const t = getCtx().currentTime;
  tone(440, t, 0.08, "sine", 0.035);
  tone(660, t + 0.07, 0.12, "sine", 0.03);
}

export function startRing() {
  stopRing();
  unlockAudio();
  const tick = () => {
    try {
      if (toneCfg.volume > 0) ringTick(getCtx().currentTime);
    } catch {
      /* ignore */
    }
  };
  tick();
  ringTimer = window.setInterval(tick, 1500);
}

export function stopRing() {
  if (ringTimer != null) window.clearInterval(ringTimer);
  ringTimer = null;
}

export function makeVoiceSample(seconds = 2.2) {
  const sr = 8000;
  const n = Math.floor(sr * seconds);
  const buffer = new ArrayBuffer(44 + n * 2);
  const view = new DataView(buffer);
  const writeStr = (offset: number, value: string) => {
    for (let i = 0; i < value.length; i += 1) view.setUint8(offset + i, value.charCodeAt(i));
  };
  writeStr(0, "RIFF");
  view.setUint32(4, 36 + n * 2, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sr, true);
  view.setUint32(28, sr * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, "data");
  view.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i += 1) {
    const time = i / sr;
    const env = Math.min(1, time * 10) * Math.min(1, (seconds - time) * 5);
    const freq = time < seconds * 0.45 ? 392 : time < seconds * 0.75 ? 494 : 330;
    const sample = Math.sin(2 * Math.PI * freq * time) * 0.32 * env;
    view.setInt16(44 + i * 2, sample * 32767, true);
  }
  const bytes = new Uint8Array(buffer);
  let bin = "";
  const size = 4096;
  for (let i = 0; i < bytes.length; i += size) {
    bin += String.fromCharCode(...bytes.subarray(i, i + size));
  }
  return `data:audio/wav;base64,${btoa(bin)}`;
}
