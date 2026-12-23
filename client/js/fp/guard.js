// Komutan gözü — koruyucu. Birinci şahısta kalmanın anlamsız ya da tehlikeli olduğu her durumda tek kapıdan
// (exitFp) kuşbakışına döndürür ve nedenini kısaca bildirir. Çift çağrı zararsızdır: exitFp ikincisini yok sayar.
//
// index.js/main.js'in kendisinin yakaladıkları: ölüm, maç sonu, maç değişimi, yeniden bağlanma, possess reddi, WebGL kaybı.
// input.js: ESC, E ve fare kilidinin düşmesi; reddedilen kilidi yeniden dener, tarayıcı hiç vermiyorsa kilitsiz sürer.
// Buradakiler: bağlantı kopması ve susması, yönetimin sunucuda bırakılması, odak/görünürlük kaybı, sekme kapanışı,
// fare kilidinin hiç alınamaması, oyun kipinin değişmesi.
import { fp, MODE } from './state.js';

const SILENT_SEC = 4;       // bu kadar paket gelmezse (sunucu 100 ms'de bir yollar) çık
const LOCK_SEC = 8;         // kilit reddedildi ve oyuncu bu sürede ekrana tıklamadı: komutan savunmasız beklemesin
const LOST_PACKETS = 5;     // yönetim bu kadar paket üst üste görünmüyorsa bırakılmıştır (hızlı çık-gir payı)
const NEVER_PACKETS = 40;   // yönetim hiç verilmedi

/** Çıkış nedeni -> bildirim. Listede olmayan nedenler (esc, göz, maç sonu, ret, ekran kartı…) burada yazı göstermez */
const TELL = {
  'bağlantı': 'Sunucu bağlantısı koptu, kuşbakışına dönüldü',
  'sessizlik': 'Sunucudan yanıt gelmiyor, kuşbakışına dönüldü',
  'yeniden bağlanma': 'Bağlantı yenilendi, kuşbakışına dönüldü',
  'yönetim': 'Komutanın yönetimi sona erdi; oyun başka sekmede açık olabilir',
  'odak': 'Pencereden ayrıldın, komutan yerinde bekliyor',
  'fare': 'Fare kilitlenemedi, kuşbakışına dönüldü',
};

let ctx = null, sock = null;
let seen = false, missing = 0, silent = 0, refused = false, idle = 0;

const onDrop = () => ctx.exitFp('bağlantı');
const onBlur = () => ctx.exitFp('odak');
const onHide = () => { if (document.hidden) ctx.exitFp('odak'); };
const onClose = () => ctx.exitFp('sekme');
const onLockError = () => { refused = true; };

/** Çıkış tamamlandıktan sonra çalışır. Pencere arkadaysa yazı, oyuncu dönünce gösterilir */
function tell() {
  const { store } = ctx, me = store.players?.[store.myPlayerId];
  const text = me?.eliminated ? 'Ana Kalen yıkıldı, sefer senin için bitti' : TELL[window.__fpExitWhy];
  if (!text || store.mode !== 'playing') return;
  const show = () => ctx.toast(text, { dur: 2800 });
  if (document.hidden || !document.hasFocus()) window.addEventListener('focus', show, { once: true });
  else show();
}

export default {
  name: 'guard',

  enter(c) {
    ctx = c;
    seen = refused = false;
    missing = silent = idle = 0;
    sock = ctx.socket;
    sock?.on('disconnect', onDrop);
    window.addEventListener('blur', onBlur);
    window.addEventListener('pagehide', onClose);
    document.addEventListener('visibilitychange', onHide);
    document.addEventListener('pointerlockerror', onLockError);
  },

  // Paketleri yalnız sayar; kararı kare başında update verir (giriş çağrısının içinden çıkılmasın)
  onState(st) {
    silent = 0;
    for (let i = 0; i < st.units.length; i++) {
      if (st.units[i].id !== fp.heroId) continue;
      if (st.units[i].fp) { seen = true; missing = 0; } else missing++;
      return;
    }
  },

  update() {
    if (!sock?.connected) return ctx.exitFp('bağlantı');
    if (ctx.store.mode !== 'playing') return ctx.exitFp('kip');
    if (missing >= (seen ? LOST_PACKETS : NEVER_PACKETS)) return ctx.exitFp('yönetim');
    // Kare süresiyle ölçülür: takılan ana iş parçacığı (biriken paketler sırada) kopma sanılmaz
    if ((silent += fp.dt) > SILENT_SEC) return ctx.exitFp('sessizlik');

    if (fp.in.active) { refused = false; idle = 0; }
    else if (refused && fp.mode === MODE.FPS && (idle += fp.dt) > LOCK_SEC) ctx.exitFp('fare');
  },

  exit() {
    sock?.off('disconnect', onDrop);
    sock = null;
    window.removeEventListener('blur', onBlur);
    window.removeEventListener('pagehide', onClose);
    document.removeEventListener('visibilitychange', onHide);
    document.removeEventListener('pointerlockerror', onLockError);
    queueMicrotask(tell);     // neden (__fpExitWhy), eşzamanlı çıkışın sonunda yazılır
  },
};
