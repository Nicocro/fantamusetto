import { useEffect, useMemo, useState } from 'react';
import { photoUrl, resizeImage } from './client.js';
import { CRITERI, CREDITI } from '../lib/logic.js';

const ownerName = (s, id) => s.participants.find((p) => p.id === id)?.name || '?';
const fmtQuota = (q) => (q ? '×' + (q >= 10 ? q.toFixed(0) : q.toFixed(1)) : '—');

export function Sheet({ title, onClose, children }) {
  useEffect(() => {
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = ''; };
  }, []);
  return (
    <div className="sheet" onClick={onClose}>
      <div className="sheet__panel" onClick={(e) => e.stopPropagation()}>
        <div className="sheet__head">
          <h2>{title}</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Chiudi">✕</button>
        </div>
        {children}
      </div>
    </div>
  );
}

function Thumb({ m, big }) {
  const src = photoUrl(m.id, m.photoV);
  return (
    <div className={'thumb' + (big ? ' thumb--big' : '')}>
      {src ? <img src={src} alt="" loading="lazy" /> : <span>{(m.nome || '?')[0]}</span>}
    </div>
  );
}

/* ------------------------------------------------------------------ Musetti */

export function Musetti({ s, call, notify, autoNew }) {
  const [edit, setEdit] = useState(autoNew && !s.musetti.some((m) => m.ownerId === s.me.id) ? {} : null);
  const [open, setOpen] = useState(null);
  const canEdit = s.config.phase === 'aperto';
  const mine = s.musetti.filter((m) => m.ownerId === s.me.id);

  return (
    <>
      <section className="intro">
        {s.musetti.length === 0
          ? <p>Nessun musetto ancora in gara. Rompi il ghiaccio: dichiara il tuo e lancia la sfida.</p>
          : <p><b>{s.musetti.length}</b> musetti in gara · {s.participants.filter((p) => p.role === 'sfidante').length} sfidanti · {s.participants.filter((p) => p.role !== 'sfidante').length} giudici</p>}
        {canEdit && (
          <button className="btn btn--primary btn--block" onClick={() => setEdit({})}>
            + {mine.length ? 'Iscrivi un altro musetto' : s.me.role === 'sfidante' ? 'Iscrivi il tuo musetto' : 'Porto anch’io un musetto'}
          </button>
        )}
        {canEdit && s.me.role === 'sfidante' && !mine.length && (
          <button className="link" onClick={() => call('setMyRole', { role: 'giudice' })}>Alla fine non porto niente, vengo solo ad assaggiare</button>
        )}
      </section>

      <div className="cards">
        {s.musetti.map((m) => (
          <article key={m.id} className="mcard" onClick={() => setOpen(m)}>
            <Thumb m={m} />
            <div className="mcard__body">
              <div className="mcard__top">
                <h3>{m.nome}</h3>
                <span className="quota" title="Quota attuale">{fmtQuota(s.pool.quote[m.id])}</span>
              </div>
              <div className="mcard__meta">
                di <b>{ownerName(s, m.ownerId)}</b>{m.macelleria && <> · {m.macelleria}</>}
              </div>
              {m.sfida && <p className="mcard__sfida">“{m.sfida}”</p>}
            </div>
          </article>
        ))}
      </div>

      {open && (
        <Sheet title={open.nome} onClose={() => setOpen(null)}>
          {open.photoV ? <img className="detail__img" src={photoUrl(open.id, open.photoV)} alt="" /> : null}
          <div className="detail__meta">
            Portato da <b>{ownerName(s, open.ownerId)}</b>
            {open.macelleria && <> · {open.macelleria}</>}
          </div>
          {open.sfida && <blockquote className="detail__sfida">“{open.sfida}”</blockquote>}
          {open.descrizione && <p className="detail__desc">{open.descrizione}</p>}
          <div className="detail__stats">
            <div><span>{fmtQuota(s.pool.quote[open.id])}</span>quota</div>
            <div><span>{s.pool.stake[open.id] || 0}</span>crediti puntati</div>
            <div><span>{s.myBets[open.id] || 0}</span>i tuoi</div>
          </div>
          {(open.ownerId === s.me.id || s.me.admin) && (canEdit || s.me.admin) && (
            <button className="btn btn--block" onClick={() => { setEdit(open); setOpen(null); }}>Modifica</button>
          )}
        </Sheet>
      )}

      {edit && (
        <MusettoForm
          s={s} m={edit} call={call} notify={notify}
          onClose={() => setEdit(null)}
        />
      )}
    </>
  );
}

function MusettoForm({ s, m, call, notify, onClose }) {
  const [f, setF] = useState({
    nome: m.nome || '', macelleria: m.macelleria || '', descrizione: m.descrizione || '',
    sfida: m.sfida || '', ownerId: m.ownerId || s.me.id,
  });
  const [photo, setPhoto] = useState(undefined); // undefined = unchanged, null = removed, string = new
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const preview = photo === undefined ? photoUrl(m.id, m.photoV) : photo;

  const pick = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try { setPhoto(await resizeImage(file)); } catch (err) { notify(err.message, 'err'); }
  };
  const save = async () => {
    setBusy(true);
    const ok = await call('saveMusetto', { id: m.id, ...f, photo });
    setBusy(false);
    if (ok) { notify(m.id ? 'Salvato' : 'Musetto iscritto! Che la sfida abbia inizio.'); onClose(); }
  };
  const del = async () => {
    if (!confirm(`Ritirare “${m.nome}” dalla gara?`)) return;
    if (await call('deleteMusetto', { id: m.id })) { notify('Musetto ritirato'); onClose(); }
  };

  return (
    <Sheet title={m.id ? 'Modifica musetto' : 'Iscrivi un musetto'} onClose={onClose}>
      <label className="photo-pick">
        {preview ? <img src={preview} alt="" /> : <span>📷<br />Aggiungi una foto</span>}
        <input type="file" accept="image/*" onChange={pick} hidden />
      </label>
      {preview && <button className="link" onClick={() => setPhoto(null)}>Rimuovi foto</button>}

      <label className="field"><span>Nome del musetto *</span>
        <input value={f.nome} onChange={set('nome')} maxLength={60} placeholder="es. Il Gelatinoso di Codroipo" />
      </label>
      <label className="field"><span>Macelleria / norcino</span>
        <input value={f.macelleria} onChange={set('macelleria')} maxLength={80} placeholder="Dove l’hai preso?" />
      </label>
      <label className="field"><span>Descrizione</span>
        <textarea value={f.descrizione} onChange={set('descrizione')} maxLength={600} rows={4}
          placeholder="Spezie, cotenna, provenienza, segreti di famiglia…" />
      </label>
      <label className="field"><span>Dichiarazione di guerra</span>
        <input value={f.sfida} onChange={set('sfida')} maxLength={160} placeholder="Una frase per intimidire gli avversari" />
      </label>
      {s.me.admin && !m.id && (
        <label className="field"><span>Portato da (admin)</span>
          <select value={f.ownerId} onChange={set('ownerId')}>
            {s.participants.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </label>
      )}
      <button className="btn btn--primary btn--block" disabled={busy || !f.nome.trim()} onClick={save}>
        {busy ? 'Salvo…' : m.id ? 'Salva' : 'Iscrivi'}
      </button>
      {m.id && <button className="btn btn--ghost btn--block" onClick={del}>Ritira dalla gara</button>}
    </Sheet>
  );
}

/* ---------------------------------------------------------------- Scommesse */

export function Scommesse({ s, call, notify }) {
  const open = s.config.phase === 'aperto';
  const [draft, setDraft] = useState(null);
  const bets = draft || s.myBets;
  const used = Object.values(bets).reduce((a, b) => a + b, 0);
  const left = CREDITI - used;
  const [busy, setBusy] = useState(false);
  const [help, setHelp] = useState(false);

  // board sorted by money on it
  const rows = useMemo(
    () => [...s.musetti].sort((a, b) => (s.pool.stake[b.id] || 0) - (s.pool.stake[a.id] || 0)),
    [s.musetti, s.pool.stake]);

  const bump = (id, d) => {
    const cur = bets[id] || 0;
    const v = Math.max(0, Math.min(cur + d, cur + left));
    setDraft({ ...bets, [id]: v });
  };
  const save = async () => {
    setBusy(true);
    if (await call('saveBets', { bets })) { setDraft(null); notify('Puntate registrate. In bocca al lupo!'); }
    setBusy(false);
  };

  // what you'd win if a musetto won, with the current pool
  const potentialWin = (id) => {
    const mine = bets[id] || 0;
    if (!mine) return 0;
    const otherStake = (s.pool.stake[id] || 0) - (s.myBets[id] || 0);
    const pot = s.pool.pot - Object.values(s.myBets).reduce((a, b) => a + b, 0) + used;
    return Math.round((pot * mine) / (otherStake + mine));
  };

  return (
    <>
      <section className="pot">
        <div className="pot__n">{s.pool.pot}</div>
        <div className="pot__l">crediti nel montepremi · {s.bettors} scommettitori</div>
        <button className="link link--light" onClick={() => setHelp(true)}>Come funziona?</button>
      </section>

      {open && (
        <div className="wallet">
          <div className="wallet__bar"><div style={{ width: `${(used / CREDITI) * 100}%` }} /></div>
          <div className="wallet__txt"><b>{left}</b> crediti da puntare su {CREDITI}</div>
        </div>
      )}
      {!open && <p className="notice">Le scommesse sono chiuse. Il montepremi è congelato.</p>}

      <div className="board">
        {rows.map((m) => (
          <div key={m.id} className="brow">
            <Thumb m={m} />
            <div className="brow__info">
              <div className="brow__name">{m.nome}</div>
              <div className="brow__meta">
                {ownerName(s, m.ownerId)} · {s.pool.stake[m.id] || 0} cr.
                {bets[m.id] ? <> · vinci <b>{potentialWin(m.id)}</b></> : null}
              </div>
            </div>
            <div className="brow__quota">{fmtQuota(s.pool.quote[m.id])}</div>
            {open ? (
              <div className="stepper">
                <button onClick={() => bump(m.id, -5)} disabled={!bets[m.id]} aria-label="meno">−</button>
                <span>{bets[m.id] || 0}</span>
                <button onClick={() => bump(m.id, 5)} disabled={!left} aria-label="più">+</button>
              </div>
            ) : (
              <div className="stepper stepper--ro"><span>{bets[m.id] || 0}</span></div>
            )}
          </div>
        ))}
        {!rows.length && <p className="muted center">Ancora nessun musetto su cui puntare.</p>}
      </div>

      {draft && (
        <div className="savebar">
          <button className="btn btn--ghost" onClick={() => setDraft(null)}>Annulla</button>
          <button className="btn btn--primary" disabled={busy} onClick={save}>{busy ? '…' : 'Conferma puntate'}</button>
        </div>
      )}

      {help && (
        <Sheet title="Come funziona" onClose={() => setHelp(false)}>
          <div className="prose">
            <p>Ognuno ha <b>{CREDITI} crediti</b> da distribuire come vuole tra i musetti in gara, anche sul proprio.</p>
            <p>Tutti i crediti puntati finiscono nel <b>montepremi</b>. A fine gara il montepremi viene diviso tra chi ha puntato sul musetto vincitore, in proporzione a quanto ha puntato.</p>
            <p>La <b>quota</b> dice quanto rende ogni credito: ×4 significa che 10 crediti diventano 40. Più gente punta su un musetto, più la sua quota scende. Le quote cambiano fino alla chiusura.</p>
            <p>Puoi cambiare le puntate finché il Mau non accende il fuoco, la sera della Vigilia.</p>
            <p>Chi chiude con più crediti è proclamato <b>Profeta del Musetto</b>.</p>
          </div>
        </Sheet>
      )}
    </>
  );
}

/* --------------------------------------------------------------------- Vota */

export function Vota({ s, call, notify }) {
  const [open, setOpen] = useState(null);
  const done = Object.keys(s.myVotes || {}).length;
  const total = s.musetti.length;
  return (
    <>
      <section className="intro">
        <div className="progress"><div style={{ width: `${total ? (done / total) * 100 : 0}%` }} /></div>
        <p><b>{done}</b> di {total} musetti votati. {done === total && total ? 'Bravo, hai finito! Puoi ancora cambiare i voti.' : 'Assaggia, poi vota.'}</p>
      </section>
      <div className="cards">
        {s.musetti.map((m, i) => {
          const v = s.myVotes?.[m.id];
          const media = v ? CRITERI.reduce((a, c) => a + v[c.key], 0) / CRITERI.length : null;
          return (
            <article key={m.id} className={'mcard' + (v ? ' mcard--done' : '')} onClick={() => setOpen(m)}>
              <div className="mcard__num">{i + 1}</div>
              <div className="mcard__body">
                <div className="mcard__top">
                  <h3>{m.nome}</h3>
                  {v ? <span className="score">{media.toFixed(1)}</span> : <span className="pill">Da votare</span>}
                </div>
                <div className="mcard__meta">di <b>{ownerName(s, m.ownerId)}</b></div>
              </div>
            </article>
          );
        })}
      </div>
      {open && <VoteSheet m={open} prev={s.myVotes?.[open.id]} call={call} notify={notify} onClose={() => setOpen(null)} />}
    </>
  );
}

function VoteSheet({ m, prev, call, notify, onClose }) {
  const [v, setV] = useState(prev || {});
  const [busy, setBusy] = useState(false);
  const complete = CRITERI.every((c) => v[c.key]);
  const save = async () => {
    setBusy(true);
    const ok = await call('saveVote', { musettoId: m.id, scores: v });
    setBusy(false);
    if (ok) { notify('Voto registrato'); onClose(); }
  };
  return (
    <Sheet title={m.nome} onClose={onClose}>
      {CRITERI.map((c) => (
        <div key={c.key} className="crit">
          <div className="crit__head"><span>{c.label}</span><b>{v[c.key] || '–'}</b></div>
          <div className="crit__grid">
            {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
              <button key={n} className={'num' + (v[c.key] === n ? ' num--on' : '') + (v[c.key] > n ? ' num--under' : '')}
                onClick={() => setV({ ...v, [c.key]: n })}>{n}</button>
            ))}
          </div>
        </div>
      ))}
      <button className="btn btn--primary btn--block" disabled={!complete || busy} onClick={save}>
        {busy ? 'Salvo…' : complete ? 'Salva voto' : 'Vota tutti e 4 i criteri'}
      </button>
    </Sheet>
  );
}

/* -------------------------------------------------------------------- Admin */

const PHASES = [
  ['aperto', 'Iscrizioni e scommesse'],
  ['cottura', 'Cottura (tutto chiuso)'],
  ['degustazione', 'Degustazione (si vota)'],
  ['rivelazione', 'Rivelazione'],
];

export function Admin({ s, call, notify }) {
  const [name, setName] = useState('');
  const [myName, setMyName] = useState(s.me.name);
  const base = location.origin + '/?p=';

  const setPhase = async (p) => {
    if (p === s.config.phase) return;
    const warn = {
      cottura: 'Chiudere iscrizioni e scommesse?',
      degustazione: 'Aprire le votazioni?',
      rivelazione: 'Passare alla rivelazione? Le votazioni verranno chiuse.',
      aperto: 'Riaprire iscrizioni e scommesse?',
    }[p];
    if (confirm(warn)) await call('setPhase', { phase: p });
  };
  const add = async () => {
    if (!name.trim()) return;
    if (await call('addParticipant', { name })) setName('');
  };
  const share = async (p) => {
    const url = base + p.token;
    const text = `Mandi ${p.name}! Questo è il tuo link personale per il Fantamusetto 🌭 (non girarlo a nessuno): ${url}`;
    if (navigator.share) {
      try { await navigator.share({ text }); return; } catch { /* cancelled */ }
    }
    try { await navigator.clipboard.writeText(text); notify('Copiato: incollalo su WhatsApp'); }
    catch { prompt('Copia questo messaggio:', text); }
  };
  const shareInvite = async () => {
    const url = location.origin + '/?invito=' + s.config.inviteCode;
    const text = `🌭 Verticale di Musetti ${new Date().getFullYear()}: è aperto il Fantamusetto! Iscriviti, dichiara il tuo musetto e scommetti: ${url}`;
    if (navigator.share) { try { await navigator.share({ text }); return; } catch { /* cancelled */ } }
    try { await navigator.clipboard.writeText(text); notify('Copiato: incollalo nel gruppo'); }
    catch { prompt('Copia questo messaggio:', text); }
  };
  const remove = async (p) => {
    if (confirm(`Rimuovere ${p.name}? Il suo link smetterà di funzionare.`)) await call('removeParticipant', { id: p.id });
  };

  const voting = s.config.phase === 'degustazione' || s.config.phase === 'rivelazione';

  return (
    <div className="admin">
      <section className="panel">
        <h2>Fase della gara</h2>
        <div className="phases">
          {PHASES.map(([p, l], i) => (
            <button key={p} className={'phasebtn' + (s.config.phase === p ? ' phasebtn--on' : '')} onClick={() => setPhase(p)}>
              <span>{i + 1}</span>{l}
            </button>
          ))}
        </div>
      </section>

      <section className="panel">
        <h2>Invito per il gruppo</h2>
        <p className="muted small">Un solo link da mettere nel gruppo WhatsApp: ognuno lo apre, scrive il nome e sceglie se porta un musetto.</p>
        <div className="addrow">
          <button className="btn btn--primary" style={{ flex: 1 }} onClick={shareInvite}>Condividi link di invito</button>
        </div>
        <label className="toggle">
          <input type="checkbox" checked={s.config.registrationsOpen} onChange={(e) => call('setRegistrations', { open: e.target.checked })} />
          <span>Iscrizioni aperte a nuovi partecipanti</span>
        </label>
        <button className="link" onClick={async () => { if (confirm('Il vecchio link di invito smetterà di funzionare. Chi è già iscritto non perde niente.')) await call('newInviteCode'); }}>Rigenera link di invito</button>
      </section>

      <section className="panel">
        <h2>Partecipanti ({s.adminParticipants.length})</h2>
        <p className="muted small">“Invia link” manda a qualcuno il suo link personale: serve se cambia telefono o non si è iscritto da solo.</p>
        <div className="addrow">
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Nome (es. Riky)"
            onKeyDown={(e) => e.key === 'Enter' && add()} />
          <button className="btn btn--primary" onClick={add}>Aggiungi</button>
        </div>
        <ul className="plist">
          {s.adminParticipants.map((p) => (
            <li key={p.id}>
              <div className="plist__name">
                {p.name}{p.admin ? <span className="pill">tu</span> : <span className={'pill' + (p.role === 'sfidante' ? ' pill--wine' : '')}>{p.role === 'sfidante' ? 'sfidante' : 'giudice'}</span>}
                {voting && <span className="muted small"> · {s.progress?.[p.id] || 0}/{s.musetti.length} voti</span>}
                {!voting && <span className="muted small"> · {(() => { const n = s.musetti.filter((m) => m.ownerId === p.id).length; return n === 1 ? '1 musetto' : `${n} musetti`; })()}</span>}
              </div>
              {!p.admin && <>
                <button className="btn btn--small" onClick={() => share(p)}>Invia link</button>
                <button className="icon-btn" onClick={() => remove(p)} aria-label="Rimuovi">✕</button>
              </>}
            </li>
          ))}
        </ul>
      </section>

      <section className="panel">
        <h2>Il tuo nome</h2>
        <div className="addrow">
          <input value={myName} onChange={(e) => setMyName(e.target.value)} />
          <button className="btn" onClick={async () => { if (await call('rename', { name: myName })) notify('Fatto'); }}>Salva</button>
        </div>
        <p className="muted small">Il tuo link admin non va condiviso: chi lo ha controlla la gara.</p>
      </section>
    </div>
  );
}
