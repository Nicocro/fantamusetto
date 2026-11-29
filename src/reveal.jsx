import { useEffect, useRef } from 'react';
import { photoUrl } from './client.js';
import { CRITERI } from '../lib/logic.js';

const f1 = (x) => (x || 0).toFixed(2);

export function Rivelazione({ s, call }) {
  const r = s.reveal;
  if (!r) return null;
  const card = r.cards[r.cards.length - 1];
  const step = r.cards.length - 1;
  const ranks = r.cards.filter((c) => ['rank', 'legno', 'podio', 'winner'].includes(c.type));
  const isAdmin = s.me.admin;

  return (
    <div className="rv">
      <div className="rv__stage" key={step}>
        <Card c={card} />
      </div>

      {ranks.length > 0 && card.type !== 'profeti' && (
        <ol className="rv__list">
          {[...ranks].sort((a, b) => a.rank - b.rank).map((c) => (
            <li key={c.musettoId} className={c === card ? 'on' : ''}>
              <span className="rv__pos">{c.rank}</span>
              <span className="rv__lname">{c.nome} <i>· {c.owner}</i></span>
              <span className="rv__lscore">{f1(c.totale)}</span>
            </li>
          ))}
        </ol>
      )}

      {isAdmin && (
        <div className="rv__ctrl">
          <button onClick={() => call('setReveal', { step: step - 1 })} disabled={step === 0}>‹</button>
          <span>{step + 1} / {r.total}</span>
          <button className="next" onClick={() => call('setReveal', { step: step + 1 })} disabled={step >= r.total - 1}>
            {step === 0 ? 'Inizia' : 'Avanti ›'}
          </button>
        </div>
      )}
      {!isAdmin && step === 0 && <p className="rv__wait">In attesa dell’organizzatore…</p>}
    </div>
  );
}

function Card({ c }) {
  if (c.type === 'intro') {
    return (
      <div className="rv__intro">
        <div className="rv__kicker">Verticale di Musetti</div>
        <h1>Il verdetto</h1>
        <p>{c.n} musetti. Una sola corona.</p>
      </div>
    );
  }
  if (c.type === 'fine') {
    return (
      <div className="rv__intro">
        <Confetti />
        <h1>Bon Nadâl!</h1>
        <p>Grazie al Mau per la cottura. Alla prossima verticale.</p>
      </div>
    );
  }
  if (c.type === 'profeti') {
    return (
      <div className="rv__prof">
        <div className="rv__kicker">Fantamusetto</div>
        <h2>Il Profeta del Musetto</h2>
        {!c.winIsFirst && <p className="rv__note">Nessuno aveva puntato sul vincitore: il montepremi va a chi ha puntato sul miglior piazzato.</p>}
        <ol>
          {c.rows.map((p, i) => (
            <li key={p.id} className={i === 0 ? 'top' : ''}>
              <span className="rv__pos">{i + 1}</span>
              <span className="rv__lname">{p.nome}</span>
              <span className="rv__lscore">{p.saldo} <small>cr.</small></span>
            </li>
          ))}
        </ol>
      </div>
    );
  }
  if (c.type === 'premio') {
    return (
      <div className="rv__card rv__card--premio">
        <div className="rv__kicker">Premio speciale · {c.criterio}</div>
        <h2 className="rv__premio">{c.premio}</h2>
        <Photo c={c} />
        <h1 className="rv__name">{c.nome}</h1>
        <div className="rv__owner">di {c.owner}</div>
        <div className="rv__big">{c.valore.toFixed(2)}</div>
      </div>
    );
  }
  const label =
    c.type === 'winner' ? 'Campione della Verticale'
    : c.type === 'podio' ? (c.rank === 2 ? 'Medaglia d’argento' : 'Medaglia di bronzo')
    : c.type === 'legno' ? 'Musetto di Legno'
    : `${c.rank}° posto`;
  return (
    <div className={'rv__card rv__card--' + c.type}>
      {c.type === 'winner' && <Confetti />}
      <div className="rv__kicker">{c.type === 'winner' ? '🏆 ' : ''}{label}</div>
      <Photo c={c} />
      <h1 className="rv__name">{c.nome}</h1>
      <div className="rv__owner">di {c.owner}{c.macelleria ? ` · ${c.macelleria}` : ''}</div>
      <div className="rv__big">{f1(c.totale)}</div>
      <div className="rv__crit">
        {CRITERI.map((k) => (
          <div key={k.key}>
            <span>{k.label}</span>
            <div className="rv__bar"><i style={{ '--w': `${(c.crit[k.key] / 10) * 100}%` }} /></div>
            <b>{c.crit[k.key].toFixed(1)}</b>
          </div>
        ))}
      </div>
      <div className="rv__votes">{c.nVoti} voti</div>
    </div>
  );
}

function Photo({ c }) {
  const src = photoUrl(c.musettoId, c.photoV);
  return src ? <img className="rv__img" src={src} alt="" /> : null;
}

function Confetti() {
  const ref = useRef();
  useEffect(() => {
    const cv = ref.current;
    const ctx = cv.getContext('2d');
    const W = (cv.width = innerWidth), H = (cv.height = innerHeight);
    const colors = ['#c4912f', '#f5ecdd', '#8c1c2b', '#e8c06a', '#7d4a6e'];
    const ps = Array.from({ length: 160 }, () => ({
      x: Math.random() * W, y: -Math.random() * H, r: 4 + Math.random() * 6,
      vy: 2 + Math.random() * 3, vx: -1 + Math.random() * 2, a: Math.random() * 6, va: -0.2 + Math.random() * 0.4,
      c: colors[(Math.random() * colors.length) | 0],
    }));
    let raf, t0 = performance.now();
    const draw = (t) => {
      ctx.clearRect(0, 0, W, H);
      for (const p of ps) {
        p.x += p.vx; p.y += p.vy; p.a += p.va;
        if (p.y > H && t - t0 < 4000) { p.y = -10; p.x = Math.random() * W; }
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.a);
        ctx.fillStyle = p.c; ctx.fillRect(-p.r / 2, -p.r / 4, p.r, p.r / 2); ctx.restore();
      }
      if (t - t0 < 9000) raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, []);
  return <canvas ref={ref} className="confetti" />;
}
