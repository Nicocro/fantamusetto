// Pure game logic: scoring, parimutuel betting, reveal sequence.

export const CRITERI = [
  { key: 'sapore', label: 'Sapore' },
  { key: 'consistenza', label: 'Consistenza' },
  { key: 'appiccica', label: 'Appiccica' },
  { key: 'aspetto', label: 'Aspetto' },
];

export const PREMI = {
  sapore: 'Palato d’Oro',
  consistenza: 'Premio Consistenza',
  appiccica: 'Re dell’Appiccica',
  aspetto: 'Miss Musetto',
};

export const CREDITI = 100;
export const PHASES = ['aperto', 'cottura', 'degustazione', 'rivelazione'];

const avg = (a) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0);

/** votes: { "pid|mid": {sapore,...} }  -> per-musetto stats, ranked */
export function computeRanking(musetti, votes, participantIds) {
  const byM = {};
  for (const m of musetti) byM[m.id] = [];
  for (const [key, s] of Object.entries(votes)) {
    const [pid, mid] = key.split('|');
    if (byM[mid] && participantIds.has(pid)) byM[mid].push(s);
  }
  const rows = musetti.map((m) => {
    const vs = byM[m.id];
    const crit = Object.fromEntries(CRITERI.map((c) => [c.key, avg(vs.map((v) => v[c.key]))]));
    const totale = vs.length ? avg(vs.map((v) => avg(CRITERI.map((c) => v[c.key])))) : 0;
    return { musetto: m, nVoti: vs.length, totale, crit };
  });
  rows.sort((a, b) =>
    b.totale - a.totale || b.crit.sapore - a.crit.sapore || b.nVoti - a.nVoti);
  rows.forEach((r, i) => (r.rank = i + 1));
  return rows;
}

/** bets: { pid: { mid: credits } } -> pot, stake per musetto (only existing musetti/participants) */
export function computePool(bets, musettoIds, participantIds) {
  const stake = {};
  let pot = 0;
  const clean = {};
  for (const [pid, b] of Object.entries(bets)) {
    if (!participantIds.has(pid)) continue;
    clean[pid] = {};
    for (const [mid, n] of Object.entries(b || {})) {
      if (!musettoIds.has(mid) || !(n > 0)) continue;
      clean[pid][mid] = n;
      stake[mid] = (stake[mid] || 0) + n;
      pot += n;
    }
  }
  const quote = Object.fromEntries(Object.entries(stake).map(([mid, s]) => [mid, pot / s]));
  return { pot, stake, quote, clean };
}

/** Parimutuel payout: the whole pot is split among those who backed the winner. */
export function computeProfeti(ranking, pool, participants) {
  // the winning musetto is the best-ranked one that anyone bet on
  const winRow = ranking.find((r) => (pool.stake[r.musetto.id] || 0) > 0);
  const winId = winRow?.musetto.id;
  const winStake = winId ? pool.stake[winId] : 0;
  const rows = participants.map((p) => {
    const b = pool.clean[p.id] || {};
    const puntati = Object.values(b).reduce((s, x) => s + x, 0);
    const suVincitore = winId ? b[winId] || 0 : 0;
    const vincita = winStake ? (pool.pot * suVincitore) / winStake : 0;
    return {
      id: p.id, nome: p.name, puntati, suVincitore,
      vincita: Math.round(vincita),
      saldo: Math.round(CREDITI - puntati + vincita),
    };
  });
  rows.sort((a, b) => b.saldo - a.saldo || b.suVincitore - a.suVincitore);
  return { rows, winId, winIsFirst: winRow?.rank === 1 };
}

/** Ordered list of reveal cards. The server only ever sends cards[0..step]. */
export function buildReveal(ranking, profeti, ownersById) {
  const card = (r, type) => ({
    type,
    rank: r.rank,
    nome: r.musetto.nome,
    macelleria: r.musetto.macelleria,
    owner: ownersById[r.musetto.ownerId] || '?',
    musettoId: r.musetto.id,
    photoV: r.musetto.photoV || 0,
    totale: r.totale,
    crit: r.crit,
    nVoti: r.nVoti,
  });
  const cards = [{ type: 'intro', n: ranking.length }];
  const desc = [...ranking].reverse();
  for (const r of desc) {
    if (r.rank === 1) cards.push(card(r, 'winner'));
    else if (r.rank <= 3) cards.push(card(r, 'podio'));
    else cards.push(card(r, r.rank === ranking.length && ranking.length > 3 ? 'legno' : 'rank'));
  }
  for (const c of CRITERI) {
    // the overall winner is excluded, so the special prizes spread the glory
    const best = [...ranking].filter((r) => r.nVoti && r.rank !== 1).sort((a, b) => b.crit[c.key] - a.crit[c.key])[0];
    if (best) cards.push({ ...card(best, 'premio'), premio: PREMI[c.key], criterio: c.label, valore: best.crit[c.key] });
  }
  cards.push({ type: 'profeti', rows: profeti.rows, winIsFirst: profeti.winIsFirst });
  cards.push({ type: 'fine' });
  return cards;
}
