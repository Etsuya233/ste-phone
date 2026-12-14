import { strict as assert } from "node:assert";
import { test } from "node:test";
import { galleryWindow } from "./ui/use-gallery-window.ts";

test("gallery windows include partial visible rows and clamp the buffer to the group", () => {
  assert.deepEqual(galleryWindow(-67, 433, 100, 1000), { first: 0, end: 21 });
  assert.deepEqual(galleryWindow(20_135, 20_645, 100, 1000), { first: 597, end: 627 });
  assert.deepEqual(galleryWindow(32_999, 33_499, 100, 1000), { first: 981, end: 1000 });
});

test("distant gallery groups have no mounted rows", () => {
  assert.deepEqual(galleryWindow(-810, -310, 100, 1000), { first: 0, end: 0 });
  assert.deepEqual(galleryWindow(34_000, 34_500, 100, 1000), { first: 1000, end: 1000 });
});
