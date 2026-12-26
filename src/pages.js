const { asset } = require('./static');

const escapeHtml = (text) => String(text).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const icon = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;

const ICONS = {
  music: 'M9 18V6l10-2v12M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0Zm10-2a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z',
  account: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-8 9c0-4 4-6 8-6s8 2 8 6',
  password: 'M6 11h12v10H6zM9 11V7a3 3 0 0 1 6 0v4',
  albums: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm0 6a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z',
  upload: 'M12 16V4m0 0L7 9m5-5 5 5M4 20h16',
  plus: 'M12 5v14M5 12h14',
};

// Decoration only. A new character must also be added to the font file (see CLAUDE.md).
const kanji = (text, className) => `<span class="${className}" lang="ja" aria-hidden="true">${text}</span>`;

// Each app has its own tabs; an app with one view has none.
const APPS = {
  chat: { name: 'Rodent Chat', kanji: '話', about: 'Talk live, just the two of you', script: '/static/chat.js' },
  music: {
    name: 'Rodent Music', kanji: '音', about: 'Your shared songs and albums', script: '/static/music.js', styles: '/static/music.css',
    tabs: [['#songs', 'All music', ICONS.music], ['#albums', 'Albums', ICONS.albums], ['#upload', 'Upload', ICONS.upload], ['#new', 'New album', ICONS.plus]],
  },
  pictures: { name: 'Rodent Pictures', kanji: '写', about: 'Your pictures, day by day', script: '/static/pictures.js', styles: '/static/pictures.css' },
  space: { name: 'Rodent Space', kanji: '島', about: 'Explore an island together', script: '/static/space.js', styles: '/static/space.css' },
  account: {
    name: 'Rodent Account', kanji: '私', about: 'Your password and sign-ins',
    tabs: [['/account', 'Profile', ICONS.account], ['/password', 'Password', ICONS.password]],
  },
};

// ui.js sits in <head> so it can set up the page transition before first paint.
const layout = (title, body, { app = 'link', script, styles } = {}) => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="color-scheme" content="light"><title>${escapeHtml(title)} · rodent-link</title>
<link rel="stylesheet" href="${asset('/static/app.css')}">${styles ? `<link rel="stylesheet" href="${asset(styles)}">` : ''}
<script src="${asset('/static/ui.js')}"></script>
<script src="${asset('/vendor/gsap.js')}" defer></script><script src="${asset('/vendor/scrolltrigger.js')}" defer></script>
<script src="${asset('/vendor/lenis.js')}" defer></script></head>
<body data-app="${app}">${body}
${script ? `<script type="module" src="${asset(script)}"></script>` : ''}</body></html>`;

const note = (message, tone = 'bad') =>
  (message ? `<p class="note ${tone}" role="alert">${escapeHtml(message)}</p>` : '');

const field = (label, name, type, autocomplete) =>
  `<label>${label}<input name="${name}" type="${type}" autocomplete="${autocomplete}" required></label>`;

const heading = (title) => `<h1 data-split>${escapeHtml(title)}</h1>`;

const tabBar = (tabs, current) => (tabs ? `<nav id="nav" class="nav" aria-label="Sections"><span id="pill"></span>${tabs.map(([href, label, path]) =>
  `<a href="${href}"${href === current ? ' aria-current="page"' : ''}>${icon(path)}<span>${label}</span></a>`).join('')}</nav>` : '');

const header = (user, app, current) => `<header id="top">${app
  ? `<div class="place"><a class="back" href="/">${icon('M15 5l-7 7 7 7')}<span>Rodent Link</span></a>${kanji(app.kanji, 'seal')}<strong>${app.name}</strong></div>${tabBar(app.tabs, current)}`
  : `<a class="brand" href="/">${kanji('鼠', 'seal')}Rodent Link</a>`}
<form class="who" method="post" action="/logout"><span>${escapeHtml(user)}</span><button class="quiet">Log out</button></form></header>`;

// `key` names the app; `current` is the tab to highlight.
const shell = (user, key, current, body, title) => {
  const app = APPS[key];
  const name = title || app?.name || 'Not found';
  return layout(name, `${header(user, app, current)}<main>${body}</main>`,
    { app: key, script: app?.script, styles: app?.styles });
};

const loginPage = (next, message) => layout('Log in', `<main class="gate">${kanji('鼠', 'seal')}${heading('Rodent Link')}
<form class="card pre" method="post" action="/login">${note(message)}<input type="hidden" name="next" value="${escapeHtml(next)}">
${field('Username', 'username', 'text', 'username')}
${field('Password', 'password', 'password', 'current-password')}<button class="primary">Log in</button></form></main>`);

const hubPage = (user) => shell(user, 'link', '', `${heading(`Hi, ${user}`)}
<p class="mute lead">Where to?</p><div class="apps">${Object.entries(APPS).map(([key, app]) =>
  `<a class="app pre" href="/${key}" data-app="${key}">${kanji(app.kanji, 'glyph')}<strong>${app.name}</strong><span>${app.about}</span></a>`).join('')}</div>`, 'Rodent Link');

const accountPage = (user) => shell(user, 'account', '/account', `${heading('Profile')}
<section class="card narrow pre"><span class="avatar">${escapeHtml(user.slice(0, 1).toUpperCase())}</span><h2>${escapeHtml(user)}</h2>
<p class="mute">Signed in to Rodent Link.</p></section>
<section class="card narrow pre"><h2>Sign-ins</h2><p class="mute">Signing out everywhere ends every session of your account, on all devices.</p>
<form method="post" action="/logout"><button>Log out of this device</button></form>
<form method="post" action="/logout-all"><button class="danger">Sign out everywhere</button></form></section>`);

const passwordPage = (user, message) => shell(user, 'account', '/password', `${heading('Change password')}
<form class="card narrow pre" method="post" action="/password">
${note(message, message === 'Password changed.' ? 'ok' : 'bad')}
${field('Current password', 'current', 'password', 'current-password')}
${field('New password (8+ characters)', 'password', 'password', 'new-password')}
${field('New password again', 'confirm', 'password', 'new-password')}<button class="primary">Change password</button></form>`);

// Music draws its own headings, one per tab.
const page = (user, key, body) =>
  shell(user, key, '', key === 'music' || key === 'space' || !APPS[key] ? body || heading('Not found') : `${heading(APPS[key].name)}${body}`);

module.exports = { loginPage, passwordPage, accountPage, hubPage, page };
