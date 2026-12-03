const DEFAULT_SOURCE = 'https://chesscaddy.com/t/577uy4rb';
const SITE_ORIGINS = new Set([
  'https://neorthodoxchess.site',
  'https://lordofblackwood.github.io'
]);
const MAX_HTML_BYTES = 2_000_000;
const CACHE_SECONDS = 3;

function jsonResponse(body, status = 200, headers = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'no-store',
      ...headers
    }
  });
}

function clientResponse(response, origin) {
  const headers = new Headers(response.headers);
  headers.set('Cache-Control', 'no-store');
  headers.set('X-Content-Type-Options', 'nosniff');
  if (origin && SITE_ORIGINS.has(origin)) {
    headers.set('Access-Control-Allow-Origin', origin);
    headers.set('Vary', 'Origin');
  }
  return new Response(response.body, {status: response.status, headers});
}

function sourceUrl(env) {
  const source = new URL(env.CHESSCADDY_URL || DEFAULT_SOURCE);
  if (source.origin !== 'https://chesscaddy.com' || !/^\/t\/[a-z0-9]+$/i.test(source.pathname) || source.search || source.hash) {
    throw new Error('Invalid configured tournament source');
  }
  return source.href;
}

export default {
  async fetch(request, env, ctx) {
    const origin = request.headers.get('Origin');
    const url = new URL(request.url);
    if (origin && !SITE_ORIGINS.has(origin)) return jsonResponse({error:'Origin not allowed'},403);
    if (request.method !== 'GET') return clientResponse(jsonResponse({error:'GET required'},405),origin);
    if (url.pathname !== '/tournament' && url.pathname !== '/') {
      return clientResponse(jsonResponse({error:'Not found'},404),origin);
    }
    try {
      const source = sourceUrl(env);
      // A single cache key per tournament shares a short-lived copy among visitors.
      const key = new Request(new URL('/_snapshot/' + source.split('/').at(-1),url.origin));
      const cache = caches.default;
      const cached = await cache.match(key);
      if (cached) return clientResponse(cached,origin);

      const upstream = await fetch(source, {
        redirect:'manual',
        headers:{'Accept':'text/html','Cache-Control':'no-cache','Pragma':'no-cache'},
        cf:{cacheTtl:0,cacheEverything:false},
        signal:AbortSignal.timeout(5000)
      });
      if (!upstream.ok) throw new Error('Chess Caddy returned HTTP ' + upstream.status);
      const bytes = await upstream.arrayBuffer();
      if (bytes.byteLength > MAX_HTML_BYTES) throw new Error('Publication exceeds size limit');
      const html = new TextDecoder().decode(bytes);
      if (!html.includes('t-head') || !html.includes('Standings')) throw new Error('Unexpected publication');
      const response = jsonResponse(
        {sourceUrl:source, fetchedAt:new Date().toISOString(), html},
        200,
        {'Cache-Control':'public, max-age='+CACHE_SECONDS}
      );
      const copy = response.clone();
      ctx.waitUntil(cache.put(key,copy));
      return clientResponse(response,origin);
    } catch (error) {
      console.warn('Tournament relay failed:', String(error?.message || error));
      return clientResponse(jsonResponse({error:'Tournament publication temporarily unavailable'},502),origin);
    }
  }
};
