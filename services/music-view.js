const icon = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;

const ICONS = {
  play: 'M8 5v14l11-7z',
  prev: 'M6 5h2v14H6zM20 5v14L9 12z',
  next: 'M16 5h2v14h-2zM4 5l11 7-11 7z',
  shuffle: 'M16 3l5 4-5 4V8h-1.5l-8 9H3v-2h2.6l8-9H16zM3 7h3.5l2.6 2.9-1.4 1.5L5.6 9H3zm11.9 8H16v-2l5 4-5 4v-3h-2l-2.6-2.9 1.4-1.5z',
  repeat: 'M7 6h10v3l4-4-4-4v3H5v7h2zm10 12H7v-3l-4 4 4 4v-3h12v-7h-2z',
  down: 'M6 8l6 6 6-6 2 2-8 8-8-8z',
};

const control = (id, name, label, extra = '') =>
  `<button type="button" id="${id}" class="ctl ${extra}" aria-label="${label}">${icon(ICONS[name])}</button>`;

const panels = `<p id="state" class="toast" role="status"></p>
<section id="songs" class="panel">
<div class="head"><h1>All music</h1><p id="count" class="mute"></p></div>
<div id="latest" class="latest" hidden><div id="latest-art" class="art"></div>
<div class="latest-text"><p class="mute">Added last</p><h2 id="latest-title"></h2><p id="latest-artist"></p>
<div class="actions"><button type="button" id="play-all" class="primary">Play all</button><button type="button" id="shuffle-all">Shuffle</button></div></div></div>
<input id="search" type="search" placeholder="Search title, artist or album" aria-label="Search music">
<div class="columns" aria-hidden="true"><span>Title</span><span>Album</span><span>Added by</span><span>Time</span></div>
<ol id="tracks" class="tracks"></ol></section>
<section id="albums" class="panel" hidden><h1>Albums</h1><div id="shelf" class="shelf"></div><div id="album-detail"></div></section>
<section id="upload" class="panel" hidden><h1>Upload</h1>
<form id="upload-form"><label class="drop" id="drop"><strong>Drop music here</strong><span class="mute">or tap to choose MP3, FLAC, MP4 or M4A</span>
<input id="files" type="file" accept=".mp3,.flac,.mp4,.m4a" multiple></label></form>
<ul id="queue" class="uploads"></ul></section>
<section id="new" class="panel" hidden><h1>New album</h1>
<form id="album-form" class="glass"><label>Album name<input id="album-name" maxlength="200" required></label>
<fieldset><legend>Add songs now (optional)</legend><div id="pick" class="pick" data-lenis-prevent></div></fieldset>
<button class="primary">Create album</button></form></section>`;

const player = `<div id="mini" class="mini" hidden>
<button type="button" id="open" class="mini-track" aria-label="Open now playing"><span id="mini-art" class="art"></span><span class="meta"><strong id="mini-title"></strong><small id="mini-artist"></small></span></button>
${control('mini-play', 'play', 'Play', 'play')}${control('mini-next', 'next', 'Next song')}<span class="mini-line"><i id="mini-fill"></i></span></div>
<dialog id="now" class="now" aria-label="Now playing" data-lenis-prevent>
<div class="now-inner">
${control('close', 'down', 'Close')}
<div class="stage"><div id="big-art" class="art"></div><video id="player" playsinline preload="metadata" hidden></video></div>
<div class="side"><canvas id="bars" width="480" height="64" aria-hidden="true"></canvas>
<div class="meta center"><h2 id="title"></h2><p id="artist"></p><p id="album" class="mute"></p></div>
<input id="seek" type="range" min="0" max="1000" value="0" aria-label="Seek">
<div class="times"><span id="at">0:00</span><span id="length">0:00</span></div>
<div class="controls">${control('shuffle', 'shuffle', 'Shuffle')}${control('prev', 'prev', 'Previous song')}${control('play', 'play', 'Play', 'play big')}${control('next', 'next', 'Next song')}${control('repeat', 'repeat', 'Repeat')}</div>
<input id="volume" type="range" min="0" max="100" value="100" aria-label="Volume">
</div></div></dialog>
<dialog id="edit" class="sheet" data-lenis-prevent><form id="edit-form" method="dialog">
<h2>Song details</h2>
<label>Title<input name="title" maxlength="200" required></label>
<label>Artist<input name="artist" maxlength="200"></label>
<label>Album<input name="album" maxlength="200"></label>
<label>Cover image (JPEG, PNG or WebP, 5 MB)<input name="cover" type="file" accept="image/jpeg,image/png,image/webp"></label>
<label>Add to a shared album<select name="playlist"></select></label>
<p id="edit-error" class="note bad" role="alert" hidden></p>
<div class="row"><button type="button" id="edit-cancel">Cancel</button><button class="primary">Save</button></div></form></dialog>`;

const musicView = {
  title: 'Music',
  render: () => `${panels}${player}`,
};

module.exports = { musicView };
