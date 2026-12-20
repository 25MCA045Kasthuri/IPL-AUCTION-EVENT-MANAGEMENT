import { Team } from '../models/Team.js'

// The ten IPL franchises used by this event.
// GT already existed — it must never be duplicated (the unique index on
// shortName also protects against that).
export const DEFAULT_TEAMS = [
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

// Idempotent: creates only teams that don't exist yet (matched by shortName).
// Never touches existing teams — purses, playerCount, captain/vice-captain and
// any auction progress on already-seeded teams (e.g. GT) are left untouched.
export async function ensureTeams(): Promise<{ created: number; existing: number }> {
  let created = 0
  let existing = 0
  for (const t of DEFAULT_TEAMS) {
    const found = await Team.findOne({ shortName: t.shortName })
    if (found) {
      existing += 1
      continue
    }
    await Team.create({ ...t, initialPurse: 90, remainingPurse: 90, playerCount: 0, captain: null, viceCaptain: null })
    created += 1
  }
  return { created, existing }
}
