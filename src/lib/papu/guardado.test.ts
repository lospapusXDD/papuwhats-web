import assert from "node:assert/strict";
import { test } from "node:test";
import { quitarClaves } from "./guardado.ts";

const guardar = (state: unknown) => JSON.stringify({ state, version: 0 });

test("quita la clave que quedó a medio código y deja lo demás igual", () => {
  const pending = { mode: "login", name: "zz", email: "z@x.co", code: "", tempToken: "tmp" };
  const raw = guardar({ accounts: [], sessionUserId: null, pending: { ...pending, password: "falsa-123" }, data: { a: 1 } });
  const limpio = quitarClaves(raw);
  assert.ok(limpio && !limpio.includes("falsa-123"));
  assert.deepEqual(JSON.parse(limpio), { state: { accounts: [], sessionUserId: null, pending, data: { a: 1 } }, version: 0 });
});

test("vacía claves en las cuentas guardadas", () => {
  const limpio = quitarClaves(guardar({ accounts: [{ id: "a", password: "falsa-123" }], pending: null }));
  assert.equal(JSON.parse(limpio!).state.accounts[0].password, "");
});

test("si no hay claves, no reescribe nada", () => {
  assert.equal(quitarClaves(null), null);
  assert.equal(quitarClaves("{roto \"password\""), null);
  assert.equal(quitarClaves(guardar({ accounts: [{ id: "a", password: "" }], pending: null })), null);
  assert.equal(quitarClaves(guardar({ accounts: [], pending: { name: "a", tempToken: "t" } })), null);
});
