import { getPhoto } from '../lib/api.js';

export default async function handler(req, res) {
  const dataUrl = await getPhoto(req.query.id);
  const m = typeof dataUrl === 'string' && dataUrl.match(/^data:(image\/[\w+.-]+);base64,(.*)$/);
  if (!m) return res.status(404).end();
  res.setHeader('Content-Type', m[1]);
  // URL carries a version param, so it is safe to cache forever
  res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  res.status(200).send(Buffer.from(m[2], 'base64'));
}
