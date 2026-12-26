import { byId, art, clock, titleOf, artistOf, coverUrl, coverHue, hueOf } from './music-ui.js';

const media = byId('player');
const now = byId('now');
const bars = byId('bars');
const ICON = { play: 'M8 5v14l11-7z', pause: 'M7 5h4v14H7zM13 5h4v14h-4z' };
const REPEAT = ['off', 'all', 'one'];

let state = { queue: [], index: -1, shuffle: false, repeat: 'off' };
const listeners = new Set();
export const current = () => state.queue[state.index] || null;
export const onChange = (listener) => listeners.add(listener);
const announce = () => listeners.forEach((listener) => listener(current()));

const shuffled = (list) => list.map((item) => [Math.random(), item]).sort((a, b) => a[0] - b[0]).map(([, item]) => item);

// The cover is the only source of colour: everything tinted follows this one value.
function setHue(hue) {
  document.body.style.setProperty('--h', hue);
}

function show(track) {
  byId('mini').hidden = false;
  byId('title').textContent = byId('mini-title').textContent = titleOf(track);
  byId('artist').textContent = byId('mini-artist').textContent = artistOf(track);
  byId('album').textContent = track.album ? `From ${track.album}, added by ${track.uploadedBy}` : `Added by ${track.uploadedBy}`;
  art(track, byId('mini-art'));
  art(track, byId('big-art'));
  setHue(hueOf(track.album || track.id));
  const image = byId('big-art').querySelector('img');
  // Lazy images wait until the dialog opens; the colour is wanted straight away.
  if (image) image.loading = 'eager';
  image?.addEventListener('load', () => {
    const hue = coverHue(image);
    if (hue !== null && current()?.id === track.id) setHue(Math.round(hue));
  });
  if (navigator.mediaSession) {
    navigator.mediaSession.metadata = new MediaMetadata({
      title: titleOf(track), artist: artistOf(track), album: track.album || '',
      artwork: coverUrl(track) ? [{ src: coverUrl(track) }] : [],
    });
  }
}

const start = () => media.play().catch(() => {
  byId('state').textContent = `This browser cannot play ${titleOf(current())}`;
});

function load(index) {
  state = { ...state, index };
  const track = current();
  media.src = `/music/api/file/${track.id}`;
  byId('state').textContent = '';
  show(track);
  announce();
  start();
}

export function playList(tracks, id, shuffle = state.shuffle) {
  if (!tracks.length) return;
  if (id === current()?.id && !media.paused) return now.showModal();
  const first = tracks.find((t) => t.id === id) || (shuffle ? shuffled(tracks)[0] : tracks[0]);
  const queue = shuffle ? [first, ...shuffled(tracks.filter((t) => t.id !== first.id))] : [...tracks];
  state = { ...state, queue, shuffle };
  byId('shuffle').setAttribute('aria-pressed', shuffle);
  return load(queue.findIndex((t) => t.id === first.id));
}

// Details can change while a song plays.
export function update(tracks) {
  const byTrackId = new Map(tracks.map((t) => [t.id, t]));
  const before = current();
  state = { ...state, queue: state.queue.map((t) => byTrackId.get(t.id) || t) };
  const after = current();
  if (after && JSON.stringify(after) !== JSON.stringify(before)) show(after);
}

const step = (by) => {
  if (!state.queue.length) return;
  load((state.index + by + state.queue.length) % state.queue.length);
};
const previous = () => (media.currentTime > 4 ? (media.currentTime = 0) : step(-1));
const toggle = () => (media.paused ? start() : media.pause());

function setPlaying(playing) {
  document.body.classList.toggle('playing', playing);
  for (const id of ['play', 'mini-play']) {
    byId(id).querySelector('path').setAttribute('d', playing ? ICON.pause : ICON.play);
    byId(id).setAttribute('aria-label', playing ? 'Pause' : 'Play');
  }
  if (playing) draw();
}

// Real frequencies on a computer. Phones keep the plain audio path, so music goes on when the screen locks.
let analyser = null;
function listen() {
  if (analyser || !window.matchMedia('(pointer: fine)').matches || !window.AudioContext) return;
  const context = new AudioContext();
  analyser = context.createAnalyser();
  analyser.fftSize = 128;
  context.createMediaElementSource(media).connect(analyser).connect(context.destination);
  media.addEventListener('play', () => context.resume());
  context.resume();
}

let drawing = false;
function draw() {
  if (drawing || !now.open || media.paused) return;
  drawing = true;
  const pen = bars.getContext('2d');
  const levels = new Uint8Array(64);
  const frame = (time) => {
    if (!now.open || media.paused) {
      drawing = false;
      return;
    }
    analyser?.getByteFrequencyData(levels);
    pen.fillStyle = getComputedStyle(byId('seek')).accentColor;
    pen.clearRect(0, 0, bars.width, bars.height);
    for (let i = 0; i < 40; i += 1) {
      const level = analyser ? levels[i] / 255 : 0.25 + 0.6 * Math.abs(Math.sin(time / 260 + i * 0.7) * Math.sin(time / 610 + i * 0.23));
      const height = Math.max(4, level * bars.height);
      pen.fillRect(i * 12 + 2, (bars.height - height) / 2, 7, height);
    }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

byId('open').addEventListener('click', () => { now.showModal(); draw(); });
byId('close').addEventListener('click', () => now.close());
for (const id of ['play', 'mini-play']) byId(id).addEventListener('click', () => { listen(); toggle(); });
for (const id of ['next', 'mini-next']) byId(id).addEventListener('click', () => step(1));
byId('prev').addEventListener('click', previous);
byId('shuffle').addEventListener('click', (event) => {
  const shuffle = !state.shuffle;
  const track = current();
  // Turning it on mixes what is still to come.
  const queue = shuffle ? [...state.queue.slice(0, state.index + 1), ...shuffled(state.queue.slice(state.index + 1))] : state.queue;
  state = { ...state, shuffle, queue, index: queue.indexOf(track) };
  event.currentTarget.setAttribute('aria-pressed', shuffle);
});
byId('repeat').addEventListener('click', (event) => {
  const repeat = REPEAT[(REPEAT.indexOf(state.repeat) + 1) % REPEAT.length];
  state = { ...state, repeat };
  event.currentTarget.setAttribute('aria-pressed', repeat !== 'off');
  event.currentTarget.setAttribute('aria-label', `Repeat ${repeat}`);
  event.currentTarget.dataset.n = repeat;
});
byId('volume').addEventListener('input', (event) => { media.volume = event.target.value / 100; });
byId('seek').addEventListener('input', (event) => {
  if (media.duration) media.currentTime = (event.target.value / 1000) * media.duration;
});

media.addEventListener('play', () => setPlaying(true));
media.addEventListener('pause', () => setPlaying(false));
media.addEventListener('ended', () => {
  if (state.repeat === 'one') return start();
  if (state.index === state.queue.length - 1 && state.repeat === 'off') return setPlaying(false);
  return step(1);
});
media.addEventListener('timeupdate', () => {
  const part = media.duration ? media.currentTime / media.duration : 0;
  byId('seek').value = part * 1000;
  byId('mini-fill').style.transform = `scaleX(${part})`;
  byId('at').textContent = clock(media.currentTime);
  byId('length').textContent = clock(media.duration);
});
// An MP4 with pictures takes the place of the cover.
media.addEventListener('loadedmetadata', () => {
  const video = media.videoWidth > 0;
  media.hidden = !video;
  byId('big-art').hidden = video;
});
for (const [action, handler] of [['play', start], ['pause', () => media.pause()], ['previoustrack', previous], ['nexttrack', () => step(1)]]) {
  navigator.mediaSession?.setActionHandler(action, handler);
}
