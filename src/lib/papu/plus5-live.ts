/**
 * Reto 5: arranque de lo que se guarda en la cuenta (respuestas rápidas,
 * listas de difusión, grupos en «solo menciones») y del aviso de conexión.
 */
import { PapuApi } from "@/lib/papu/api";
import { usePapu } from "@/lib/papu/store";
import { startNet, useApp5 } from "@/lib/papu/plus5";

let timer: number | null = null;

export function startPlus5() {
  if (typeof window === "undefined" || timer != null) return;
  startNet();
  let lastUser: string | null = null;
  const onUser = () => {
    const u = usePapu.getState().sessionUserId;
    if (u === lastUser) return;
    lastUser = u;
    if (u && PapuApi.getToken()) void useApp5.getState().pull();
  };
  usePapu.subscribe(onUser);
  onUser();
  timer = window.setInterval(() => {
    if (usePapu.getState().sessionUserId && PapuApi.getToken()) void useApp5.getState().pull();
  }, 120_000);
}
