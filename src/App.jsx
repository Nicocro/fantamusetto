import { useCallback, useEffect, useRef, useState } from 'react';
import { readToken, readInvite, adoptToken, rpc } from './client.js';
import { Musetti, Scommesse, Vota, Admin } from './screens.jsx';
import { Rivelazione } from './reveal.jsx';

const PHASE_INFO = {
  aperto: { label: 'Iscrizioni e scommesse aperte', short: 'Aperto' },
  cottura: { label: 'Il Mau è ai fornelli — scommesse chiuse', short: 'In cottura' },
  degustazione: { label: 'Degustazione in corso — vota!', short: 'Degustazione' },
  rivelazione: { label: 'Rivelazione del vincitore', short: 'Rivelazione' },
};

function tabsFor(phase, admin) {
  const t =
    phase === 'degustazione' ? ['vota', 'musetti', 'scommesse']
    : phase === 'rivelazione' ? ['rivelazione', 'musetti', 'scommesse']
    : ['musetti', 'scommesse'];
  return admin ? [...t, 'admin'] : t;
}

const TAB_LABEL = { musetti: 'Musetti', scommesse: 'Scommesse', vota: 'Vota', rivelazione: 'Verdetto', admin: 'Admin' };
const TAB_ICON = { musetti: '🌭', scommesse: '🎲', vota: '🍴', rivelazione: '🏆', admin: '⚙️' };

export default function App() {
  const [token, setToken] = useState(readToken);
  const [invite] = useState(readInvite);
  const [justJoined, setJustJoined] = useState(null);
  // already registered on this phone and opened the group link again: keep the identity
  useEffect(() => { if (token && invite) adoptToken(token); }, []); // eslint-disable-line
  const [s, setS] = useState(null);
  const [fatal, setFatal] = useState(null);
  const [offline, setOffline] = useState(false);
  const [toast, setToast] = useState(null);
  const [tab, setTab] = useState(null);
  const phaseRef = useRef('aperto');

  const notify = useCallback((msg, kind = 'ok') => {
    setToast({ msg, kind, k: Date.now() });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 2600);
    return () => clearTimeout(t);
  }, [toast]);

  const call = useCallback(async (action, args) => {
    try {
      const j = await rpc(token, action, args);
      if (j.state) setS(j.state);
      return j.result ?? true;
    } catch (e) {
      notify(e.message, 'err');
      return false;
    }
  }, [token, notify]);

  // Polling: fast during the competition, slow during December.
  useEffect(() => {
    if (!token) return;
    let stop = false, timer;
    const tick = async () => {
      if (document.visibilityState === 'visible') {
        try {
          const st = await rpc(token, 'state');
          setS(st);
          phaseRef.current = st.config.phase;
          setOffline(false);
        } catch (e) {
          if (/Link non valido/.test(e.message)) { setFatal(e.message); return; }
          setOffline(true);
        }
      }
      const fast = phaseRef.current === 'degustazione' || phaseRef.current === 'rivelazione';
      if (!stop) timer = setTimeout(tick, fast ? 2500 : 12000);
    };
    tick();
    const onVis = () => { if (document.visibilityState === 'visible') { clearTimeout(timer); tick(); } };
    document.addEventListener('visibilitychange', onVis);
    return () => { stop = true; clearTimeout(timer); document.removeEventListener('visibilitychange', onVis); };
  }, [token]);

  const phase = s?.config.phase || 'aperto';
  phaseRef.current = phase;
  const tabs = s ? tabsFor(phase, s.me.admin) : [];
  // jump to the main tab when the phase changes
  const lastPhase = useRef(null);
  useEffect(() => {
    if (s && lastPhase.current !== phase) { lastPhase.current = phase; setTab(tabs[0]); }
  }, [s, phase]); // eslint-disable-line
  const current = tabs.includes(tab) ? tab : tabs[0];

  if (!token && invite) {
    return <Join invite={invite} onJoined={(t, role) => { adoptToken(t); setJustJoined(role); setToken(t); }} />;
  }
  if (!token || fatal) return <Gate msg={fatal} />;
  if (!s) {
    return (
      <div className="loading">
        <div className="spinner" />
        {offline ? 'Non riesco a caricare: riprovo da solo tra qualche secondo…' : 'Mandi! Carico…'}
      </div>
    );
  }

  const props = { s, call, notify };
  const fullBleed = current === 'rivelazione';

  return (
    <div className={'app' + (fullBleed ? ' app--dark' : '')}>
      {!fullBleed && <Header s={s} phase={phase} />}
      {offline && <div className="offline">Connessione assente — riprovo…</div>}
      <main className={fullBleed ? 'main main--bleed' : 'main'}>
        {current === 'musetti' && <Musetti {...props} autoNew={justJoined === 'sfidante' && phase === 'aperto'} />}
        {current === 'scommesse' && <Scommesse {...props} />}
        {current === 'vota' && <Vota {...props} />}
        {current === 'rivelazione' && <Rivelazione {...props} />}
        {current === 'admin' && <Admin {...props} />}
      </main>
      {tabs.length > 1 && (
        <nav className="tabbar">
          {tabs.map((t) => (
            <button key={t} className={'tab' + (t === current ? ' tab--on' : '')} onClick={() => setTab(t)}>
              <span className="tab__icon" aria-hidden>{TAB_ICON[t]}</span>
              {TAB_LABEL[t]}
            </button>
          ))}
        </nav>
      )}
      {toast && <div key={toast.k} className={'toast toast--' + toast.kind}>{toast.msg}</div>}
    </div>
  );
}

function Header({ s, phase }) {
  return (
    <header className="hdr">
      <div className="hdr__top">
        <div>
          <div className="hdr__kicker">Verticale di Musetti · {new Date().getFullYear()}</div>
          <h1 className="hdr__title">Fanta<em>musetto</em></h1>
        </div>
        <Countdown />
      </div>
      <div className={'phase phase--' + phase}>
        <span className="phase__dot" />{PHASE_INFO[phase].label}
      </div>
      <div className="hdr__me">Mandi, <b>{s.me.name}</b> · {s.me.role === 'sfidante' ? 'sfidante' : 'giudice'}</div>
    </header>
  );
}

function Countdown() {
  const now = new Date();
  const xmas = new Date(now.getFullYear(), 11, 25);
  const days = Math.ceil((xmas - new Date(now.getFullYear(), now.getMonth(), now.getDate())) / 864e5);
  let big, small;
  if (days > 1) { big = days; small = 'giorni a Natale'; }
  else if (days === 1) { big = '1'; small = 'giorno! Si cuoce'; }
  else if (days === 0) { big = '🎄'; small = 'È Natale!'; }
  else return null;
  return (
    <div className="count">
      <div className="count__n">{big}</div>
      <div className="count__l">{small}</div>
    </div>
  );
}

function Join({ invite, onJoined }) {
  const [name, setName] = useState('');
  const [role, setRole] = useState(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  const go = async () => {
    setBusy(true); setErr(null);
    try {
      const { token } = await rpc(null, 'join', { invite, name, role });
      onJoined(token, role);
    } catch (e) { setErr(e.message); setBusy(false); }
  };
  return (
    <div className="join">
      <img src="/icon.svg" alt="" width="72" height="72" />
      <div className="hdr__kicker">Verticale di Musetti · {new Date().getFullYear()}</div>
      <h1 className="hdr__title">Fanta<em>musetto</em></h1>
      <p className="join__lead">Sei stato convocato. Come ti chiami?</p>
      <input className="join__name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Il tuo nome" maxLength={30} autoFocus />
      <div className="join__roles">
        <button className={'role' + (role === 'sfidante' ? ' role--on' : '')} onClick={() => setRole('sfidante')}>
          <span className="role__icon">🌭</span><b>Porto un musetto</b><small>Gareggio, scommetto e voto</small>
        </button>
        <button className={'role' + (role === 'giudice' ? ' role--on' : '')} onClick={() => setRole('giudice')}>
          <span className="role__icon">🍴</span><b>Vengo ad assaggiare</b><small>Scommetto e voto</small>
        </button>
      </div>
      <p className="muted small">Puoi cambiare idea dopo.</p>
      {err && <p className="join__err">{err}</p>}
      <button className="btn btn--primary btn--block" disabled={busy || name.trim().length < 2 || !role} onClick={go}>
        {busy ? 'Un attimo…' : 'Entra in gara'}
      </button>
    </div>
  );
}

function Gate({ msg }) {
  return (
    <div className="gate">
      <img src="/icon.svg" alt="" width="96" height="96" />
      <h1 className="hdr__title">Fanta<em>musetto</em></h1>
      <p>{msg || 'Per entrare serve il tuo link personale.'}</p>
      <p className="muted">Chiedilo all’organizzatore su WhatsApp, poi aprilo da qui.</p>
    </div>
  );
}
