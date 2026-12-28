import { DatabaseSync } from 'node:sqlite'

export function openDb(path) {
  const db = new DatabaseSync(path)
  db.exec(`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=4000;
  CREATE TABLE IF NOT EXISTS items(
    id INTEGER PRIMARY KEY AUTOINCREMENT, type TEXT NOT NULL, name TEXT NOT NULL,
    colours TEXT NOT NULL DEFAULT '[]', pattern TEXT NOT NULL DEFAULT 'plain', material TEXT NOT NULL DEFAULT '',
    fit TEXT NOT NULL DEFAULT '', size TEXT NOT NULL DEFAULT '', brand TEXT NOT NULL DEFAULT '', shop TEXT NOT NULL DEFAULT '',
    price REAL, boughtOn TEXT, warmth INTEGER NOT NULL DEFAULT 2, formality INTEGER NOT NULL DEFAULT 2,
    occasions TEXT NOT NULL DEFAULT '[]', notes TEXT NOT NULL DEFAULT '', photo TEXT, cutout TEXT,
    status TEXT NOT NULL DEFAULT 'ready', wearsSinceWash INTEGER NOT NULL DEFAULT 0, washLimit INTEGER,
    washedAt INTEGER NOT NULL DEFAULT 0, tagged INTEGER NOT NULL DEFAULT 0, createdAt INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS wears(date TEXT PRIMARY KEY, itemIds TEXT NOT NULL, source TEXT NOT NULL,
    filming INTEGER NOT NULL DEFAULT 0, before TEXT NOT NULL, createdAt INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS days(date TEXT PRIMARY KEY, data TEXT NOT NULL, filming INTEGER NOT NULL DEFAULT 0);
  CREATE TABLE IF NOT EXISTS signals(id INTEGER PRIMARY KEY, kind TEXT NOT NULL, itemIds TEXT NOT NULL, reason TEXT NOT NULL DEFAULT '', at INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS facts(id INTEGER PRIMARY KEY, text TEXT NOT NULL, rule TEXT NOT NULL DEFAULT '{}', at INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS messages(id INTEGER PRIMARY KEY, role TEXT NOT NULL, text TEXT NOT NULL, looks TEXT NOT NULL DEFAULT '[]', at INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS kv(key TEXT PRIMARY KEY, value TEXT NOT NULL);`)
  if (!db.prepare('PRAGMA table_info(signals)').all().some(c => c.name === 'date')) db.exec('ALTER TABLE signals ADD COLUMN date TEXT')
  return db
}
/** Counts changes that alter what an outfit should be, so a build can tell it is out of date. */
export const bump = db => setKv(db, 'rev', getKv(db, 'rev', 0) + 1)
export const getKv = (db, k, d = null) => { const r = db.prepare('SELECT value FROM kv WHERE key=?').get(k); return r ? JSON.parse(r.value) : d }
export const setKv = (db, k, v) => { db.prepare('INSERT INTO kv VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(k, JSON.stringify(v)) }
export function tx(db, fn) {
  db.exec('BEGIN IMMEDIATE')
  try { const r = fn(); db.exec('COMMIT'); return r } catch (e) { db.exec('ROLLBACK'); throw e }
}
