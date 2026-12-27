export type Tone = "amber" | "clay" | "moss" | "bone";

export type Member = {
  id: string;
  name: string;
  about: string;
  tone: Tone;
};

export type Message = {
  id: string;
  author: "me" | "them";
  senderName?: string;
  kind: "text" | "image" | "file" | "voice" | "call" | "video" | "poll" | "payment" | "reaction" | "vote" | "edit" | "system";
  body: string;
  createdAt: number;
  status: "sent" | "delivered" | "read";
  replyId?: string;
  mediaUrl?: string;
  mediaName?: string;
  durationMs?: number;
  callKind?: "voice" | "video";
  callResult?: "missed" | "ended" | "declined" | "canceled";
  /** Mensaje al que apunta una reacción, voto o edición. */
  targetId?: string;
  /** Emoji de una reacción ("" quita la reacción). */
  emoji?: string;
  /** Opciones de una encuesta. */
  options?: string[];
  /** Opción votada en una encuesta (-1 quita el voto). */
  option?: number;
  /** PPC enviados en un mensaje de pago. */
  amount?: number;
  /** Reto 3: mensaje reenviado. */
  fwd?: boolean;
  /** Reto 3: imagen que es un sticker. */
  sticker?: boolean;
  /** Reto 3: encuesta con varias respuestas. */
  multi?: boolean;
  /** Reto 3: la encuesta se cierra sola en esta fecha (ms). */
  closesAt?: number;
  /** Reto 3: opciones elegidas en un voto de encuesta con varias respuestas. */
  picks?: number[];
  /** Reto 3: picos de la onda de una nota de voz (0-100). */
  peaks?: number[];
  /** Reto 4: datos extra (álbum, ubicación, contacto, evento, juego…). */
  p4?: import("@/lib/papu/extras").P4;
  /** Reto 4: efecto al enviar. */
  fx?: import("@/lib/papu/extras").FxId;
  /** Reto 4: foto o video de ver una vez. */
  once?: boolean;
  /** Reto 4: respuesta automática de ausente (la manda el servidor). */
  auto?: boolean;
  /** Cifrado de extremo a extremo: cómo llegó (sin definir = chat sin cifrar). */
  e2?: import("@/lib/papu/e2ee").MarcaE2;
};

export type Chat = {
  id: string;
  title: string;
  kind: "dm" | "group";
  tone: Tone;
  members: Member[];
  about: string;
  presence: "online" | "away";
  pinned: boolean;
  muted: boolean;
  messages: Message[];
  lastReadAt: number;
  /** Texto bajo el nombre ("en línea", "últ. vez…", "5 miembros"). Sin definir = el de siempre. */
  presenceText?: string;
  /** Mi rol en un grupo del servidor. */
  myRole?: "admin" | "member";
  /** Mensajes sin leer que reporta el servidor (grupos). */
  unread?: number;
  /** Reto 3: canal de anuncios (solo los admins escriben). */
  channel?: boolean;
};

export type Account = {
  id: string;
  name: string;
  email: string;
  password: string;
  about: string;
};

export type CallRecord = {
  id: string;
  chatId: string;
  title: string;
  tone: Tone;
  kind: "voice" | "video";
  direction: "in" | "out";
  result: "missed" | "ended" | "declined" | "canceled";
  at: number;
  durationMs: number;
};

export type UserData = {
  about: string;
  sound: boolean;
  chats: Chat[];
  calls: CallRecord[];
  myStatus: { text: string; at: number } | null;
};

/** Se guarda en el navegador mientras se escribe el código: aquí nunca va la clave. */
export type PendingAuth = {
  mode: "login" | "register";
  name: string;
  email: string;
  code: string;
  tempToken?: string;
};

export type LiveCall = {
  id: string;
  chatId: string;
  kind: "voice" | "video";
  direction: "in" | "out";
  phase: "outgoing" | "incoming" | "active";
  startedAt: number | null;
  muted: boolean;
  cameraOn: boolean;
};

export type AppView = "chats" | "updates" | "calls" | "settings";

export type Story = {
  id: string;
  name: string;
  tone: Tone;
  text: string;
  minutesAgo: number;
  /** Estados del servidor con foto o video (reto 2). */
  mediaUrl?: string;
  mediaMime?: string;
  bg?: string;
  mine?: boolean;
  views?: number;
  serverId?: string;
};
