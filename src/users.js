const path = require('node:path');
const crypto = require('node:crypto');
const { promisify } = require('node:util');
const { jsonFile } = require('./json-file');

const scrypt = promisify(crypto.scrypt);
const KEY_LENGTH = 64;

async function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = (await scrypt(password, salt, KEY_LENGTH)).toString('hex');
  return { salt, hash };
}

function createUserStore({ dataDir, users, initialPassword }) {
  const { read, write } = jsonFile(path.join(dataDir, 'users.json'), {});

  // Only missing users are seeded, so a changed password is never reset.
  async function seed() {
    const missing = users.filter((name) => !Object.hasOwn(read(), name));
    if (missing.length === 0) return;
    if (!initialPassword) throw new Error('Set INITIAL_PASSWORD (see README) to create the users');
    const added = await Promise.all(missing.map(async (name) => [name, { ...(await hashPassword(initialPassword)), mustChange: true }]));
    write({ ...read(), ...Object.fromEntries(added) });
  }
  const ready = seed();

  async function verify(name, password) {
    await ready;
    const records = read();
    const record = Object.hasOwn(records, name) ? records[name] : null;
    // Unknown users still cost one hash, so timing does not reveal who exists.
    const key = await scrypt(password, record ? record.salt : 'no-user', KEY_LENGTH);
    if (record === null || !crypto.timingSafeEqual(key, Buffer.from(record.hash, 'hex'))) return false;
    // The password may have changed while the hash was being computed.
    return read()[name]?.hash === record.hash;
  }

  // Hash first, so nothing can slip in between checking the old password and saving.
  async function changePassword(name, current, next) {
    const record = await hashPassword(next);
    if (!(await verify(name, current))) return false;
    write({ ...read(), [name]: record });
    return true;
  }

  const mustChange = (name) => read()[name]?.mustChange === true;

  return { ready, verify, changePassword, mustChange };
}

module.exports = { createUserStore };
