/**
 * Reto 3: arranque de lo que se sincroniza con la cuenta (estilo, ajustes por
 * chat, fotos de perfil) cuando cambia la sesión, y repaso cada 2 minutos.
 */
import { PapuApi } from "@/lib/papu/api";
import { usePapu } from "@/lib/papu/store";
import { NICK_RE, useAvatars, useChatPrefs } from "@/lib/papu/plus3";
import { startStyle, useStyle } from "@/lib/papu/style";

let timer: number | null = null;

function refresh() {
  const me = usePapu.getState().sessionUserId;
  if (!me || !PapuApi.getToken()) return;
  void useChatPrefs.getState().load(me);
  void useStyle.getState().pull();
  const chats = usePapu.getState().data[me]?.chats ?? [];
  const nicks = [me, ...chats.filter((c) => c.kind === "dm").map((c) => c.id)].filter((n) => NICK_RE.test(n));
  void useAvatars.getState().ensure(nicks);
}

export function startPlus3() {
  if (typeof window === "undefined" || timer != null) return;
  startStyle();
  let lastUser: string | null = null;
  const onUser = () => {
    const u = usePapu.getState().sessionUserId;
    if (u === lastUser) return;
    lastUser = u;
    useAvatars.setState({ byNick: {}, fetchedAt: {} });
    if (u) refresh();
  };
  usePapu.subscribe(onUser);
  onUser();
  timer = window.setInterval(refresh, 120_000);
}

/** Pide las fotos de una lista de nicks (por ejemplo, los miembros de un grupo). */
export function ensureAvatars(nicks: string[]) {
  if (!PapuApi.getToken()) return;
  void useAvatars.getState().ensure(nicks);
}
