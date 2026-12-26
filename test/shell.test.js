const test = require('node:test');
const assert = require('node:assert');
const { start } = require('./helpers');

const html = async (app, url, cookie) => (await app.request(url, { cookie })).text();

test('Rodent Link offers the five apps', async (t) => {
  const app = await start(t);
  const page = await html(app, '/', await app.member('marmot'));
  for (const [href, name] of [['/chat', 'Rodent Chat'], ['/music', 'Rodent Music'], ['/pictures', 'Rodent Pictures'], ['/space', 'Rodent Space'], ['/account', 'Rodent Account']]) {
    assert.match(page, new RegExp(`class="app[^"]*" href="${href}"`), href);
    assert.ok(page.includes(name), name);
  }
  assert.ok(!page.includes('class="back"'));
});

test('each app has a way back and only its own tabs', async (t) => {
  const app = await start(t);
  const cookie = await app.member('marmot');
  for (const url of ['/chat', '/music', '/pictures', '/space', '/account', '/password']) {
    const page = await html(app, url, cookie);
    assert.match(page, /class="back" href="\/"/, url);
    assert.ok(!page.includes('href="/chat"'), url);
  }
  const music = await html(app, '/music', cookie);
  for (const tab of ['songs', 'albums', 'upload', 'new']) assert.match(music, new RegExp(`href="#${tab}"`));
  assert.match(await html(app, '/account', cookie), /href="\/password"/);
});

test('signing out everywhere ends every session of that user only', async (t) => {
  const app = await start(t);
  const first = await app.member('marmot');
  const second = await app.member('marmot');
  const other = await app.member('chinchila');
  assert.strictEqual((await app.form('/logout-all', {}, first)).status, 303);
  for (const stale of [first, second]) assert.strictEqual((await app.request('/music', { cookie: stale })).status, 303);
  assert.strictEqual((await app.request('/music', { cookie: other })).status, 200);
});

// Cloudflare keeps .css and .js for hours, so each release needs new addresses.
test('pages load styles and scripts from versioned addresses', async (t) => {
  const app = await start(t);
  const cookie = await app.member('marmot');
  const page = await html(app, '/music', cookie);
  const urls = [...page.matchAll(/(?:src|href)="(\/[^"]*\.(?:js|css))"/g)].map((m) => m[1]);
  assert.ok(urls.length >= 6);
  for (const url of urls) {
    assert.match(url, /^\/v\/[0-9a-f]{10}\//, url);
    assert.strictEqual((await app.request(url, { cookie })).status, 200, url);
  }
  const [, version] = /\/v\/([0-9a-f]+)\//.exec(urls[0]);
  assert.strictEqual((await app.request(`/v/${version}/static/music.js`)).status, 303);
});
