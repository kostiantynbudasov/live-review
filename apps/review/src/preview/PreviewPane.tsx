import { useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { SITE_ORIGIN } from '../config';
import type { BridgeState } from './bridge';
import { fitScale } from './devices';

interface Props {
  iframeRef: RefObject<HTMLIFrameElement | null>;
  path: string;
  width: number;
  state: BridgeState;
  onLoad(): void;
  onScale(scale: number): void;
}

/** The iframe host (SPEC §9.4, §12.1): a device-wide iframe, CSS-scaled down to fit the pane. */
export function PreviewPane({ iframeRef, path, width, state, onLoad, onScale }: Props) {
  const pane = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const el = pane.current!;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    setSize({ w: el.clientWidth, h: el.clientHeight });
    return () => ro.disconnect();
  }, []);
  const scale = fitScale(size.w, width);
  useLayoutEffect(() => onScale(scale), [scale, onScale]);
  const height = size.h > 0 ? size.h / scale : 900;

  return (
    <div className="pane" ref={pane} data-state={state.kind}>
      <div
        className="frame-box"
        style={{
          width,
          height,
          transform: `scale(${scale})`,
          marginLeft: Math.max(0, (size.w - width * scale) / 2),
        }}
      >
        <iframe
          ref={iframeRef}
          data-testid="preview-frame"
          title="Site preview"
          src={`${SITE_ORIGIN}${path}`}
          width={width}
          height={height}
          onLoad={onLoad}
        />
      </div>
      <StateMessage state={state} path={path} />
    </div>
  );
}

function StateMessage({ state, path }: { state: BridgeState; path: string }): ReactNode {
  if (state.kind === 'connected') return null;
  let body: ReactNode;
  if (state.kind === 'loading') body = <h2 role="status">Connecting to the site…</h2>;
  else if (state.kind === 'unsupported')
    body = (
      <h2 role="alert">
        Overlay v{state.protocol} isn&apos;t supported by this review app — reload
      </h2>
    );
  else
    body = (
      <>
        <h2 role="alert">The site can&apos;t be reviewed here.</h2>
        <p>The cause can&apos;t be read across origins. The likely ones:</p>
        <ul>
          <li>the site sends X-Frame-Options or frame-ancestors that exclude this origin;</li>
          <li>the overlay script is blocked by the site&apos;s Content-Security-Policy;</li>
          <li>this origin isn&apos;t in the site&apos;s review allow-list.</li>
        </ul>
        <a href={`${SITE_ORIGIN}${path}`} target="_blank" rel="noopener">
          Open the site in a new tab
        </a>
      </>
    );
  return (
    <div className="state">
      <div>{body}</div>
    </div>
  );
}
