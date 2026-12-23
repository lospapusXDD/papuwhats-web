import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  dueReminders,
  exportLine,
  firstUrl,
  groupSummary,
  inWindow,
  jumboCount,
  parseHhmm,
  rpsState,
  sanitizeGroupSettings,
  sanitizeState4,
  slowWait,
  togglePinned,
  tttState,
  EMPTY_STATE4,
} from "./plus4-pure.ts";
import { sanitizeExtraFields, sanitizeP4 } from "./extras.ts";

describe("reto 4 · p4", () => {
  it("acepta un álbum de rutas del servidor y rechaza links raros", () => {
    assert.deepEqual(sanitizeP4({ t: "album", urls: ["/papuwhats/media/a1", "/papuwhats/media/b2", "javascript:alert(1)"] }), { t: "album", urls: ["/papuwhats/media/a1", "/papuwhats/media/b2"] });
    assert.equal(sanitizeP4({ t: "album", urls: ["/papuwhats/media/a1"] }), undefined);
  });
  it("valida ubicación, dado y pedido de PPC", () => {
    assert.equal(sanitizeP4({ t: "loc", lat: 200, lng: 0 }), undefined);
    assert.deepEqual(sanitizeP4({ t: "loc", lat: 4.6, lng: -74.08 }), { t: "loc", lat: 4.6, lng: -74.08, label: undefined });
    assert.equal(sanitizeP4({ t: "dice", v: 9 }), undefined);
    assert.deepEqual(sanitizeP4({ t: "ppcreq", amount: 500.7, note: "pizza" }), { t: "ppcreq", amount: 500, note: "pizza" });
    assert.equal(sanitizeP4({ t: "nada" }), undefined);
  });
  it("lee once, auto, fx y p4 de un mensaje", () => {
    const x = sanitizeExtraFields({ once: true, auto: true, fx: "fire", p4: { t: "round" } });
    assert.equal(x.once, true);
    assert.equal(x.auto, true);
    assert.equal(x.fx, "fire");
    assert.deepEqual(x.p4, { t: "round" });
    assert.equal(sanitizeExtraFields({ fx: "boom" }).fx, undefined);
  });
});

describe("reto 4 · utilidades", () => {
  it("emojis grandes solo con 1 a 3 emojis", () => {
    assert.equal(jumboCount("😂"), 1);
    assert.equal(jumboCount("🔥🔥🔥"), 3);
    assert.equal(jumboCount("🔥🔥🔥🔥"), 0);
    assert.equal(jumboCount("hola 😂"), 0);
    assert.equal(jumboCount("123"), 0);
    assert.equal(jumboCount("👨‍👩‍👧"), 1);
  });
  it("encuentra el primer link", () => {
    assert.equal(firstUrl("mira https://papus.co/x?a=1, está bueno"), "https://papus.co/x?a=1");
    assert.equal(firstUrl("sin link"), null);
  });
  it("tres en raya: turnos, ganador y jugadas inválidas", () => {
    const moves = [
      { who: "ana", cell: 0 },
      { who: "ana", cell: 1 },
      { who: "beto", cell: 4 },
      { who: "carla", cell: 5 },
      { who: "ana", cell: 1 },
      { who: "beto", cell: 4 },
      { who: "beto", cell: 8 },
      { who: "ana", cell: 2 },
    ];
    const st = tttState("ana", undefined, moves);
    assert.equal(st.o, "beto");
    assert.equal(st.winner, "X");
    assert.deepEqual(st.line, [0, 1, 2]);
    assert.equal(tttState("ana", "beto", [{ who: "ana", cell: 0 }, { who: "carla", cell: 1 }]).board[1], null);
  });
  it("piedra, papel o tijera", () => {
    assert.equal(rpsState("ana", undefined, [{ who: "ana", pick: 0 }, { who: "beto", pick: 2 }]).result, "challenger");
    assert.equal(rpsState("ana", undefined, [{ who: "ana", pick: 0 }, { who: "beto", pick: 1 }]).result, "rival");
    assert.equal(rpsState("ana", undefined, [{ who: "ana", pick: 1 }, { who: "beto", pick: 1 }]).result, "draw");
    assert.equal(rpsState("ana", "beto", [{ who: "carla", pick: 1 }]).result, "pending");
  });
  it("no molestar cruzando la medianoche", () => {
    assert.equal(inWindow(23 * 60, 1320, 420), true);
    assert.equal(inWindow(3 * 60, 1320, 420), true);
    assert.equal(inWindow(12 * 60, 1320, 420), false);
    assert.equal(parseHhmm("07:30"), 450);
    assert.equal(parseHhmm("25:00"), null);
  });
  it("fijar máximo 3 chats", () => {
    let s = { ...EMPTY_STATE4 };
    for (const c of ["a", "b", "c"]) s = togglePinned(s, c).next;
    assert.equal(togglePinned(s, "d").error?.includes("3"), true);
    assert.deepEqual(togglePinned(s, "b").next.pinned, ["c", "a"]);
  });
  it("limpia el estado guardado", () => {
    const st = sanitizeState4({ pinned: ["a", "a", 3, "b", "c", "d"], locks: { x: "nohash", y: "a".repeat(64) }, tones: { z: "pop", w: "<script>" }, folders: [{ name: "Clan", chats: ["a"] }, { name: "" }], saver: "yes" });
    assert.deepEqual(st.pinned, ["a", "b", "c"]);
    assert.deepEqual(Object.keys(st.locks), ["y"]);
    assert.deepEqual(st.tones, { z: "pop" });
    assert.equal(st.folders.length, 1);
    assert.equal(st.saver, false);
  });
  it("recordatorios vencidos", () => {
    const r = dueReminders([{ id: "1", chatId: "a", messageId: "1", text: "x", at: 5 }, { id: "2", chatId: "a", messageId: "2", text: "y", at: 50 }], 10);
    assert.equal(r.due.length, 1);
    assert.equal(r.rest.length, 1);
  });
  it("modo lento y ajustes de grupo", () => {
    assert.equal(slowWait(30, 1000, 11_000), 20);
    assert.equal(slowWait(30, 1000, 40_000), 0);
    assert.deepEqual(sanitizeGroupSettings({ send_policy: "admins", slow_seconds: 7, join_approval: true }), { send_policy: "admins", info_policy: "admins", slow_seconds: 0, welcome: "", join_approval: true });
  });
  it("resumen y exportar", () => {
    const base = { status: "read", body: "hola" } as const;
    const msgs = [
      { ...base, id: "1", author: "me", kind: "text", createdAt: Date.UTC(2026, 0, 1, 15) },
      { ...base, id: "2", author: "them", senderName: "beto", kind: "text", createdAt: Date.UTC(2026, 0, 1, 16) },
      { ...base, id: "3", author: "them", senderName: "beto", kind: "image", body: "Imagen", createdAt: Date.UTC(2026, 0, 1, 16) },
    ] as any[];
    const s = groupSummary(msgs, "ana");
    assert.equal(s.total, 3);
    assert.deepEqual(s.ranking[0], ["beto", 2]);
    assert.equal(s.media, 1);
    assert.match(exportLine(msgs[2], "ana", "Clan"), /beto: \[foto\]$/);
  });
});
