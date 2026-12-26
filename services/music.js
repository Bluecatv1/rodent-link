const fs = require('node:fs');
const crypto = require('node:crypto');
const path = require('node:path');
const { jsonFile } = require('../src/json-file');
const { fail, send, sendJson, readJson } = require('../src/http-utils');
const { saveUpload, streamFile } = require('./music-files');
const { readTags, saveCover, cleanField, COVER_TYPES, MAX_COVER } = require('./music-meta');
const { musicView } = require('./music-view');

const MAX_UPLOAD = 500 * 1024 * 1024;
const MAX_NAME = 200;

const cleanName = (name) =>
  String(name).split(/[/\\]/).pop().replace(/\p{Cc}/gu, '').trim().slice(-MAX_NAME);

function fileName(req) {
  try {
    return cleanName(decodeURIComponent(req.headers['x-file-name'] || ''));
  } catch {
    throw fail(400, 'Invalid file name');
  }
}

function createMusic({ dataDir, maxUpload = MAX_UPLOAD }) {
  const dir = path.join(dataDir, 'music');
  const coverDir = path.join(dataDir, 'covers');
  const db = jsonFile(path.join(dataDir, 'music.json'), { tracks: [], albums: [] });

  async function upload(req, res, user) {
    const name = fileName(req);
    if (!name) throw fail(400, 'Missing file name');
    const saved = await saveUpload(req, dir, name, maxUpload);
    const { picture, title, ...tags } = await readTags(path.join(dir, `${saved.id}.${saved.ext}`));
    const track = {
      ...saved, name, ...tags, title: title || cleanField(path.parse(name).name) || name,
      cover: picture ? saveCover(coverDir, saved.id, picture) : null, coverAt: Date.now(),
      uploadedBy: user, uploadedAt: new Date().toISOString(),
    };
    const data = db.read();
    db.write({ ...data, tracks: [...data.tracks, track] });
    sendJson(res, 201, track);
  }

  async function createAlbum(req, res, user) {
    const name = cleanName((await readJson(req)).name || '');
    if (!name) throw fail(400, 'Album needs a name');
    const album = { id: crypto.randomBytes(12).toString('hex'), name, createdBy: user, trackIds: [] };
    const data = db.read();
    db.write({ ...data, albums: [...data.albums, album] });
    sendJson(res, 201, album);
  }

  async function editAlbum(req, res, change) {
    const { albumId, trackId } = await readJson(req);
    const data = db.read();
    const album = data.albums.find((a) => a.id === albumId);
    if (!album || !data.tracks.some((t) => t.id === trackId)) throw fail(404, 'No such album or track');
    const updated = { ...album, trackIds: change(album.trackIds, trackId) };
    db.write({ ...data, albums: data.albums.map((a) => (a.id === albumId ? updated : a)) });
    sendJson(res, 200, updated);
  }

  // Reads and writes with nothing awaited in between, so no other change is lost.
  function updateTrack(res, id, changes) {
    const data = db.read();
    const track = data.tracks.find((t) => t.id === id);
    if (!track) throw fail(404, 'No such track');
    const updated = { ...track, ...changes };
    db.write({ ...data, tracks: data.tracks.map((t) => (t.id === id ? updated : t)) });
    sendJson(res, 200, updated);
  }

  async function editTrack(req, res) {
    const body = await readJson(req);
    const title = cleanField(body.title);
    if (!title) throw fail(400, 'Track needs a title');
    updateTrack(res, body.id, { title, artist: cleanField(body.artist), album: cleanField(body.album) });
  }

  async function uploadCover(req, res, id) {
    if (!db.read().tracks.some((t) => t.id === id)) throw fail(404, 'No such track');
    const chunks = [];
    let size = 0;
    for await (const chunk of req) {
      size += chunk.length;
      if (size <= MAX_COVER) chunks.push(chunk); // drain so the client can read the reply
    }
    if (size > MAX_COVER) throw fail(413, 'Cover is too large (5 MB at most)');
    const cover = saveCover(coverDir, id, Buffer.concat(chunks));
    if (!cover) throw fail(415, 'Only JPEG, PNG or WebP images');
    updateTrack(res, id, { cover, coverAt: Date.now() });
  }

  function sendCover(res, id) {
    const track = db.read().tracks.find((t) => t.id === id);
    if (!track?.cover) throw fail(404, 'No cover');
    const data = fs.readFileSync(path.join(coverDir, `${track.id}.${track.cover}`));
    send(res, 200, COVER_TYPES[track.cover], data, { 'cache-control': 'private, max-age=86400' });
  }

  const without = (ids, id) => ids.filter((other) => other !== id);
  const POSTS = new Map([
    ['upload', upload],
    ['edit', editTrack],
    ['albums', createAlbum],
    ['albums/add', (req, res) => editAlbum(req, res, (ids, id) => [...without(ids, id), id])],
    ['albums/remove', (req, res) => editAlbum(req, res, without)],
  ]);

  return {
    ...musicView,
    async api(req, res, { user, action }) {
      if (req.method === 'POST' && POSTS.has(action)) return POSTS.get(action)(req, res, user);
      if (req.method === 'GET' && action === 'library') return sendJson(res, 200, db.read());
      const coverId = /^cover\/([0-9a-f]+)$/.exec(action)?.[1];
      if (coverId && req.method === 'POST') return uploadCover(req, res, coverId);
      if (coverId && req.method === 'GET') return sendCover(res, coverId);
      const id = /^file\/([0-9a-f]+)$/.exec(action)?.[1];
      const track = req.method === 'GET' && db.read().tracks.find((t) => t.id === id);
      if (!track) throw fail(404, 'Not found');
      return streamFile(req, res, path.join(dir, `${track.id}.${track.ext}`), track.ext);
    },
  };
}

module.exports = { createMusic };
