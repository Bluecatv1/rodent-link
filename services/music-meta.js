const fs = require('node:fs');
const path = require('node:path');

const MAX_COVER = 5 * 1024 * 1024;
const MAX_FIELD = 200;
const COVER_TYPES = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };

// Cut first: a tag can decode to tens of megabytes.
const cleanField = (value) => String(value || '').slice(0, MAX_FIELD * 4).replace(/\p{Cc}/gu, ' ').trim().slice(0, MAX_FIELD);

// The type comes from the bytes: a tag or a client may claim anything.
function imageExt(data) {
  if (data.length > 3 && data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff) return 'jpg';
  if (data.length > 8 && data.toString('latin1', 0, 8) === '\x89PNG\r\n\x1a\n') return 'png';
  if (data.length > 12 && data.toString('latin1', 0, 4) === 'RIFF' && data.toString('latin1', 8, 12) === 'WEBP') return 'webp';
  return null;
}

// Returns the extension saved, or null if this is not a usable image.
function saveCover(dir, id, data) {
  const ext = data.length <= MAX_COVER && imageExt(data);
  if (!ext) return null;
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  fs.writeFileSync(path.join(dir, `${id}.${ext}`), data, { mode: 0o600 });
  return ext;
}

const MAX_PADDING = 64 * 1024;

// The parser holds every ID3 tag it meets in memory, and each may unpack to 64 MB.
// So one leading tag is allowed, and only with the audio straight after it.
async function safeToParse(file) {
  const handle = await fs.promises.open(file);
  try {
    const head = Buffer.alloc(10);
    await handle.read(head, 0, 10, 0);
    if (head.toString('latin1', 0, 3) !== 'ID3') return true;
    const size = head.subarray(6, 10).reduce((sum, byte) => sum * 128 + (byte & 0x7f), 0);
    const after = Buffer.alloc(MAX_PADDING);
    const { bytesRead } = await handle.read(after, 0, MAX_PADDING, 10 + size + (head[5] & 0x10 ? 10 : 0));
    const at = after.subarray(0, bytesRead).findIndex((byte) => byte !== 0);
    if (at < 0) return false;
    return after.toString('latin1', at, at + 4) === 'fLaC' || (after[at] === 0xff && (after[at + 1] & 0xe0) === 0xe0);
  } finally {
    await handle.close();
  }
}

// Tags are a bonus: a file that cannot be parsed is still a track.
async function readTags(file) {
  const none = { title: '', artist: '', album: '', duration: 0, picture: null };
  try {
    if (!(await safeToParse(file))) return none;
    const { parseFile } = await import('music-metadata');
    const { common, format } = await parseFile(file, { duration: true });
    return {
      title: cleanField(common.title),
      artist: cleanField(common.artist),
      album: cleanField(common.album),
      duration: Number.isFinite(format.duration) ? Math.round(format.duration) : 0,
      picture: common.picture?.[0] ? Buffer.from(common.picture[0].data) : null,
    };
  } catch (error) {
    console.warn(`could not read tags: ${error.message}`);
    return none;
  }
}

module.exports = { readTags, saveCover, imageExt, cleanField, COVER_TYPES, MAX_COVER };
