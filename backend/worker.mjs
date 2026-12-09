import { httpServerHandler } from 'cloudflare:node';
import app from './server.js';
import receipt from './services/paymentReceipt.js';
import storage from './d1/context.js';
import assistant from './services/workersAi.js';
import knowledgeCsv from '../ai-service/data/raw/MokshaYatra_Gaya_Knowledge_Cleaned.csv';
import { renderReceipt, renderBookingConfirmation } from './d1/receipt.mjs';
import { isTourismPublicPath, tourismPublic } from './tourismPublic.mjs';
import notifications from './d1/notifications.js';
import seo from '../shared/tourism/seo.cjs';

const port = 3000;
receipt.configureReceipt(renderReceipt, renderBookingConfirmation);
app.listen(port);
const handler = httpServerHandler({ port });
const knowledge = assistant.indexKnowledge(knowledgeCsv);

export default {
  fetch(request, env, context) {
    const { pathname } = new URL(request.url);
    if (['GET', 'HEAD'].includes(request.method) && isTourismPublicPath(pathname)) return tourismPublic(request, env, context);
    if (request.method === 'GET' && seo.canonicalSpaPaths.includes(pathname)) {
      return env.ASSETS.fetch(request).then((response) => {
        if (response.status !== 200 || !response.headers.get('Content-Type')?.startsWith('text/html')) return response;
        return new HTMLRewriter().on('head', {
          element(head) {
            head.append(`<link rel="canonical" href="${seo.origin + pathname}">`, { html: true });
          },
        }).transform(response);
      });
    }
    if (pathname === '/ready') {
      return env.DB.prepare('SELECT id FROM payment_settings LIMIT 1').all().then(
        () => Response.json({ status: 'ready' }),
        () => Response.json({ status: 'unavailable' }, { status: 503 }),
      );
    }
    if (!/^\/api(?:\/|$)/.test(pathname) && pathname !== '/health') return env.ASSETS.fetch(request);
    return storage.executionContext.run(context, () => storage.databaseContext.run(env.DB, () =>
      assistant.workersAi.run(env.AI && { binding: env.AI, knowledge }, () => handler.fetch(request, env, context))));
  },
  async scheduled(event, env) {
    if (event.cron === '*/5 * * * *') return notifications.runCampaigns(env.DB, event.scheduledTime);
    const cutoff = new Date(event.scheduledTime).toISOString();
    await env.DB.batch([
      env.DB.prepare("DELETE FROM bookings WHERE json_extract(payload, '$.purgeAt') IS NOT NULL AND json_extract(payload, '$.purgeAt') <= ?").bind(cutoff),
      env.DB.prepare('DELETE FROM request_limits WHERE expires <= ?').bind(event.scheduledTime),
      env.DB.prepare('DELETE FROM tourism_reservations WHERE expires <= ?').bind(Math.floor(event.scheduledTime / 1000)),
      env.DB.prepare('DELETE FROM customer_password_resets WHERE expires_at <= ?').bind(Math.floor(event.scheduledTime / 1000)),
    ]);
    await notifications.runReminders(env.DB, event.scheduledTime);
  },
};
