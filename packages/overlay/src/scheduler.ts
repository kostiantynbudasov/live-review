/** Coalesces any number of triggers into one callback per animation frame (SPEC §9.3). */
export interface FrameScheduler {
  schedule(): void;
  cancel(): void;
  readonly pending: boolean;
}

export function createFrameScheduler(win: Window, run: (now: number) => void): FrameScheduler {
  let handle: number | null = null;
  return {
    schedule() {
      if (handle !== null) return;
      handle = win.requestAnimationFrame((now) => {
        handle = null;
        run(now);
      });
    },
    cancel() {
      if (handle !== null) win.cancelAnimationFrame(handle);
      handle = null;
    },
    get pending() {
      return handle !== null;
    },
  };
}
