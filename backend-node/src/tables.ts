import { randomUUID } from 'node:crypto'
import type { DatabaseSync } from 'node:sqlite'
import {
  answerAzathoth, azathothCode, azathothView, newAzathothGame, resumeActionPreview, type AzathothGame,
} from './azathoth.ts'

interface Host {
  id: number
  username: string
}

interface Table {
  id: string
  name: string
  hostId: number
  hostName: string
  createdAt: string
  version: number
  game: AzathothGame | null
  history: AzathothGame[]
}

export class TableError extends Error {
  readonly status: number

  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

export const tablePath = /^\/api\/v1\/3ed\/tables\/([0-9a-f-]{36})(?:\/([a-z-]+))?$/

function summary(table: Table) {
  return {
    id: table.id,
    name: table.name,
    hostName: table.hostName,
    createdAt: table.createdAt,
    seats: [{ player: 1, username: table.hostName }],
    options: { expansions: ['CoreSet'], mode: 'StandardMode', scenario: azathothCode },
    started: table.game !== null,
  }
}

export class Tables {
  private readonly db: DatabaseSync
  private readonly createGame: (player: number) => AzathothGame

  constructor(db: DatabaseSync, createGame = newAzathothGame) {
    this.db = db
    this.createGame = createGame
    db.exec('CREATE TABLE IF NOT EXISTS third_edition_preview_tables (' +
      'id TEXT PRIMARY KEY, host_id INTEGER NOT NULL REFERENCES accounts(id) ON DELETE CASCADE, ' +
      'version INTEGER NOT NULL, payload TEXT NOT NULL) STRICT')
  }

  list(hostId: number) {
    const rows = this.db.prepare('SELECT payload FROM third_edition_preview_tables WHERE host_id = ? ORDER BY rowid DESC').all(hostId)
    return { mine: rows.map(row => summary(JSON.parse(String(row.payload)) as Table)), open: [] }
  }

  create(host: Host, body: Record<string, unknown>) {
    if (body.scenario !== azathothCode || body.seats !== 1 || body.mode !== 'StandardMode' ||
      !Array.isArray(body.expansions) || body.expansions.some(box => box !== 'CoreSet')) {
      throw new TableError(400, 'The TypeScript preview supports one seat, the Core Set, and Standard mode for Approach of Azathoth')
    }
    if (body.name != null && (typeof body.name !== 'string' || body.name.length > 80)) {
      throw new TableError(400, 'Invalid table name')
    }
    const table: Table = {
      id: randomUUID(), name: body.name?.trim() || host.username + "'s table", hostId: host.id,
      hostName: host.username, createdAt: new Date().toISOString(), version: 0, game: null, history: [],
    }
    this.db.prepare('INSERT INTO third_edition_preview_tables VALUES (?, ?, ?, ?)').run(
      table.id, table.hostId, table.version, JSON.stringify(table),
    )
    return this.view(table)
  }

  get(hostId: number, id: string) {
    const row = this.db.prepare('SELECT payload FROM third_edition_preview_tables WHERE id = ? AND host_id = ?').get(id, hostId)
    if (!row) throw new TableError(404, 'No such table')
    const table = JSON.parse(String(row.payload)) as Table
    if (table.game) resumeActionPreview(table.game)
    return table
  }

  delete(hostId: number, id: string) {
    const result = this.db.prepare('DELETE FROM third_edition_preview_tables WHERE id = ? AND host_id = ?').run(id, hostId)
    if (!result.changes) throw new TableError(404, 'No such table')
  }

  view(table: Table, cause: string | null = null) {
    return {
      ...summary(table), version: table.version, cause, canUndo: table.history.length > 0,
      view: table.game && azathothView(table.game),
    }
  }

  mutate(table: Table, action: 'start' | 'answer' | 'undo', body: Record<string, unknown>) {
    const previousVersion = table.version
    switch (action) {
      case 'start':
        if (table.game) throw new TableError(409, 'The game has already started')
        table.game = this.createGame(1)
        break
      case 'answer': {
        if (body.version !== table.version) throw new TableError(409, 'The question has changed')
        if (body.player !== 1 || typeof body.choice !== 'number' || !Number.isSafeInteger(body.choice) ||
          body.choice < 0 || !table.game) throw new TableError(400, 'Invalid answer')
        const before = structuredClone(table.game)
        if (!answerAzathoth(table.game, body.player, body.choice)) throw new TableError(400, 'Invalid choice')
        table.history.push(before)
        break
      }
      case 'undo': {
        const previous = table.history.pop()
        if (!previous) throw new TableError(409, 'Nothing to undo')
        if (table.game?.seed !== undefined) previous.seed = table.game.seed
        table.game = previous
        break
      }
    }
    table.version++
    const result = this.db.prepare(
      'UPDATE third_edition_preview_tables SET version = ?, payload = ? WHERE id = ? AND version = ?',
    ).run(table.version, JSON.stringify(table), table.id, previousVersion)
    if (!result.changes) throw new TableError(409, 'The table changed')
    return this.view(table, action)
  }
}
