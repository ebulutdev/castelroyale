// Birlik seçimi ve komuta arayüzü (mobil, tek parmak):
//   • Dokun            – birliği seç / bırak (seçime ekler)
//   • Çift dokun       – ekrandaki aynı türden tüm birlikler
//   • Uzun bas + sürükle – kutu seçimi; sürüklerken kutunun içine girenler önizlenir
//   • Seçiliyken zemine dokun – oraya git: her birliğin varacağı yer (dizilişin yuvaları) ve yolu kısa süre çizilir
//   • Alt panel        – seçili sayı ve türlere göre dağılım; türe dokun = yalnız o tür, "Tümü", "✕" bırak
// Diziliş sunucudaki formation() ile aynıdır (server/game.js), önizleme birebir tutar.
import { store } from './store.js';

const TEAM_HEX = { red: 0xe04a3a, blue: 0x3d82e6 };
const KIND_ORDER = { archer: 2, knight: 1, soldier: 0 }; // sunucudaki sıralama: büyük kod önce
const KIND_LABEL = { soldier: 'Kılıçlı', archer: 'Okçu', knight: 'Atlı' };
const SPACING = { soldier: 0.5, archer: 0.5, knight: 0.8 };

export const unitType = (u) => u.kind.split('_')[0];
const idOf = (u) => Number(u.key.slice(1));

// server/game.js → formation() ile aynı
export function formation(n, i, sp = 0.5) {
  const cols = Math.min(n, Math.max(1, Math.ceil(Math.sqrt(n * 2))));
  const rows = Math.ceil(n / cols);
  const r = Math.floor(i / cols);
  const inRow = r === rows - 1 ? n - r * cols : cols;
  const c = (i % cols) - (inRow - 1) / 2;
  const d = r - (rows - 1) / 2;
  const h = sp / Math.SQRT2;
  const v = (sp * 0.8) / Math.SQRT2;
  return { x: c * h + d * v, y: -c * h + d * v };
}

export class SelectionUI {
  constructor(scene) {
    this.scene = scene;
    this.sig = '';
    this.lastTap = { key: null, t: 0 };
    this.pulse = 0;
    this.icons = {};
    this.el = document.createElement('div');
    this.el.id = 'selbar';
    document.getElementById('app').appendChild(this.el);
    this.el.addEventListener('pointerdown', (e) => e.stopPropagation());
    this.el.addEventListener('click', (e) => {
      const b = e.target.closest('[data-act]');
      if (!b) return;
      e.stopPropagation();
      const act = b.dataset.act;
      if (act === 'clear') scene.clearSel();
      else if (act === 'all') this.selectWhere(() => true, false);
      else this.selectWhere((u) => unitType(u) === act, false);
      store.tap?.();
    });
  }

  // ---------------------------------------------------------------- seçim yardımcıları
  /** Koşula uyan seçilebilir birlikleri seçer; onScreen ise yalnız ekranda görünenler. */
  selectWhere(fn, onScreen) {
    const S = this.scene;
    const view = S.cameras.main.worldView;
    S.clearSel();
    for (const [key, u] of S.units) {
      if (!S.selectable(key, u) || u.dying || !fn(u)) continue;
      if (onScreen && !view.contains(u.c.x, u.c.y)) continue;
      S.setSel(key, true);
    }
  }

  /** Birliğe dokunuş: çift dokunuşta ekrandaki aynı türün hepsi, tekte seç/bırak. */
  tapUnit(key) {
    const S = this.scene;
    const now = S.time.now;
    const u = S.units.get(key);
    if (this.lastTap.key === key && now - this.lastTap.t < 320) {
      const type = unitType(u);
      this.selectWhere((v) => unitType(v) === type, true);
      this.lastTap.key = null;
      this.flashText(u, `${KIND_LABEL[type] || type}: hepsi`);
      return;
    }
    this.lastTap = { key, t: now };
    S.setSel(key, !S.sel.has(key));
  }

  /** Seçim halkası: takım renginde dolgu + beyaz kontur (hepsi tek nabızla parlar). */
  makeRing(u) {
    const g = this.scene.add.graphics();
    const big = unitType(u) === 'knight';
    const w = big ? 48 : 34;
    const h = w / 2;
    const col = TEAM_HEX[store.myTeam] || 0xffffff;
    g.fillStyle(col, 0.28).fillEllipse(0, 0, w, h);
    g.lineStyle(5, 0x000000, 0.3).strokeEllipse(0, 2, w + 2, h + 1);
    g.lineStyle(2.5, 0xffffff, 1).strokeEllipse(0, 0, w, h);
    g.lineStyle(2, col, 1).strokeEllipse(0, 0, w - 7, h - 4);
    return g;
  }

  /** Başın üstünde küçük işaret: kalabalıkta hangi birliğin seçili olduğu okunur (nabızla hafifçe zıplar). */
  makeMark(u) {
    const g = this.scene.add.graphics();
    const col = TEAM_HEX[store.myTeam] || 0xffffff;
    const y = -u.h - 12;
    g.fillStyle(0x000000, 0.35).fillTriangle(-7, y - 1, 7, y - 1, 0, y + 9);
    g.fillStyle(0xffffff, 1).fillTriangle(-6, y - 2, 6, y - 2, 0, y + 7);
    g.fillStyle(col, 1).fillTriangle(-3.5, y - 0.5, 3.5, y - 0.5, 0, y + 4);
    return g;
  }

  makeHover(u) {
    const g = this.scene.add.graphics();
    const w = unitType(u) === 'knight' ? 46 : 32;
    g.lineStyle(2, 0xffffff, 0.75).strokeEllipse(0, 0, w, w / 2);
    return g;
  }

  /** Kutu sürüklenirken içine girenleri önizler. */
  previewBox(rect) {
    const S = this.scene;
    for (const [key, u] of S.units) {
      const inside = !!rect && S.selectable(key, u) && !u.dying && this.inRect(u, rect);
      if (inside && !u.hover) {
        u.hover = this.makeHover(u);
        u.c.addAt(u.hover, 0);
      }
      if (u.hover) u.hover.setVisible(inside);
    }
    if (rect && S.edit && S.edit.g) {
      let n = 0;
      for (const [key, u] of S.units) if (u.hover && u.hover.visible) n++;
      S.edit.count = n;
    }
  }

  inRect(u, r) {
    const y = u.c.y - u.h * 0.3;
    return u.c.x >= r.x0 && u.c.x <= r.x1 && y >= r.y0 && y <= r.y1;
  }

  // ---------------------------------------------------------------- hareket emri önizlemesi
  /**
   * Seçili birliklerin varacağı yuvaları ve yollarını çizer.
   * toWorld(gx, gy): ekrandaki dünyanın ızgara noktası → dünya pikseli. dir: mavide arena ters çevrili (-1).
   */
  showOrder(units, target, toWorld, dir = 1, attack = false) {
    const S = this.scene;
    const col = attack ? 0xff5040 : TEAM_HEX[store.myTeam] || 0xffffff;
    const list = [...units].sort((p, q) => (KIND_ORDER[unitType(q)] ?? 0) - (KIND_ORDER[unitType(p)] ?? 0) || idOf(p) - idOf(q));
    const sp = Math.max(0.5, ...list.map((u) => SPACING[unitType(u)] || 0.5));
    const g = S.add.graphics().setDepth(4400);
    const t = toWorld(target.x, target.y);
    list.forEach((u, i) => {
      const o = attack ? { x: 0, y: 0 } : formation(list.length, i, sp);
      const p = toWorld(target.x + o.x * dir, target.y + o.y * dir);
      // yol: birlikten yuvaya kesik çizgi
      const ax = u.c.x;
      const ay = u.c.y;
      const len = Math.hypot(p.x - ax, p.y - ay);
      const n = Math.max(1, Math.floor(len / 14));
      g.lineStyle(2, 0xffffff, 0.55);
      for (let k = 0; k < n; k += 2) {
        const a = k / n;
        const b = Math.min(1, (k + 1) / n);
        g.lineBetween(ax + (p.x - ax) * a, ay + (p.y - ay) * a, ax + (p.x - ax) * b, ay + (p.y - ay) * b);
      }
      if (!attack) {
        const w = unitType(u) === 'knight' ? 30 : 20;
        g.fillStyle(col, 0.35).fillEllipse(p.x, p.y, w, w / 2);
        g.lineStyle(2, 0xffffff, 0.9).strokeEllipse(p.x, p.y, w, w / 2);
      }
    });
    S.tweens.add({ targets: g, alpha: 0, delay: 650, duration: 450, onComplete: () => g.destroy() });
    // hedef işareti: içe doğru daralan halkalar + saldırıda kılıç işareti
    const m = S.add.graphics().setDepth(4500).setPosition(t.x, t.y);
    m.lineStyle(4, 0xffffff, 1).strokeEllipse(0, 0, 56, 28);
    m.lineStyle(3, col, 1).strokeEllipse(0, 0, 34, 17);
    if (attack) {
      m.lineStyle(4, 0xffffff, 1).lineBetween(-10, -16, 10, 0).lineBetween(10, -16, -10, 0);
    }
    m.setScale(1.5);
    S.tweens.add({ targets: m, scale: 0.9, duration: 220, ease: 'Back.easeOut' });
    S.tweens.add({ targets: m, alpha: 0, delay: 600, duration: 400, onComplete: () => m.destroy() });
  }

  flashText(u, text) {
    const S = this.scene;
    const tx = S.add
      .text(u.c.x, u.c.y - u.h - 26, text, { fontFamily: 'Georgia, serif', fontSize: '15px', fontStyle: 'bold', color: '#fff3d6', stroke: '#2a1d10', strokeThickness: 4 })
      .setOrigin(0.5)
      .setDepth(4600);
    S.tweens.add({ targets: tx, y: tx.y - 18, alpha: 0, delay: 500, duration: 500, onComplete: () => tx.destroy() });
  }

  // ---------------------------------------------------------------- panel
  icon(kind) {
    if (this.icons[kind] === undefined) {
      const S = this.scene;
      try {
        this.icons[kind] = S.textures.getBase64('u_' + kind, 'f_0');
      } catch (e) {
        this.icons[kind] = '';
      }
    }
    return this.icons[kind];
  }

  /** Her karede çağrılır: halka nabzı; seçim değiştiyse paneli yeniden yazar. */
  update(dt) {
    const S = this.scene;
    this.pulse += dt;
    const a = 0.78 + 0.22 * Math.sin(this.pulse * 5);
    const counts = {};
    let n = 0;
    for (const key of S.sel) {
      const u = S.units.get(key);
      if (!u || u.dying) continue;
      if (u.ring) u.ring.setAlpha(a);
      if (u.mark) u.mark.y = -2.5 * Math.abs(Math.sin(this.pulse * 4));
      const t = unitType(u);
      counts[t] = (counts[t] || 0) + 1;
      n++;
    }
    const pal = document.getElementById('palette');
    const palOn = pal && pal.classList.contains('on');
    const sig = `${n}|${palOn}|${Object.entries(counts).map(([k, v]) => k + v).join(',')}`;
    if (sig === this.sig) return;
    this.sig = sig;
    this.el.classList.toggle('on', n > 0);
    this.el.style.bottom = palOn ? `${pal.offsetHeight + 22}px` : '';
    if (!n) return;
    const team = store.myTeam;
    const chips = Object.entries(counts)
      .sort((p, q) => (KIND_ORDER[q[0]] ?? 0) - (KIND_ORDER[p[0]] ?? 0))
      .map(([k, v]) => {
        const img = this.icon(`${k}_${team}`);
        return `<button class="chip" data-act="${k}" title="Yalnız ${KIND_LABEL[k] || k}">${img ? `<i style="background-image:url(${img})"></i>` : ''}<b>${v}</b><span>${KIND_LABEL[k] || k}</span></button>`;
      })
      .join('');
    this.el.innerHTML = `<div class="count"><b>${n}</b><span>seçili</span></div>${chips}<div class="hint">Hedefe dokun</div><button class="act" data-act="all">Tümü</button><button class="act x" data-act="clear" aria-label="Seçimi bırak">✕</button>`;
  }
}
