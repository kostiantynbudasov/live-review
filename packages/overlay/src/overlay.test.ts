import type { FromOverlay } from '@live-review/protocol';
import pageSizedGap from '../../../tests/fixtures/harness/page-sized-gap.html?raw';
import { startOverlay, type OverlayHandle } from './overlay';

// The review app is played by a real iframe window on this origin (see connect.test.ts).
const TRUSTED = location.origin;
const PAGE = `
<style>body{margin:0} section{width:600px}</style>
<div id="zone">
  <section data-slice-id="hero$1" data-slice-type="hero" style="height:200px;background:#eee">hero <a id="link" href="#clicked">link</a></section>
  <section data-slice-id="mixed_cards$2" data-slice-type="mixed_cards" style="height:150px;background:#ddd">cards <input id="field"></section>
  <section data-slice-id="card_grid$3" data-slice-type="card_grid" style="height:150px;background:#ccc">grid</section>
</div>`;

const ack = { type: 'lr:ack', protocol: 1, mode: 'browse', uiScale: 1 };
const inMixed = { kind: 'slice', sliceId: 'mixed_cards$2', xRatio: 0.5, yRatio: 0.5 } as const;
const pin = {
  threadId: 't1',
  anchor: inMixed,
  label: 'Thread 1 by Anna',
  badge: 'A1',
  color: '#ff0066',
  resolved: false,
  selected: false,
};

interface Harness {
  overlay: OverlayHandle;
  posted: FromOverlay[];
  send(msg: unknown): void;
  frame(): Promise<void>;
  shadow(): ShadowRoot;
  destroy(): void;
}

function setup(): Harness {
  document.body.innerHTML = PAGE;
  const iframe = document.createElement('iframe');
  document.body.append(iframe);
  const parent = iframe.contentWindow!;
  const posted: FromOverlay[] = [];
  parent.addEventListener('message', (e) => posted.push(e.data as FromOverlay));
  const overlay = startOverlay({ win: window, trustedOrigin: TRUSTED, build: 'test', parent });
  return {
    overlay,
    posted,
    send: (data) =>
      window.dispatchEvent(new MessageEvent('message', { data, origin: TRUSTED, source: parent })),
    frame: () =>
      new Promise((r) =>
        requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 30))),
      ),
    shadow: () => document.querySelector('live-review-overlay')!.shadowRoot!,
    destroy() {
      overlay.destroy();
      iframe.remove();
      document.body.innerHTML = '';
    },
  };
}

const inside = (inner: DOMRect, outer: DOMRect) =>
  inner.left >= outer.left - 0.5 &&
  inner.top >= outer.top - 0.5 &&
  inner.right <= outer.right + 0.5 &&
  inner.bottom <= outer.bottom + 0.5;
const box = (sel: string, root: ParentNode = document) =>
  root.querySelector(sel)!.getBoundingClientRect();
const move = (x: number, y: number) =>
  document.body.dispatchEvent(
    new PointerEvent('pointermove', { clientX: x, clientY: y, bubbles: true, composed: true }),
  );

let h: Harness;
beforeEach(() => {
  h = setup();
});
afterEach(() => h.destroy());

describe('[spec 8.2] handshake', () => {
  it('posts lr:ready first and lr:slices only after the ack, with every slice via attribute', async () => {
    await h.frame();
    expect(h.posted.map((m) => m.type)).toEqual(['lr:ready']);
    expect(h.posted[0]).toMatchObject({
      type: 'lr:ready',
      protocol: 1,
      build: 'test',
      href: location.href,
    });
    h.send(ack);
    await h.frame();
    const slices = h.posted.find((m) => m.type === 'lr:slices');
    expect(slices).toMatchObject({ type: 'lr:slices' });
    expect(
      (slices as Extract<FromOverlay, { type: 'lr:slices' }>).slices.map((s) => [
        s.sliceId,
        s.via,
        s.status,
      ]),
    ).toEqual([
      ['hero$1', 'attribute', 'visible'],
      ['mixed_cards$2', 'attribute', 'visible'],
      ['card_grid$3', 'attribute', 'visible'],
    ]);
    expect(document.documentElement.dataset.review).toBeUndefined(); // the site, not the overlay, sets that
  });

  it('settles once the DOM has been quiet for 300 ms after load and fonts', async () => {
    h.send(ack);
    await h.frame();
    await new Promise((r) => setTimeout(r, 400));
    const last = [...h.posted].reverse().find((m) => m.type === 'lr:slices') as Extract<
      FromOverlay,
      { type: 'lr:slices' }
    >;
    expect(last.settled).toBe(true);
  });
});

describe('[spec 9.5] [spec 10.4] drawing', () => {
  it('draws a pin inside its slice box, and the pin follows the slice when it moves', async () => {
    h.send(ack);
    h.send({ type: 'lr:set-pins', pins: [pin] });
    await h.frame();
    const pinEl = h.shadow().querySelector('[data-lr=pin]')!;
    expect(pinEl.getAttribute('aria-label')).toBe('Thread 1 by Anna');
    expect(pinEl.textContent).toBe('A1');
    expect(inside(pinEl.getBoundingClientRect(), box('[data-slice-id="mixed_cards$2"]'))).toBe(
      true,
    );
    // Simulated edit: move Mixed cards above Hero.
    const zone = document.getElementById('zone')!;
    zone.prepend(zone.children[1]!);
    await h.frame();
    const after = pinEl.getBoundingClientRect();
    expect(inside(after, box('[data-slice-id="mixed_cards$2"]'))).toBe(true);
    expect(after.top).toBeLessThan(box('[data-slice-id="hero$1"]').top);
  });

  it('does not draw a pin whose slice is gone (orphaned) or hidden, and brings it back on reset', async () => {
    h.send(ack);
    h.send({ type: 'lr:set-pins', pins: [pin] });
    await h.frame();
    const mixed = document.querySelector('[data-slice-id="mixed_cards$2"]') as HTMLElement;
    mixed.style.display = 'none';
    await h.frame();
    expect(h.shadow().querySelector('[data-lr=pin]')).toBeNull();
    mixed.style.display = '';
    await h.frame();
    expect(h.shadow().querySelector('[data-lr=pin]')).not.toBeNull();
    mixed.remove();
    await h.frame();
    expect(h.shadow().querySelector('[data-lr=pin]')).toBeNull();
  });

  it('[spec 10.3] draws no pin for a slice it cannot locate, even from a message with the old pageRatios', async () => {
    document.body.insertAdjacentHTML('beforeend', pageSizedGap);
    const onGap = { kind: 'slice', sliceId: 'resource_links$dddd', xRatio: 0.5, yRatio: 0.5 };
    h.send(ack);
    h.send({
      type: 'lr:set-pins',
      pins: [{ ...pin, anchor: onGap, pageRatios: { xRatio: 0.5, yRatio: 0.05 } }],
    });
    await h.frame();
    const reported = [...h.posted].reverse().find((m) => m.type === 'lr:slices') as Extract<
      FromOverlay,
      { type: 'lr:slices' }
    >;
    expect(reported.slices.find((s) => s.sliceId === 'resource_links$dddd')?.status).toBe(
      'unlocatable',
    );
    expect(h.shadow().querySelectorAll('[data-lr=pin]')).toHaveLength(0);
  });

  it('[spec 10.6] a pin outside every slice (page anchor) is still drawn dashed at its page position', async () => {
    h.send(ack);
    h.send({
      type: 'lr:set-pins',
      pins: [{ ...pin, anchor: { kind: 'page', xRatio: 0.9, yRatio: 0.5 } }],
    });
    await h.frame();
    const pinEl = h.shadow().querySelector('[data-lr=pin]');
    expect(pinEl?.getAttribute('data-approximate')).toBe('true');
    expect(getComputedStyle(pinEl!).borderStyle).toBe('dashed');
    const r = pinEl!.getBoundingClientRect();
    const doc = document.documentElement;
    const x = 0.9 * Math.max(doc.scrollWidth, document.body.scrollWidth) - window.scrollX;
    const y = 0.5 * Math.max(doc.scrollHeight, document.body.scrollHeight) - window.scrollY;
    expect(r.left).toBeLessThanOrEqual(x);
    expect(r.right).toBeGreaterThanOrEqual(x);
    expect(r.top).toBeLessThanOrEqual(y);
    expect(r.bottom).toBeGreaterThanOrEqual(y);
  });

  it('shows a hover highlight with the chip "Mixed cards · 2" in browse mode, and the chip click selects the slice', async () => {
    h.send(ack);
    await h.frame();
    const target = box('[data-slice-id="mixed_cards$2"]');
    move(target.left + 50, target.top + 50);
    await h.frame();
    const chip = h.shadow().querySelector('[data-lr=chip]') as HTMLButtonElement;
    expect(chip.textContent).toBe('Mixed cards · 2');
    expect(
      inside(h.shadow().querySelector('[data-lr=highlight]')!.getBoundingClientRect(), target),
    ).toBe(true);
    chip.click();
    await h.frame();
    expect(h.posted).toContainEqual({ type: 'lr:select-slice', sliceId: 'mixed_cards$2' });
    const pointer = [...h.posted].reverse().find((m) => m.type === 'lr:pointer') as Extract<
      FromOverlay,
      { type: 'lr:pointer' }
    >;
    expect(pointer.anchor).toMatchObject({ kind: 'slice', sliceId: 'mixed_cards$2' });
  });

  it('draws a peer cursor and selection in the peer colour', async () => {
    h.send(ack);
    h.send({
      type: 'lr:set-peers',
      peers: [
        {
          connectionId: 7,
          name: 'Boris',
          color: '#00aaff',
          cursor: inMixed,
          selectedSliceId: 'hero$1',
          stale: true,
        },
      ],
    });
    await h.frame();
    const peer = h.shadow().querySelector('[data-lr=peer]')!;
    expect(peer.textContent).toContain('Boris (stale)');
    const mixed = box('[data-slice-id="mixed_cards$2"]');
    const arrow = peer.getBoundingClientRect();
    expect(arrow.left).toBeCloseTo(mixed.left + mixed.width / 2, 0);
    expect(arrow.top).toBeCloseTo(mixed.top + mixed.height / 2, 0);
    const sel = h.shadow().querySelector('[data-lr=highlight][data-kind=peer]')!;
    expect(sel.querySelector('[data-lr=chip]')!.textContent).toBe('Boris');
    expect(inside(sel.getBoundingClientRect(), box('[data-slice-id="hero$1"]'))).toBe(true);
  });
});

describe('[spec 8.4] input', () => {
  it('in comment mode a click places a pin with a slice anchor instead of following the link', async () => {
    h.send(ack);
    h.send({ type: 'lr:set-mode', mode: 'comment' });
    await h.frame();
    const link = box('#link');
    const capture = h.shadow().querySelector('[data-lr=capture]') as HTMLElement;
    expect(getComputedStyle(capture).display).toBe('block');
    const hit = document.elementFromPoint(link.left + 2, link.top + 2);
    expect(hit?.tagName).toBe('LIVE-REVIEW-OVERLAY');
    capture.dispatchEvent(
      new MouseEvent('click', { clientX: link.left + 2, clientY: link.top + 2, bubbles: true }),
    );
    await h.frame();
    const placed = h.posted.find((m) => m.type === 'lr:place-pin') as Extract<
      FromOverlay,
      { type: 'lr:place-pin' }
    >;
    expect(placed).toMatchObject({
      type: 'lr:place-pin',
      anchor: { kind: 'slice', sliceId: 'hero$1' },
      sliceType: 'hero',
    });
    expect(location.hash).toBe('');
  });

  it('C and Escape are reported as shortcuts, except from an editable element', async () => {
    h.send(ack);
    await h.frame();
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'c', bubbles: true }));
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    document
      .getElementById('field')!
      .dispatchEvent(new KeyboardEvent('keydown', { key: 'c', bubbles: true }));
    await h.frame();
    const keys = h.posted
      .filter((m) => m.type === 'lr:shortcut')
      .map((m) => (m as Extract<FromOverlay, { type: 'lr:shortcut' }>).key);
    expect(keys).toEqual(['c', 'Escape']);
  });

  it('a demo order message is re-dispatched as a same-document event for the site', async () => {
    h.send(ack);
    const events: unknown[] = [];
    window.addEventListener(
      'live-review:demo-order',
      (e) => events.push((e as CustomEvent).detail),
      { once: true },
    );
    h.send({ type: 'lr:demo-set-order', sliceIds: ['card_grid$3', 'hero$1'] });
    expect(events).toEqual([{ sliceIds: ['card_grid$3', 'hero$1'] }]);
  });
});

describe('[spec 9.8] idle cost', () => {
  it('schedules no animation frames while the only pinned slice is off-screen and nothing animates', async () => {
    document.body.insertAdjacentHTML('afterbegin', '<div style="height:3000px"></div>');
    h.send(ack);
    h.send({ type: 'lr:set-pins', pins: [pin] });
    await h.frame();
    await new Promise((r) => setTimeout(r, 500)); // past the settle window
    const original = window.requestAnimationFrame;
    let calls = 0;
    window.requestAnimationFrame = (cb) => {
      calls++;
      return original.call(window, cb);
    };
    try {
      await new Promise((r) => setTimeout(r, 600));
    } finally {
      window.requestAnimationFrame = original;
    }
    expect(calls).toBe(0);
  });
});

describe('[spec 10.1] a click right after a scroll', () => {
  it('is hit-tested against the rects of this frame, not the last measured one', async () => {
    document.body.insertAdjacentHTML('afterbegin', '<div style="height:2000px"></div>');
    h.send(ack);
    h.send({ type: 'lr:set-mode', mode: 'comment' });
    await h.frame();
    // The card_grid section sits ~2500px down. Scroll it to the top and click at once, with no frame in between.
    const target = document.querySelector('[data-slice-id="card_grid$3"]')!;
    window.scrollTo(0, target.getBoundingClientRect().top + window.scrollY - 10);
    const rect = target.getBoundingClientRect();
    h.shadow()
      .querySelector('[data-lr=capture]')!
      .dispatchEvent(
        new MouseEvent('click', { clientX: rect.left + 20, clientY: rect.top + 20, bubbles: true }),
      );
    await h.frame();
    const placed = h.posted.find((m) => m.type === 'lr:place-pin') as Extract<
      FromOverlay,
      { type: 'lr:place-pin' }
    >;
    expect(placed.anchor).toMatchObject({ kind: 'slice', sliceId: 'card_grid$3' });
  });
});

describe('[spec 9.6] position: fixed inside a transform or filter ancestor', () => {
  const cases = [
    { under: 'a transform', css: 'transform:translateX(10px)', positioning: 'flow' },
    { under: 'a filter', css: 'filter:blur(0)', positioning: 'flow' },
    { under: 'no such ancestor', css: '', positioning: 'fixed' },
  ] as const;

  it.each(cases)(
    'under $under the bar is reported as $positioning and its hover outline matches its visible box while scrolling',
    async ({ css, positioning }) => {
      document.getElementById('zone')!.insertAdjacentHTML(
        'beforeend',
        `<div style="height:1500px"></div>
        <div id="ctx" style="${css};height:300px">
          <aside data-slice-id="promo_bar$9" data-slice-type="promo_bar" style="position:fixed;left:20px;bottom:0;width:240px;height:48px;background:#333"></aside>
        </div>
        <div style="height:1500px"></div>`,
      );
      h.send(ack);
      await h.frame();
      const reported = [...h.posted].reverse().find((m) => m.type === 'lr:slices') as Extract<
        FromOverlay,
        { type: 'lr:slices' }
      >;
      expect(reported.slices.find((s) => s.sliceId === 'promo_bar$9')?.positioning).toBe(
        positioning,
      );

      const bar = document.querySelector('[data-slice-id="promo_bar$9"]')!;
      const ctxTop = document.getElementById('ctx')!.getBoundingClientRect().top + window.scrollY;
      const seen: DOMRect[] = [];
      for (const y of [ctxTop - 100, ctxTop - 20]) {
        window.scrollTo(0, y);
        await h.frame();
        const r = bar.getBoundingClientRect();
        move(r.left + r.width / 2, r.top + r.height / 2);
        await h.frame();
        const outline = h.shadow().querySelector('[data-lr=highlight][data-kind=hover]');
        expect(outline?.querySelector('[data-lr=chip]')?.textContent).toBe('Promo bar · 4');
        const o = outline!.getBoundingClientRect();
        expect([o.left, o.top, o.width, o.height].map(Math.round)).toEqual(
          [r.left, r.top, r.width, r.height].map(Math.round),
        );
        seen.push(r);
      }
      // A truly fixed bar stays put; under a transform or filter it scrolls with its ancestor.
      expect(Math.round(seen[0]!.top - seen[1]!.top)).toBe(positioning === 'fixed' ? 0 : 80);
    },
  );
});

describe('[spec 9.6] the bottom occlusion band', () => {
  // A flow slice with a pin near its top, and a narrow sticky slice beside it.
  const page = (sticky: string, align: string, flowHeight: number, spacer: number) => `
    <div style="height:${spacer}px"></div>
    <div style="display:flex;align-items:${align};gap:20px">
      <section data-slice-id="card_grid$side" data-slice-type="card_grid" style="width:300px;height:${flowHeight}px;background:#ccc"></section>
      <aside data-slice-id="side_note$s" data-slice-type="side_note" style="position:sticky;${sticky};width:150px;height:300px;background:#333"></aside>
    </div>
    <div style="height:2000px"></div>`;
  const pinBeside = (yRatio: number) => ({
    ...pin,
    anchor: { kind: 'slice', sliceId: 'card_grid$side', xRatio: 0.5, yRatio } as const,
  });

  async function pinHit() {
    const el = h.shadow().querySelector('[data-lr=pin]') as HTMLElement;
    const r = el.getBoundingClientRect();
    const x = r.left + r.width / 2;
    const y = r.top + r.height / 2;
    return { y, hit: h.shadow().elementsFromPoint(x, y).includes(el) };
  }

  it('a sticky slice scrolling in from below, not stuck, does not clip the pin beside it', async () => {
    document.body.insertAdjacentHTML(
      'afterbegin',
      page('top:0', 'flex-start', 600, window.innerHeight - 100),
    );
    window.scrollTo(0, 0); // earlier tests leave the window scrolled
    h.send(ack);
    h.send({ type: 'lr:set-pins', pins: [pinBeside(0)] });
    await h.frame();
    const aside = document.querySelector('[data-slice-id="side_note$s"]')!.getBoundingClientRect();
    expect(aside.top).toBeLessThan(window.innerHeight); // on screen ...
    expect(aside.bottom).toBeGreaterThan(window.innerHeight + 1); // ... and not stuck at the bottom
    const probe = await pinHit();
    expect(probe.y).toBeGreaterThan(aside.top); // the pin sits below the sticky slice's top edge
    expect(probe.hit).toBe(true);
  });

  it('a sticky slice stuck at the bottom edge clips the pin under its band', async () => {
    document.body.insertAdjacentHTML('afterbegin', page('bottom:0', 'flex-end', 2000, 0));
    window.scrollTo(0, 0); // earlier tests leave the window scrolled
    h.send(ack);
    // The pin 150 px above the viewport's bottom edge, inside the stuck slice's band.
    h.send({ type: 'lr:set-pins', pins: [pinBeside((window.innerHeight - 150) / 2000)] });
    await h.frame();
    const aside = document.querySelector('[data-slice-id="side_note$s"]')!.getBoundingClientRect();
    expect(Math.abs(aside.bottom - window.innerHeight)).toBeLessThanOrEqual(1); // stuck
    const probe = await pinHit();
    expect(probe.y).toBeGreaterThan(aside.top);
    expect(probe.hit).toBe(false);
  });
});
