/**
 * Cloudflare Worker Entrypoint for VZ Tour (tour.vz.gay).
 * Wraps the OpenNext Cloudflare bundle (.open-next/worker.js) matching the
 * architecture of nabhan-rp/vzbuilder, vzlibrary, vzfithealth, and vzculture:
 * 1. Normalizes and forwards `X-VZ-Portal-Host` from incoming requests.
 * 2. Exposes Cloudflare D1 3-shard bindings (`DB_TOUR_CATALOG`, `DB_TOUR_COMMUNITY`,
 *    `DB_TOUR_OPS`), R2 (`TOUR_MEDIA_R2`), KV (`TOUR_CACHE_KV`), and ecosystem
 *    Service Bindings via `globalThis.__VZ_CF_ENV__` for Next.js Route Handlers.
 * 3. Runs scheduled Cron warm-ups every 15 minutes for External Tourism RSS feeds
 *    and public `/api/v1/destinations` edge cache snapshots.
 */

import openNextWorker from '../.open-next/worker.js';

function resolveCanonicalPortalHost(rawHost) {
  const cleaned = String(rawHost || '')
    .split(',')[0]
    .trim()
    .toLowerCase()
    .replace(/:\d+$/, '');
  if (cleaned === 'tour.vz.gay' || cleaned.startsWith('tour.')) {
    return 'tour.vz.gay';
  }
  return 'tour.vz.gay';
}

const workerHandler = {
  async fetch(request, env, ctx) {
    globalThis.__VZ_CF_ENV__ = env;

    const incomingHost =
      request.headers.get('x-original-host') ||
      request.headers.get('x-forwarded-host') ||
      request.headers.get('host') ||
      'tour.vz.gay';

    const portalHost = resolveCanonicalPortalHost(incomingHost);
    const headers = new Headers(request.headers);
    headers.set('x-vz-original-host', incomingHost);
    headers.set('x-vz-portal-host', portalHost);

    const forwardedRequest = new Request(request, { headers });
    const response = await openNextWorker.fetch(forwardedRequest, env, ctx);
    const outHeaders = new Headers(response.headers);
    outHeaders.set('X-VZ-Portal-Host', portalHost);

    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers: outHeaders,
    });
  },

  async scheduled(_controller, env, ctx) {
    globalThis.__VZ_CF_ENV__ = env;
    if (!env.WORKER_SELF_REFERENCE) return;

    ctx.waitUntil(
      Promise.allSettled([
        env.WORKER_SELF_REFERENCE.fetch('https://tour.vz.gay/api/rss-feed?warm=1', {
          headers: { 'x-vz-portal-host': 'tour.vz.gay' },
        }),
        env.WORKER_SELF_REFERENCE.fetch('https://tour.vz.gay/api/v1/destinations?warm=1', {
          headers: { 'x-vz-portal-host': 'tour.vz.gay' },
        }),
      ])
    );
  },
};

export default workerHandler;
