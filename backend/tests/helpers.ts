import mongoose from 'mongoose'
import bcrypt from 'bcryptjs'
import { createApp } from '../src/app.js'
import { Team } from '../src/models/Team.js'
import { Player } from '../src/models/Player.js'
import { User } from '../src/models/User.js'
import { OtpChallenge } from '../src/models/OtpChallenge.js'
import { UserRole, PlayerStatus, type APP_ROLE } from '../src/models/enums.js'

const TEST_URI = process.env.TEST_MONGODB_URI || 'mongodb://127.0.0.1:27017/ipl_auction_test'

export const TEAMS = [
  { name: 'Chennai Super Kings', shortName: 'CSK', order: 1 },
  { name: 'Mumbai Indians', shortName: 'MI', order: 2 },
  { name: 'Royal Challengers Bengaluru', shortName: 'RCB', order: 3 },
  { name: 'Kolkata Knight Riders', shortName: 'KKR', order: 4 },
  { name: 'Gujarat Titans', shortName: 'GT', order: 5 },
  { name: 'Delhi Capitals', shortName: 'DC', order: 6 },
  { name: 'Lucknow Super Giants', shortName: 'LSG', order: 7 },
  { name: 'Punjab Kings', shortName: 'PBKS', order: 8 },
  { name: 'Rajasthan Royals', shortName: 'RR', order: 9 },
  { name: 'Sunrisers Hyderabad', shortName: 'SRH', order: 10 },
]

export async function connect() {
  if (mongoose.connection.readyState === 0) {
    await mongoose.connect(TEST_URI)
  }
}

export async function disconnect() {
  await mongoose.disconnect()
}

export async function cleanDB() {
  await Promise.all([
    Team.deleteMany({}),
    Player.deleteMany({}),
    User.deleteMany({}),
    OtpChallenge.deleteMany({}),
    mongoose.model('AuctionTransaction').deleteMany({}),
    mongoose.model('Settings').deleteMany({}),
    mongoose.model('Result').deleteMany({}),
  ])
}

// Idempotent: upserts by shortName so re-seeding never duplicates a team or
// clobbers an existing team's purse/leadership.
export async function seedTeams() {
  for (const t of TEAMS) {
    await Team.updateOne(
      { shortName: t.shortName },
      { $setOnInsert: { ...t, initialPurse: 90, remainingPurse: 90, playerCount: 0, captain: null, viceCaptain: null } },
      { upsert: true },
    )
  }
}

export async function createUser(role: APP_ROLE = UserRole.ADMIN, email = 'admin@test.com', password = 'Passw0rd!') {
  const passwordHash = await bcrypt.hash(password, 4)
  return User.create({ name: 'Test ' + role, email, role, passwordHash })
}

export function buildApp() {
  return createApp()
}

export async function createPlayer(overrides: Partial<Record<string, unknown>> = {}) {
  return Player.create({
    name: 'Test Player',
    role: 'Batsman',
    nationality: 'India',
    isOverseas: false,
    ranking: 50,
    basePrice: 0.2,
    status: PlayerStatus.AVAILABLE,
    ...overrides,
  })
}

export async function getTeamByShort(shortName: string) {
  return Team.findOne({ shortName })
}
