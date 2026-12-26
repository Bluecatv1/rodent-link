const fs = require('node:fs');
const crypto = require('node:crypto');
const path = require('node:path');
const { once } = require('node:events');
const { pipeline } = require('node:stream');
const { finished } = require('node:stream/promises');
const { SECURITY_HEADERS, fail } = require('../src/http-utils');

const TYPES = { mp3: 'audio/mpeg', flac: 'audio/flac', mp4: 'video/mp4', m4a: 'audio/mp4' };

// Decide the type from the first bytes, never from what the client claims.
function detect(head, name) {
  const ext = path.extname(name).toLowerCase();
  if (head.toString('latin1', 0, 4) === 'fLaC') return 'flac';
  if (head.toString('latin1', 4, 8) === 'ftyp') return ext === '.m4a' ? 'm4a' : 'mp4';
  if (head.toString('latin1', 0, 3) === 'ID3') return ext === '.flac' ? 'flac' : 'mp3';
  const isFrame = head[0] === 0xff && (head[1] & 0xe0) === 0xe0 && (head[1] & 0x06) !== 0;
  return isFrame ? 'mp3' : null;
}

// Streams the request body to disk and returns {id, ext, size}.
async function saveUpload(req, dir, name, maxBytes) {
  if (Number(req.headers['content-length']) > maxBytes) throw fail(413, 'File is too large');
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const id = crypto.randomBytes(12).toString('hex');
  const temp = path.join(dir, `${id}.part`);
  const out = fs.createWriteStream(temp, { mode: 0o600 });
  const written = finished(out);
  written.catch(() => {}); // awaited below
  let size = 0;
  let head = Buffer.alloc(0);
  try {
    for await (const chunk of req) {
      size += chunk.length;
      if (size > maxBytes) continue; // drain so the client can read the reply
      if (head.length < 8) head = Buffer.concat([head, chunk]).subarray(0, 8);
      if (out.errored) throw out.errored;
      if (!out.write(chunk)) await once(out, 'drain');
    }
    out.end();
    await written;
    if (size > maxBytes) throw fail(413, 'File is too large');
    const ext = detect(head, name);
    if (!ext) throw fail(415, 'Only MP3, FLAC, MP4 or M4A files');
    fs.renameSync(temp, path.join(dir, `${id}.${ext}`));
    return { id, ext, size };
  } finally {
    out.destroy();
    fs.rmSync(temp, { force: true });
  }
}

// Returns [start, end], null for the whole file, or false if it cannot be met.
function parseRange(header, size) {
  const match = /^bytes=(\d*)-(\d*)$/.exec(header || '');
  if (!match || (!match[1] && !match[2])) return null;
  const start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
  const end = match[1] && match[2] ? Math.min(Number(match[2]), size - 1) : size - 1;
  return start <= end ? [start, end] : false;
}

function streamFile(req, res, file, ext) {
  const { size } = fs.statSync(file);
  const range = parseRange(req.headers.range, size);
  if (range === false) {
    res.writeHead(416, { ...SECURITY_HEADERS, 'content-range': `bytes */${size}` });
    return res.end();
  }
  const [start, end] = range || [0, size - 1];
  res.writeHead(range ? 206 : 200, {
    ...SECURITY_HEADERS,
    'content-type': TYPES[ext],
    'content-length': end - start + 1,
    'accept-ranges': 'bytes',
    ...(range && { 'content-range': `bytes ${start}-${end}/${size}` }),
  });
  // pipeline also closes the file when the client goes away.
  return pipeline(fs.createReadStream(file, { start, end }), res, () => {});
}

module.exports = { saveUpload, streamFile };
