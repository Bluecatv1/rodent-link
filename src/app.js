const http = require('node:http');
const { createUserStore } = require('./users');
const { createSessions, SESSION_MS } = require('./sessions');
const { createLoginGuard, visitorAddress } = require('./throttle');
const { passwordProblem } = require('./password-rules');
const { loginPage, passwordPage, accountPage, hubPage, page } = require('./pages');
const { send, sendHtml, sendJson, redirect, readForm } = require('./http-utils');
const { servePublic, servePrivate } = require('./static');
const { isAllowedHost } = require('./hosts');
const { createChat } = require('../services/chat');
const { createMusic } = require('../services/music');
const { createPictures } = require('../services/pictures');
const { createSpace } = require('../services/space');

const COOKIE = 'rl_session';
const sessionId = (req) =>
  new RegExp(`(?:^|;\\s*)${COOKIE}=([0-9a-f]+)`).exec(req.headers.cookie || '')?.[1];

const cookie = (req, value, maxAge) => {
  const secure = req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : '';
  return `${COOKIE}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure}`;
};

// Accept only a path on this server, never another host.
const safeNext = (next) => (/^\/(?![/\\])[\w\-./?=&%]*$/.test(next || '') ? next : '/');

const isSameOrigin = (req) => {
  const { origin, host } = req.headers;
  if (req.headers['sec-fetch-site'] === 'cross-site') return false;
  return !origin || origin === `http://${host}` || origin === `https://${host}`;
};

const TOO_MANY = 'Too many tries. Wait 15 minutes.';

const sessionCookie = (req, sessions, user) => ({ 'set-cookie': cookie(req, sessions.create(user), SESSION_MS / 1000) });

async function login(req, res, { users, sessions, guard, bodyTimeout, trustCloudflare }) {
  const { username = '', password = '', next } = await readForm(req, bodyTimeout);
  const wait = guard.retryAfter(req, username);
  if (wait) return sendHtml(res, 429, loginPage(safeNext(next), TOO_MANY), { 'retry-after': wait });
  guard.attempt(req, username);
  if (!(await users.verify(username, password))) {
    console.warn(`failed login from ${visitorAddress(req, trustCloudflare)}`);
    return sendHtml(res, 401, loginPage(safeNext(next), 'Wrong username or password.'));
  }
  guard.success(req, username);
  const target = users.mustChange(username) ? '/password' : safeNext(next);
  return redirect(res, target, sessionCookie(req, sessions, username));
}

async function changePassword(req, res, user, { users, sessions, guard }) {
  const { current = '', password = '', confirm = '' } = await readForm(req);
  const reply = (status, message, headers) => sendHtml(res, status, passwordPage(user, message), headers);
  const wait = guard.retryAfter(req, user);
  if (wait) return reply(429, TOO_MANY, { 'retry-after': wait });
  const problem = passwordProblem({ user, current, password, confirm });
  if (problem) return reply(400, problem);
  guard.attempt(req, user);
  if (!(await users.changePassword(user, current, password))) return reply(400, 'Current password is wrong.');
  guard.success(req, user);
  // Every old session ends, including this one; the browser gets a new id.
  sessions.removeAll(user);
  return reply(200, 'Password changed.', sessionCookie(req, sessions, user));
}

async function route(req, res, context) {
  const url = new URL(`http://local${req.url}`);
  const { pathname } = url;
  if (!isAllowedHost(req.headers.host, context.allowedHosts)) return sendHtml(res, 421, 'Unknown host name');
  if (context.trustCloudflare && req.headers['x-forwarded-proto'] === 'http') {
    res.writeHead(308, { location: `https://${req.headers.host}${req.url}` });
    return res.end();
  }
  const isPost = req.method === 'POST';
  const changes = req.method !== 'GET' && req.method !== 'HEAD';
  if (changes && !isSameOrigin(req)) return sendHtml(res, 403, 'Forbidden');
  if (!changes && servePublic(res, pathname)) return undefined;
  if (pathname === '/login') {
    if (isPost) return login(req, res, context);
    return sendHtml(res, 200, loginPage(safeNext(url.searchParams.get('next'))));
  }
  const id = sessionId(req);
  const user = context.sessions.userFor(id);
  if (!user) return redirect(res, `/login?next=${encodeURIComponent(pathname)}`);
  if (pathname === '/logout' && isPost) {
    context.sessions.remove(id);
    return redirect(res, '/login', { 'set-cookie': cookie(req, '', 0) });
  }
  if (pathname === '/logout-all' && isPost) {
    context.sessions.removeAll(user);
    return redirect(res, '/login', { 'set-cookie': cookie(req, '', 0) });
  }
  if (pathname === '/password') {
    if (isPost) return changePassword(req, res, user, context);
    return sendHtml(res, 200, passwordPage(user));
  }
  if (context.users.mustChange(user)) return redirect(res, '/password');
  if (pathname === '/') return sendHtml(res, 200, hubPage(user));
  if (pathname === '/account') return sendHtml(res, 200, accountPage(user));
  if (servePrivate(res, pathname)) return undefined;
  const [, name, section, ...rest] = pathname.split('/');
  const service = context.services.get(name);
  if (service && section === undefined) {
    return sendHtml(res, 200, page(user, name, service.render(user)));
  }
  if (service?.api && section === 'api') {
    return service.api(req, res, { user, action: rest.join('/') });
  }
  return sendHtml(res, 404, page(user, 'missing', ''));
}

// WebSocket requests skip route(), so they repeat every check here.
function upgrade(req, socket, head, { sessions, users, services, allowedHosts }) {
  socket.on('error', () => socket.destroy());
  const id = sessionId(req);
  const user = sessions.userFor(id);
  const name = /^\/(chat|space)\/ws$/.exec(req.url)?.[1];
  const allowed = isAllowedHost(req.headers.host, allowedHosts) && name && req.headers.origin && isSameOrigin(req)
    && user && !users.mustChange(user);
  if (!allowed) return socket.end('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n', () => socket.destroy());
  return services.get(name).upgrade(req, socket, head, { user, sessionId: id });
}

function createApp(options) {
  const services = new Map([
    ['chat', createChat(options)],
    ['music', createMusic(options)],
    ['pictures', createPictures(options)],
    ['space', createSpace(options)],
  ]);
  const onSessionEnd = (id) => services.forEach((service) => service.sessionEnded?.(id));
  const context = {
    services,
    users: createUserStore(options),
    sessions: createSessions(onSessionEnd),
    guard: createLoginGuard(options),
    trustCloudflare: options.trustCloudflare,
    allowedHosts: (options.allowedHosts || []).map((name) => name.toLowerCase()),
    bodyTimeout: options.bodyTimeout,
  };
  const server = http.createServer((req, res) => {
    route(req, res, context).catch((error) => {
      if (!error.status) console.error(error);
      if (res.headersSent) return res.destroy();
      const message = error.status ? error.message : 'Server error';
      return send(res, error.status || 500, 'text/plain; charset=utf-8', message);
    });
  });
  server.on('upgrade', (req, socket, head) => upgrade(req, socket, head, context));
  // Long enough for a large upload on a slow link.
  server.requestTimeout = 15 * 60 * 1000;
  server.maxConnections = 200;
  server.ready = context.users.ready;
  server.shutdown = () => {
    services.forEach((service) => service.close?.());
    server.closeAllConnections();
    server.close();
  };
  return server;
}

module.exports = { createApp };
