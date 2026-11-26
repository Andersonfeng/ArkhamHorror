import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import { promisify } from 'node:util'

const deriveKey = promisify(scrypt)
const sessionSeconds = 30 * 24 * 60 * 60

interface Account {
  id: number
  username: string
  email: string
  salt: string
  password_hash: string
  beta: number
  phase_notifications: number
  allow_spectators: number
}

export interface Preferences {
  beta?: boolean
  phaseTransitionNotifications?: boolean
  allowSpectatorsByDefault?: boolean
}

function tokenHash(token: string) {
  return createHash('sha256').update(token).digest('hex')
}

export function currentUser(account: Account) {
  return {
    username: account.username,
    email: account.email,
    beta: account.beta === 1,
    phaseTransitionNotifications: account.phase_notifications === 1,
    allowSpectatorsByDefault: account.allow_spectators === 1,
    admin: false,
    features: [],
  }
}

export class Accounts {
  private readonly db: DatabaseSync

  constructor(database: DatabaseSync) {
    this.db = database
    this.db.exec(`
      PRAGMA foreign_keys = ON;
      PRAGMA busy_timeout = 5000;
      CREATE TABLE IF NOT EXISTS accounts (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        username TEXT NOT NULL,
        email TEXT NOT NULL COLLATE NOCASE UNIQUE,
        salt TEXT NOT NULL,
        password_hash TEXT NOT NULL,
        beta INTEGER NOT NULL DEFAULT 0,
        phase_notifications INTEGER NOT NULL DEFAULT 0,
        allow_spectators INTEGER NOT NULL DEFAULT 0
      ) STRICT;
      CREATE TABLE IF NOT EXISTS sessions (
        token_hash TEXT PRIMARY KEY,
        account_id INTEGER NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
        expires_at INTEGER NOT NULL
      ) STRICT;
    `)
  }

  close() {
    this.db.close()
  }

  async register(username: string, email: string, password: string) {
    const salt = randomBytes(16).toString('hex')
    const key = await deriveKey(password, salt, 64) as Buffer
    this.db.exec('BEGIN IMMEDIATE')
    try {
      const { changes, lastInsertRowid } = this.db.prepare(
        'INSERT INTO accounts (username, email, salt, password_hash) VALUES (?, ?, ?, ?) ON CONFLICT(email) DO NOTHING',
      ).run(username, email, salt, key.toString('hex'))
      const token = changes ? this.newSession(lastInsertRowid) : undefined
      this.db.exec('COMMIT')
      return token
    } catch (error) {
      this.db.exec('ROLLBACK')
      throw error
    }
  }

  async authenticate(email: string, password: string) {
    const account = this.db.prepare('SELECT * FROM accounts WHERE email = ?').get(email) as Account | undefined
    const expected = account ? Buffer.from(account.password_hash, 'hex') : Buffer.alloc(64)
    const key = await deriveKey(password, account?.salt ?? 'missing-account', 64) as Buffer
    if (!timingSafeEqual(key, expected) || !account) return undefined
    return this.newSession(account.id)
  }

  private newSession(accountId: number | bigint) {
    const token = randomBytes(32).toString('base64url')
    const now = Math.floor(Date.now() / 1000)
    const { changes } = this.db.prepare(
      'INSERT INTO sessions SELECT ?, id, ? FROM accounts WHERE id = ?',
    ).run(tokenHash(token), now + sessionSeconds, accountId)
    return changes ? token : undefined
  }

  lookup(token: string) {
    return this.db.prepare(
      'SELECT accounts.* FROM accounts JOIN sessions ON accounts.id = sessions.account_id WHERE token_hash = ? AND expires_at > ?',
    ).get(tokenHash(token), Math.floor(Date.now() / 1000)) as Account | undefined
  }

  update(id: number, preferences: Preferences) {
    const value = (flag?: boolean) => flag === undefined ? null : Number(flag)
    return this.db.prepare(`
      UPDATE accounts SET beta = coalesce(?, beta),
        phase_notifications = coalesce(?, phase_notifications),
        allow_spectators = coalesce(?, allow_spectators)
      WHERE id = ? RETURNING *
    `).get(
      value(preferences.beta), value(preferences.phaseTransitionNotifications),
      value(preferences.allowSpectatorsByDefault), id,
    ) as Account | undefined
  }

  delete(id: number) {
    this.db.prepare('DELETE FROM accounts WHERE id = ?').run(id)
  }
}
