const fs = require('node:fs');
const path = require('node:path');
const { WebSocketServer } = require('ws');

const HISTORY = 100;
const MAX_TEXT = 1000;
const BURST = 10;
const BURST_MS = 5000;

function loadHistory(file) {
  if (!fs.existsSync(file)) return [];
  const content = fs.readFileSync(file, 'utf8');
  // End a line cut short by a crash, so the next message is not glued to it.
  if (content && !content.endsWith('\n')) fs.appendFileSync(file, '\n');
  return content.split('\n').slice(-HISTORY - 1).flatMap((line) => {
    try {
      return [JSON.parse(line)];
    } catch {
      return []; // empty last line, or one cut short by a crash
    }
  });
}

function parseText(data) {
  try {
    const { text } = JSON.parse(data);
    return typeof text === 'string' && text.trim() && text.length <= MAX_TEXT ? text : null;
  } catch {
    return null;
  }
}

function createChat({ dataDir }) {
  fs.mkdirSync(dataDir, { recursive: true, mode: 0o700 });
  const file = path.join(dataDir, 'chat.jsonl');
  const wss = new WebSocketServer({ noServer: true, maxPayload: 8 * 1024 });
  const owners = new Map();
  let history = loadHistory(file);

  function publish(from, text) {
    const message = { from, text, at: new Date().toISOString() };
    try {
      fs.appendFileSync(file, `${JSON.stringify(message)}\n`, { mode: 0o600 });
    } catch (error) {
      console.error(error); // still delivered, only the history misses it
    }
    history = [...history, message].slice(-HISTORY);
    for (const socket of owners.keys()) socket.send(JSON.stringify({ type: 'message', message }));
  }

  function accept(socket, user, sessionId) {
    owners.set(socket, sessionId);
    let recent = [];
    socket.on('error', () => {});
    socket.on('close', () => owners.delete(socket));
    socket.on('message', (data) => {
      // A closing socket can still deliver frames.
      if (socket.readyState !== socket.OPEN) return;
      const now = Date.now();
      recent = [...recent.filter((at) => now - at < BURST_MS), now];
      const text = recent.length <= BURST && parseText(data);
      if (text) publish(user, text);
    });
    socket.send(JSON.stringify({ type: 'history', messages: history }));
  }

  return {
    title: 'Chat',
    script: '/static/chat.js',
    render: (user) => `<section class="card pre"><ul id="log" data-user="${user}" data-lenis-prevent aria-live="polite"></ul>
<p id="state" class="mute">Connecting…</p>
<form id="send" class="send"><input id="text" aria-label="Message" placeholder="Message" maxlength="${MAX_TEXT}" autocomplete="off" required>
<button class="primary">Send</button></form></section>`,
    upgrade(req, socket, head, { user, sessionId }) {
      wss.handleUpgrade(req, socket, head, (ws) => accept(ws, user, sessionId));
    },
    sessionEnded(sessionId) {
      for (const [socket, id] of owners) if (id === sessionId) socket.close(4001, 'Signed out');
    },
    close() {
      for (const socket of owners.keys()) socket.terminate();
    },
  };
}

module.exports = { createChat };
