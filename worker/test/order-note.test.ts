import { test } from "node:test";
import assert from "node:assert/strict";
import { orderMinimumNote, usdAbout } from "../src/order-note.ts";

test("order minimum note", () => {
  assert.equal(orderMinimumNote(null), "Jupiter orders need at least $10 of the token.");
  assert.equal(orderMinimumNote(0), "You hold about $0, so this order can't be placed yet.");
  assert.equal(orderMinimumNote(0.18), "You hold about $0.18, so this order can't be placed yet.");
  assert.equal(orderMinimumNote(9.99), "You hold about $9.99, so this order can't be placed yet.");
  assert.equal(orderMinimumNote(10), "");
  assert.equal(orderMinimumNote(250), "");
  for (const v of [null, 0, 0.18, 9.99]) assert.ok(!/[—–]/.test(orderMinimumNote(v)));
});

test("usd about", () => {
  assert.equal(usdAbout(0.004), "less than $0.01");
  assert.equal(usdAbout(1.5), "$1.50");
});
