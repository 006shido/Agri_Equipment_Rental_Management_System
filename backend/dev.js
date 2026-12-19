// One-click test sessions are available only from this local development entrypoint.
process.env.NODE_ENV||='development';
process.env.DEV_TEST_LOGIN??='true';
await import('./src/server.js');
