import assert from "node:assert/strict";
import test from "node:test";
import { shouldReturn } from "../foundation/back-swipe.ts";

test("a slow edge drag scales with the logical page width", () => {
  assert.equal(shouldReturn(105, 320, 0), true);
  assert.equal(shouldReturn(105, 390, 0), false);
});

test("release momentum accepts a short flick but rejects jitter and a reversed drag", () => {
  assert.equal(shouldReturn(20, 390, 0.4), true);
  assert.equal(shouldReturn(12, 390, Infinity), false);
  assert.equal(shouldReturn(200, 390, -0.6), false);
});
