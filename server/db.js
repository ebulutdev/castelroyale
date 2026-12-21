// Kule İttifakı — Yerleşik Node.js v22 node:sqlite (DatabaseSync) Kalıcı Veri Katmanı
// WAL modu + açık BEGIN IMMEDIATE / COMMIT / ROLLBACK transaction + UNIQUE(match_id, token) çift ödül koruması.

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { DatabaseSync } = require('node:sqlite');

const DEFAULT_DB_PATH = path.join(__dirname, '..', 'data', 'kule.db');
// Maksimum algısal kontrastlı (CIELAB) 8 Krallık Rengi:
// • Yeşil hariç tutuldu -> sahipsiz vahşi yeşil çayırlarla hiçbir krallık karışmaz!
// • Halka sırası (slot 0..7) birbirine komşu kıyılarda daima zıt (soğuk/sıcak, açık/koyu) renk düşecek şekilde dizildi.
const KINGDOM_COLORS = [
  '#155dff', // Slot 0: Safir Mavi (Koyu-Canlı Kraliyet Mavisi)
  '#ffee00', // Slot 1: Güneş Sarısı (Parlak Limon Altını)
  '#e11422', // Slot 2: Kızıl Yakut (Saf Keskin Kırmızı)
  '#00d4e8', // Slot 3: Buzul Turkuazı (Parlak Buz Camgöbeği)
  '#7c1cff', // Slot 4: Kraliyet Moru (Saf Elektrik Moru)
  '#ff7b00', // Slot 5: Alev Turuncusu (Canlı Kehribar Turuncu)
  '#f1f5f9', // Slot 6: İnci Beyazı (Parlak Gümüş-Fildişi)
  '#ff6ed4', // Slot 7: Açık Orkide Pembesi (Yüksek parlaklıklı açık gül — kırmızı ve mordan uzak)
];

const STARTER_CARDS = [
  'soldier',
  'knight',
  'archer',
  'archer_tower',
  'catapult',
  'scout_tower',
  'lumber_camp',
];

function leagueForTrophies(trophies) {
  if (trophies >= 1200) return 4;
  if (trophies >= 700) return 3;
  if (trophies >= 300) return 2;
  return 1;
}

function createDb(dbPath = process.env.DB_PATH || DEFAULT_DB_PATH) {
  if (dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }
  const db = new DatabaseSync(dbPath);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA synchronous = NORMAL;
    PRAGMA busy_timeout = 3000;

    CREATE TABLE IF NOT EXISTS profiles (
      token TEXT PRIMARY KEY,
      nickname TEXT NOT NULL,
      trophies INTEGER NOT NULL DEFAULT 0,
      league INTEGER NOT NULL DEFAULT 1,
      crown_gold INTEGER NOT NULL DEFAULT 100,
      color_hex TEXT NOT NULL DEFAULT '#3b82f6',
      wins INTEGER NOT NULL DEFAULT 0,
      matches_played INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS player_cards (
      token TEXT NOT NULL,
      card_id TEXT NOT NULL,
      level INTEGER NOT NULL DEFAULT 1,
      count INTEGER NOT NULL DEFAULT 0,
      branch TEXT DEFAULT NULL,
      PRIMARY KEY (token, card_id)
    );

    CREATE TABLE IF NOT EXISTS player_chests (
      id TEXT PRIMARY KEY,
      token TEXT NOT NULL,
      slot INTEGER NOT NULL,
      rarity TEXT NOT NULL,
      unlock_at INTEGER DEFAULT NULL,
      opened INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS match_history (
      id TEXT PRIMARY KEY,
      seed INTEGER NOT NULL,
      league INTEGER NOT NULL,
      duration_sec INTEGER NOT NULL,
      winner_token TEXT,
      standings_json TEXT NOT NULL,
      ended_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS match_rewards (
      match_id TEXT NOT NULL,
      token TEXT NOT NULL,
      rank INTEGER NOT NULL,
      trophy_delta INTEGER NOT NULL,
      gold_delta INTEGER NOT NULL,
      chest_rarity TEXT,
      claimed_at INTEGER NOT NULL,
      UNIQUE(match_id, token)
    );

    -- Aylık global sıralama: her ay ayrı satırlar (ay değişince yeni ay boş başlar, eski aylar arşivde kalır)
    CREATE TABLE IF NOT EXISTS monthly_scores (
      month TEXT NOT NULL,
      token TEXT NOT NULL,
      points INTEGER NOT NULL DEFAULT 0,
      wins INTEGER NOT NULL DEFAULT 0,
      matches INTEGER NOT NULL DEFAULT 0,
      updated_at INTEGER NOT NULL,
      PRIMARY KEY (month, token)
    );
    CREATE INDEX IF NOT EXISTS idx_monthly_rank ON monthly_scores (month, points DESC, wins DESC);
  `);

  const stmtGetProfile = db.prepare('SELECT * FROM profiles WHERE token = ?');
  const stmtInsertProfile = db.prepare(`
    INSERT INTO profiles (token, nickname, trophies, league, crown_gold, color_hex, wins, matches_played, created_at)
    VALUES (?, ?, 0, 1, 100, ?, 0, 0, ?)
  `);
  const stmtUpdateNick = db.prepare('UPDATE profiles SET nickname = ? WHERE token = ?');
  const stmtUpdateColor = db.prepare('UPDATE profiles SET color_hex = ? WHERE token = ?');
  const stmtInsertCard = db.prepare(`
    INSERT OR IGNORE INTO player_cards (token, card_id, level, count, branch)
    VALUES (?, ?, 1, 0, NULL)
  `);
  const stmtGetCards = db.prepare('SELECT card_id, level, count, branch FROM player_cards WHERE token = ?');
  const stmtGetChests = db.prepare('SELECT id, slot, rarity, unlock_at, opened FROM player_chests WHERE token = ? AND opened = 0 ORDER BY slot ASC');
  const stmtInsertReward = db.prepare(`
    INSERT OR IGNORE INTO match_rewards (match_id, token, rank, trophy_delta, gold_delta, chest_rarity, claimed_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
  const stmtUpdateProfileAfterMatch = db.prepare(`
    UPDATE profiles
    SET trophies = ?, league = ?, crown_gold = crown_gold + ?, wins = wins + ?, matches_played = matches_played + 1
    WHERE token = ?
  `);
  const stmtInsertChest = db.prepare(`
    INSERT INTO player_chests (id, token, slot, rarity, unlock_at, opened)
    VALUES (?, ?, ?, ?, ?, 0)
  `);
  const stmtSaveMatch = db.prepare(`
    INSERT OR REPLACE INTO match_history (id, seed, league, duration_sec, winner_token, standings_json, ended_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);

  const stmtUpsertMonthly = db.prepare(`
    INSERT INTO monthly_scores (month, token, points, wins, matches, updated_at)
    VALUES (?, ?, ?, ?, 1, ?)
    ON CONFLICT(month, token) DO UPDATE SET
      points = points + excluded.points,
      wins = wins + excluded.wins,
      matches = matches + 1,
      updated_at = excluded.updated_at
  `);
  // Sıralama: puan ↓, galibiyet ↓, maç sayısı ↑ (az maçta aynı puan daha iyi), önce ulaşan, sabit token
  const RANKED_SQL = `
    SELECT ROW_NUMBER() OVER (ORDER BY m.points DESC, m.wins DESC, m.matches ASC, m.updated_at ASC, m.token ASC) AS rank,
           m.token, p.nickname, p.color_hex, m.points, m.wins, m.matches
    FROM monthly_scores m JOIN profiles p ON p.token = m.token
    WHERE m.month = ?`;
  const stmtMonthlyPage = db.prepare(`SELECT * FROM (${RANKED_SQL}) ORDER BY rank LIMIT ? OFFSET ?`);
  const stmtMonthlyMe = db.prepare(`SELECT * FROM (${RANKED_SQL}) WHERE token = ?`);
  const stmtMonthlyCount = db.prepare('SELECT COUNT(*) AS n FROM monthly_scores WHERE month = ?');
  const stmtMonthList = db.prepare('SELECT DISTINCT month FROM monthly_scores ORDER BY month DESC LIMIT 24');

  /** Ay anahtarı (Türkiye saati, UTC+3): ay sonu 00:00'da yeni ay başlar → tablo kendiliğinden sıfırlanır */
  function monthKey(ts = Date.now()) {
    return new Date(ts + 3 * 3600 * 1000).toISOString().slice(0, 7);
  }
  /** Bir sonraki ay başlangıcının (TR saati) UTC ms değeri */
  function monthEndsAt(key = monthKey()) {
    const [y, m] = key.split('-').map(Number);
    return Date.UTC(y, m, 1) - 3 * 3600 * 1000;
  }

  /** Aylık liste: { month, months, total, page, pages, pageSize, rows[], me } */
  function getMonthlyLeaderboard({ month = null, page = 1, pageSize = 10, token = null } = {}) {
    const cur = monthKey();
    const key = /^\d{4}-(0[1-9]|1[0-2])$/.test(String(month || '')) ? String(month) : cur;
    const size = Math.max(5, Math.min(50, Math.floor(Number(pageSize)) || 10));
    const total = Number(stmtMonthlyCount.get(key)?.n || 0);
    const pages = Math.max(1, Math.ceil(total / size));
    const pg = Math.max(1, Math.min(pages, Math.floor(Number(page)) || 1));
    const rows = stmtMonthlyPage.all(key, size, (pg - 1) * size).map((r) => ({
      rank: Number(r.rank), isMe: !!token && r.token === String(token), nickname: r.nickname, color: r.color_hex,
      points: Number(r.points), wins: Number(r.wins), matches: Number(r.matches),
    }));
    const meRow = token ? stmtMonthlyMe.get(key, String(token)) : null;
    const months = new Set(stmtMonthList.all().map((r) => r.month));
    months.add(cur);
    return {
      month: key, current: cur, months: [...months].sort().reverse(), total, page: pg, pages, pageSize: size,
      endsAt: key === cur ? monthEndsAt(key) : 0,
      rows,
      me: meRow ? { rank: Number(meRow.rank), points: Number(meRow.points), wins: Number(meRow.wins), matches: Number(meRow.matches) } : null,
    };
  }

  /** Node.js v22 DatabaseSync için açık atomik IMMEDIATE transaction yardımcısı */
  function withImmediateTx(fn) {
    db.exec('BEGIN IMMEDIATE');
    try {
      const result = fn();
      db.exec('COMMIT');
      return result;
    } catch (err) {
      try {
        db.exec('ROLLBACK');
      } catch {
        // ROLLBACK hatası orijinal hatayı gizlemesin
      }
      throw err;
    }
  }

  function sanitizeNick(raw) {
    const clean = String(raw || '').trim().replace(/\s+/g, ' ').slice(0, 18);
    return clean || `Lord${Math.floor(100 + Math.random() * 900)}`;
  }

  function pickColorForToken(token) {
    let h = 0;
    for (let i = 0; i < token.length; i++) h = (h * 31 + token.charCodeAt(i)) >>> 0;
    return KINGDOM_COLORS[h % KINGDOM_COLORS.length];
  }

  function getOrCreateProfile(token, nickname) {
    const cleanToken = String(token || '').trim().slice(0, 64) || crypto.randomUUID();
    const cleanNick = nickname ? sanitizeNick(nickname) : null;
    return withImmediateTx(() => {
      let row = stmtGetProfile.get(cleanToken);
      if (!row) {
        const nick = cleanNick || sanitizeNick('');
        const color = pickColorForToken(cleanToken);
        stmtInsertProfile.run(cleanToken, nick, color, Date.now());
        for (const cid of STARTER_CARDS) stmtInsertCard.run(cleanToken, cid);
        row = stmtGetProfile.get(cleanToken);
      } else {
        if (cleanNick && cleanNick !== row.nickname) {
          stmtUpdateNick.run(cleanNick, cleanToken);
          row = stmtGetProfile.get(cleanToken);
        }
        if (!KINGDOM_COLORS.some((c) => c.toLowerCase() === String(row.color_hex || '').toLowerCase())) {
          stmtUpdateColor.run(pickColorForToken(cleanToken), cleanToken);
          row = stmtGetProfile.get(cleanToken);
        }
      }
      return {
        ...row,
        cards: stmtGetCards.all(cleanToken),
        chests: stmtGetChests.all(cleanToken),
      };
    });
  }

  /**
   * Atomik ödül dağıtımı: UNIQUE(match_id, token) + BEGIN IMMEDIATE ile çift ödülü (double-spend) engeller.
   */
  function claimMatchReward({ matchId, token, rank, trophyDelta, goldDelta, chestRarity = null }) {
    return withImmediateTx(() => {
      const now = Date.now();
      const info = stmtInsertReward.run(
        String(matchId),
        String(token),
        Number(rank) || 8,
        Number(trophyDelta) || 0,
        Number(goldDelta) || 0,
        chestRarity || null,
        now
      );
      if (!info || Number(info.changes) === 0) {
        const existing = stmtGetProfile.get(String(token));
        return { claimed: false, alreadyClaimed: true, profile: existing || null };
      }

      const cur = stmtGetProfile.get(String(token));
      if (!cur) return { claimed: false, alreadyClaimed: false, profile: null };

      // Lig 1'de kupa düşmez
      const rawTrophies = cur.trophies + Number(trophyDelta || 0);
      const nextTrophies = cur.league === 1 ? Math.max(cur.trophies, rawTrophies) : Math.max(0, rawTrophies);
      const nextLeague = leagueForTrophies(nextTrophies);
      const isWin = Number(rank) === 1 ? 1 : 0;
      // Aylık puan = bu maçın kupa kazancı (1. 30 · diğerleri 12); ay anahtarı maç bitiş anına göre
      stmtUpsertMonthly.run(monthKey(now), String(token), Math.max(0, Number(trophyDelta || 0)), isWin, now);

      stmtUpdateProfileAfterMatch.run(
        nextTrophies,
        nextLeague,
        Math.max(0, Number(goldDelta || 0)),
        isWin,
        String(token)
      );

      // 4 yuvalı sandık rafında boş yuva varsa sandık ver
      let grantedChest = null;
      if (chestRarity) {
        const activeChests = stmtGetChests.all(String(token));
        const usedSlots = new Set(activeChests.map((c) => c.slot));
        let freeSlot = -1;
        for (let s = 0; s < 4; s++) {
          if (!usedSlots.has(s)) {
            freeSlot = s;
            break;
          }
        }
        if (freeSlot >= 0) {
          const cid = crypto.randomUUID();
          stmtInsertChest.run(cid, String(token), freeSlot, chestRarity, null);
          grantedChest = { id: cid, slot: freeSlot, rarity: chestRarity };
        }
      }

      const updated = stmtGetProfile.get(String(token));
      return {
        claimed: true,
        alreadyClaimed: false,
        grantedChest,
        profile: {
          ...updated,
          cards: stmtGetCards.all(String(token)),
          chests: stmtGetChests.all(String(token)),
        },
      };
    });
  }

  function saveMatchHistory({ id, seed, league = 1, durationSec = 720, winnerToken = null, standings = [] }) {
    return withImmediateTx(() => {
      stmtSaveMatch.run(
        String(id),
        Number(seed) || 0,
        Number(league) || 1,
        Math.round(Number(durationSec) || 0),
        winnerToken ? String(winnerToken) : null,
        JSON.stringify(standings),
        Date.now()
      );
    });
  }

  function close() {
    db.close();
  }

  return {
    db,
    withImmediateTx,
    getOrCreateProfile,
    claimMatchReward,
    getMonthlyLeaderboard,
    monthKey,
    saveMatchHistory,
    close,
  };
}

module.exports = { createDb, KINGDOM_COLORS, leagueForTrophies };
