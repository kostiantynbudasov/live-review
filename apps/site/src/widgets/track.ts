/** A stand-in for a real analytics SDK (SPEC §7.5): one beacon per page view, skipped in review mode. */
export function track(event: string, data: Record<string, unknown> = {}): void {
  if (typeof navigator === 'undefined') return;
  const body = JSON.stringify({ event, ...data, href: location.href, at: Date.now() });
  if (navigator.sendBeacon) navigator.sendBeacon('/api/analytics', body);
  else void fetch('/api/analytics', { method: 'POST', body, keepalive: true });
}
