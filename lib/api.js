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
  return { phase: 'aperto', revealStep: 0, inviteCode: null, registrationsOpen: true, ...(await db.getJSON('config')) };
}

async function setRole(pid, role) {
  const p = await db.hgetJSON('participants', pid);
  if (p && p.role !== role) await db.hsetJSON('participants', pid, { ...p, role });
}

// Self-registration through the group invite link (no token yet).
async function join({ invite, name, role }) {
  const c = await getConfig();
  if (!c.inviteCode || invite !== c.inviteCode) fail('Link di invito non valido o scaduto.');
  if (!c.registrationsOpen) fail('Le iscrizioni sono chiuse: chiedi all\u2019organizzatore.');
  const n = str(name, 30);
  if (n.length < 2) fail('Scrivi il tuo nome.');
  const all = Object.values(await db.hgetallJSON('participants'));
  const dup = all.find((p) => p.name.toLowerCase() === n.toLowerCase());
  if (dup) {
    fail(`C\u2019è già un ${dup.name}. Se sei tu e hai cambiato telefono, chiedi il tuo link all\u2019organizzatore; altrimenti aggiungi l\u2019iniziale del cognome.`);
  }
  const p = { id: newId(), name: n, token: newToken(), admin: false, role: role === 'sfidante' ? 'sfidante' : 'giudice' };
  await db.hsetJSON('participants', p.id, p);
  await db.hsetJSON('tokens', p.token, p.id);
  return { token: p.token };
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
  const { config: cfg, participants, musetti, bets } = await loadAll();
  let config = cfg;
  if (me.admin && !config.inviteCode) {
    config = { ...config, inviteCode: newToken() };
    await db.setJSON('config', config);
  }
  if (!me.admin) config = { ...config, inviteCode: undefined };
  const owners = new Set(musetti.map((m) => m.ownerId));
  const roleOf = (p) => (owners.has(p.id) ? 'sfidante' : p.role || 'giudice');
  const pIds = new Set(participants.map((p) => p.id));
  const mIds = new Set(musetti.map((m) => m.id));
  const pool = computePool(bets, mIds, pIds);
  const out = {
    config,
    me: { id: me.id, name: me.name, admin: !!me.admin, role: roleOf(me) },
    participants: participants.map((p) => ({ id: p.id, name: p.name, role: roleOf(p) })),
    musetti,
    pool: { pot: pool.pot, stake: pool.stake, quote: pool.quote },
    myBets: pool.clean[me.id] || {},
    bettors: Object.keys(pool.clean).filter((pid) => Object.keys(pool.clean[pid]).length).length,
  };
  if (me.admin) out.adminParticipants = participants.map((p) => ({ ...p, role: roleOf(p) }));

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
    await setRole(m.ownerId, 'sfidante');
    return { id: m.id };
  },

  async deleteMusetto(me, { id }) {
    const { phase } = await getConfig();
    const m = await db.hgetJSON('musetti', id);
    if (!m) return;
    if (!me.admin && (m.ownerId !== me.id || phase !== 'aperto')) fail('Non puoi eliminarlo.');
    await db.hdel('musetti', id);
    await db.del('photo:' + id);
    const left = Object.values(await db.hgetallJSON('musetti')).some((x) => x.ownerId === m.ownerId);
    if (!left) await setRole(m.ownerId, 'giudice');
  },

  async setMyRole(me, { role }) {
    if (role !== 'sfidante' && role !== 'giudice') fail('Ruolo non valido.');
    const owns = Object.values(await db.hgetallJSON('musetti')).some((x) => x.ownerId === me.id);
    if (role === 'giudice' && owns) fail('Hai un musetto in gara: ritiralo prima.');
    await setRole(me.id, role);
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
  async setRegistrations(me, { open }) {
    const c = await getConfig();
    await db.setJSON('config', { ...c, registrationsOpen: !!open });
  },
  async newInviteCode() {
    const c = await getConfig();
    await db.setJSON('config', { ...c, inviteCode: newToken() });
  },
  async setReveal(me, { step }) {
    const c = await getConfig();
    await db.setJSON('config', { ...c, revealStep: Math.max(0, Math.floor(step) || 0) });
  },
  async addParticipant(me, { name }) {
    const n = str(name, 30);
    if (!n) fail('Nome vuoto.');
    const p = { id: newId(), name: n, token: newToken(), admin: false, role: 'giudice' };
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

const ADMIN_ONLY = new Set(['setPhase', 'setReveal', 'addParticipant', 'renameParticipant', 'removeParticipant', 'setRegistrations', 'newInviteCode']);

export async function handle(body) {
  try {
    const { action, token, ...args } = body || {};
    if (action === 'join') return { status: 200, json: await join(args) };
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
