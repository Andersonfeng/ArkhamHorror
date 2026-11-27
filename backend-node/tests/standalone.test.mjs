import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { createStandalone } from '../src/standalone.ts'
import { newAzathothGame } from '../src/azathoth.ts'

async function serve(database, run, createGame) {
  const server = createStandalone(database, null, createGame)
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const origin = 'http://127.0.0.1:' + server.address().port
  const request = (path, { method = 'GET', token, data } = {}) => {
    const headers = {}
    if (token) headers.authorization = 'Token ' + token
    if (data !== undefined) headers['content-type'] = 'application/json'
    return fetch(origin + path, { method, headers, body: JSON.stringify(data) })
  }
  try {
    await run(request, origin)
  } finally {
    await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()))
  }
}

test('a seeded table resumes after restart and reaches Blind Chaos through the lobby API', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'arkham-finale-'))
  t.after(() => rm(directory, { recursive: true, force: true }))
  const database = join(directory, 'accounts.sqlite')
  const optional = new Set(['EndTurn', 'SkipEncounterEffect', 'FinishEncounterTest', 'FinishBuying', 'FinishMove'])
  let token, path, checkpoint
  async function play(request, table, until) {
    for (let step = 0; step < 200 && table.view.game.status === 'InProgress' && !until(table.view.game); step++) {
      const question = table.view.game.questions[1]
      assert.ok(question, 'Missing question in round ' + table.view.game.round)
      const preferred = question.choices.findIndex(option => optional.has(option.messages[0]?.tag))
      const response = await request(path + '/answer', {
        method: 'POST', token, data: { player: 1, choice: Math.max(0, preferred), version: table.version },
      })
      assert.equal(response.status, 200)
      table = await response.json()
    }
    return table
  }
  await serve(database, async request => {
    const registration = await request('/api/v1/register', {
      method: 'POST',
      data: { username: 'Ada', email: 'ada@example.test', password: 'example password' },
    })
    assert.equal(registration.status, 200)
    token = (await registration.json()).token
    const created = await request('/api/v1/3ed/tables', {
      method: 'POST', token,
      data: { seats: 1, expansions: ['CoreSet'], mode: 'StandardMode', scenario: 'approach-of-azathoth' },
    })
    assert.equal(created.status, 200)
    path = '/api/v1/3ed/tables/' + (await created.json()).id
    const start = await request(path + '/start', { method: 'POST', data: {}, token })
    assert.equal(start.status, 200)
    checkpoint = await play(request, await start.json(), game => game.round === 5)
    assert.equal(checkpoint.view.game.round, 5)
  }, player => newAzathothGame(player, '0'))
  await serve(database, async request => {
    const saved = await request(path, { token })
    assert.equal(saved.status, 200)
    const table = await saved.json()
    assert.equal(table.version, checkpoint.version)
    assert.deepEqual(table.view.game.questions, checkpoint.view.game.questions)
    const finished = await play(request, table, () => false)
    assert.equal(finished.view.game.sheetDoom, 13)
    assert.equal(finished.view.game.round, 11)
    assert.deepEqual(finished.view.game.status, { tag: 'Lost', contents: 'Blind Chaos' })
    assert.deepEqual(finished.view.game.questions, {})
    assert.deepEqual(finished.view.game.queue, [])
    const answer = await request(path + '/answer', {
      method: 'POST', token, data: { player: 1, choice: 0, version: finished.version },
    })
    assert.equal(answer.status, 400)
  })
})

test('persists local accounts and settings across restarts and revokes sessions on deletion', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'arkham-node-'))
  t.after(() => rm(directory, { recursive: true, force: true }))
  const database = join(directory, 'accounts.sqlite')
  const registration = { username: 'Ada', email: 'ada@example.test', password: 'example password' }
  let token
  await serve(database, async request => {
    const results = await Promise.all([
      request('/api/v1/register', { method: 'POST', data: registration }),
      request('/api/v1/register', { method: 'POST', data: registration }),
    ])
    assert.deepEqual(results.map(result => result.status).sort(), [200, 409])
    token = (await results.find(result => result.ok).json()).token

    const settings = await request('/api/v1/settings', { method: 'PUT', token, data: { beta: true } })
    assert.equal(settings.status, 200)
    assert.equal((await settings.json()).beta, true)
  })

  await serve(database, async request => {
    const whoami = await request('/api/v1/whoami', { token })
    assert.equal(whoami.status, 200)
    assert.deepEqual(await whoami.json(), {
      username: 'Ada', email: 'ada@example.test', beta: true, phaseTransitionNotifications: false,
      admin: false, allowSpectatorsByDefault: false, features: [],
    })
    const { email, password } = registration
    const invalid = await request('/api/v1/authenticate', {
      method: 'POST', data: { email, password: 'wrong' },
    })
    assert.equal(invalid.status, 401)
    const login = await request('/api/v1/authenticate', { method: 'POST', data: { email, password } })
    assert.equal(login.status, 200)
    const secondToken = (await login.json()).token
    assert.notEqual(secondToken, token)

    assert.equal((await request('/api/v1/account', { method: 'DELETE', token })).status, 204)
    for (const revoked of [token, secondToken]) {
      assert.equal((await request('/api/v1/whoami', { token: revoked })).status, 401)
    }
  })
})

test('serves public metadata without an upstream and reports unavailable game routes', async () => {
  await serve(':memory:', async request => {
    const health = await request('/health')
    assert.deepEqual(await health.json(), { status: 'ok' })
    const settings = await request('/api/v1/site-settings')
    assert.deepEqual(await settings.json(), { assetHost: null, maintenance: false, inviteOnly: false, localAccounts: true })
    const response = await request('/api/v1/3ed/catalog')
    const catalog = await response.json()
    assert.equal(catalog.scenarios.length, 13)
    assert.equal(catalog.scenarios[0].code, 'approach-of-azathoth')
    assert.equal(catalog.scenarios[0].anomalySet, 'Temporal Fissure')
    assert.deepEqual(catalog.scenarios.filter(scenario => scenario.playable).map(scenario => scenario.code), ['approach-of-azathoth'])
    assert.equal(Object.keys(catalog.investigatorDefs).length, 28)
    assert.equal(catalog.investigatorNames['agnes-baker'], 'Agnes Baker')
    assert.equal(catalog.investigatorDefs['agnes-baker'].skills.Lore, 4)
    assert.equal((await request('/api/v1/3ed/tables')).status, 401)
    assert.equal((await request('/api/v1/arkham/games')).status, 501)
  })
})

test('opens a third-edition table, plays through monster activations, and resumes after restart', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'arkham-preview-'))
  t.after(() => rm(directory, { recursive: true, force: true }))
  const database = join(directory, 'accounts.sqlite')
  let token, path, finishedVersion, beforeFinishPhase, savedMythosToken
  await serve(database, async (request, origin) => {
    const registration = await request('/api/v1/register', {
      method: 'POST',
      data: { username: 'Ada', email: 'ada@example.test', password: 'example password' },
    })
    token = (await registration.json()).token
    const created = await request('/api/v1/3ed/tables', {
      method: 'POST', token,
      data: { seats: 1, expansions: ['CoreSet'], mode: 'StandardMode', scenario: 'approach-of-azathoth' },
    })
    assert.equal(created.status, 200)
    path = '/api/v1/3ed/tables/' + (await created.json()).id
    const socket = new WebSocket(origin.replace('http://', 'ws://') + path + '?token=' + token)
    try {
      await once(socket, 'open')
      const broadcast = once(socket, 'message')
      const start = await request(path + '/start', { method: 'POST', data: {}, token })
      assert.equal(start.status, 200)
      let table = await start.json()
      assert.deepEqual(JSON.parse((await broadcast)[0].data), { tag: 'TableUpdate', contents: table })
      const stale = await request(path + '/answer', {
        method: 'POST', token, data: { player: 1, choice: 0, version: 0 },
      })
      assert.equal(stale.status, 409)
      async function choose(tag, contents) {
        const question = table.view.game.questions[1]
        const choice = question.choices.findIndex(option =>
          option.messages[0].tag === tag && (contents === undefined || option.label.contents === contents),
        )
        assert.notEqual(choice, -1, question.prompt)
        beforeFinishPhase = table.view.game.phase
        const response = await request(path + '/answer', {
          method: 'POST', token, data: { player: 1, choice, version: table.version },
        })
        assert.equal(response.status, 200)
        table = await response.json()
      }
      await choose('SelectInvestigator', 'daniela-reyes')
      await choose('GainStartingPossession')
      for (let i = 0; i < 3; i++) await choose('ClearActiveCard')
      assert.equal(table.view.game.phase, 'ActionPhase')
      assert.equal(table.view.game.investigators['daniela-reyes'].space, 'train-station')
      await choose('GatherResources')
      await choose('FocusSkill', 'Lore')
      assert.equal(table.view.game.investigators['daniela-reyes'].money, 4)
      await choose('Move')
      await choose('BeginVehicleMove', 'Ride Gabriel')
      await choose('MoveInvestigator', 'northside--downtown')
      await choose('FinishMove')
      assert.equal(table.view.game.investigators['daniela-reyes'].space, 'northside--downtown')
      assert.equal(table.view.game.phase, 'MonsterPhase')
      await choose('ActivateMonster')
      while (table.view.game.questions[1]?.prompt === 'Choose where the monster moves') {
        await choose('MoveMonsterTo')
      }
      await choose('ActivateMonster')
      while (table.view.game.questions[1]?.prompt === 'Choose where the monster moves') {
        await choose('MoveMonsterTo')
      }
      if (table.view.game.questions[1]?.prompt === 'Choose the next monster to attack') await choose('MonsterAttacks')
      assert.ok(['EncounterPhase', 'MythosPhase'].includes(table.view.game.phase))
      for (let step = 0; table.view.game.phase === 'EncounterPhase' && step < 16; step++) {
        await choose(table.view.game.questions[1].choices[0].messages[0].tag)
      }
      assert.equal(table.view.game.status, 'InProgress')
      assert.equal(table.view.game.phase, 'MythosPhase')
      savedMythosToken = table.view.game.activeToken
      assert.ok(savedMythosToken)
      finishedVersion = table.version
    } finally {
      socket.close()
    }
  })
  await serve(database, async request => {
    const table = await (await request(path, { token })).json()
    assert.equal(table.version, finishedVersion)
    assert.equal(table.view.game.status, 'InProgress')
    assert.equal(table.view.game.activeToken, savedMythosToken)
    const undo = await request(path + '/undo', { method: 'POST', token, data: {} })
    assert.equal(undo.status, 200)
    assert.equal((await undo.json()).view.game.phase, beforeFinishPhase)
    assert.equal((await request(path, { token, method: 'DELETE' })).status, 204)
    assert.equal((await request(path, { token })).status, 404)
  })
})
