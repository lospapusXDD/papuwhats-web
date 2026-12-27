/** Dónde guarda el navegador el estado de la app (ver `persist` en store.ts). */
export const GUARDADO_LS = "papuwhats.v1";

/**
 * Las versiones viejas dejaban escrita la clave de la cuenta mientras se pedía el código de 2 pasos.
 * Devuelve lo guardado ya sin claves, o null si no hay nada que quitar.
 */
export function quitarClaves(raw: string | null): string | null {
  if (!raw || !raw.includes('"password"')) return null;
  try {
    const saved = JSON.parse(raw);
    const state = saved?.state;
    let cambio = false;
    if (state?.pending && "password" in state.pending) {
      delete state.pending.password;
      cambio = true;
    }
    if (Array.isArray(state?.accounts)) {
      for (const account of state.accounts) {
        if (account?.password) {
          account.password = "";
          cambio = true;
        }
      }
    }
    return cambio ? JSON.stringify(saved) : null;
  } catch {
    return null;
  }
}

/** Limpia este navegador al abrir la app, antes de leer lo guardado. */
export function limpiarClavesGuardadas() {
  if (typeof window === "undefined") return;
  try {
    const limpio = quitarClaves(localStorage.getItem(GUARDADO_LS));
    if (limpio !== null) localStorage.setItem(GUARDADO_LS, limpio);
  } catch {
    /* sin almacenamiento */
  }
}
