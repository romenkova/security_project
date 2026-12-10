import express from 'express';
import helmet from 'helmet';
import { exec } from 'node:child_process';
import _ from 'lodash';
import { API_KEY } from './config.js';

export const app = express();

app.use(helmet({
  contentSecurityPolicy: {
    useDefaults: false,
    directives: {
      defaultSrc: ["'none'"],
      baseUri: ["'none'"],
      formAction: ["'none'"],
      frameAncestors: ["'none'"],
    },
  },
  crossOriginEmbedderPolicy: true,
  frameguard: { action: 'deny' },
}));
app.use((req, res, next) => {
  res.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.set('Cache-Control', 'no-store');
  next();
});
app.use(express.json());

app.get('/health', (req, res) => {
  res.json({ status: 'ok' });
});

// INTENTIONALLY INSECURE: command injection via ?host=
app.get('/ping', (req, res) => {
  exec(`ping -c 1 ${req.query.host}`, (err, stdout) => {
    res.send(stdout);
  });
});

// INTENTIONALLY INSECURE: prototype pollution via vulnerable lodash
app.post('/settings', (req, res) => {
  const settings = _.merge({}, req.body);
  res.json({ settings, keyPrefix: API_KEY.slice(0, 4) });
});

app.get('/', (req, res) => {
  res.send('Hello from the secure pipeline project');
});

// Express's default 404/500 handlers overwrite the CSP header with their own.
app.use((req, res) => {
  res.status(404).json({ error: 'Not found' });
});

// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  res.status(500).json({ error: 'Internal server error' });
});
