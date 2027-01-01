import assert from "node:assert/strict";
import test from "node:test";
import {
  getActiveFullscreenElement,
  hasContainerFullscreenApi,
} from "../use-theater-fullscreen.ts";

test("hasContainerFullscreenApi detects standard, webkit, and unsupported iPhone elements", () => {
  assert.equal(hasContainerFullscreenApi(null), false);
  assert.equal(hasContainerFullscreenApi({} as HTMLElement), false);
  assert.equal(
    hasContainerFullscreenApi({
      requestFullscreen: () => Promise.resolve(),
    } as unknown as HTMLElement),
    true
  );
  assert.equal(
    hasContainerFullscreenApi({
      webkitRequestFullscreen: () => {},
    } as unknown as HTMLElement),
    true
  );
});

test("getActiveFullscreenElement checks standard and webkitFullscreenElement", () => {
  const el = { id: "stage" } as unknown as Element;
  assert.equal(getActiveFullscreenElement(null), null);
  assert.equal(
    getActiveFullscreenElement({ fullscreenElement: el } as unknown as Document),
    el
  );
  assert.equal(
    getActiveFullscreenElement({
      fullscreenElement: null,
      webkitFullscreenElement: el,
    } as unknown as Document),
    el
  );
});
