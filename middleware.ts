import { NextRequest, NextResponse } from 'next/server';

const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://accounts.vz.gay",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com data:",
  "img-src 'self' data: blob: https:",
  "connect-src 'self' https://accounts.vz.gay https://myaccount.vz.gay https://nominatim.openstreetmap.org https://api.openstreetmap.org https://master.apis.dev.openstreetmap.org",
  "frame-src 'self' https://accounts.vz.gay https://myaccount.vz.gay",
  "base-uri 'self'",
  "form-action 'self' https://accounts.vz.gay",
].join('; ');

function resolveCanonicalHost(rawHost: string | null): string {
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

export function middleware(req: NextRequest) {
  const incomingHost =
    req.headers.get('x-vz-portal-host') ||
    req.headers.get('x-forwarded-host') ||
    req.headers.get('host');
  const canonicalHost = resolveCanonicalHost(incomingHost);

  const requestHeaders = new Headers(req.headers);
  requestHeaders.set('x-vz-portal-host', canonicalHost);

  const response = NextResponse.next({
    request: {
      headers: requestHeaders,
    },
  });

  response.headers.set('x-vz-portal', 'vztour');
  response.headers.set('x-vz-canonical-host', canonicalHost);

  // Edge HTTP Security Headers (aligned with vzculture / vzfithealth, iframe-compatible)
  response.headers.set('Content-Security-Policy', CONTENT_SECURITY_POLICY);
  response.headers.set(
    'Strict-Transport-Security',
    'max-age=63072000; includeSubDomains; preload'
  );
  response.headers.set('X-Content-Type-Options', 'nosniff');
  response.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  response.headers.set(
    'Permissions-Policy',
    'camera=(), microphone=(), geolocation=(self), payment=()'
  );

  // AI Crawler Discovery Link Headers
  const origin = `https://${canonicalHost}`;
  response.headers.set(
    'Link',
    `<${origin}/llms.txt>; rel="alternate"; type="text/plain"; title="LLMs Index", <${origin}/llms-full.txt>; rel="alternate"; type="text/plain"; title="LLMs Full Documentation"`
  );

  return response;
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|images/).*)'],
};
