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

test("sell and context", () => {
  assert.deepEqual(parseIntent("sell half of my wif"), { kind: "sell", subject: "wif", pct: 50, amount: null });
  assert.deepEqual(parseIntent("sell all bonk"), { kind: "sell", subject: "bonk", pct: 100, amount: null });
  assert.deepEqual(parseIntent("sell 25% of jup"), { kind: "sell", subject: "jup", pct: 25, amount: null });
  assert.deepEqual(parseIntent("sell it"), { kind: "sell", subject: "it", pct: null, amount: null });
  assert.deepEqual(parseIntent("buy 0.1 SOL"), { kind: "buy", subject: "", amount: 0.1, unit: "sol" });
  assert.deepEqual(parseIntent("buy $5 worth"), { kind: "buy", subject: "", amount: 5, unit: "usdc" });
  assert.deepEqual(parseIntent("why is it moving"), { kind: "why", subject: "it" });
});

test("orders and cleanup", () => {
  assert.deepEqual(parseIntent("set stop loss WIF 20%"), { kind: "order", side: "sl", subject: "wif", pct: 20, priceUsd: null });
  assert.deepEqual(parseIntent("stop loss on bonk at 15 percent"), { kind: "order", side: "sl", subject: "bonk", pct: 15, priceUsd: null });
  assert.deepEqual(parseIntent("take profit on jup at $2"), { kind: "order", side: "tp", subject: "jup", pct: null, priceUsd: 2 });
  assert.deepEqual(parseIntent("set a stop loss 10%"), { kind: "order", side: "sl", subject: "", pct: 10, priceUsd: null });
  assert.deepEqual(parseIntent("clean up my wallet"), { kind: "cleanup" });
  assert.deepEqual(parseIntent("close empty accounts"), { kind: "cleanup" });
  assert.deepEqual(parseIntent("show my orders"), { kind: "orders" });
  assert.deepEqual(parseIntent("what's in my wallet"), { kind: "wallet" });
});

test("buy without amount", () => {
  assert.deepEqual(parseIntent("buy tesla"), { kind: "buy", subject: "tesla", amount: 0, unit: "sol" });
  assert.deepEqual(parseIntent("buy it"), { kind: "buy", subject: "", amount: 0, unit: "sol" });
});
