// Single RPC endpoint. Every request carries the participant's personal token.
import crypto from 'node:crypto';
import { db } from './db.js';
import {
  CRITERI, CREDITI, PHASES, computeRanking, computePool, computeProfeti, buildReveal,
} from './logic.js';

const ADMIN_KEY = process.env.ADMIN_KEY || (process.env.VERCEL ? null : 'admin-dev');
const MAX_PHOTO = 900_000; // chars of data URL

class Err extends Error {}
const fail = (msg) => { throw new Err(msg); };
const newId = () => crypto.randomBytes(5).toString('hex');
const newToken = () => crypto.randomBytes(8).toString('base64url');
const str = (v, max) => String(v ?? '').trim().slice(0, max);

async function getConfig() {
  return (await db.getJSON('config')) || { phase: 'aperto', revealStep: 0 };
}

async function auth(token) {
  if (!token) fail('Link non valido: chiedi il tuo link personale all’organizzatore.');
  let pid = await db.hgetJSON('tokens', token);
  if (!pid && ADMIN_KEY && token === ADMIN_KEY) {
    pid = 'admin';
    await db.hsetJSON('participants', pid, { id: pid, name: 'Admin', token, admin: true });
    await db.hsetJSON('tokens', token, pid);
  }
  const me = pid && (await db.hgetJSON('participants', pid));
  if (!me) fail('Link non valido: chiedi il tuo link personale all’organizzatore.');
  return me;
}

async function loadAll() {
  const [config, participantsH, musettiH, bets] = await Promise.all([
    getConfig(), db.hgetallJSON('participants'), db.hgetallJSON('musetti'), db.hgetallJSON('bets'),
  ]);
  const participants = Object.values(participantsH).sort((a, b) => a.name.localeCompare(b.name));
  const musetti = Object.values(musettiH).sort((a, b) => a.createdAt - b.createdAt);
  return { config, participants, musetti, bets };
}

async function state(me) {
  const { config, participants, musetti, bets } = await loadAll();
  const pIds = new Set(participants.map((p) => p.id));
  const mIds = new Set(musetti.map((m) => m.id));
  const pool = computePool(bets, mIds, pIds);
  const out = {
    config,
    me: { id: me.id, name: me.name, admin: !!me.admin },
    participants: participants.map((p) => ({ id: p.id, name: p.name })),
    musetti,
    pool: { pot: pool.pot, stake: pool.stake, quote: pool.quote },
    myBets: pool.clean[me.id] || {},
    bettors: Object.keys(pool.clean).filter((pid) => Object.keys(pool.clean[pid]).length).length,
  };
  if (me.admin) out.adminParticipants = participants;

  if (config.phase === 'degustazione' || config.phase === 'rivelazione') {
    const votes = await db.hgetallJSON('votes');
    out.myVotes = {};
    const progress = {};
    for (const [key, s] of Object.entries(votes)) {
      const [pid, mid] = key.split('|');
      if (!mIds.has(mid)) continue;
      progress[pid] = (progress[pid] || 0) + 1;
      if (pid === me.id) out.myVotes[mid] = s;
    }
    out.progress = progress;
    if (config.phase === 'rivelazione') {
      const ranking = computeRanking(musetti, votes, pIds);
      const profeti = computeProfeti(ranking, pool, participants);
      const owners = Object.fromEntries(participants.map((p) => [p.id, p.name]));
      const cards = buildReveal(ranking, profeti, owners);
      out.reveal = { total: cards.length, cards: cards.slice(0, (config.revealStep || 0) + 1) };
    }
  }
  return out;
}

const actions = {
  state: (me) => state(me),

  async rename(me, { name }) {
    const n = str(name, 30);
    if (!n) fail('Nome vuoto.');
    await db.hsetJSON('participants', me.id, { ...me, name: n });
  },

  async saveMusetto(me, { id, nome, macelleria, descrizione, sfida, photo, ownerId }) {
    const { phase } = await getConfig();
    if (phase !== 'aperto' && !me.admin) fail('Le iscrizioni sono chiuse.');
    let m = id ? await db.hgetJSON('musetti', id) : null;
    if (id && !m) fail('Musetto non trovato.');
    if (m && m.ownerId !== me.id && !me.admin) fail('Non è il tuo musetto.');
    if (!str(nome, 60)) fail('Dai un nome al tuo musetto.');
    m = {
      id: m?.id || newId(),
      ownerId: m?.ownerId || (me.admin && ownerId ? ownerId : me.id),
      createdAt: m?.createdAt || Date.now(),
      photoV: m?.photoV || 0,
      nome: str(nome, 60),
      macelleria: str(macelleria, 80),
      descrizione: str(descrizione, 600),
      sfida: str(sfida, 160),
    };
    if (photo === null) m.photoV = 0;
    else if (typeof photo === 'string') {
      if (!photo.startsWith('data:image/') || photo.length > MAX_PHOTO) fail('Foto troppo grande.');
      await db.setRaw('photo:' + m.id, photo);
      m.photoV = Date.now();
    }
    await db.hsetJSON('musetti', m.id, m);
    return { id: m.id };
  },

  async deleteMusetto(me, { id }) {
    const { phase } = await getConfig();
    const m = await db.hgetJSON('musetti', id);
    if (!m) return;
    if (!me.admin && (m.ownerId !== me.id || phase !== 'aperto')) fail('Non puoi eliminarlo.');
    await db.hdel('musetti', id);
    await db.del('photo:' + id);
  },

  async saveBets(me, { bets }) {
    const { phase } = await getConfig();
    if (phase !== 'aperto') fail('Le scommesse sono chiuse: il Mau ha acceso il fuoco.');
    const musetti = await db.hgetallJSON('musetti');
    const clean = {};
    let sum = 0;
    for (const [mid, n] of Object.entries(bets || {})) {
      const v = Math.floor(Number(n));
      if (!musetti[mid] || !(v > 0)) continue;
      clean[mid] = v;
      sum += v;
    }
    if (sum > CREDITI) fail(`Hai solo ${CREDITI} crediti.`);
    await db.hsetJSON('bets', me.id, clean);
  },

  async saveVote(me, { musettoId, scores }) {
    const { phase } = await getConfig();
    if (phase !== 'degustazione') fail('Le votazioni non sono aperte.');
    if (!(await db.hgetJSON('musetti', musettoId))) fail('Musetto non trovato.');
    const s = {};
    for (const c of CRITERI) {
      const v = Math.round(Number(scores?.[c.key]));
      if (!(v >= 1 && v <= 10)) fail(`Manca il voto per ${c.label}.`);
      s[c.key] = v;
    }
    await db.hsetJSON('votes', `${me.id}|${musettoId}`, s);
  },

  // ---- admin ----
  async setPhase(me, { phase }) {
    if (!PHASES.includes(phase)) fail('Fase sconosciuta.');
    const c = await getConfig();
    await db.setJSON('config', { ...c, phase, revealStep: phase === 'rivelazione' ? c.revealStep || 0 : 0 });
  },
  async setReveal(me, { step }) {
    const c = await getConfig();
    await db.setJSON('config', { ...c, revealStep: Math.max(0, Math.floor(step) || 0) });
  },
  async addParticipant(me, { name }) {
    const n = str(name, 30);
    if (!n) fail('Nome vuoto.');
    const p = { id: newId(), name: n, token: newToken(), admin: false };
    await db.hsetJSON('participants', p.id, p);
    await db.hsetJSON('tokens', p.token, p.id);
  },
  async renameParticipant(me, { id, name }) {
    const p = await db.hgetJSON('participants', id);
    const n = str(name, 30);
    if (!p || !n) fail('Dati non validi.');
    await db.hsetJSON('participants', id, { ...p, name: n });
  },
  async removeParticipant(me, { id }) {
    const p = await db.hgetJSON('participants', id);
    if (!p || p.admin) fail('Non puoi rimuoverlo.');
    await db.hdel('participants', id);
    await db.hdel('tokens', p.token);
  },
};

const ADMIN_ONLY = new Set(['setPhase', 'setReveal', 'addParticipant', 'renameParticipant', 'removeParticipant']);

export async function handle(body) {
  try {
    const { action, token, ...args } = body || {};
    const fn = actions[action];
    if (!fn) fail('Azione sconosciuta.');
    const me = await auth(token);
    if (ADMIN_ONLY.has(action) && !me.admin) fail('Solo l’organizzatore può farlo.');
    const result = await fn(me, args);
    // every mutation returns the fresh state so the UI updates immediately
    return { status: 200, json: action === 'state' ? result : { ok: true, result, state: await state(await auth(token)) } };
  } catch (e) {
    if (e instanceof Err) return { status: 400, json: { error: e.message } };
    console.error(e);
    return { status: 500, json: { error: 'Errore del server. Riprova.' } };
  }
}

export async function getPhoto(id) {
  return id ? db.getRaw('photo:' + String(id).slice(0, 20)) : null;
}
