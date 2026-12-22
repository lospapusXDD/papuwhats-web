import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  canEdit,
  cleanPoll,
  foldMessages,
  formatText,
  kindPreview,
  myReaction,
  pollTally,
  safeHref,
  sanitizeExtraFields,
  searchMessages,
  EDIT_WINDOW_MS,
} from "./extras.ts";
import type { Message } from "./types.ts";

let t = 1_000_000;
function msg(partial: Partial<Message> & { id: string }): Message {
  t += 1000;
  return { author: "them", senderName: "ana", kind: "text", body: "", createdAt: t, status: "delivered", ...partial };
}

describe("foldMessages", () => {
  it("oculta reacciones, votos y ediciones y las aplica a su mensaje", () => {
    const list = [
      msg({ id: "1", author: "me", senderName: "yo", body: "hola" }),
      msg({ id: "2", kind: "reaction", targetId: "1", emoji: "👍" }),
      msg({ id: "3", author: "me", kind: "reaction", targetId: "1", emoji: "👍" }),
      msg({ id: "4", author: "me", kind: "edit", targetId: "1", body: "hola a todos" }),
    ];
    const f = foldMessages(list);
    assert.deepEqual(f.visible.map((m) => m.id), ["1"]);
    assert.equal(f.visible[0].body, "hola a todos");
    assert.deepEqual(f.reactions.get("1")?.map((r) => [r.emoji, r.count, r.mine]), [["👍", 2, true]]);
    assert.equal(myReaction(f, "1"), "👍");
  });

  it("una reacción por persona: la última gana y el vacío la quita", () => {
    const list = [
      msg({ id: "1", body: "x" }),
      msg({ id: "2", kind: "reaction", targetId: "1", emoji: "😂" }),
      msg({ id: "3", kind: "reaction", targetId: "1", emoji: "❤️" }),
      msg({ id: "4", author: "me", kind: "reaction", targetId: "1", emoji: "😮" }),
      msg({ id: "5", author: "me", kind: "reaction", targetId: "1", emoji: "" }),
    ];
    const f = foldMessages(list);
    assert.deepEqual(f.reactions.get("1")?.map((r) => r.emoji), ["❤️"]);
    assert.equal(myReaction(f, "1"), "");
  });

  it("nadie puede editar el mensaje de otra persona", () => {
    const list = [
      msg({ id: "1", author: "me", senderName: "yo", body: "original" }),
      msg({ id: "2", author: "them", kind: "edit", targetId: "1", body: "hackeado" }),
    ];
    const f = foldMessages(list);
    assert.equal(f.visible[0].body, "original");
    assert.equal(f.edits.size, 0);
  });

  it("ignora reacciones a mensajes que no existen", () => {
    const f = foldMessages([msg({ id: "9", kind: "reaction", targetId: "nada", emoji: "👍" })]);
    assert.equal(f.visible.length, 0);
    assert.equal(f.reactions.size, 0);
  });
});

describe("encuestas", () => {
  it("cuenta un voto por persona, permite cambiarlo y quitarlo", () => {
    const poll = msg({ id: "p", kind: "poll", body: "¿Pizza o tacos?", options: ["Pizza", "Tacos"] });
    const list = [
      poll,
      msg({ id: "v1", kind: "vote", targetId: "p", option: 0, senderName: "ana" }),
      msg({ id: "v2", kind: "vote", targetId: "p", option: 1, senderName: "ana" }),
      msg({ id: "v3", kind: "vote", targetId: "p", option: 1, senderName: "luis" }),
      msg({ id: "v4", author: "me", kind: "vote", targetId: "p", option: 0 }),
      msg({ id: "v5", kind: "vote", targetId: "p", option: 7, senderName: "malo" }),
      msg({ id: "v6", kind: "vote", targetId: "p", option: -1, senderName: "luis" }),
    ];
    const f = foldMessages(list);
    const tally = pollTally(f, f.visible[0]);
    assert.deepEqual(tally.counts, [1, 1]);
    assert.equal(tally.total, 2);
    assert.equal(tally.mine, 0);
  });

  it("cleanPoll pide pregunta y 2 opciones distintas", () => {
    assert.equal(cleanPoll("  ", ["a", "b"]), null);
    assert.equal(cleanPoll("¿?", ["a", "A", " "]), null);
    assert.deepEqual(cleanPoll(" ¿Hoy? ", [" sí", "no", "Sí "]), { question: "¿Hoy?", options: ["sí", "no"] });
  });
});

describe("edición", () => {
  it("solo textos propios, con id del servidor y dentro de 15 minutos", () => {
    const now = 10_000_000;
    const base = msg({ id: "123", author: "me", body: "x", createdAt: now - 1000 });
    assert.equal(canEdit(base, now), true);
    assert.equal(canEdit({ ...base, id: "m_abc" }, now), false);
    assert.equal(canEdit({ ...base, id: "m_abc" }, now, true), true);
    assert.equal(canEdit({ ...base, author: "them" }, now), false);
    assert.equal(canEdit({ ...base, kind: "image" }, now), false);
    assert.equal(canEdit({ ...base, createdAt: now - EDIT_WINDOW_MS - 1 }, now), false);
  });
});

describe("formatText", () => {
  it("negrita, cursiva, tachado y mono", () => {
    assert.deepEqual(formatText("hola *mundo* y _tú_ ~no~ ```code```"), [
      { t: "text", v: "hola " },
      { t: "bold", v: "mundo" },
      { t: "text", v: " y " },
      { t: "italic", v: "tú" },
      { t: "text", v: " " },
      { t: "strike", v: "no" },
      { t: "text", v: " " },
      { t: "mono", v: "code" },
    ]);
  });

  it("no toma 2*3*4 ni snake_case_name como formato", () => {
    assert.deepEqual(formatText("2*3*4 snake_case_name"), [{ t: "text", v: "2*3*4 snake_case_name" }]);
  });

  it("vuelve tocables solo los enlaces http(s) y sin la puntuación final", () => {
    assert.deepEqual(formatText("mira https://ejemplo.com/a_b_c. ok"), [
      { t: "text", v: "mira " },
      { t: "link", v: "https://ejemplo.com/a_b_c", href: "https://ejemplo.com/a_b_c" },
      { t: "text", v: ". ok" },
    ]);
    assert.deepEqual(formatText("javascript:alert(1)"), [{ t: "text", v: "javascript:alert(1)" }]);
    assert.equal(safeHref("javascript:alert(1)"), null);
  });
});

describe("datos de otras personas", () => {
  it("sanitizeExtraFields descarta tipos raros", () => {
    const out = sanitizeExtraFields({
      targetId: 55,
      emoji: "👍👍👍👍👍👍👍👍👍👍",
      options: ["a", 3, "b"],
      option: 1.5,
      amount: -9,
    });
    assert.deepEqual(out, { targetId: "55", options: ["a", "b"] });
    assert.deepEqual(sanitizeExtraFields({ amount: 1500.9, option: 2, emoji: "❤️" }), { amount: 1500, option: 2, emoji: "❤️" });
  });

  it("kindPreview para notificaciones", () => {
    assert.equal(kindPreview("payment", "pizza", { amount: 2500 }), "💸 " + (2500).toLocaleString("es") + " PPC · pizza");
    assert.equal(kindPreview("reaction", "", { emoji: "❤️" }), "Reaccionó ❤️");
  });
});

describe("searchMessages", () => {
  it("busca sin importar tildes ni mayúsculas, también en encuestas", () => {
    const list = [
      msg({ id: "1", body: "Mañana vamos a la CANCIÓN" }),
      msg({ id: "2", kind: "poll", body: "¿Dónde?", options: ["Parque", "Cancha"] }),
      msg({ id: "3", body: "nada" }),
    ];
    assert.deepEqual(searchMessages(list, "cancion"), ["1"]);
    assert.deepEqual(searchMessages(list, "canch"), ["2"]);
    assert.deepEqual(searchMessages(list, "  "), []);
  });
});

describe("encuestas del reto 3", () => {
  const base = { author: "them" as const, senderName: "ana", status: "delivered" as const, body: "" };
  const poll = { ...base, id: "p", kind: "poll" as const, body: "¿Qué pedimos?", options: ["Pizza", "Sushi", "Tacos"], createdAt: 1 };

  it("con varias respuestas cuenta cada opción y la última elección de cada uno gana", () => {
    const f = foldMessages([
      { ...poll, multi: true },
      { ...base, id: "v1", kind: "vote", targetId: "p", option: 0, picks: [0, 2], createdAt: 2 },
      { ...base, id: "v2", kind: "vote", author: "me", senderName: undefined, targetId: "p", option: 1, picks: [1, 2], createdAt: 3 },
      { ...base, id: "v3", kind: "vote", targetId: "p", option: 2, picks: [2], createdAt: 4 },
    ]);
    const t = pollTally(f, f.visible[0], 10);
    assert.deepEqual(t.counts, [0, 1, 2]);
    assert.equal(t.voters, 2);
    assert.deepEqual(t.minePicks, [1, 2]);
    assert.equal(t.closed, false);
  });

  it("una encuesta de una respuesta ignora picks de más", () => {
    const f = foldMessages([poll, { ...base, id: "v1", kind: "vote", targetId: "p", option: 1, picks: [0, 1, 2], createdAt: 2 }]);
    assert.deepEqual(pollTally(f, f.visible[0], 10).counts, [0, 1, 0]);
  });

  it("cierra por fecha y no cuenta votos después", () => {
    const f = foldMessages([
      { ...poll, closesAt: 5 },
      { ...base, id: "v1", kind: "vote", targetId: "p", option: 0, createdAt: 4 },
      { ...base, id: "v2", kind: "vote", senderName: "beto", targetId: "p", option: 1, createdAt: 6 },
    ]);
    const t = pollTally(f, f.visible[0], 7);
    assert.deepEqual(t.counts, [1, 0, 0]);
    assert.equal(t.closed, true);
  });

  it("solo quien la creó puede cerrarla ya", () => {
    const f = foldMessages([
      poll,
      { ...base, id: "c1", kind: "vote", senderName: "beto", targetId: "p", option: -2, createdAt: 2 },
      { ...base, id: "v1", kind: "vote", senderName: "beto", targetId: "p", option: 0, createdAt: 3 },
      { ...base, id: "c2", kind: "vote", targetId: "p", option: -2, createdAt: 4 },
      { ...base, id: "v2", kind: "vote", senderName: "carla", targetId: "p", option: 1, createdAt: 5 },
    ]);
    const t = pollTally(f, f.visible[0], 9);
    assert.deepEqual(t.counts, [1, 0, 0]);
    assert.equal(t.closed, true);
    assert.equal(t.closesAt, 4);
  });

  it("los campos nuevos se revisan al llegar", () => {
    const out = sanitizeExtraFields({ fwd: true, sticker: "si", multi: true, closesAt: -3, picks: [1, "x", 99, 2.5, 3], peaks: [0, 50, 300, "a"] });
    assert.equal(out.fwd, true);
    assert.equal(out.sticker, undefined);
    assert.equal(out.multi, true);
    assert.equal(out.closesAt, undefined);
    assert.deepEqual(out.picks, [1, 3]);
    assert.deepEqual(out.peaks, [4, 50, 100]);
  });
});
