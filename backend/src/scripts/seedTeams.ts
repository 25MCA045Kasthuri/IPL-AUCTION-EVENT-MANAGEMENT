// Idempotent team migration/seed — safe to run any number of times.
//   npm run seed:teams
// Creates any missing franchises (all 10) and NEVER modifies existing ones,
// so current auction data (purses, sold players, captains) stays intact.
import { connectDB, disconnectDB } from '../config/db.js'
import { ensureTeams } from '../config/defaultTeams.js'

async function main() {
  await connectDB()
  const { created, existing } = await ensureTeams()
  console.log(`[SEED-TEAMS] done — ${created} created, ${existing} already present (10 total expected)`)
  await disconnectDB()
}

main().catch((err) => {
  console.error('[SEED-TEAMS] error', err)
  process.exit(1)
})
