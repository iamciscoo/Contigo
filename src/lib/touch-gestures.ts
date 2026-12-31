export type SwipeAxis = "x" | "y" | null;
export type SwipeStep = -1 | 0 | 1;

export interface SwipeCommitOptions {
  minDistance?: number;
  minFlickDistance?: number;
  minVelocity?: number;
}

/**
 * Smooth exponential damping so touch drags feel weighted instead of hitting a hard stop.
 */
export function applyRubberBand(delta: number, maxOffset = 96): number {
  if (delta === 0 || maxOffset <= 0) return 0;
  const sign = delta < 0 ? -1 : 1;
  const abs = Math.abs(delta);
  return sign * maxOffset * (1 - Math.exp(-abs / (maxOffset * 1.35)));
}

/**
 * Lock swipe axis only once pointer movement passes threshold; favors vertical scroll on ambiguous diagonals.
 */
export function resolveSwipeAxis(
  dx: number,
  dy: number,
  lockThreshold = 10
): SwipeAxis {
  const absX = Math.abs(dx);
  const absY = Math.abs(dy);
  if (absX < lockThreshold && absY < lockThreshold) return null;
  if (absX > absY * 1.15) return "x";
  return "y";
}

/**
 * Decide whether a horizontal drag commits to next (+1), previous (-1), or snaps back (0).
 * Swiping left (dx < 0) advances to next (+1); swiping right (dx > 0) moves to previous (-1).
 */
export function resolveSwipeStep(
  dx: number,
  elapsedMs: number,
  options: SwipeCommitOptions = {}
): SwipeStep {
  const {
    minDistance = 52,
    minFlickDistance = 20,
    minVelocity = 0.28,
  } = options;
  const absX = Math.abs(dx);
  if (absX === 0) return 0;

  const velocity = absX / Math.max(elapsedMs, 1);
  const committed =
    absX >= minDistance || (absX >= minFlickDistance && velocity >= minVelocity);
  if (!committed) return 0;

  return dx < 0 ? 1 : -1;
}
