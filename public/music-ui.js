// Small builders shared by the library and the player. Text only goes in as text.
export const byId = (id) => document.getElementById(id);

export function element(tag, className, ...children) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  node.append(...children);
  return node;
}

export function button(className, onClick, ...children) {
  const node = element('button', className, ...children);
  node.type = 'button';
  node.addEventListener('click', onClick);
  return node;
}

export const clock = (seconds) => (Number.isFinite(seconds)
  ? `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}` : '0:00');

export const titleOf = (track) => track.title || track.name;
export const artistOf = (track) => track.artist || 'Unknown artist';
export const coverUrl = (track) => (track.cover ? `/music/api/cover/${track.id}?v=${track.coverAt}` : null);

// A steady colour for a song, so a missing cover still looks like itself. Only earth hues: clay to moss.
export const hueOf = (text) => 12 + ([...text].reduce((sum, c) => (sum * 31 + c.codePointAt(0)) % 360, 7) % 90);

export function art(track, node = element('span', 'art')) {
  node.style.setProperty('--h', hueOf(track.album || track.id));
  const url = coverUrl(track);
  if (!url) {
    node.replaceChildren('♪');
    return node;
  }
  const image = new Image();
  image.alt = '';
  image.loading = 'lazy';
  image.addEventListener('error', () => image.replaceWith('♪'));
  image.src = url;
  node.replaceChildren(image);
  return node;
}

// The strongest colour in a cover, as a hue.
export function coverHue(image) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 12;
  const pen = canvas.getContext('2d', { willReadFrequently: true });
  pen.drawImage(image, 0, 0, 12, 12);
  const { data } = pen.getImageData(0, 0, 12, 12);
  let best = { score: 0, hue: null };
  for (let i = 0; i < data.length; i += 4) {
    const [r, g, b] = data.subarray(i, i + 3);
    const max = Math.max(r, g, b);
    const span = max - Math.min(r, g, b);
    if (span <= best.score) continue;
    let hue = (r - g) / span + 4;
    if (max === r) hue = (g - b) / span;
    else if (max === g) hue = (b - r) / span + 2;
    best = { score: span, hue: (hue * 60 + 360) % 360 };
  }
  return best.hue;
}
