const fs = require('node:fs');
const crypto = require('node:crypto');
const path = require('node:path');
const { pipeline } = require('node:stream');
const { SECURITY_HEADERS } = require('./http-utils');

const root = path.join(__dirname, '..');
const own = (name) => path.join(root, 'public', name);
const dep = (...parts) => path.join(root, 'node_modules', ...parts);
const font = (family, subset, axes) => [`/vendor/${family}-${subset}.woff2`,
  dep('@fontsource-variable', family, 'files', `${family}-${subset}-${axes}-normal.woff2`)];

const TYPES = { '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.woff2': 'font/woff2' };

// Fixed lists: request paths are never joined onto the disk.
// The login page needs these before anyone has signed in.
const PUBLIC = new Map([
  ['/static/app.css', own('app.css')],
  ['/static/ui.js', own('ui.js')],
  ['/vendor/gsap.js', dep('gsap', 'dist', 'gsap.min.js')],
  ['/vendor/scrolltrigger.js', dep('gsap', 'dist', 'ScrollTrigger.min.js')],
  ['/vendor/lenis.js', dep('lenis', 'dist', 'lenis.min.js')],
  ['/static/fonts/shippori-mincho-latin.woff2', own('fonts/shippori-mincho-latin.woff2')],
  ['/static/fonts/shippori-mincho-kanji.woff2', own('fonts/shippori-mincho-kanji.woff2')],
  font('anuphan', 'latin', 'wght'),
  font('anuphan', 'thai', 'wght'),
]);
const PRIVATE = new Map([
  ['/static/chat.js', own('chat.js')],
  ['/static/music.js', own('music.js')],
  ['/static/music.css', own('music.css')],
  ['/static/music-player.js', own('music-player.js')],
  ['/static/music-ui.js', own('music-ui.js')],
  ['/static/pictures.js', own('pictures.js')],
  ['/static/pictures.css', own('pictures.css')],
  ['/static/space.js', own('space.js')],
  ['/static/space.css', own('space.css')],
  ...['land', 'life', 'survival', 'models', 'scenery', 'effects', 'controls', 'hud'].map((name) => [`/static/space/${name}.js`, path.join(root, 'public', 'space', `${name}.js`)]),
  ['/vendor/three.module.js', dep('three', 'build', 'three.module.js')],
  ['/vendor/three.core.js', dep('three', 'build', 'three.core.js')],
]);

// Changes whenever our own files do. It is part of their address, so no cache can serve an old one.
const VERSION = [...PUBLIC.values(), ...PRIVATE.values()]
  .reduce((hash, file) => hash.update(fs.readFileSync(file)), crypto.createHash('sha256'))
  .digest('hex').slice(0, 10);
const asset = (url) => `/v/${VERSION}${url}`;
const unversioned = (pathname) => pathname.replace(/^\/v\/[0-9a-f]+(?=\/)/, '');

function sendFile(res, file) {
  if (!file) return false;
  res.writeHead(200, {
    ...SECURITY_HEADERS,
    'content-type': TYPES[path.extname(file)],
    'cache-control': 'no-cache',
  });
  pipeline(fs.createReadStream(file), res, () => {});
  return true;
}

const servePublic = (res, pathname) => sendFile(res, PUBLIC.get(unversioned(pathname)));
const servePrivate = (res, pathname) => sendFile(res, PRIVATE.get(unversioned(pathname)));

module.exports = { servePublic, servePrivate, asset };
