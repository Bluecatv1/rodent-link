const crypto = require('node:crypto');

const SESSION_MS = 7 * 24 * 60 * 60 * 1000;

// Sessions live in memory: restarting the server logs everyone out.
function createSessions(onEnd = () => {}) {
  const sessions = new Map();
  const end = (id) => {
    if (sessions.delete(id)) onEnd(id);
  };
  return {
    create(user) {
      for (const [old, session] of sessions) {
        if (session.expires < Date.now()) end(old);
      }
      const id = crypto.randomBytes(32).toString('hex');
      sessions.set(id, { user, expires: Date.now() + SESSION_MS });
      return id;
    },
    userFor(id) {
      const session = sessions.get(id);
      if (!session || session.expires < Date.now()) {
        end(id);
        return null;
      }
      return session.user;
    },
    remove: end,
    removeAll(user) {
      for (const [id, session] of sessions) {
        if (session.user === user) end(id);
      }
    },
  };
}

module.exports = { createSessions, SESSION_MS };
