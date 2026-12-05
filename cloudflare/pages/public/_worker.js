export default {
  fetch(request, env) {
    if (new URL(request.url).hostname !== 'mokshayatra.pages.dev') {
      return new Response('Not found', { status: 404 });
    }
    return env.SITE.fetch(request);
  },
};
