// Maç sonu tomarı (#endModal): ilk üçün sancakları, mürekkeple çizilen puan haritası, anlar ve kişisel künye.
// Veri: server/match_stats.js → summary. Çizgi rengi oyuncunun krallık rengidir; kimlik uçtaki numaralı flamadan da okunur.
const KIND_TR = { soldier: 'Kılıçlı', archer: 'Okçu', knight: 'Atlı', paladin: 'Şövalye', commander: 'Baş Komutan', tower: 'Kuleler' };
const SEASON = [['İlkbahar', '#7fa650'], ['Yaz', '#d9a93a'], ['Sonbahar', '#b8622c'], ['Kış', '#8fb0c4']];
const W = 360, H = 214, L = 14, R = 34, T = 26, B = 30;
const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

// Mürekkep simgeler (16×16, currentColor)
const ICO = {
  swords: '<path d="M2 2l7.5 7.5M14 2L6.5 9.500M4.5 9l3 3M11.5 9l-3 3M4 12l-2 2M12 12l2 2"/>',
  crown: '<path d="M2 12.500h12l1-7.5-3.800 2.800L8 3 4.800 7.800 1 5z" fill="currentColor"/>',
  helm: '<path d="M3 13V7.500a5 5 0 0 1 10 0V13l-3 1V9H6v5z" fill="currentColor"/>',
  flag: '<path d="M4 1.500v13M4.5 2.500H13l-2.200 3L13 8.500H4.500z" fill="currentColor"/>',
  ruin: '<path d="M2 14V6h2v2h2V5h2v3l2-1.500V9l4 1.500V14z" fill="currentColor"/>',
  wolf: '<path d="M2 2l3 3h6l3-3v6.500L8 15 2 8.500z" fill="currentColor"/>',
};
const ico = (k) => `<svg class="ink-ico" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICO[k]}</svg>`;

export function renderEndSummary(root, ev, { myId, esc }) {
  if (!root) return;
  const rows = ev.standings || [], S = ev.summary;
  root.innerHTML = podiumHtml(rows, myId, esc)
    + (S ? chartHtml(S, rows, myId, esc) + momentsHtml(S, rows, esc) + mineHtml(S.stats?.[myId], esc) : '')
    + restHtml(rows, myId, esc);
  if (S) bindHover(root, S, rows, esc);
}

const titleOf = (r, esc) => (r.title ? `<em class="lord-title">${esc(r.title)}</em>` : '');

/** İlk üç: direkte asılı krallık sancakları (ortada birinci) */
function podiumHtml(rows, myId, esc) {
  const place = (i) => {
    const r = rows[i];
    if (!r) return '';
    return `<div class="es-banner p${i + 1}${r.id === myId ? ' me' : ''}" style="--k:${esc(r.color)}">
      <span class="es-cloth"><b>${i + 1}</b>${i === 0 ? ico('crown') : ''}</span>
      <strong>${esc(r.nickname)}</strong>${titleOf(r, esc)}<span class="es-pts">${r.score}</span><small>${r.zones} bölge</small></div>`;
  };
  return `<div class="es-podium">${place(1)}${place(0)}${place(2)}</div>`;
}

function restHtml(rows, myId, esc) {
  const rest = rows.slice(3);
  if (!rest.length) return '';
  return `<ol class="es-rest" start="4">${rest.map((r, i) => `<li class="${r.id === myId ? 'me' : ''}">
    <i class="es-pennon" style="--k:${esc(r.color)}">${i + 4}</i><span>${esc(r.nickname)} ${titleOf(r, esc)}</span><small>${r.zones} bölge</small><b>${r.score}</b></li>`).join('')}</ol>`;
}

function momentsHtml(S, rows, esc) {
  const nameOf = (id) => `<b>${esc(rows.find((r) => r.id === id)?.nickname || 'Bir krallık')}</b>`;
  const list = [];
  if (S.turning) list.push([ico('crown'), `${nameOf(S.turning.id)} tahta ${clock(S.turning.at)}'de oturdu, bir daha inmedi.`]);
  if (S.biggest) list.push([ico('swords'), `En kanlı savaş ${clock(S.biggest.at)}'de başladı: <b>${S.biggest.deaths}</b> asker düştü.`]);
  if (S.mvp) list.push([ico('helm'), `En keskin kılıç ${nameOf(S.mvp.id)}: <b>${S.mvp.kills}</b> düşman devirdi.`]);
  return list.length ? `<ul class="es-moments">${list.map(([i, t]) => `<li><span class="es-seal">${i}</span><p>${t}</p></li>`).join('')}</ul>` : '';
}

function mineHtml(me) {
  if (!me) return '';
  const best = Object.entries(me.byKind || {}).sort((a, b) => b[1] - a[1])[0];
  const it = (k, v, l) => `<span>${ico(k)}<b>${v}</b><i>${l}</i></span>`;
  return `<div class="es-mine"><h4>Senin seferin</h4><div>${it('swords', me.kills, 'devirdin')}${it('helm', me.losses, 'kaybettin')}${it('flag', me.zones, 'fetih')}${it('ruin', me.structs + me.castles, 'yıkım')}${it('wolf', me.wolves, 'kurt')}</div>
    ${best ? `<p>En çok <b>${KIND_TR[best[0]] || 'askerlerin'}</b> iş gördü: ${best[1]} düşman.</p>` : ''}</div>`;
}

// ---------------------------------------------------------------- mürekkep grafik
function scales(S) {
  const t1 = Math.max(1, S.history[S.history.length - 1].t);
  let top = 1;
  for (const h of S.history) for (const v of Object.values(h.s)) top = Math.max(top, v);
  return { t1, top, x: (t) => L + (Math.min(t, t1) / t1) * (W - L - R), y: (v) => H - B - (v / top) * (H - T - B) };
}

/** Noktalardan yumuşak eğri (Catmull-Rom → Bezier): cetvelle değil elle çizilmiş gibi */
function smooth(p) {
  let d = `M${p[0][0].toFixed(1)} ${p[0][1].toFixed(1)}`;
  for (let i = 0; i < p.length - 1; i++) {
    const a = p[i - 1] || p[i], b = p[i], c = p[i + 1], e = p[i + 2] || c;
    d += `C${(b[0] + (c[0] - a[0]) / 6).toFixed(1)} ${(b[1] + (c[1] - a[1]) / 6).toFixed(1)} ${(c[0] - (e[0] - b[0]) / 6).toFixed(1)} ${(c[1] - (e[1] - b[1]) / 6).toFixed(1)} ${c[0].toFixed(1)} ${c[1].toFixed(1)}`;
  }
  return d;
}

function chartHtml(S, rows, myId, esc) {
  if ((S.history || []).length < 3) return '';
  const { x, y, t1, top } = scales(S);
  const delay = (px) => `style="--d:${(0.3 + ((px - L) / (W - L - R)) * 2.2).toFixed(2)}s"`;

  // Mevsim şeridi
  let t = 0;
  const seasons = (S.seasons || []).map((dur, i) => {
    const x0 = x(t), x1 = x(t + dur);
    t += dur;
    if (x1 - x0 < 2) return '';
    return `<rect x="${x0}" y="${H - B + 5}" width="${x1 - x0 - 1.5}" height="7" rx="2" fill="${SEASON[i][1]}"/><text class="es-sea" x="${(x0 + x1) / 2}" y="${H - 5}">${SEASON[i][0]}</text>`;
  }).join('');

  const ends = [];
  const lines = rows.map((r, i) => ({ r, i })).sort((a, b) => (a.r.id === myId) - (b.r.id === myId) || b.i - a.i).map(({ r, i }) => {
    let pts = S.history.filter((h) => h.s[r.id] !== undefined).map((h) => [x(h.t), y(h.s[r.id]), h.s[r.id]]);
    const dead = pts.findIndex((p, k) => k > 0 && p[2] === 0);
    let fall = '';
    if (dead > 0) {
      pts = pts.slice(0, dead);
      const [fx, fy] = pts[pts.length - 1];
      fall = `<g class="es-pop" ${delay(fx)}><path class="es-fall" d="M${fx - 4} ${fy - 4}l8 8m0-8l-8 8"/></g>`;
    } else if (pts.length) ends.push({ i, y: pts[pts.length - 1][1], ty: 0, color: r.color });
    if (pts.length < 2) return fall;
    const d = smooth(pts), cls = r.id === myId ? 'me' : i === 0 ? 'win' : '';
    return `<g class="es-line ${cls}"><path class="ink" d="${d}"/><path d="${d}" stroke="${esc(r.color)}"/></g>${fall}`;
  }).join('');

  // Uç flamaları: üst üste binmeyecek şekilde aşağı doğru dağıt
  ends.sort((a, b) => a.y - b.y);
  const GAP = 14.5;
  ends.forEach((e, k) => { e.ty = Math.max(e.y, k ? ends[k - 1].ty + GAP : T - 4); });
  for (let k = ends.length - 1, lim = H - B - 3; k >= 0; k--, lim -= GAP) ends[k].ty = Math.min(ends[k].ty, lim);
  const ex = W - R;
  const flags = ends.map((e) => `<g class="es-pop" style="--d:2.5s"><path class="es-tie" d="M${ex} ${e.y}L${ex + 8} ${e.ty}"/>
    <path d="M${ex + 8} ${e.ty - 6.5}h21l-4 6.5 4 6.500h-21z" fill="${esc(e.color)}" class="es-flag"/><text class="es-no" x="${ex + 16}" y="${e.ty + 3.8}">${e.i + 1}</text></g>`).join('');

  const mark = (at, k, cy) => `<g class="es-pop" ${delay(x(at))}><path class="es-dash" d="M${x(at)} ${cy + 9}V${H - B}"/><circle class="es-wax" cx="${x(at)}" cy="${cy}" r="9.5"/><g transform="translate(${x(at) - 5.6} ${cy - 5.6}) scale(.7)" class="es-waxico">${ICO[k]}</g></g>`;
  let marks = '';
  if (S.turning) marks += mark(S.turning.at, 'crown', 13);
  if (S.biggest) marks += mark(S.biggest.at, 'swords', S.turning && Math.abs(x(S.turning.at) - x(S.biggest.at)) < 22 ? 34 : 13);

  return `<figure class="es-chart"><figcaption>Tahtın yolu</figcaption>
    <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Krallıkların puanının maç boyunca değişimi. En yüksek puan ${top}.">
      <defs><clipPath id="esReveal"><rect class="es-reveal" x="0" y="0" width="${W}" height="${H}"/></clipPath></defs>
      ${[0.5, 1].map((k) => `<path class="es-grid" d="M${L} ${y(top * k)}H${W - R}"/><text class="es-val" x="${L}" y="${y(top * k) - 3}">${Math.round(top * k)}</text>`).join('')}
      <path class="es-ground" d="M${L} ${H - B}H${W - R}"/>${seasons}
      <g clip-path="url(#esReveal)" filter="url(#inkBleed)">${lines}</g>${marks}${flags}
      <path class="es-cross" d="M0 ${T}V${H - B}" visibility="hidden"/>
    </svg><div class="es-tip hidden"></div></figure>`;
}

function bindHover(root, S, rows, esc) {
  const fig = root.querySelector('.es-chart');
  if (!fig) return;
  const svg = fig.querySelector('svg'), tip = fig.querySelector('.es-tip'), cross = fig.querySelector('.es-cross');
  const { x, t1 } = scales(S);
  const show = (e) => {
    const r = svg.getBoundingClientRect();
    const t = (((e.clientX - r.left) / r.width) * W - L) / (W - L - R) * t1;
    const h = S.history.reduce((a, b) => (Math.abs(b.t - t) < Math.abs(a.t - t) ? b : a));
    cross.setAttribute('transform', `translate(${x(h.t)} 0)`); cross.setAttribute('visibility', 'visible');
    tip.innerHTML = `<b>${clock(h.t)}</b>` + rows.filter((p) => h.s[p.id] > 0).sort((a, b) => h.s[b.id] - h.s[a.id])
      .map((p) => `<span><i style="background:${esc(p.color)}"></i>${esc(p.nickname)}<em>${h.s[p.id]}</em></span>`).join('');
    tip.classList.remove('hidden');
    tip.classList.toggle('left', x(h.t) > W / 2);
  };
  svg.addEventListener('pointermove', show);
  svg.addEventListener('pointerdown', show);
  svg.addEventListener('pointerleave', () => { tip.classList.add('hidden'); cross.setAttribute('visibility', 'hidden'); });
}
