const SECURITY_HEADERS = {
  'content-security-policy': "default-src 'none'; script-src 'self'; connect-src 'self'; media-src 'self'; img-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
  'x-frame-options': 'DENY',
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'same-origin',
  'cache-control': 'no-store',
};
const MAX_BODY = 8 * 1024;
const BODY_TIMEOUT = 10_000;

const fail = (status, message) => Object.assign(new Error(message), { status });

const send = (res, status, type, body, headers = {}) => {
  res.writeHead(status, { ...SECURITY_HEADERS, 'content-type': type, ...headers });
  res.end(body);
};
const sendHtml = (res, status, html, headers) => send(res, status, 'text/html; charset=utf-8', html, headers);
const sendJson = (res, status, data) => send(res, status, 'application/json', JSON.stringify(data));
const redirect = (res, location, headers = {}) => {
  res.writeHead(303, { ...SECURITY_HEADERS, location, ...headers });
  res.end();
};

// Small bodies must arrive quickly; only uploads may take long.
async function readBody(req, timeout = BODY_TIMEOUT) {
  const chunks = [];
  let size = 0;
  const timer = setTimeout(() => req.destroy(fail(408, 'Request too slow')), timeout);
  try {
    for await (const chunk of req) {
      size += chunk.length;
      if (size <= MAX_BODY) chunks.push(chunk);
    }
  } finally {
    clearTimeout(timer);
  }
  if (size > MAX_BODY) throw fail(413, 'Request too large');
  return Buffer.concat(chunks).toString('utf8');
}

const readForm = async (req, timeout) => Object.fromEntries(new URLSearchParams(await readBody(req, timeout)));

async function readJson(req) {
  const body = await readBody(req);
  try {
    return Object(JSON.parse(body));
  } catch {
    throw fail(400, 'Invalid JSON');
  }
}

module.exports = { SECURITY_HEADERS, fail, send, sendHtml, sendJson, redirect, readForm, readJson };
