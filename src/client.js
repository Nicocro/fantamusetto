// Token handling + API calls.
const KEY = 'fm_token';

export function readToken() {
  const url = new URL(location.href);
  const p = url.searchParams.get('p');
  try {
    if (p) localStorage.setItem(KEY, p);
    return p || localStorage.getItem(KEY);
  } catch {
    return p;
  }
}

export function readInvite() {
  return new URL(location.href).searchParams.get('invito');
}

/** Persist the personal token and put it in the URL, so "Add to Home Screen" keeps it. */
export function adoptToken(t) {
  try { localStorage.setItem(KEY, t); } catch { /* private mode */ }
  history.replaceState(null, '', '/?p=' + encodeURIComponent(t));
}

export async function rpc(token, action, args = {}) {
  const r = await fetch('/api/rpc', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action, token, ...args }),
  });
  let j;
  try { j = await r.json(); } catch { throw new Error('Connessione assente. Riprova.'); }
  if (!r.ok) throw new Error(j.error || 'Errore');
  return j;
}

export const photoUrl = (id, v) => (v ? `/api/photo?id=${id}&v=${v}` : null);

/** Resize an image file to a JPEG data URL (max side 900px). */
export function resizeImage(file, max = 900, quality = 0.78) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const s = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * s);
      c.height = Math.round(img.height * s);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      resolve(c.toDataURL('image/jpeg', quality));
    };
    img.onerror = () => reject(new Error('Immagine non leggibile.'));
    img.src = url;
  });
}
