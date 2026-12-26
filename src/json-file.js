const fs = require('node:fs');
const path = require('node:path');

// Writes go to a temp file first, so a crash cannot leave half a file.
function jsonFile(file, empty) {
  return {
    read: () => (fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : empty),
    write(data) {
      fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
      fs.writeFileSync(`${file}.tmp`, JSON.stringify(data, null, 2), { mode: 0o600 });
      fs.renameSync(`${file}.tmp`, file);
    },
  };
}

module.exports = { jsonFile };
