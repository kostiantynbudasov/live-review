/**
 * Keeps the slice list measured and settled (SPEC §9.1–9.3, §9.6, §9.8). Every trigger only
 * schedules; one frame reads everything, then hands the snapshot to the renderer, which writes.
 */
import type { PageMetrics, Positioning, Rect, SliceInfo, SliceStatus } from '@live-review/protocol';
import { measureSlice } from './measure';
import { classifyPositioning } from './positioning';
import { createFrameScheduler } from './scheduler';
import { discoverSlices, firstElementIn, type DiscoveredSlice } from './slices';

export interface TrackedSlice extends DiscoveredSlice {
  rect: Rect | null;
  status: SliceStatus;
  positioning: Positioning;
}

export interface Snapshot {
  slices: TrackedSlice[];
  settled: boolean;
  href: string;
  viewport: { width: number; height: number };
  page: PageMetrics;
  /** Bottom edge of sticky/fixed slices stuck at the top: the flow layer is clipped above it. */
  topInset: number;
  /** Viewport height minus the top edge of fixed slices on the bottom edge and sticky slices stuck there. */
  bottomInset: number;
}

export interface TrackerOptions {
  win: Window;
  onSlices(slices: SliceInfo[], settled: boolean, href: string): void;
  onLocation(href: string, title: string): void;
  onFrame(snapshot: Snapshot): void;
  onStats?(msPerFrame: number, frames: number): void;
  /** Quiet time after the last mutation before the list counts as settled (SPEC §8.4). */
  settleMs?: number;
}

export interface Tracker {
  start(): void;
  stop(): void;
  /** Ask for a frame (a pointer moved, state from the parent changed). */
  requestFrame(): void;
  /** Measure right now, before a click is hit-tested: a scroll may have moved every slice since the last frame. */
  measureNow(): void;
  /** Slices worth watching for JS-driven motion at ~10 Hz (SPEC §9.8 step 2). */
  setInterest(sliceIds: Iterable<string>): void;
  readonly snapshot: Snapshot | null;
}

const UNCHANGED_FRAMES_TO_STOP = 30;
const SAFETY_NET_MS = 100;

function sameRect(a: Rect | null, b: Rect | null): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return a.left === b.left && a.top === b.top && a.width === b.width && a.height === b.height;
}

function toInfo(s: TrackedSlice): SliceInfo {
  const info: SliceInfo = {
    sliceId: s.sliceId,
    sliceType: s.sliceType,
    index: s.index,
    status: s.status,
    positioning: s.positioning,
    via: s.via,
  };
  if (s.variation !== undefined) info.variation = s.variation;
  if (s.duplicates > 1) info.duplicates = s.duplicates;
  return info;
}

function rootOf(slice: DiscoveredSlice): Element | null {
  if (slice.elements[0]) return slice.elements[0];
  return slice.range ? firstElementIn(slice.range) : null;
}

export function createTracker(opts: TrackerOptions): Tracker {
  const { win } = opts;
  const doc = win.document;
  const settleMs = opts.settleMs ?? 300;

  let slices: TrackedSlice[] = [];
  let structural = true;
  let lastMutationAt = 0;
  let loadFired = doc.readyState === 'complete';
  let fontsReady = false;
  let lastSent = '';
  let lastPathname = win.location.pathname;
  let snapshot: Snapshot | null = null;
  let settleTimer: number | null = null;
  let interest = new Set<string>();
  let safetyTimer: number | null = null;
  let animating = false;
  let unchangedFrames = 0;
  let statFrames = 0;
  let statMs = 0;
  let running = false;

  /** Slices whose box must be re-read next frame even if off-screen (an observer said it changed). */
  const dirty = new Set<string>();
  const markDirty = (entries: { target: Element }[]) => {
    for (const e of entries) {
      const id = rootIds.get(e.target);
      if (id) dirty.add(id);
    }
    schedule();
  };
  const resizeObserver =
    typeof ResizeObserver === 'function' ? new ResizeObserver(markDirty) : null;
  const intersection =
    typeof IntersectionObserver === 'function'
      ? new IntersectionObserver((entries) => {
          for (const e of entries) {
            const id = rootIds.get(e.target);
            if (!id) continue;
            if (e.isIntersecting) visible.add(id);
            else visible.delete(id);
          }
          markDirty(entries);
        })
      : null;
  const visible = new Set<string>();
  const observed = new Set<Element>();
  /** Root element → slice id. A WeakMap, so the site's DOM is never written. */
  const rootIds = new WeakMap<Element, string>();

  function observeRoots() {
    for (const el of observed) {
      resizeObserver?.unobserve(el);
      intersection?.unobserve(el);
    }
    observed.clear();
    for (const s of slices) {
      for (const el of s.elements) {
        rootIds.set(el, s.sliceId);
        resizeObserver?.observe(el);
        intersection?.observe(el);
        observed.add(el);
      }
      if (s.via === 'markers') visible.add(s.sliceId); // no root to observe: always measured
    }
  }

  /** Scroll-driven animations stay "running" forever; the 30-unchanged-frames rule stops the loop for them. */
  function hasRunningAnimationInSlices(): boolean {
    for (const a of doc.getAnimations?.() ?? []) {
      const target = (a.effect as KeyframeEffect | null)?.target as Element | null;
      if (a.playState !== 'running' || !target) continue;
      for (const s of slices) {
        if (s.elements.some((el) => el.contains(target)) || s.range?.intersectsNode(target))
          return true;
      }
    }
    return false;
  }

  function frame(now: number) {
    if (!running) return;
    const t0 = win.performance.now();
    const prevScrollY = snapshot?.page.scrollY ?? win.scrollY;
    const prevScrollX = snapshot?.page.scrollX ?? win.scrollX;

    // ---- reads
    const structuralFrame = structural;
    if (structural) {
      structural = false;
      const prev = new Map(slices.map((s) => [s.sliceId, s]));
      slices = discoverSlices(doc).map((d) => {
        const root = rootOf(d);
        const positioning = root ? classifyPositioning(root, win) : 'flow';
        const old = prev.get(d.sliceId);
        return { ...d, rect: old?.rect ?? null, status: old?.status ?? 'hidden', positioning };
      });
      observeRoots();
    }
    const viewport = { width: win.innerWidth, height: win.innerHeight };
    const page: PageMetrics = {
      scrollX: win.scrollX,
      scrollY: win.scrollY,
      docWidth: Math.max(doc.documentElement.scrollWidth, doc.body?.scrollWidth ?? 0),
      docHeight: Math.max(doc.documentElement.scrollHeight, doc.body?.scrollHeight ?? 0),
    };
    const ctx = { viewportHeight: viewport.height, docHeight: page.docHeight };
    const dx = page.scrollX - prevScrollX;
    const dy = page.scrollY - prevScrollY;
    let changed = false;
    for (const s of slices) {
      if (
        structuralFrame ||
        visible.has(s.sliceId) ||
        dirty.has(s.sliceId) ||
        s.rect === null ||
        s.positioning !== 'flow'
      ) {
        const m = measureSlice(s, ctx);
        if (!sameRect(m.rect, s.rect) || m.status !== s.status) changed = true;
        s.rect = m.rect;
        s.status = m.status;
      } else if (s.rect && (dx !== 0 || dy !== 0)) {
        // Off-screen flow slice: shift the last box by the scroll delta instead of reading layout.
        s.rect = { ...s.rect, left: s.rect.left - dx, top: s.rect.top - dy };
      }
    }
    dirty.clear();
    let topInset = 0;
    let bottomInset = 0;
    for (const s of slices) {
      if (s.positioning === 'flow' || !s.rect) continue;
      const bottom = s.rect.top + s.rect.height;
      if (s.rect.top <= 1) topInset = Math.max(topInset, bottom);
      // A sticky slice past the bottom edge may just be scrolling in from below: only stuck counts.
      else if (
        s.positioning === 'fixed'
          ? bottom >= viewport.height - 1
          : Math.abs(bottom - viewport.height) <= 1
      )
        bottomInset = Math.max(bottomInset, viewport.height - s.rect.top);
    }
    const quiet = now - lastMutationAt >= settleMs;
    const settled = loadFired && fontsReady && quiet;
    const href = win.location.href;

    // ---- report
    const infos = slices.map(toInfo);
    const key = JSON.stringify([settled, href, infos]);
    if (key !== lastSent) {
      lastSent = key;
      opts.onSlices(infos, settled, href);
    }
    if (win.location.pathname !== lastPathname) {
      lastPathname = win.location.pathname;
      opts.onLocation(href, doc.title);
    }
    snapshot = { slices, settled, href, viewport, page, topInset, bottomInset };
    opts.onFrame(snapshot);

    // ---- loops (SPEC §9.8)
    if (!settled && loadFired && fontsReady && !quiet && settleTimer === null) {
      settleTimer = win.setTimeout(
        () => {
          settleTimer = null;
          schedule();
        },
        settleMs - (now - lastMutationAt) + 1,
      );
    }
    unchangedFrames = changed ? 0 : unchangedFrames + 1;
    if (animating) {
      if (!hasRunningAnimationInSlices() || unchangedFrames >= UNCHANGED_FRAMES_TO_STOP)
        animating = false;
      else schedule();
    }
    // Only while an interesting slice is on screen: zero timers and zero rAF otherwise (SPEC §9.8).
    const interestOnScreen = [...interest].some((id) => {
      const s = slices.find((x) => x.sliceId === id);
      return (
        s?.status === 'visible' &&
        s.rect !== null &&
        s.rect.top < viewport.height &&
        s.rect.top + s.rect.height > 0
      );
    });
    if (
      interestOnScreen &&
      doc.visibilityState === 'visible' &&
      !animating &&
      safetyTimer === null
    ) {
      safetyTimer = win.setTimeout(() => {
        safetyTimer = null;
        schedule();
      }, SAFETY_NET_MS);
    }

    const dt = win.performance.now() - t0;
    statFrames++;
    statMs += dt;
    if (opts.onStats && statFrames % 30 === 0) opts.onStats(statMs / statFrames, statFrames);
  }

  const scheduler = createFrameScheduler(win, frame);
  const schedule = () => {
    if (running && doc.visibilityState !== 'hidden') scheduler.schedule();
  };
  const onMutation = () => {
    structural = true;
    lastMutationAt = win.performance.now();
    schedule();
  };
  const mutations = new MutationObserver(onMutation);
  const onAnimationStart = () => {
    if (!animating) {
      animating = true;
      unchangedFrames = 0;
      schedule();
    }
  };
  const onAnimationEnd = () => {
    structural = true; // an ended transform may have changed what "fixed" means
    schedule();
  };
  const onLoad = (e: Event) => {
    if (e.target === doc || e.target === win) loadFired = true;
    schedule();
  };
  const onVisibility = () => {
    if (doc.visibilityState === 'hidden') scheduler.cancel();
    else schedule();
  };

  return {
    start() {
      if (running) return;
      running = true;
      loadFired = loadFired || doc.readyState === 'complete';
      lastMutationAt = win.performance.now();
      if (doc.body)
        mutations.observe(doc.body, { childList: true, subtree: true, characterData: true });
      if (resizeObserver) resizeObserver.observe(doc.documentElement);
      win.addEventListener('scroll', schedule, { capture: true, passive: true });
      win.addEventListener('resize', schedule);
      doc.addEventListener('load', onLoad, true);
      if (!loadFired) win.addEventListener('load', onLoad);
      doc.addEventListener('transitionrun', onAnimationStart, true);
      doc.addEventListener('animationstart', onAnimationStart, true);
      doc.addEventListener('transitionend', onAnimationEnd, true);
      doc.addEventListener('animationend', onAnimationEnd, true);
      doc.addEventListener('visibilitychange', onVisibility);
      const fonts = (doc as Document & { fonts?: FontFaceSet }).fonts;
      if (fonts) {
        fonts.ready.then(() => {
          fontsReady = true;
          schedule();
        });
        fonts.addEventListener('loadingdone', schedule);
      } else {
        fontsReady = true;
      }
      schedule();
    },
    stop() {
      running = false;
      scheduler.cancel();
      mutations.disconnect();
      resizeObserver?.disconnect();
      intersection?.disconnect();
      win.removeEventListener('scroll', schedule, true);
      win.removeEventListener('resize', schedule);
      doc.removeEventListener('load', onLoad, true);
      win.removeEventListener('load', onLoad);
      doc.removeEventListener('transitionrun', onAnimationStart, true);
      doc.removeEventListener('animationstart', onAnimationStart, true);
      doc.removeEventListener('transitionend', onAnimationEnd, true);
      doc.removeEventListener('animationend', onAnimationEnd, true);
      doc.removeEventListener('visibilitychange', onVisibility);
      if (settleTimer !== null) win.clearTimeout(settleTimer);
      if (safetyTimer !== null) win.clearTimeout(safetyTimer);
    },
    requestFrame: schedule,
    measureNow() {
      if (!running) return;
      scheduler.cancel();
      frame(win.performance.now());
    },
    setInterest(ids) {
      const next = new Set(ids);
      const grew = [...next].some((id) => !interest.has(id));
      interest = next;
      if (grew) schedule();
    },
    get snapshot() {
      return snapshot;
    },
  };
}
