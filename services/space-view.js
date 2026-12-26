const bar = (key, label) => `<div class="bar" data-bar="${key}" role="meter" aria-label="${label}" aria-valuemin="0" aria-valuemax="100"><span aria-hidden="true">${label}</span><i></i></div>`;

const spaceView = (user) => `<div id="game" data-user="${user}">
<canvas id="world" data-lenis-prevent aria-label="The island"></canvas>
<div class="vitals">${bar('health', 'Health')}${bar('food', 'Food')}${bar('water', 'Water')}<p id="where"></p><p id="friend-vitals"></p></div>
<canvas id="map" width="340" height="340" aria-label="Map"></canvas>
<p id="toast" role="status"></p>
<div class="tools"><button type="button" id="bag-open">Bag</button><button type="button" id="journal-open">Journal</button><button type="button" id="emote-open">Emote</button></div>
<div id="emotes" hidden></div>
<div id="stick" aria-hidden="true"><i></i></div>
<div id="actions"></div>
<p id="help">Move with WASD or arrows, hold Shift to run, drag to look. E does the main action.</p>
<div id="away"><p>Sailing to the island…</p><button type="button" hidden>Play here</button></div>
<dialog id="panel" data-lenis-prevent><div class="panel-head"><h2 id="panel-title"></h2><button type="button" id="panel-close" aria-label="Close">✕</button></div><div id="panel-body"></div></dialog>
</div>`;

module.exports = { spaceView };
