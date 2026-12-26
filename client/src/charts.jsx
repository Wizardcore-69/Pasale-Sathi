import { useState, useCallback, useRef } from 'react';
import { rs, r2 } from '../../shared/calc.js';

export const dayName = k => new Date(k + (k.length === 7 ? '-01' : '') + 'T00:00').toLocaleDateString('en-GB', k.length === 7 ? { month: 'short', year: '2-digit' } : { day: 'numeric', month: 'short' });
const short = n => { const a = Math.abs(n), f = (v, u) => Math.round(v * 10) / 10 + u; return (n < 0 ? '-' : '') + (a >= 1e5 ? f(a / 1e5, 'L') : a >= 1e3 ? f(a / 1e3, 'k') : String(r2(a))); };
const niceStep = x => { const p = 10 ** Math.floor(Math.log10(x)), m = x / p; return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * p; };

export function Bars({ keys, values: v, signed }) {
  const [pick, setPick] = useState(null);
  // draw at the card's real width, so labels stay readable on phone and desktop
  const [width, setWidth] = useState(320), watch = useRef();
  const box = useCallback(el => {
    watch.current?.disconnect();
    if (el) { watch.current = new ResizeObserver(([x]) => setWidth(x.contentRect.width)); watch.current.observe(el); }
  }, []);
  let hi = Math.max(0, ...v), lo = Math.min(0, ...v);
  if (!hi && !lo) return <p className="empty">📊<span>No data for this period yet.</span></p>;
  const step = niceStep((hi - lo) / 3); hi = Math.ceil(hi / step) * step; lo = Math.floor(lo / step) * step;
  const W = Math.max(260, width), H = 200, L = 38, top = 8, h = H - top - 24, y = x => top + (hi - x) / (hi - lo) * h, slot = (W - L) / v.length, bw = Math.max(2, Math.min(28, slot - 2));
  const ticks = Array.from({ length: Math.round((hi - lo) / step) + 1 }, (_, i) => r2(lo + i * step));
  const every = Math.ceil(v.length / Math.max(2, Math.floor((W - L) / 52))), total = v.reduce((a, x) => a + x, 0);
  const word = x => !signed ? '' : x < 0 ? 'loss ' : x > 0 ? 'profit ' : '';
  const path = (x, val) => { const up = val > 0, z = y(0), e = y(val), r = Math.min(4, bw / 2, Math.abs(z - e)), d = up ? r : -r; return `M${x} ${z}V${e + d}Q${x} ${e} ${x + r} ${e}H${x + bw - r}Q${x + bw} ${e} ${x + bw} ${e + d}V${z}Z`; };
  return <div ref={box}>
    <div className="tip">{pick == null || pick >= v.length ? `Total ${word(total)}${rs(Math.abs(total))} · tap a bar` : `${dayName(keys[pick])}: ${word(v[pick])}${rs(Math.abs(v[pick]))}`}</div>
    <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={signed ? 'Profit and loss bar chart' : 'Sales bar chart'}>
      {ticks.map(t => <g key={t}><line className={t === 0 ? 'base' : 'grid'} x1={L} x2={W} y1={y(t)} y2={y(t)} /><text x={L - 6} y={y(t) + 4} textAnchor="end">{short(t)}</text></g>)}
      {v.map((x, i) => <g className={'col' + (pick === i ? ' on' : '')} key={keys[i]}>
        {!!x && <path className={x < 0 ? 'neg' : ''} fill={signed && x < 0 ? 'var(--loss)' : 'var(--s1)'} d={path(L + i * slot + (slot - bw) / 2, x)} />}
        <rect className="hit" x={L + i * slot} y={top} width={slot} height={h} onClick={() => setPick(i)} onMouseEnter={() => setPick(i)} /></g>)}
      {keys.map((k, i) => (v.length - 1 - i) % every ? null : <text key={k} x={Math.min(W - 18, L + i * slot + slot / 2)} y={H - 6} textAnchor="middle">{dayName(k)}</text>)}
    </svg>
    <details><summary>Show as table</summary><table><tbody>{keys.map((k, i) => v[i] ? <tr key={k}><td>{dayName(k)}</td><td className="n">{rs(v[i])}</td></tr> : null)}</tbody></table></details>
  </div>;
}

export function Donut({ parts, centre }) {
  const sum = parts.reduce((a, p) => a + p[1], 0);
  if (!sum) return <p className="mute">Nothing to show yet.</p>;
  let at = 25;
  return <div className="donut">
    <svg viewBox="0 0 42 42" role="img" aria-label={parts.map(p => p[0] + ' ' + rs(p[1])).join(', ')}>
      {parts.map(([n, v, col]) => { const pct = v / sum * 100, seg = Math.max(0, pct - (pct < 100 ? 1 : 0)), off = at; at -= pct; return <circle key={n} cx="21" cy="21" r="15.9155" fill="none" stroke={col} strokeWidth="5" strokeDasharray={`${seg} ${100 - seg}`} strokeDashoffset={off} />; })}
      <text x="21" y="23" textAnchor="middle" style={{ fontSize: 6, fontWeight: 700 }}>{centre ?? Math.round(parts[0][1] / sum * 100) + '%'}</text>
    </svg>
    <div>{parts.map(([n, v, col]) => <p key={n}><i style={{ background: col }} />{n}<b>{rs(v)}</b></p>)}</div>
  </div>;
}

export function HBars({ values }) {
  const l = Object.entries(values).filter(x => x[1] > 0).sort((a, b) => b[1] - a[1]).slice(0, 6);
  if (!l.length) return <p className="mute">Nothing to show yet.</p>;
  return l.map(([n, v], i) => <div className="hbar" key={n}><em>{i + 1}</em><span className="t">{n}<span className="track"><i style={{ width: v / l[0][1] * 100 + '%' }} /></span></span><b>{rs(v)}</b></div>);
}
