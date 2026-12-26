const net = require('node:net');

const LOCK_MS = 15 * 60 * 1000;
const MAX_ENTRIES = 10_000;

// One IPv6 client usually owns a whole /64, so count the prefix, not the address.
function clientKey(address = '') {
  if (!net.isIPv6(address) || address.includes('.')) return address;
  const [head, tail = ''] = address.split('::');
  const left = head ? head.split(':') : [];
  const right = tail ? tail.split(':') : [];
  const zeros = Array(Math.max(0, 8 - left.length - right.length)).fill('0');
  return [...left, ...zeros, ...right].slice(0, 4).join(':');
}

// Fixed window: the lock ends 15 minutes after the first failure.
function createThrottle(limit) {
  const failures = new Map();
  const current = (key) => {
    const entry = failures.get(key);
    if (entry && entry.until > Date.now()) return entry;
    failures.delete(key);
    return null;
  };
  return {
    retryAfter(key) {
      const entry = current(key);
      return entry && entry.count >= limit ? Math.ceil((entry.until - Date.now()) / 1000) : 0;
    },
    fail(key) {
      const entry = current(key) || { count: 0, until: Date.now() + LOCK_MS };
      if (failures.size >= MAX_ENTRIES) failures.delete(failures.keys().next().value);
      failures.set(key, { ...entry, count: entry.count + 1 });
    },
    forgive(key) {
      const entry = current(key);
      if (entry) failures.set(key, { ...entry, count: entry.count - 1 });
    },
    reset: (key) => failures.delete(key),
  };
}

// Two limits: per IP and username, and per IP across all usernames.
// cloudflared connects from this machine and names the real visitor in a header.
// Only a local connection is believed, so nobody outside can fake their address.
function visitorAddress(req, trustCloudflare) {
  const { remoteAddress } = req.socket;
  const isLocal = ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(remoteAddress);
  const claimed = req.headers['cf-connecting-ip'];
  return trustCloudflare && isLocal && net.isIP(claimed || '') ? claimed : remoteAddress;
}

function createLoginGuard({ trustCloudflare = false } = {}) {
  const account = createThrottle(5);
  const address = createThrottle(20);
  const keys = (req, username) => {
    const ip = clientKey(visitorAddress(req, trustCloudflare));
    return [ip, `${ip} ${username}`];
  };
  return {
    retryAfter(req, username) {
      const [ip, pair] = keys(req, username);
      return Math.max(address.retryAfter(ip), account.retryAfter(pair));
    },
    // Call before checking the password, so parallel guesses are all counted.
    attempt(req, username) {
      const [ip, pair] = keys(req, username);
      address.fail(ip);
      account.fail(pair);
    },
    success(req, username) {
      const [ip, pair] = keys(req, username);
      address.forgive(ip);
      account.reset(pair);
    },
  };
}

module.exports = { createLoginGuard, createThrottle, clientKey, visitorAddress };
