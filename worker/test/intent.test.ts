import { test } from "node:test";
import assert from "node:assert/strict";
import { parseIntent } from "../src/intent.ts";

test("why questions", () => {
  assert.deepEqual(parseIntent("Hey Tomo, why did BONK pump?"), { kind: "why", subject: "bonk" });
  assert.deepEqual(parseIntent("why is wif dumping"), { kind: "why", subject: "wif" });
  assert.deepEqual(parseIntent("what happened to jup"), { kind: "why", subject: "jup" });
});

test("price questions", () => {
  assert.deepEqual(parseIntent("what's tesla stock at"), { kind: "price", subject: "tesla stock" });
  assert.deepEqual(parseIntent("how is nvidia doing"), { kind: "price", subject: "nvidia" });
  assert.deepEqual(parseIntent("SKR"), { kind: "price", subject: "skr" });
});

test("buy commands", () => {
  assert.deepEqual(parseIntent("buy 0.1 sol of bonk"), { kind: "buy", subject: "bonk", amount: 0.1, unit: "sol" });
  assert.deepEqual(parseIntent("buy $10 of tesla"), { kind: "buy", subject: "tesla", amount: 10, unit: "usdc" });
  assert.deepEqual(parseIntent("buy twenty dollars of nvidia"), { kind: "buy", subject: "nvidia", amount: 20, unit: "usdc" });
});

test("watch and movers", () => {
  assert.deepEqual(parseIntent("watch jup"), { kind: "watch", subject: "jup" });
  assert.deepEqual(parseIntent("add pyth to my watchlist"), { kind: "watch", subject: "pyth" });
  assert.deepEqual(parseIntent("what's moving"), { kind: "movers" });
});
