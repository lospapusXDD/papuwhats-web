/**
 * PapuWhats API Client
 * Conecta el frontend de PapuWhats directamente con el backend de PapusBank.
 */

export function getBaseUrl(): string {
  if (typeof window === "undefined") return "http://127.0.0.1:3001";
  if (window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1" || window.location.hostname.startsWith("192.168.")) {
    return "";
  }
  return "https://papusbank.serveousercontent.com";
}

export type ApiMessage = {
  id: number;
  from_nick: string;
  to_nick: string;
  msg: string;
  created_at: string;
  read: boolean;
  /** Cómo llegó, si el chat va cifrado (lo pone la web, no el servidor). */
  e2?: import("@/lib/papu/e2ee").MarcaE2;
};

export type ApiConversation = {
  contact: string;
  last_message_at: string;
  unread_count: number;
  last_message?: string;
};

export type ApiFriend = {
  friend_nick: string;
  created_at: string;
};

export type LoginResult =
  | { ok: true; accessToken: string; nick: string }
  | { ok: false; error: string; twofaRequired?: false }
  | { ok: false; twofaRequired: true; tempToken: string; email: string | null; twofaType: string };

export const PapuApi = {
  getToken(): string | null {
    if (typeof window === "undefined") return null;
    return localStorage.getItem("papuwhats_jwt") || localStorage.getItem("papubank_jwt");
  },

  setToken(token: string) {
    if (typeof window === "undefined") return;
    localStorage.setItem("papuwhats_jwt", token);
    localStorage.setItem("papubank_jwt", token);
  },

  clearToken() {
    if (typeof window === "undefined") return;
    localStorage.removeItem("papuwhats_jwt");
    localStorage.removeItem("papubank_jwt");
    localStorage.removeItem("papuwhats_nick");
  },

  getHeaders(): HeadersInit {
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      "ngrok-skip-browser-warning": "true",
    };
    const token = this.getToken();
    if (token) {
      headers["Authorization"] = "Bearer " + token;
    }
    return headers;
  },

  async login(nick: string, password: string): Promise<LoginResult> {
    try {
      const url = getBaseUrl() + "/papuwhats/login";
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nick: nick.trim(), password }),
      });
      const data = await res.json();
      if (!res.ok) {
        return { ok: false, error: data.error || data.reason || "Credenciales incorrectas" };
      }
      if (data.twofaRequired || data.twofa_required) {
        return {
          ok: false,
          twofaRequired: true,
          tempToken: data.tempToken || data.temp_token,
          email: data.email || null,
          twofaType: data.twofaType || data.twofa_type || "email",
        };
      }
      if (data.accessToken) {
        this.setToken(data.accessToken);
        localStorage.setItem("papuwhats_nick", data.nick || nick.trim());
        return { ok: true, accessToken: data.accessToken, nick: data.nick || nick.trim() };
      }
      return { ok: false, error: "No se recibió token de acceso" };
    } catch (e: any) {
      return { ok: false, error: e.message || "Error conectando al servidor" };
    }
  },

  async confirm2FA(tempToken: string, code: string): Promise<{ ok: true; accessToken: string; nick: string } | { ok: false; error: string }> {
    try {
      const url = getBaseUrl() + "/papuwhats/2fa/confirm";
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tempToken, code: code.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        return { ok: false, error: data.error || "Código 2FA incorrecto" };
      }
      if (data.accessToken) {
        this.setToken(data.accessToken);
        localStorage.setItem("papuwhats_nick", data.nick);
        return { ok: true, accessToken: data.accessToken, nick: data.nick };
      }
      return { ok: false, error: "Error de verificación" };
    } catch (e: any) {
      return { ok: false, error: e.message || "Error conectando al servidor" };
    }
  },

  async resend2FA(tempToken: string): Promise<{ ok: boolean; message?: string; error?: string }> {
    try {
      const url = getBaseUrl() + "/papuwhats/2fa/resend";
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tempToken }),
      });
      const data = await res.json();
      if (!res.ok) {
        return { ok: false, error: data.error || "No se pudo reenviar el código" };
      }
      return { ok: true, message: data.message || "Código reenviado correctamente" };
    } catch (e: any) {
      return { ok: false, error: e.message || "Error conectando al servidor" };
    }
  },

  async register(nick: string, password: string, email: string): Promise<{ ok: true } | { ok: false; error: string }> {
    try {
      const url = getBaseUrl() + "/api/auth/register";
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nick: nick.trim(), password, email: email.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        return { ok: false, error: data.error || "No se pudo registrar la cuenta" };
      }
      return { ok: true };
    } catch (e: any) {
      return { ok: false, error: e.message || "Error conectando al servidor" };
    }
  },

  async getProfile(): Promise<{ nick: string; balance?: number; is_admin?: boolean } | null> {
    try {
      const url = getBaseUrl() + "/api/users/profile";
      const res = await fetch(url, { headers: this.getHeaders() });
      if (!res.ok) return null;
      return await res.json();
    } catch {
      return null;
    }
  },

  async getConversations(): Promise<ApiConversation[]> {
    try {
      const url = getBaseUrl() + "/papuwhats/conversations";
      const res = await fetch(url, { headers: this.getHeaders() });
      if (!res.ok) return [];
      const data = await res.json();
      return data.conversations || [];
    } catch {
      return [];
    }
  },

  async getMessages(withNick: string, limit = 150): Promise<ApiMessage[]> {
    try {
      const url = getBaseUrl() + "/papuwhats/messages?with=" + encodeURIComponent(withNick) + "&limit=" + limit;
      const res = await fetch(url, { headers: this.getHeaders() });
      if (!res.ok) return [];
      const data = await res.json();
      return (data.messages || []).reverse();
    } catch {
      return [];
    }
  },

  async sendMessage(toNick: string, text: string): Promise<ApiMessage | null> {
    try {
      const url = getBaseUrl() + "/papuwhats/messages";
      const res = await fetch(url, {
        method: "POST",
        headers: this.getHeaders(),
        body: JSON.stringify({ to: toNick.trim(), text: text.trim() }),
      });
      if (!res.ok) return null;
      return await res.json();
    } catch {
      return null;
    }
  },

  async deleteMessage(messageId: number | string): Promise<boolean> {
    try {
      const url = getBaseUrl() + "/papuwhats/messages/" + messageId;
      const res = await fetch(url, {
        method: "DELETE",
        headers: this.getHeaders(),
      });
      return res.ok;
    } catch {
      return false;
    }
  },

  async getFriends(): Promise<{ friends: ApiFriend[]; incoming: any[]; outgoing: any[] }> {
    try {
      const url = getBaseUrl() + "/papuwhats/friends";
      const res = await fetch(url, { headers: this.getHeaders() });
      if (!res.ok) return { friends: [], incoming: [], outgoing: [] };
      return await res.json();
    } catch {
      return { friends: [], incoming: [], outgoing: [] };
    }
  },

  async sendFriendRequest(toNick: string): Promise<{ ok: boolean; message?: string; error?: string }> {
    try {
      const url = getBaseUrl() + "/papuwhats/friends/request";
      const res = await fetch(url, {
        method: "POST",
        headers: this.getHeaders(),
        body: JSON.stringify({ to: toNick.trim() }),
      });
      const data = await res.json();
      if (!res.ok) return { ok: false, error: data.error };
      return { ok: true, message: data.message };
    } catch (e: any) {
      return { ok: false, error: e.message };
    }
  },

  async startCall(toNick: string, kind: "voice" | "video"): Promise<{ ok: boolean; call?: any; error?: string }> {
    try {
      const url = getBaseUrl() + "/papuwhats/call/start";
      const res = await fetch(url, {
        method: "POST",
        headers: this.getHeaders(),
        body: JSON.stringify({ to: toNick.trim(), kind }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) return { ok: false, error: data.error || "No se pudo iniciar la llamada" };
      return { ok: true, call: data.call };
    } catch (e: any) {
      return { ok: false, error: e.message };
    }
  },

  async checkCalls(): Promise<{ incoming?: any; active?: any } | null> {
    try {
      const url = getBaseUrl() + "/papuwhats/call/check";
      const res = await fetch(url, { headers: this.getHeaders() });
      if (!res.ok) return null;
      return await res.json();
    } catch {
      return null;
    }
  },

  async respondCall(callId: string, action: "accept" | "decline" | "end"): Promise<{ ok: boolean; call?: any; error?: string }> {
    try {
      const url = getBaseUrl() + "/papuwhats/call/respond";
      const res = await fetch(url, {
        method: "POST",
        headers: this.getHeaders(),
        body: JSON.stringify({ callId, action }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) return { ok: false, error: data.error || "Error al responder llamada" };
      return { ok: true, call: data.call };
    } catch (e: any) {
      return { ok: false, error: e.message };
    }
  },

  async acceptFriendRequest(fromNick: string): Promise<{ ok: boolean; message?: string; error?: string }> {
    try {
      const url = getBaseUrl() + "/papuwhats/friends/accept";
      const res = await fetch(url, {
        method: "POST",
        headers: this.getHeaders(),
        body: JSON.stringify({ from: fromNick.trim() }),
      });
      const data = await res.json();
      if (!res.ok) return { ok: false, error: data.error };
      return { ok: true, message: data.message };
    } catch (e: any) {
      return { ok: false, error: e.message };
    }
  },

  async rejectFriendRequest(fromNick: string): Promise<{ ok: boolean; message?: string; error?: string }> {
    try {
      const url = getBaseUrl() + "/papuwhats/friends/reject";
      const res = await fetch(url, {
        method: "POST",
        headers: this.getHeaders(),
        body: JSON.stringify({ from: fromNick.trim() }),
      });
      const data = await res.json();
      if (!res.ok) return { ok: false, error: data.error };
      return { ok: true, message: data.message };
    } catch (e: any) {
      return { ok: false, error: e.message };
    }
  },

  async postStatus(text: string): Promise<{ ok: boolean; status?: any; error?: string }> {
    try {
      const url = getBaseUrl() + "/papuwhats/status";
      const res = await fetch(url, {
        method: "POST",
        headers: this.getHeaders(),
        body: JSON.stringify({ text: text.trim() }),
      });
      const data = await res.json();
      if (!res.ok) return { ok: false, error: data.error || "No se pudo publicar el estado" };
      return { ok: true, status: data.status };
    } catch (e: any) {
      return { ok: false, error: e.message };
    }
  },

  async getStatuses(): Promise<Array<{ id: number | string; nick: string; text: string; created_at: string }>> {
    try {
      const url = getBaseUrl() + "/papuwhats/statuses";
      const res = await fetch(url, { headers: this.getHeaders() });
      if (!res.ok) return [];
      const data = await res.json();
      return data.statuses || [];
    } catch {
      return [];
    }
  },

  /**
   * Envía PPC a otra persona con la misma API que usa la página de PapusBank
   * (POST /api/bank/transfer). El servidor revisa saldo, comisión y permisos.
   */
  async transfer(toNick: string, amount: number, note: string): Promise<{ ok: true } | { ok: false; error: string }> {
    try {
      const url = getBaseUrl() + "/api/bank/transfer";
      const res = await fetch(url, {
        method: "POST",
        headers: this.getHeaders(),
        body: JSON.stringify({ to: toNick.trim(), amount: Math.floor(amount), note }),
      });
      let data: any = {};
      try {
        data = await res.json();
      } catch {
        data = {};
      }
      if (!res.ok || data.success === false) {
        return { ok: false, error: data.error || data.message || "El banco no aceptó el envío (" + res.status + ")" };
      }
      return { ok: true };
    } catch (e: any) {
      return { ok: false, error: e?.message || "Error conectando al banco" };
    }
  },

  /** Saldo actual en PPC (GET /api/bank/:nick). null si no se pudo leer. */
  async getBalance(nick: string): Promise<number | null> {
    try {
      const url = getBaseUrl() + "/api/bank/" + encodeURIComponent(nick);
      const res = await fetch(url, { headers: this.getHeaders() });
      if (!res.ok) return null;
      const data = await res.json();
      const bal = parseFloat(data?.balance);
      return Number.isFinite(bal) ? bal : null;
    } catch {
      return null;
    }
  },

  /** Busca en tus movimientos un envío de `fromNick` a ti por `amount` PPC cerca de `at`. */
  async findIncomingTransfer(fromNick: string, myNick: string, amount: number, at: number): Promise<boolean | null> {
    try {
      const url = getBaseUrl() + "/api/transactions?limit=100&offset=0";
      const res = await fetch(url, { headers: this.getHeaders() });
      if (!res.ok) return null;
      const data = await res.json();
      const txs: any[] = Array.isArray(data) ? data : data.transactions || [];
      return txs.some((tx) => {
        const from = tx.from_nick ?? tx.from;
        const to = tx.to_nick ?? tx.to;
        const amt = Math.floor(parseFloat(tx.amount));
        const ts = new Date(tx.created_at ?? tx.timestamp).getTime();
        return from === fromNick && to === myNick && amt === Math.floor(amount) && Math.abs(ts - at) < 15 * 60 * 1000;
      });
    } catch {
      return null;
    }
  },

  async sendCallSignal(callId: string, signal: any): Promise<boolean> {
    try {
      const url = getBaseUrl() + "/papuwhats/call/signal";
      const res = await fetch(url, {
        method: "POST",
        headers: this.getHeaders(),
        body: JSON.stringify({ callId, signal }),
      });
      return res.ok;
    } catch {
      return false;
    }
  },

  async getCallSignals(callId: string): Promise<any[]> {
    try {
      const url = getBaseUrl() + "/papuwhats/call/signals?callId=" + encodeURIComponent(callId);
      const res = await fetch(url, { headers: this.getHeaders() });
      if (!res.ok) return [];
      const data = await res.json();
      return data.signals || [];
    } catch {
      return [];
    }
  },
};
