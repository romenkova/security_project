import express from 'express';
import helmet from 'helmet';

export const app = express();

app.use(helmet({ crossOriginEmbedderPolicy: true }));
app.use((req, res, next) => {
  res.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.set('Cache-Control', 'no-store');
  next();
});
app.use(express.json());

app.get('/health', (req, res) => {
  res.json({ status: 'ok' });
});

app.get('/', (req, res) => {
  res.send('Hello from the secure pipeline project');
});
