import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  ackList,
  checkReminder,
  cleanQuickKey,
  dayStart,
  findByDate,
  matchQuick,
  mentionsMe,
  netFromStatus,
  quickQuery,
  rawBody,
  sanitizeState5,
  skipByMentions,
} from "./plus5-pure.ts";

describe("respuestas rápidas", () => {
  it("limpia el atajo", () => {
    assert.equal(cleanQuickKey("/Saludo"), "saludo");
    assert.equal(cleanQuickKey("buenas noches"), "buenas-noches");
    assert.equal(cleanQuickKey("x".repeat(21)), "");
    assert.equal(cleanQuickKey("<b>"), "");
  });
  it("detecta la barra solo al inicio y sin espacios", () => {
    assert.equal(quickQuery("/"), "");
    assert.equal(quickQuery("/sal"), "sal");
    assert.equal(quickQuery("/sal hola"), null);
    assert.equal(quickQuery("hola /sal"), null);
    assert.equal(quickQuery("/a/b"), null);
  });
  it("ordena: empiezan por la búsqueda y luego contienen", () => {
    const list = [{ k: "ok", t: "Dale" }, { k: "saludo", t: "Hola!" }, { k: "pasa", t: "saludos al clan" }];
    assert.deepEqual(matchQuick(list, "sa").map((r) => r.k), ["saludo", "pasa"]);
    assert.equal(matchQuick(list, "").length, 3);
  });
});

describe("estado app5", () => {
  it("limpia lo que llega", () => {
    const s = sanitizeState5({
      quick: [{ k: "Hola", t: "Hola!" }, { k: "hola", t: "repetido" }, { k: "", t: "x" }, { k: "vacío", t: "   " }, "basura"],
      mentionsOnly: ["g:12", "g:12", "juan", "g:abc"],
      lists: [{ id: "abc123", name: " Clan ", members: ["Said", "Said", "<x>", "Ana"] }, { id: "BAD!", name: "x", members: ["a"] }, { id: "zz", name: "Sin gente", members: [] }],
    });
    assert.deepEqual(s.quick, [{ k: "hola", t: "Hola!" }]);
    assert.deepEqual(s.mentionsOnly, ["g:12"]);
    assert.deepEqual(s.lists, [{ id: "abc123", name: "Clan", members: ["Said", "Ana"] }]);
    assert.deepEqual(sanitizeState5(null), { quick: [], mentionsOnly: [], lists: [] });
  });
});

describe("solo menciones", () => {
  it("reconoce @nick y @todos sin falsos positivos", () => {
    assert.equal(mentionsMe("hola @Said ven", "said"), true);
    assert.equal(mentionsMe("@todos a jugar", "said"), true);
    assert.equal(mentionsMe("hola @Saidx", "said"), false);
    assert.equal(mentionsMe("correo said@x.com", "said"), false);
    assert.equal(mentionsMe("hola said", "said"), false);
    assert.equal(mentionsMe("@mi.nick ok", "mi.nick"), true);
  });
  it("lee el cuerpo del JSON del servidor", () => {
    assert.equal(rawBody('{"kind":"text","body":"@Said hola"}'), "@Said hola");
    assert.equal(rawBody("texto plano"), "texto plano");
    assert.equal(rawBody(null), "");
  });
  it("calla solo los grupos marcados y sin mención", () => {
    const st = { quick: [], lists: [], mentionsOnly: ["g:1"] };
    assert.equal(skipByMentions(st, "g:1", '{"kind":"text","body":"hola"}', "Said"), true);
    assert.equal(skipByMentions(st, "g:1", '{"kind":"text","body":"hola @said"}', "Said"), false);
    assert.equal(skipByMentions(st, "g:2", "hola", "Said"), false);
  });
});

describe("saltar a una fecha", () => {
  const d = (y: number, m: number, day: number, h = 12) => new Date(y, m - 1, day, h).getTime();
  const msgs = [
    { id: "a", createdAt: d(2026, 12, 1) },
    { id: "b", createdAt: d(2026, 12, 3) },
    { id: "c", createdAt: d(2026, 12, 3, 18) },
    { id: "d", createdAt: d(2026, 12, 10) },
  ];
  it("encuentra el primer mensaje del día", () => {
    assert.deepEqual(findByDate(msgs, dayStart("2026-12-03")!), { id: "b", older: false, exact: true });
  });
  it("si ese día no hubo, el siguiente", () => {
    assert.deepEqual(findByDate(msgs, dayStart("2026-12-05")!), { id: "d", older: false, exact: false });
  });
  it("si es más viejo que lo cargado, el más viejo", () => {
    assert.deepEqual(findByDate(msgs, dayStart("2026-11-01")!), { id: "a", older: true, exact: false });
    assert.deepEqual(findByDate(msgs, dayStart("2026-12-01")!), { id: "a", older: false, exact: true });
  });
  it("fecha inválida o chat vacío", () => {
    assert.equal(dayStart("ayer"), null);
    assert.equal(findByDate([], 0), null);
  });
});

describe("mensaje importante", () => {
  it("cuenta cada persona una vez y no cuenta al autor", () => {
    const marks = [
      { who: "Ana", t: "ack", at: 5 },
      { who: "Ana", t: "ack", at: 9 },
      { who: "Said", t: "ack", at: 6 },
      { who: "Leo", t: "mv", at: 7 },
    ];
    assert.deepEqual(ackList(marks, "Said"), [{ who: "Ana", at: 5 }]);
  });
});

describe("recordatorio", () => {
  const now = 1_000_000_000_000;
  it("pide texto y una hora válida", () => {
    assert.match(checkReminder("", now + 3600_000, now), /Escribe/);
    assert.match(checkReminder("x", now + 60_000, now), /5 minutos/);
    assert.match(checkReminder("x", now + 61 * 86400_000, now), /60 días/);
    assert.equal(checkReminder("partida", now + 3600_000, now), "");
  });
});

describe("conexión", () => {
  it("distingue sin internet, servidor caído y bien", () => {
    assert.equal(netFromStatus(false, 200), "offline");
    assert.equal(netFromStatus(true, 0), "server");
    assert.equal(netFromStatus(true, 502), "server");
    assert.equal(netFromStatus(true, 200), "ok");
    assert.equal(netFromStatus(true, 404), "ok");
    assert.equal(netFromStatus(true, 401), "ok");
  });
});
