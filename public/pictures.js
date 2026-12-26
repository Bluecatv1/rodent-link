import { byId, element, button } from './music-ui.js';

let editing = null;
// Pictures already on screen are not animated again after a change.
let shown = new Set();

async function call(action, options) {
  const res = await fetch(`/pictures/api/${action}`, options);
  if (res.redirected) throw new Error('You are signed out. Reload the page.');
  if (!res.ok) throw new Error((await res.text()).slice(0, 200));
  return res.json();
}

// The day here, not in UTC, and always in the Gregorian calendar.
function today() {
  const now = new Date();
  const two = (n) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
}

function dayName(day) {
  const [year, month, date] = day.split('-').map(Number);
  return new Date(year, month - 1, date)
    .toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
}

function openEditor(picture) {
  editing = picture.id;
  const { day, description } = byId('edit-form').elements;
  day.value = picture.day;
  description.value = picture.description;
  byId('edit-error').hidden = true;
  byId('edit').showModal();
}

function card(picture) {
  const image = new Image();
  image.loading = 'lazy';
  image.alt = picture.description || `Picture added by ${picture.uploadedBy}`;
  image.src = `/pictures/api/file/${picture.id}`;
  const link = element('a', '', image);
  link.href = image.src;
  link.target = '_blank';
  const more = button('quiet', () => openEditor(picture), 'Edit');
  more.setAttribute('aria-label', `Edit picture: ${image.alt}`);
  const caption = element('figcaption', '');
  if (picture.description) caption.append(element('p', 'text', picture.description));
  caption.append(element('div', 'by', element('small', 'mute', `Added by ${picture.uploadedBy}`), more));
  return element('figure', shown.has(picture.id) ? 'picture' : 'picture appear', link, caption);
}

async function refresh() {
  const { pictures } = await call('list');
  const days = new Map();
  for (const picture of [...pictures].reverse()) days.set(picture.day, [...(days.get(picture.day) || []), picture]);
  const sections = [...days].sort(([a], [b]) => (a < b ? 1 : -1)).map(([day, list]) =>
    element('section', 'day', element('h2', '', dayName(day)), element('div', 'wall', ...list.map(card))));
  byId('days').replaceChildren(...(sections.length ? sections : [element('p', 'mute', 'No pictures yet. Add the first one above.')]));
  shown = new Set(pictures.map((p) => p.id));
}

byId('day').value = today();

byId('add').addEventListener('submit', async (event) => {
  event.preventDefault();
  const files = [...byId('files').files];
  const headers = { 'x-day': byId('day').value, 'x-description': encodeURIComponent(byId('description').value) };
  const submit = byId('submit');
  const failed = [];
  submit.disabled = true;
  submit.setAttribute('aria-busy', 'true');
  for (const [i, file] of files.entries()) {
    byId('state').textContent = `Adding ${i + 1} of ${files.length}…`;
    try {
      await call('upload', { method: 'POST', headers, body: file });
    } catch (error) {
      failed.push({ file, message: error.message });
    }
  }
  byId('state').textContent = failed.length
    ? `Not added: ${failed.map(({ file, message }) => `${file.name} (${message})`).join(', ')}` : 'Added.';
  // Keep what was typed when something failed, but only the files still to add.
  const left = new DataTransfer();
  failed.forEach(({ file }) => left.items.add(file));
  byId('files').files = left.files;
  if (!failed.length) byId('description').value = '';
  submit.disabled = false;
  submit.removeAttribute('aria-busy');
  refresh().catch((error) => { byId('state').textContent = error.message; });
});

byId('edit-cancel').addEventListener('click', () => byId('edit').close());
byId('edit-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const { day, description } = event.target.elements;
  try {
    await call('edit', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ id: editing, day: day.value, description: description.value }),
    });
    byId('edit').close();
    await refresh();
  } catch (error) {
    byId('edit-error').textContent = error.message;
    byId('edit-error').hidden = false;
  }
});

refresh().catch((error) => { byId('state').textContent = error.message; });
