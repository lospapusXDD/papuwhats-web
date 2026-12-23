/**
 * Reto 4: arranque de lo que se guarda en la cuenta (fijados, carpetas, tonos,
 * PIN, recordatorios, ahorro de datos) y del tono propio por chat / no molestar.
 */
import { PapuApi } from "@/lib/papu/api";
import { setReceiveToneResolver, type MsgToneId } from "@/lib/papu/audio";
import { usePapu } from "@/lib/papu/store";
import { DEFAULT_NOTIFY, Plus4, bogotaMinutes, inWindow, useApp4, type ApiNotify } from "@/lib/papu/plus4";

let timer: number | null = null;
let notify: ApiNotify = DEFAULT_NOTIFY;

async function refresh() {
  const me = usePapu.getState().sessionUserId;
  if (!me || !PapuApi.getToken()) return;
  await useApp4.getState().pull();
  const r = await Plus4.getNotify();
  if (r.ok) notify = { ...DEFAULT_NOTIFY, ...r.data };
}

export function startPlus4() {
  if (typeof window === "undefined" || timer != null) return;
  setReceiveToneResolver((chatId) => {
    if (notify.dnd_on && inWindow(bogotaMinutes(), notify.dnd_start, notify.dnd_end)) return "ninguno";
    const tone = chatId ? useApp4.getState().state.tones[chatId] : undefined;
    return (tone as MsgToneId | undefined) ?? null;
  });
  let lastUser: string | null = null;
  const onUser = () => {
    const u = usePapu.getState().sessionUserId;
    if (u === lastUser) return;
    lastUser = u;
    useApp4.getState().reset();
    notify = DEFAULT_NOTIFY;
    if (u) void refresh();
  };
  usePapu.subscribe(onUser);
  onUser();
  timer = window.setInterval(() => void refresh(), 120_000);
}
