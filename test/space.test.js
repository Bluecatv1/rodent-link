const test = require('node:test');
const assert = require('node:assert');
const { start } = require('./helpers');

test('serves the 3D page and its scripts, and nothing else from disk', async (t) => {
  const app = await start(t);
  const cookie = await app.member('marmot');
  const page = await app.request('/space', { cookie });
  assert.match(await page.text(), /<script type="module" src="\/v\/[0-9a-f]+\/static\/space\.js">/);
  assert.match(page.headers.get('content-security-policy'), /script-src 'self'/);
  for (const url of ['/static/space.js', '/static/chat.js', '/static/music.js', '/static/space/land.js', '/static/space/models.js', '/static/space/scenery.js', '/static/space/hud.js', '/vendor/three.module.js', '/vendor/three.core.js']) {
    const res = await app.request(url, { cookie });
    assert.strictEqual(res.status, 200, url);
    assert.match(res.headers.get('content-type'), /javascript/);
  }
  for (const url of ['/static/..%2f.env', '/static/nope.js', '/space/nope', '/chat/nope', '/vendor/toString']) {
    assert.strictEqual((await app.request(url, { cookie })).status, 404, url);
  }
});

test('serves the login page assets before sign-in, and nothing private', async (t) => {
  const app = await start(t);
  for (const url of ['/static/app.css', '/static/ui.js', '/vendor/gsap.js', '/vendor/scrolltrigger.js', '/vendor/lenis.js', '/static/fonts/shippori-mincho-latin.woff2', '/static/fonts/shippori-mincho-kanji.woff2', '/vendor/anuphan-latin.woff2', '/vendor/anuphan-thai.woff2']) {
    assert.strictEqual((await app.request(url)).status, 200, url);
  }
  assert.strictEqual((await app.request('/static/music.js')).status, 303);
});
