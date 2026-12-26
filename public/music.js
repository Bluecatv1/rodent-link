import { byId, element, button, art, clock, titleOf, artistOf, hueOf, coverHue } from './music-ui.js';
import { playList, update, current, onChange } from './music-player.js';

let library = { tracks: [], albums: [] };
let openAlbum = null;
let editing = null;
// Rows already on screen are not animated again after a change.
let shown = new Set();

const say = (text) => { byId('state').textContent = text; };

async function call(action, options) {
  const res = await fetch(`/music/api/${action}`, options);
  if (!res.ok) throw new Error((await res.text()).slice(0, 200));
  return res.json();
}
const post = (action, data) =>
  call(action, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(data) });

// Show failures on the page instead of losing them.
const run = (task) => task().then(refresh).catch((error) => say(error.message));

const fresh = (node, key) => {
  if (!shown.has(key)) node.classList.add('appear');
  return node;
};

function trackRow(track, list, key, extra) {
  const cover = art(track);
  if (current()?.id === track.id) cover.append(element('span', 'eq', element('i'), element('i'), element('i')));
  const song = button('song', () => playList(list, track.id), cover, element('span', 'meta',
    element('strong', '', titleOf(track)), element('small', '', artistOf(track))));
  const item = element('li', current()?.id === track.id ? 'track on' : 'track', song,
    element('span', 'cell album', track.album || ''), element('span', 'cell by', track.uploadedBy),
    element('span', 'time', track.duration ? clock(track.duration) : ''), extra(track));
  return fresh(item, `${key} ${track.id}`);
}

const editButton = (track) => {
  const node = button('more', () => openEditor(track), '⋯');
  node.setAttribute('aria-label', `Edit ${titleOf(track)}`);
  return node;
};

const empty = (text) => element('li', 'empty', text);

function searched() {
  const words = byId('search').value.trim().toLowerCase();
  const tracks = [...library.tracks].reverse();
  return words ? tracks.filter((t) => `${titleOf(t)} ${artistOf(t)} ${t.album || ''}`.toLowerCase().includes(words)) : tracks;
}

function drawLatest() {
  const track = library.tracks.at(-1);
  byId('latest').hidden = !track;
  if (!track) return;
  art(track, byId('latest-art'));
  const tint = (hue) => byId('latest').style.setProperty('--latest', hue);
  tint(hueOf(track.album || track.id));
  const image = byId('latest-art').querySelector('img');
  image?.addEventListener('load', () => tint(Math.round(coverHue(image) ?? hueOf(track.id))));
  byId('latest-title').textContent = titleOf(track);
  byId('latest-artist').textContent = artistOf(track);
}

function drawSongs() {
  const list = searched();
  const rows = list.map((t) => trackRow(t, list, 'songs', editButton));
  byId('tracks').replaceChildren(...(rows.length ? rows : [empty(library.tracks.length ? 'Nothing matches.' : 'No songs yet. Add some in Upload.')]));
  const songs = library.tracks.length;
  const artists = new Set(library.tracks.map(artistOf)).size;
  byId('count').textContent = `${songs} ${songs === 1 ? 'song' : 'songs'} by ${artists} ${artists === 1 ? 'artist' : 'artists'}`;
  drawLatest();
}

const tracksIn = (album) => {
  const byTrackId = new Map(library.tracks.map((t) => [t.id, t]));
  return album.trackIds.map((id) => byTrackId.get(id)).filter(Boolean);
};

function albumCover(album, tracks) {
  if (tracks.length >= 4) return element('span', 'art collage', ...tracks.slice(0, 4).map((t) => art(t)));
  return art(tracks.find((t) => t.cover) || tracks[0] || { id: album.id });
}

function albumCard(album) {
  const tracks = tracksIn(album);
  const card = button('record', () => {
    openAlbum = openAlbum === album.id ? null : album.id;
    drawAlbums();
  }, albumCover(album, tracks), element('span', 'meta',
    element('strong', '', album.name),
    element('small', '', `${tracks.length} ${tracks.length === 1 ? 'song' : 'songs'}, made by ${album.createdBy}`)));
  card.setAttribute('aria-pressed', album.id === openAlbum);
  return fresh(card, album.id);
}

function albumDetail(album) {
  const tracks = tracksIn(album);
  const remove = (track) => {
    const node = button('more', () => run(() => post('albums/remove', { albumId: album.id, trackId: track.id })), '✕');
    node.setAttribute('aria-label', `Remove ${titleOf(track)} from ${album.name}`);
    return node;
  };
  const rows = tracks.map((t) => trackRow(t, tracks, album.id, remove));
  return element('div', 'detail', element('h2', '', album.name),
    element('div', 'hero-actions', button('primary', () => playList(tracks), 'Play album')),
    element('ol', 'tracks', ...(rows.length ? rows : [empty('Empty. Add songs from a song’s ⋯ menu.')])));
}

function drawAlbums() {
  const cards = library.albums.map(albumCard);
  byId('shelf').replaceChildren(...(cards.length ? cards : [element('p', 'empty', 'No albums yet.')]));
  const album = library.albums.find((a) => a.id === openAlbum);
  byId('album-detail').replaceChildren(...(album ? [albumDetail(album)] : []));
}

function drawPicker() {
  const ticked = new Set([...byId('pick').querySelectorAll('input:checked')].map((i) => i.value));
  byId('pick').replaceChildren(...library.tracks.map((track) => {
    const box = element('input');
    box.type = 'checkbox';
    box.value = track.id;
    box.checked = ticked.has(track.id);
    return element('label', '', box, element('span', 'meta', element('strong', '', titleOf(track)), element('small', '', artistOf(track))));
  }));
}

function draw() {
  drawSongs();
  drawAlbums();
  const next = new Set();
  for (const [key, list] of [['songs', library.tracks], ...library.albums.map((a) => [a.id, tracksIn(a)])]) {
    for (const track of list) next.add(`${key} ${track.id}`);
  }
  for (const album of library.albums) next.add(album.id);
  shown = next;
}

async function refresh() {
  library = await call('library');
  update(library.tracks);
  draw();
  drawPicker();
}

function openEditor(track) {
  editing = track.id;
  const form = byId('edit-form');
  form.reset();
  form.elements.title.value = titleOf(track);
  form.elements.artist.value = track.artist || '';
  form.elements.album.value = track.album || '';
  form.elements.playlist.replaceChildren(new Option('Do not add', ''), ...library.albums.map((a) => new Option(a.name, a.id)));
  byId('edit-error').hidden = true;
  byId('edit').showModal();
}

byId('edit-cancel').addEventListener('click', () => byId('edit').close());
byId('edit-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const { title, artist, album, cover, playlist } = event.target.elements;
  try {
    if (cover.files[0]) await call(`cover/${editing}`, { method: 'POST', body: cover.files[0] });
    await post('edit', { id: editing, title: title.value, artist: artist.value, album: album.value });
    if (playlist.value) await post('albums/add', { albumId: playlist.value, trackId: editing });
    byId('edit').close();
    await refresh();
  } catch (error) {
    byId('edit-error').textContent = error.message;
    byId('edit-error').hidden = false;
  }
});

// fetch() cannot report upload progress, XMLHttpRequest can.
const send = (file, onProgress) => new Promise((resolve, reject) => {
  const request = new XMLHttpRequest();
  request.open('POST', '/music/api/upload');
  request.setRequestHeader('x-file-name', encodeURIComponent(file.name));
  request.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded / e.total);
  request.onload = () => (request.status === 201 ? resolve() : reject(new Error(request.responseText.slice(0, 200) || 'Upload failed')));
  request.onerror = () => reject(new Error('Connection lost'));
  request.send(file);
});

async function uploadAll(files) {
  for (const file of files) {
    const bar = element('progress');
    bar.max = 1;
    bar.value = 0;
    const status = element('small', 'mute', 'Uploading…');
    byId('queue').prepend(element('li', 'appear', element('strong', '', file.name), bar, status));
    try {
      await send(file, (part) => { bar.value = part; });
      bar.value = 1;
      status.textContent = 'Added to All music';
      await refresh();
    } catch (error) {
      status.textContent = error.message;
      status.className = 'note bad';
    }
  }
}

byId('files').addEventListener('change', (event) => {
  const files = [...event.target.files];
  event.target.value = '';
  uploadAll(files);
});
const drop = byId('drop');
for (const type of ['dragenter', 'dragover']) drop.addEventListener(type, (e) => { e.preventDefault(); drop.classList.add('over'); });
drop.addEventListener('dragleave', () => drop.classList.remove('over'));
drop.addEventListener('drop', (event) => {
  event.preventDefault();
  drop.classList.remove('over');
  uploadAll([...event.dataTransfer.files]);
});

byId('album-form').addEventListener('submit', (event) => {
  event.preventDefault();
  const ids = [...byId('pick').querySelectorAll('input:checked')].map((i) => i.value);
  run(async () => {
    const album = await post('albums', { name: byId('album-name').value });
    for (const trackId of ids) await post('albums/add', { albumId: album.id, trackId });
    event.target.reset();
    openAlbum = album.id;
    location.hash = '#albums';
  });
});

byId('search').addEventListener('input', drawSongs);
byId('play-all').addEventListener('click', () => playList(searched(), undefined, false));
byId('shuffle-all').addEventListener('click', () => playList(searched(), undefined, true));
onChange(draw);

// One panel per tab, so the music keeps playing while you move around.
const panels = [...document.querySelectorAll('.panel')];
function openTab() {
  const next = panels.find((p) => `#${p.id}` === location.hash) || panels[0];
  if (!next.hidden && panels.every((p) => p === next || p.hidden)) return;
  panels.forEach((p) => { p.hidden = p !== next; });
  document.body.dataset.tab = next.id;
  say('');
  window.scrollTo(0, 0);
  window.__lenis?.scrollTo(0, { immediate: true });
  window.gsap?.fromTo(next, { opacity: 0, scaleX: 0.94, scaleY: 0.98, filter: 'blur(8px)' },
    { opacity: 1, scaleX: 1, scaleY: 1, filter: 'blur(0px)', duration: 0.7, ease: 'expo.out', clearProps: 'filter,scale,transform' });
}
// The ids are also the tab names, so stop the browser jumping to them.
window.addEventListener('hashchange', openTab);
openTab();
run(async () => {});
