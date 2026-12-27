import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { esMedioCifrado, juntarMensajes, mencionesVisibles, opcionesDeSobre, partirMedio } from "./e2ee-pure.ts";
import { sanitizeP4 } from "./extras.ts";

const LL = "#e2=" + "a".repeat(43) + "&h=" + "b".repeat(43) + "&m=image/jpeg";
const RUTA = "/papuwhats/media/AbCdEf0123456789xyz";

describe("cifrado: lo que se ve por fuera", () => {
  it("reacciones, votos y ediciones solo dicen que son de control", () => {
    for (const kind of ["reaction", "vote", "edit"]) assert.deepEqual(opcionesDeSobre(JSON.stringify({ kind, body: "@ana secreto", targetId: "1" })), { control: true });
  });
  it("saca las menciones y nada más del texto", () => {
    assert.deepEqual(opcionesDeSobre("hola @ana y @todos, escribe a x@correo.com"), { menciones: ["ana", "todos"] });
    assert.deepEqual(opcionesDeSobre("{esto no es json @beto"), { menciones: ["beto"] });
    assert.deepEqual(opcionesDeSobre("nada"), {});
  });
  it("ver una vez: el servidor ve el archivo pero no su llave", () => {
    const o = opcionesDeSobre(JSON.stringify({ kind: "video", once: true, body: "", mediaUrl: RUTA + LL }));
    assert.deepEqual(o, { una_vez: { kind: "video", ruta: RUTA } });
  });
  it("solo menciones lee a quién nombra un mensaje cifrado", () => {
    assert.equal(mencionesVisibles(JSON.stringify({ kind: "text", e2ee: 1, mentions: ["ana"], c: "x" })), "@ana");
    assert.equal(mencionesVisibles("normal"), "normal");
    assert.equal(mencionesVisibles(null), null);
  });
});

describe("cifrado: archivos y lecturas cortas", () => {
  it("reconoce solo llaves bien formadas", () => {
    assert.ok(esMedioCifrado(RUTA + LL));
    assert.ok(!esMedioCifrado(RUTA));
    assert.ok(!esMedioCifrado(RUTA + "#e2=corta&h=x&m=image/png"));
    assert.deepEqual(partirMedio(RUTA + LL), { ruta: RUTA, llave: LL });
    assert.deepEqual(partirMedio("https://x.co/a#b"), { ruta: "https://x.co/a#b", llave: "" });
  });
  it("los álbumes cifrados pasan la revisión", () => {
    assert.deepEqual(sanitizeP4({ t: "album", urls: [RUTA + LL, RUTA + LL] }), { t: "album", urls: [RUTA + LL, RUTA + LL] });
    assert.equal(sanitizeP4({ t: "album", urls: [RUTA + "#otra", RUTA + LL] }), undefined);
  });
  it("juntar no duplica, respeta borrados recientes y quita temporales", () => {
    const m = (id: string) => ({ id });
    assert.deepEqual(juntarMensajes([m("1"), m("2"), m("3"), m("4"), m("m_tmp")], [m("3"), m("5")]).map((x) => x.id), ["1", "2", "3", "5"]);
  });
});
