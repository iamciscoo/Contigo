import assert from "node:assert/strict";
import test from "node:test";
import {
  applyRubberBand,
  resolveSwipeAxis,
  resolveSwipeStep,
} from "../touch-gestures.ts";

test("applyRubberBand preserves sign, handles zero, and smoothly caps extreme drags", () => {
  assert.equal(applyRubberBand(0), 0);

  const smallPos = applyRubberBand(24, 90);
  const largePos = applyRubberBand(400, 90);
  assert.ok(smallPos > 0 && smallPos < 24);
  assert.ok(largePos > smallPos && largePos < 90);

  const smallNeg = applyRubberBand(-24, 90);
  assert.equal(Number(smallNeg.toFixed(6)), Number((-smallPos).toFixed(6)));
});

test("resolveSwipeAxis waits for threshold and prioritizes vertical scroll on diagonals", () => {
  assert.equal(resolveSwipeAxis(4, 3), null);
  assert.equal(resolveSwipeAxis(22, 6), "x");
  assert.equal(resolveSwipeAxis(-25, 10), "x");
  assert.equal(resolveSwipeAxis(12, 12), "y");
  assert.equal(resolveSwipeAxis(8, 26), "y");
});

test("resolveSwipeStep commits on distance or fast flick and ignores small slow drags", () => {
  assert.equal(resolveSwipeStep(0, 100), 0);
  assert.equal(resolveSwipeStep(-18, 240), 0);
  assert.equal(resolveSwipeStep(-60, 420), 1);
  assert.equal(resolveSwipeStep(64, 400), -1);
  // Quick flick shorter than distance threshold still commits.
  assert.equal(resolveSwipeStep(-26, 60), 1);
  assert.equal(resolveSwipeStep(28, 70), -1);
  // Sub-minimum tap jitter never commits even if fast.
  assert.equal(resolveSwipeStep(-10, 15), 0);
});
