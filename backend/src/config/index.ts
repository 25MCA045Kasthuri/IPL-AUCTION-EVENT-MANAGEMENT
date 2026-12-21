import dotenv from 'dotenv'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

// Resolve the project root .env regardless of the working directory
// (works whether run from the repo root or from backend/).
const __dirname = path.dirname(fileURLToPath(import.meta.url))
const rootEnvPath = path.resolve(__dirname, '../../../.env')
dotenv.config({ path: rootEnvPath })
dotenv.config()

const num = (value: string | undefined, fallback: number) => {
  const parsed = Number(value)
  return Number.isFinite(parsed) && value !== '' && value !== undefined ? parsed : fallback
}

export const config = {
  port: num(process.env.PORT, 5000),
  mongodbUri: process.env.MONGODB_URI || '',
  jwtSecret: process.env.JWT_SECRET || 'dev-only-insecure-secret-change-me',
  clientUrl: process.env.CLIENT_URL || 'http://localhost:5173',
  admin: {
    name: process.env.ADMIN_NAME || 'Event Admin',
    email: process.env.ADMIN_EMAIL || 'admin@example.com',
    password: process.env.ADMIN_PASSWORD || 'Admin@123',
  },
  conductor: {
    name: process.env.CONDUCTOR_NAME || 'Event Conductor',
    email: process.env.CONDUCTOR_EMAIL || 'conductor@example.com',
    password: process.env.CONDUCTOR_PASSWORD || 'Conductor@123',
  },
  weights: {
    ranking: num(process.env.RANKING_WEIGHT, 70),
    purse: num(process.env.PURSE_WEIGHT, 30),
  },
  // Provider REST API delivery for admin OTPs (preferred). Render's free plan
  // blocks outbound SMTP ports 465/587, so the API route is used when set.
  mail: {
    apiKey: process.env.EMAIL_API_KEY || '',
    apiUrl: process.env.EMAIL_API_URL || 'https://api.brevo.com/v3/smtp/email',
    from: process.env.EMAIL_FROM || process.env.SMTP_FROM || process.env.SMTP_USER || '',
  },
  // SMTP delivery for admin password-change OTPs (set in Render dashboard).
  smtp: {
    host: process.env.SMTP_HOST || '',
    port: num(process.env.SMTP_PORT, 587),
    secure: process.env.SMTP_SECURE === 'true',
    user: process.env.SMTP_USER || '',
    pass: process.env.SMTP_PASS || '',
    from: process.env.SMTP_FROM || process.env.SMTP_USER || '',
  },
  maxSquadPlayers: 25,
  defaultPurse: 90,
}

export const isProduction = process.env.NODE_ENV === 'production'
