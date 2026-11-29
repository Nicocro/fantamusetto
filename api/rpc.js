import { handle } from '../lib/api.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
  const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body;
  const { status, json } = await handle(body);
  res.setHeader('Cache-Control', 'no-store');
  res.status(status).json(json);
}
