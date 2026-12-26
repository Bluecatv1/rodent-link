const fs = require('node:fs');
const crypto = require('node:crypto');
const path = require('node:path');
const { pipeline } = require('node:stream');
const { jsonFile } = require('../src/json-file');
const { SECURITY_HEADERS, fail, sendJson, readJson } = require('../src/http-utils');
const { imageExt, COVER_TYPES } = require('./music-meta');

const MAX_PICTURE = 25 * 1024 * 1024;
const MAX_TEXT = 500;

// Keeps line breaks, drops every other control character.
const cleanText = (value) => (typeof value === 'string' ? value : '')
  .replace(/\r\n?/g, '\n').replace(/[^\P{Cc}\n]/gu, '').trim().slice(0, MAX_TEXT);

// A real calendar day as YYYY-MM-DD; 2026-02-30 is refused.
function checkDay(day) {
  const date = /^\d{4}-\d{2}-\d{2}$/.test(day) ? new Date(`${day}T00:00:00Z`) : null;
  if (!date || Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== day) throw fail(400, 'Choose a valid day');
  return day;
}

function headerText(req) {
  try {
    return cleanText(decodeURIComponent(req.headers['x-description'] || ''));
  } catch {
    throw fail(400, 'Invalid description');
  }
}

async function readPicture(req, max) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size <= max) chunks.push(chunk); // drain so the client can read the reply
  }
  if (size > max) throw fail(413, 'Picture is too large (25 MB at most)');
  return Buffer.concat(chunks);
}

const view = `<form id="add" class="card pre">
<label>Pictures (JPEG, PNG or WebP, 25 MB each)<input id="files" type="file" accept="image/jpeg,image/png,image/webp" multiple required></label>
<label>Day<input id="day" type="date" required></label>
<label>Description<textarea id="description" rows="3" maxlength="${MAX_TEXT}" placeholder="What is happening here?"></textarea></label>
<button id="submit" class="primary">Add pictures</button>
<p id="state" class="mute" role="status"></p></form>
<div id="days"></div>
<dialog id="edit" data-lenis-prevent><form id="edit-form">
<h2>Edit picture</h2>
<label>Day<input name="day" type="date" required></label>
<label>Description<textarea name="description" rows="4" maxlength="${MAX_TEXT}"></textarea></label>
<p id="edit-error" class="note bad" role="alert" hidden></p>
<div class="row"><button type="button" id="edit-cancel">Cancel</button><button class="primary">Save</button></div></form></dialog>`;

function createPictures({ dataDir, maxPicture = MAX_PICTURE }) {
  const dir = path.join(dataDir, 'pictures');
  const db = jsonFile(path.join(dataDir, 'pictures.json'), { pictures: [] });

  async function upload(req, res, user) {
    const day = checkDay(req.headers['x-day']);
    const description = headerText(req);
    const body = await readPicture(req, maxPicture);
    const ext = imageExt(body);
    if (!ext) throw fail(415, 'Only JPEG, PNG or WebP pictures');
    const id = crypto.randomBytes(12).toString('hex');
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    fs.writeFileSync(path.join(dir, `${id}.${ext}`), body, { mode: 0o600 });
    const picture = { id, ext, day, description, uploadedBy: user, uploadedAt: new Date().toISOString() };
    db.write({ pictures: [...db.read().pictures, picture] });
    sendJson(res, 201, picture);
  }

  async function edit(req, res) {
    const body = await readJson(req);
    const changes = { day: checkDay(body.day), description: cleanText(body.description) };
    // Nothing is awaited from here on, so no other change is lost.
    const { pictures } = db.read();
    const picture = pictures.find((p) => p.id === body.id);
    if (!picture) throw fail(404, 'No such picture');
    const updated = { ...picture, ...changes };
    db.write({ pictures: pictures.map((p) => (p.id === body.id ? updated : p)) });
    sendJson(res, 200, updated);
  }

  function sendPicture(res, id) {
    const picture = db.read().pictures.find((p) => p.id === id);
    if (!picture) throw fail(404, 'No such picture');
    const file = path.join(dir, `${picture.id}.${picture.ext}`);
    const { size } = fs.statSync(file);
    res.writeHead(200, {
      ...SECURITY_HEADERS,
      'content-type': COVER_TYPES[picture.ext],
      'content-length': size,
      'cache-control': 'private, max-age=86400',
    });
    pipeline(fs.createReadStream(file), res, () => {});
  }

  return {
    title: 'Pictures',
    render: () => view,
    async api(req, res, { user, action }) {
      if (req.method === 'POST' && action === 'upload') return upload(req, res, user);
      if (req.method === 'POST' && action === 'edit') return edit(req, res);
      if (req.method === 'GET' && action === 'list') return sendJson(res, 200, db.read());
      const id = req.method === 'GET' && /^file\/([0-9a-f]+)$/.exec(action)?.[1];
      if (id) return sendPicture(res, id);
      throw fail(404, 'Not found');
    },
  };
}

module.exports = { createPictures };
