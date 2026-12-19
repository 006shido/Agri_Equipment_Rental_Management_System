// One-click test sessions are available only from this local development entrypoint.
process.env.NODE_ENV||='development';
process.env.DEV_TEST_LOGIN??='true';
const origins=new Set((process.env.ALLOWED_ORIGINS||'http://127.0.0.1:5174,http://localhost:5174,http://127.0.0.1:5175,http://localhost:5175').split(',').map(origin=>origin.trim()).filter(Boolean));
origins.add('http://127.0.0.1:5173');
origins.add('http://localhost:5173');
process.env.ALLOWED_ORIGINS=[...origins].join(',');
await import('./src/server.js');
