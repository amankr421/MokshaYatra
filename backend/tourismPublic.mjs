import content from './services/tourismCatalog.js';
import database from './d1/context.js';
import seo from '../shared/tourism/seo.cjs';

export function isTourismPublicPath(path) {
  return path === '/sitemap.xml' || /^\/licenses\/?$/.test(path) || /^\/(?:destinations|travel-packages)(?:\/[a-z0-9-]{1,64})?\/?$/.test(path);
}

export async function tourismPublic(request, env, context) {
  const url = new URL(request.url);
  const path = url.pathname === '/sitemap.xml' ? url.pathname : url.pathname.replace(/\/$/, '');
  if (path === '/destinations/photo-credits') return Response.redirect(new URL('/licenses', url), 301);
  const key = new Request(new URL(path, url));
  const head = request.method === 'HEAD';
  const cache = path === '/licenses' ? null : globalThis.caches?.default;
  try {
    const cached = await cache?.match(key);
    if (cached) return head ? new Response(null, cached) : cached;
  } catch {}
  try {
    const [catalog, template] = await Promise.all([
      database.databaseContext.run(env.DB, () => content.catalog()),
      path === '/sitemap.xml' ? null : env.ASSETS.fetch(new Request(new URL('/', url))).then((response) => {
        if (!response.ok) throw new Error('Missing page template.');
        return response.text();
      }),
    ]);
    const details = template && seo.tourPage(catalog, path);
    const body = details ? seo.documentFor(template, details) : seo.sitemap(catalog);
    const response = new Response(body, {
      status: details?.missing ? 404 : 200,
      headers: {
        'Content-Type': details ? 'text/html; charset=utf-8' : 'application/xml; charset=utf-8',
        'Cache-Control': cache ? 'public, max-age=60' : 'no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    });
    if (cache && !details?.missing) context.waitUntil(cache.put(key, response.clone()).catch(() => {}));
    return head ? new Response(null, response) : response;
  } catch {
    return new Response('Tourism information is temporarily unavailable. Please try again shortly.', {
      status: 503, headers: { 'Cache-Control': 'no-store' },
    });
  }
}
