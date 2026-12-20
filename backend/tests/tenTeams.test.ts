import { beforeAll, afterAll, beforeEach, afterEach, describe, it, expect } from 'vitest'
import request from 'supertest'
import { connect, disconnect, cleanDB, seedTeams, buildApp, createUser, createPlayer, getTeamByShort, TEAMS } from './helpers.js'
import { Team } from '../src/models/Team.js'
import { UserRole } from '../src/models/enums.js'
import { ensureTeams, DEFAULT_TEAMS } from '../src/config/defaultTeams.js'
import { sellPlayer } from '../src/services/auctionService.js'
import { getLatestResults } from '../src/services/resultService.js'
import { buildPublicSnapshot } from '../src/services/publicDataService.js'

let app: ReturnType<typeof buildApp>

beforeAll(async () => {
  await connect()
  app = buildApp()
})

afterAll(async () => {
  await disconnect()
})

beforeEach(async () => {
  await cleanDB()
  await seedTeams()
})

afterEach(async () => {
  await cleanDB()
})

async function adminToken() {
  await createUser(UserRole.ADMIN, 'admin@test.com', 'Passw0rd!')
  const login = await request(app).post('/api/auth/login').send({ email: 'admin@test.com', password: 'Passw0rd!' })
  return login.body.data.token as string
}

async function conductorToken() {
  await createUser(UserRole.CONDUCTOR, 'cond@test.com', 'Passw0rd!')
  const login = await request(app).post('/api/auth/login').send({ email: 'cond@test.com', password: 'Passw0rd!' })
  return login.body.data.token as string
}

const NEW_SHORTS = ['DC', 'LSG', 'PBKS', 'RR', 'SRH']

describe('Ten franchises — team seeding & uniqueness', () => {
  it('seeds exactly 10 unique teams with GT appearing exactly once', async () => {
    const teams = await Team.find().lean()
    expect(teams).toHaveLength(10)

    const shorts = teams.map((t) => t.shortName)
    expect(new Set(shorts).size).toBe(10)
    expect(shorts.filter((s) => s === 'GT')).toHaveLength(1)
    expect(shorts).toContain('SRH')
    for (const s of NEW_SHORTS) expect(shorts).toContain(s)
  })

  it('new teams have ₹90 Cr purse and empty (unset) captain/vice-captain', async () => {
    for (const s of NEW_SHORTS) {
      const t = await getTeamByShort(s)
      expect(t).toBeTruthy()
      expect(t!.initialPurse).toBe(90)
      expect(t!.remainingPurse).toBe(90)
      expect(t!.playerCount).toBe(0)
      expect(t!.captain ?? null).toBeNull()
      expect(t!.viceCaptain ?? null).toBeNull()
    }
  })

  it('ensureTeams is idempotent — running it 3 times still yields 10 teams', async () => {
    await ensureTeams()
    await ensureTeams()
    const { created, existing } = await ensureTeams()
    expect(created).toBe(0)
    expect(existing).toBe(10)
    expect(await Team.countDocuments()).toBe(10)
    expect(await Team.countDocuments({ shortName: 'GT' })).toBe(1)
  })

  it('re-seeding never clobbers an existing team purse (existing data preserved)', async () => {
    const gt = await getTeamByShort('GT')
    gt!.remainingPurse = 42.5
    gt!.playerCount = 3
    gt!.captain = 'Existing Captain'
    await gt!.save()

    await ensureTeams()

    const after = await getTeamByShort('GT')
    expect(after!.remainingPurse).toBe(42.5)
    expect(after!.playerCount).toBe(3)
    expect(after!.captain).toBe('Existing Captain')
    expect(await Team.countDocuments()).toBe(10)
  })

  it('helpers.seedTeams itself is idempotent (no duplicate-key on re-run)', async () => {
    await seedTeams()
    await seedTeams()
    expect(await Team.countDocuments()).toBe(10)
  })

  it('DEFAULT_TEAMS and the test fixture both describe the same 10 franchises', () => {
    expect(DEFAULT_TEAMS).toHaveLength(10)
    expect(TEAMS).toHaveLength(10)
    expect(DEFAULT_TEAMS.map((t) => t.shortName).sort()).toEqual(TEAMS.map((t) => t.shortName).sort())
  })
})

describe('All 10 teams participate in the auction', () => {
  it('admin can assign a player to each of the 10 teams with correct purse deduction', async () => {
    for (const t of TEAMS) {
      const player = await createPlayer({ name: `Buyer for ${t.shortName}`, ranking: 100 + t.order })
      await sellPlayer({ playerId: String(player._id), soldPrice: 2, teamShortName: t.shortName })
      const team = await getTeamByShort(t.shortName)
      expect(team!.remainingPurse).toBe(88)
      expect(team!.playerCount).toBe(1)
    }
    expect(await Team.countDocuments({ playerCount: 1 })).toBe(10)
  })

  it('prevents duplicate player purchases across new teams', async () => {
    const player = await createPlayer({ name: 'Hot Property', ranking: 7 })
    await sellPlayer({ playerId: String(player._id), soldPrice: 5, teamShortName: 'SRH' })
    await expect(
      sellPlayer({ playerId: String(player._id), soldPrice: 5, teamShortName: 'DC' }),
    ).rejects.toThrow(/already sold/i)
    expect((await getTeamByShort('SRH'))!.remainingPurse).toBe(85)
    expect((await getTeamByShort('DC'))!.remainingPurse).toBe(90)
  })

  it('prevents overspending for a new team', async () => {
    const p1 = await createPlayer({ name: 'SP1', ranking: 11 })
    const p2 = await createPlayer({ name: 'SP2', ranking: 12 })
    await sellPlayer({ playerId: String(p1._id), soldPrice: 88, teamShortName: 'PBKS' })
    await expect(
      sellPlayer({ playerId: String(p2._id), soldPrice: 3, teamShortName: 'PBKS' }),
    ).rejects.toThrow(/insufficient purse/i)
    expect((await getTeamByShort('PBKS'))!.remainingPurse).toBe(2)
  })

  it('undo restores the purse for a new team', async () => {
    const player = await createPlayer({ name: 'Undo Me', ranking: 13 })
    await sellPlayer({ playerId: String(player._id), soldPrice: 6, teamShortName: 'LSG' })
    expect((await getTeamByShort('LSG'))!.remainingPurse).toBe(84)
    const { undoSale } = await import('../src/services/auctionService.js')
    await undoSale({ playerId: String(player._id) })
    expect((await getTeamByShort('LSG'))!.remainingPurse).toBe(90)
  })
})

describe('Public live snapshot — all 10 teams with leadership', () => {
  it('buildPublicSnapshot includes 10 teams carrying captain & vice-captain', async () => {
    const rr = await getTeamByShort('RR')
    rr!.captain = 'Sample RR Captain'
    rr!.viceCaptain = 'Sample RR VC'
    await rr!.save()

    const snapshot = await buildPublicSnapshot()
    expect(snapshot.teams).toHaveLength(10)

    const rrPublic = snapshot.teams.find((t) => t.shortName === 'RR')!
    expect(rrPublic.captain).toBe('Sample RR Captain')
    expect(rrPublic.viceCaptain).toBe('Sample RR VC')

    const gtPublic = snapshot.teams.find((t) => t.shortName === 'GT')!
    expect(gtPublic.captain ?? null).toBeNull()
  })
})

describe('Results / leaderboard — all 10 teams included', () => {
  it('getLatestResults returns an entry for every one of the 10 teams', async () => {
    const leaderboard = await getLatestResults()
    expect(leaderboard).toHaveLength(10)
    const shorts = leaderboard.map((e) => e.shortName).sort()
    expect(shorts).toEqual([...TEAMS.map((t) => t.shortName)].sort())
    expect(shorts.filter((s) => s === 'GT')).toHaveLength(1)
    // Empty squads are ineligible but still present with position 0.
    expect(leaderboard.every((e) => e.eligible === false && e.position === 0)).toBe(true)
  })
})

describe('Admin API — list & captain/vice-captain management', () => {
  it('GET /api/teams returns all 10 teams to an admin', async () => {
    const token = await adminToken()
    const res = await request(app).get('/api/teams').set('Authorization', `Bearer ${token}`)
    expect(res.status).toBe(200)
    expect(res.body.data).toHaveLength(10)
  })

  it('PUT /api/teams/:id saves captain and vice-captain (admin)', async () => {
    const token = await adminToken()
    const srh = await getTeamByShort('SRH')

    const res = await request(app)
      .put(`/api/teams/${srh!._id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ captain: 'SRH Captain', viceCaptain: 'SRH Vice Captain' })

    expect(res.status).toBe(200)
    expect(res.body.data.captain).toBe('SRH Captain')
    expect(res.body.data.viceCaptain).toBe('SRH Vice Captain')

    const saved = await getTeamByShort('SRH')
    expect(saved!.captain).toBe('SRH Captain')
    expect(saved!.viceCaptain).toBe('SRH Vice Captain')
    // purse untouched by leadership update
    expect(saved!.remainingPurse).toBe(90)
  })

  it('empty strings clear captain/vice-captain back to null', async () => {
    const token = await adminToken()
    const dc = await getTeamByShort('DC')

    await request(app)
      .put(`/api/teams/${dc!._id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ captain: 'Temp', viceCaptain: 'Temp VC' })

    const res = await request(app)
      .put(`/api/teams/${dc!._id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ captain: '', viceCaptain: '' })

    expect(res.status).toBe(200)
    expect(res.body.data.captain).toBeNull()
    expect(res.body.data.viceCaptain).toBeNull()
  })

  it('rejects a leadership update with no fields', async () => {
    const token = await adminToken()
    const gt = await getTeamByShort('GT')
    const res = await request(app).put(`/api/teams/${gt!._id}`).set('Authorization', `Bearer ${token}`).send({})
    expect(res.status).toBe(400)
  })

  it('404s for an unknown team id', async () => {
    const token = await adminToken()
    const res = await request(app)
      .put('/api/teams/6a0000000000000000000000')
      .set('Authorization', `Bearer ${token}`)
      .send({ captain: 'X' })
    expect(res.status).toBe(404)
  })

  it('blocks conductors from editing leadership (403) and guests (401)', async () => {
    const srh = await getTeamByShort('SRH')

    const cond = await conductorToken()
    const condRes = await request(app)
      .put(`/api/teams/${srh!._id}`)
      .set('Authorization', `Bearer ${cond}`)
      .send({ captain: 'Nope' })
    expect(condRes.status).toBe(403)

    const guestRes = await request(app).put(`/api/teams/${srh!._id}`).send({ captain: 'Nope' })
    expect(guestRes.status).toBe(401)
  })
})
