// Birlik seçimi, sağ kenar Northgard tabur rozetleri ve kutusuz 3D savaş komuta armaları:
//   • Sağ kenar tabur armasına dokun – o türdeki tüm birlikleri tek hamlede seç / bırak (haritada çakışan sayı bayrakları YOK!)
//   • Birliğe dokun                  – tekil seç / bırak (çift dokunuş = ekrandaki aynı türün hepsi)
//   • Uzun bas + sürükle             – altın köşebentli kutu seçimi
//   • Asker seçiliyken               – alttaki inşa madalyonları iner; yerini kutusuz 3D savaş kalkanı/borusu alır.
//   • Tüm sayılar DOM'u yeniden kurmadan yerinde güncellenir → sıfır kayma, sıfır yanıp sönme, sıfır animasyon takılması!
import { store } from './store.js';

const TEAM_HEX = { red: 0xe04a3a, blue: 0x3d82e6 };
const GOLD_HEX = 0xf2cf78;
const KIND_ORDER = { archer: 2, knight: 1, soldier: 0 };
const KIND_LIST = ['soldier', 'archer', 'knight'];
const KIND_LABEL = { soldier: 'Kılıçlı', archer: 'Okçu', knight: 'Atlı' };
const SPACING = { soldier: 0.78, archer: 0.78, knight: 1.08 };

export const unitType = (u) => u.kind.split('_')[0];
const idOf = (u) => Number(u.key.slice(1));

// server/game.js → formation() ile birebir aynı
export function formation(n, i, sp = 0.78) {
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
    this.lastTap = { key: null, t: 0 };
    this.pulse = 0;
    this.icons = {};
    this.builtTeam = null;

    // 1) Alt komuta armaları — DOM BİR KEZ kurulur, asker çıktıkça yeniden yazılıp titremez!
    this.el = document.createElement('div');
    this.el.id = 'selbar';
    this.el.innerHTML =
      '<div class="cmds">' +
        '<button class="cmd attack" data-act="attack" type="button" aria-label="Saldır"><span class="disc"></span><span class="lbl">SALDIR</span></button>' +
        '<button class="cmd horn" data-act="all" type="button" aria-label="Tüm ordu"><span class="disc"></span><span class="badge">0</span><span class="lbl">TÜMÜ</span></button>' +
        '<button class="cmd close" data-act="clear" type="button" aria-label="Seçimi bırak"><span class="disc"></span></button>' +
      '</div>';
    document.getElementById('app').appendChild(this.el);
    this.btnAttack = this.el.querySelector('.cmd.attack');
    this.btnHorn = this.el.querySelector('.cmd.horn');
    this.hornBadge = this.btnHorn.querySelector('.badge');

    this.el.addEventListener('pointerdown', (e) => e.stopPropagation());
    this.el.addEventListener('click', (e) => {
      const b = e.target.closest('[data-act]');
      if (!b) return;
      e.stopPropagation();
      b.blur?.();
      const act = b.dataset.act;
      if (act === 'clear') {
        store.sfx?.click();
        scene.clearSel();
      } else if (act === 'all') {
        store.sfx?.select();
        this.selectWhere(() => true, false);
      } else if (act === 'attack') {
        if (scene.sel.size && store.state?.phase === 'prep') {
          const w = scene.cameras.main.getWorldPoint(360, 260);
          scene.orderAttack(w);
          return;
        }
      }
      store.tap?.();
    });

    // 2) Sağ kenar sabit Northgard Tabur Rozetleri (#warband) — haritada üst üste binen bayrakların yerine!
    this.wbEl = document.getElementById('warband');
    this.wbSlots = {};
    if (this.wbEl) {
      this.wbEl.innerHTML = '';
      for (const k of KIND_LIST) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'wb-item';
        btn.dataset.kind = k;
        btn.innerHTML = `<div class="frame"><div class="art"></div><span class="cnt">0</span></div><span class="lbl">${KIND_LABEL[k]}</span>`;
        btn.addEventListener('pointerdown', (e) => e.stopPropagation());
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          btn.blur?.();
          this.toggleKind(k);
          store.tap?.();
        });
        this.wbEl.appendChild(btn);
        this.wbSlots[k] = {
          btn,
          art: btn.querySelector('.art'),
          cnt: btn.querySelector('.cnt'),
          lastCount: -1,
          lastSel: false,
          lastPart: false,
        };
      }
    }

    this.lastSelN = -1;
    this.lastTotal = -1;
    this.lastCross = null;
  }

  // ---------------------------------------------------------------- seçim yardımcıları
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

  /** Sağ kenardaki birlik armasına dokunuş: o türün hepsini seçer; zaten tam o tür seçiliyse bırakır. */
  toggleKind(kind) {
    const S = this.scene;
    const match = [];
    for (const [key, u] of S.units) {
      if (S.selectable(key, u) && !u.dying && unitType(u) === kind) match.push(key);
    }
    if (!match.length) return;
    const alreadyOnly = S.sel.size === match.length && match.every((k) => S.sel.has(k));
    S.clearSel();
    if (!alreadyOnly) {
      for (const k of match) S.setSel(k, true);
      store.sfx?.select();
    } else {
      store.sfx?.click();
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
    const willSel = !S.sel.has(key);
    S.setSel(key, willSel);
    if (willSel) store.sfx?.select();
    else store.sfx?.click();
  }

  /** Northgard eskitilmiş altın + takım rengi komuta halkası. */
  makeRing(u) {
    const g = this.scene.add.graphics();
    const big = unitType(u) === 'knight';
    const w = big ? 52 : 38;
    const h = w * 0.52;
    const col = TEAM_HEX[store.myTeam] || 0xffffff;
    g.fillStyle(GOLD_HEX, 0.22).fillEllipse(0, 0, w + 4, h + 2);
    g.fillStyle(col, 0.28).fillEllipse(0, 0, w - 4, h - 2);
    g.lineStyle(4.5, 0x091018, 0.45).strokeEllipse(0, 1.5, w + 2, h + 1);
    g.lineStyle(2.4, GOLD_HEX, 0.98).strokeEllipse(0, 0, w, h);
    g.lineStyle(1.6, 0xfff6d8, 0.85).strokeEllipse(0, 0, w - 7, h - 3.5);
    return g;
  }

  /** Yalnız 1-3 birim seçiliyken baş üstünde zarif altın ok (kalabalık taburda gizli). */
  makeMark(u) {
    const g = this.scene.add.graphics();
    const y = -u.h - 14;
    g.fillStyle(0x091018, 0.5).fillTriangle(-6, y - 1, 6, y - 1, 0, y + 8);
    g.fillStyle(GOLD_HEX, 1).fillTriangle(-5, y - 2, 5, y - 2, 0, y + 6);
    g.fillStyle(0xfff8de, 1).fillTriangle(-2.5, y - 1, 2.5, y - 1, 0, y + 3);
    return g;
  }

  makeHover(u) {
    const g = this.scene.add.graphics();
    const w = unitType(u) === 'knight' ? 48 : 36;
    g.lineStyle(2.2, GOLD_HEX, 0.82).strokeEllipse(0, 0, w, w * 0.52);
    return g;
  }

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

  // ---------------------------------------------------------------- hareket / saldırı emri (hedefe geçici sancak)
  showOrder(units, target, toWorld, dir = 1, attack = false) {
    const S = this.scene;
    const col = attack ? 0xff5a42 : GOLD_HEX;
    const list = [...units].sort((p, q) => (KIND_ORDER[unitType(q)] ?? 0) - (KIND_ORDER[unitType(p)] ?? 0) || idOf(p) - idOf(q));
    const sp = Math.max(0.78, ...list.map((u) => SPACING[unitType(u)] || 0.78));
    const g = S.add.graphics().setDepth(4400);
    const t = toWorld(target.x, target.y);
    list.forEach((u, i) => {
      const o = attack ? { x: 0, y: 0 } : formation(list.length, i, sp);
      const p = toWorld(target.x + o.x * dir, target.y + o.y * dir);
      const ax = u.c.x;
      const ay = u.c.y;
      const len = Math.hypot(p.x - ax, p.y - ay);
      const n = Math.max(1, Math.floor(len / 15));
      g.lineStyle(2, col, 0.58);
      for (let k = 0; k < n; k += 2) {
        const a = k / n;
        const b = Math.min(1, (k + 1) / n);
        g.lineBetween(ax + (p.x - ax) * a, ay + (p.y - ay) * a, ax + (p.x - ax) * b, ay + (p.y - ay) * b);
      }
      if (!attack) {
        const w = unitType(u) === 'knight' ? 34 : 24;
        g.fillStyle(col, 0.24).fillEllipse(p.x, p.y, w, w * 0.5);
        g.lineStyle(2, col, 0.92).strokeEllipse(p.x, p.y, w, w * 0.5);
      }
    });
    S.tweens.add({ targets: g, alpha: 0, delay: 650, duration: 450, onComplete: () => g.destroy() });

    const m = S.add.graphics().setDepth(4500).setPosition(t.x, t.y);
    m.lineStyle(3.5, 0x091018, 0.55).strokeEllipse(0, 1, 60, 30);
    m.lineStyle(3, col, 0.98).strokeEllipse(0, 0, 56, 28);
    m.lineStyle(2, 0xfff5d6, 0.9).strokeEllipse(0, 0, 32, 16);
    m.setScale(1.45);
    S.tweens.add({ targets: m, scale: 0.92, duration: 220, ease: 'Back.easeOut' });
    S.tweens.add({ targets: m, alpha: 0, delay: 620, duration: 420, onComplete: () => m.destroy() });

    const bKey = 'ui_banner_' + (store.myTeam || 'red');
    if (S.textures.exists(bKey)) {
      const fl = S.add.image(t.x, t.y - 26, bKey).setOrigin(0.5, 0.92).setScale(0.32).setDepth(4520);
      S.tweens.add({ targets: fl, y: t.y + 2, duration: 200, ease: 'Back.easeOut' });
      S.tweens.add({ targets: fl, alpha: 0, y: t.y - 8, delay: 680, duration: 380, onComplete: () => fl.destroy() });
    }
  }

  flashText(u, text) {
    const S = this.scene;
    const tx = S.add
      .text(u.c.x, u.c.y - u.h - 26, text, { fontFamily: "'Plus Jakarta Sans', system-ui, sans-serif", fontSize: '13.5px', fontStyle: 'bold', color: '#faf3e3', stroke: '#102034', strokeThickness: 2.5 })
      .setOrigin(0.5)
      .setDepth(4600);
    S.tweens.add({ targets: tx, y: tx.y - 18, alpha: 0, delay: 500, duration: 500, onComplete: () => tx.destroy() });
  }

  // ---------------------------------------------------------------- yerinde, sıfır titremeli HUD güncellemesi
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

  syncWarbandIcons(team) {
    if (!team || this.builtTeam === team) return;
    this.builtTeam = team;
    for (const k of KIND_LIST) {
      const sl = this.wbSlots[k];
      if (!sl) continue;
      const url = this.icon(`${k}_${team}`);
      sl.art.style.backgroundImage = url ? `url(${url})` : '';
    }
  }

  update(dt) {
    const S = this.scene;
    this.pulse += dt;
    const a = 0.78 + 0.22 * Math.sin(this.pulse * 5);

    const ownByKind = { soldier: 0, archer: 0, knight: 0 };
    const selByKind = { soldier: 0, archer: 0, knight: 0 };
    let totalOwn = 0;
    let n = 0;

    for (const [key, u] of S.units) {
      if (!S.selectable(key, u) || u.dying) continue;
      const t = unitType(u);
      ownByKind[t] = (ownByKind[t] || 0) + 1;
      totalOwn++;
    }

    const showSingleMarks = S.sel.size <= 3;
    for (const key of S.sel) {
      const u = S.units.get(key);
      if (!u || u.dying) continue;
      if (u.ring) u.ring.setAlpha(a);
      if (u.mark) {
        u.mark.setVisible(showSingleMarks);
        if (showSingleMarks) u.mark.y = -2.5 * Math.abs(Math.sin(this.pulse * 4));
      }
      const t = unitType(u);
      selByKind[t] = (selByKind[t] || 0) + 1;
      n++;
    }

    // Sağ kenar sabit Northgard tabur armalarını YERİNDE güncelle (sıfır DOM silme, sıfır kayma!)
    if (this.wbEl) {
      this.syncWarbandIcons(store.myTeam);
      const showWb = (S.mode === 'base' || S.mode === 'arena') && totalOwn > 0;
      this.wbEl.classList.toggle('on', showWb);
      for (const k of KIND_LIST) {
        const sl = this.wbSlots[k];
        if (!sl) continue;
        const c = ownByKind[k] || 0;
        const sc = selByKind[k] || 0;
        const fullSel = c > 0 && sc === c;
        const partSel = sc > 0 && sc < c;
        if (sl.lastCount !== c) {
          sl.lastCount = c;
          sl.btn.classList.toggle('on', c > 0);
          sl.cnt.textContent = String(c);
        }
        if (sl.lastSel !== fullSel) {
          sl.lastSel = fullSel;
          sl.btn.classList.toggle('sel', fullSel);
        }
        if (sl.lastPart !== partSel) {
          sl.lastPart = partSel;
          sl.btn.classList.toggle('part', partSel);
        }
      }
    }

    // Alt 3D komuta mühürlerini YERİNDE güncelle (asker doğunca animasyon asla baştan başlamaz!)
    const canCross = S.mode === 'base' && store.state?.phase === 'prep';
    if (n !== this.lastSelN || totalOwn !== this.lastTotal || canCross !== this.lastCross) {
      this.lastSelN = n;
      this.lastTotal = totalOwn;
      this.lastCross = canCross;

      const app = document.getElementById('app');
      app.classList.toggle('selecting', n > 0);
      this.el.classList.toggle('on', n > 0);

      this.btnAttack.classList.toggle('hidden', !canCross);
      const needHorn = totalOwn > n && n > 0;
      this.btnHorn.classList.toggle('hidden', !needHorn);
      if (needHorn) this.hornBadge.textContent = String(totalOwn);
    }
  }
}
