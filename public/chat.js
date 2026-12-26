const log = document.getElementById('log');
const state = document.getElementById('state');
const input = document.getElementById('text');
let socket;

function show({ from, text, at }) {
  const item = document.createElement('li');
  item.className = from === log.dataset.user ? 'msg mine appear' : 'msg appear';
  const who = document.createElement('small');
  who.textContent = `${from} · ${new Date(at).toLocaleString()}`;
  item.append(who, text);
  log.append(item);
  log.scrollTop = log.scrollHeight;
}

function connect() {
  socket = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/chat/ws`);
  socket.onopen = () => { state.textContent = 'Connected'; };
  socket.onmessage = ({ data }) => {
    const event = JSON.parse(data);
    if (event.type === 'history') log.replaceChildren();
    (event.type === 'history' ? event.messages : [event.message]).forEach(show);
  };
  socket.onclose = ({ code }) => {
    if (code === 4001) return location.assign('/login');
    state.textContent = 'Disconnected, retrying…';
    return setTimeout(connect, 3000);
  };
}

document.getElementById('send').addEventListener('submit', (event) => {
  event.preventDefault();
  if (socket.readyState !== WebSocket.OPEN) return;
  socket.send(JSON.stringify({ text: input.value }));
  input.value = '';
});

connect();
