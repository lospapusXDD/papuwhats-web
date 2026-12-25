import { test } from "node:test";
import assert from "node:assert/strict";
import { parseNavidad, countSpheres, inSeason, isNavidadActive } from "./navidad.ts";

test("lee JSON dañado sin romper", () => {
  assert.deepEqual(parseNavidad("{no").esferas, []);
  assert.equal(parseNavidad(null).nieve, true);
  assert.equal(parseNavidad("[1,2]").nieve, true);
});

test("conserva pb y nieve false", () => {
  const s = parseNavidad('{"esferas":["pb1","pw3","pb1"],"nieve":false,"otro":1}');
  assert.deepEqual(s.esferas, ["pb1", "pw3"]);
  assert.equal(s.nieve, false);
  assert.equal(s.otro, 1);
});

test("cuenta únicas válidas", () => {
  assert.equal(countSpheres(["pb1", "pw3", "pw3", "xx"]), 2);
});

test("temporada 24 dic a 6 ene en Bogotá", () => {
  assert.equal(inSeason(new Date("2026-12-25T01:00:00Z")), true); // 24 dic 8 PM Bogotá
  assert.equal(inSeason(new Date("2026-12-24T04:00:00Z")), false); // 23 dic 11 PM Bogotá
  assert.equal(inSeason(new Date("2027-01-07T04:00:00Z")), true); // 6 ene 11 PM Bogotá
  assert.equal(inSeason(new Date("2027-01-07T06:00:00Z")), false); // 7 ene 1 AM Bogotá
  assert.equal(isNavidadActive("?navidad=1", new Date("2026-06-01T12:00:00Z")), true);
  assert.equal(isNavidadActive("?navidad=0", new Date("2026-12-25T12:00:00Z")), false);
});
