/** Device widths and the CSS scale that fits them into the pane (SPEC §9.4). */
export const DEVICES = [
  { id: 'desktop', label: 'Desktop', width: 1440 },
  { id: 'tablet', label: 'Tablet', width: 820 },
  { id: 'mobile', label: 'Mobile', width: 390 },
] as const;
export type DeviceId = (typeof DEVICES)[number]['id'];

export function deviceWidth(id: DeviceId): number {
  return DEVICES.find((d) => d.id === id)?.width ?? 1440;
}

/** The iframe keeps its layout width; the pane scales it down when narrower. Never scaled up. */
export function fitScale(paneWidth: number, width: number): number {
  if (paneWidth <= 0) return 1;
  return Math.min(1, paneWidth / width);
}

/** What the overlay must multiply its pins by so they keep their on-screen size. */
export function uiScaleFor(scale: number): number {
  return Math.round((1 / scale) * 1000) / 1000;
}
