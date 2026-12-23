import { MOBILE_SURFACE_SIZE } from "../core/surface-size";

/** The phone a mobile document is framed in, in CSS pixels as the document sees it. */
export const PHONE_WIDTH = MOBILE_SURFACE_SIZE.width;
export const PHONE_HEIGHT = MOBILE_SURFACE_SIZE.height;
/** A short window stops shrinking the phone here and scrolls instead. */
export const PHONE_MIN_SCALE = 0.5;

export type FrameMode = "phone" | "full";

/**
 * Scale that fits the phone in the available space, never enlarging it. The
 * floor applies to the height only: the width always fits.
 */
export function phoneScale(
  availableWidth: number,
  availableHeight: number,
): number {
  const scale = Math.min(
    1,
    availableWidth / PHONE_WIDTH,
    Math.max(availableHeight / PHONE_HEIGHT, PHONE_MIN_SCALE),
  );
  // Nothing measurable (hidden or not laid out yet): keep full size.
  return scale > 0 ? scale : 1;
}

export function phoneScaleLabel(scale: number): string {
  const size = `Phone frame ${PHONE_WIDTH} × ${PHONE_HEIGHT}`;
  // Rounded down so that a reduced frame never reads as 100%.
  return scale < 1
    ? `${size}, shown at ${Math.floor(scale * 100)}%.`
    : `${size}.`;
}
