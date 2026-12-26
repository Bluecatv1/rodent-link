const path = require('node:path');
const { createApp } = require('./src/app');

const PORT = 2030;
// Reachable from this machine only, unless HOST says otherwise.
const HOST = process.env.HOST || '127.0.0.1';
const server = createApp({
  dataDir: path.join(__dirname, 'data'),
  users: ['marmot', 'chinchila'],
  initialPassword: process.env.INITIAL_PASSWORD,
  trustCloudflare: process.env.TRUST_CLOUDFLARE === '1',
  allowedHosts: (process.env.ALLOWED_HOSTS || '').split(',').filter(Boolean),
});

// A restart (every update does one) must not lose the last few seconds.
process.on('SIGTERM', () => {
  server.shutdown();
  process.exit(0);
});

server.ready
  .then(() => server.listen(PORT, HOST, () => console.log(`rodent-link on http://localhost:${PORT}`)))
  .catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
