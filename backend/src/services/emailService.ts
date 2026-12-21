import nodemailer from 'nodemailer'
import type { Transporter } from 'nodemailer'
import { config } from '../config/index.js'
import { AppError } from '../utils/errors.js'

// Shared OTP message — the OTP only ever exists in the body of the outgoing
// message; it is never written to logs and never included in an error.
const subject = 'IPL Auction - your password change verification code'
const bodyOf = (otp: string) =>
  `Your verification code is: ${otp}\n\n` +
  `It expires in 5 minutes and can only be used once.\n` +
  `If you did not request a password change, you can safely ignore this email.`

// Fails fast instead of hanging for minutes when the network/provider is down.
const FETCH_TIMEOUT_MS = 15_000
const SMTP_TIMEOUTS = {
  connectionTimeout: 10_000,
  greetingTimeout: 10_000,
  socketTimeout: 20_000,
} as const

let transporter: Transporter | null = null

function notConfigured(): AppError {
  return new AppError(
    'Email service is not configured. Set the EMAIL_API_KEY (or SMTP_*) environment variables.',
    503,
  )
}

// "IPL Auction <noreply@x.com>" -> { name, email }; plain address -> passthrough.
function parseFrom(from: string): { name: string; email: string } {
  const match = from.match(/^(.*?)\s*<([^>]+)>\s*$/)
  if (match) return { name: match[1].trim() || 'IPL Auction', email: match[2].trim() }
  return { name: 'IPL Auction', email: from.trim() }
}

// --- Transport 1: provider REST API ---------------------------------------
// Used on Render's free plan, where outbound SMTP ports 465/587 are blocked.
async function sendViaApi(to: string, otp: string): Promise<void> {
  const { apiKey, apiUrl, from } = config.mail
  if (!apiKey || !from) throw notConfigured()

  let res: Response
  try {
    res = await fetch(apiUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'api-key': apiKey },
      body: JSON.stringify({
        sender: parseFrom(from),
        to: [{ email: to }],
        subject,
        textContent: bodyOf(otp),
      }),
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    })
  } catch (err) {
    // Log only the failure reason — never the OTP or message body.
    console.error('[EMAIL] OTP API request failed:', err instanceof Error ? err.message : 'unknown error')
    throw new AppError('Could not send OTP email. Please try again later.', 502)
  }

  if (!res.ok) {
    // Provider validation messages never contain the OTP; they are safe to log.
    let detail = `HTTP ${res.status}`
    try {
      const payload = (await res.json()) as { message?: string }
      if (payload?.message) detail = `HTTP ${res.status}: ${payload.message}`
    } catch {
      /* non-JSON error body */
    }
    console.error('[EMAIL] OTP delivery failed:', detail)
    // Admin-only endpoint: surface the provider's status/reason so delivery
    // problems are diagnosable. Provider messages never contain the OTP.
    throw new AppError(`Could not send OTP email (${detail}). Please try again later.`, 502)
  }
}

// --- Transport 2: SMTP (nodemailer) ---------------------------------------
// Works on Render paid plans and locally; ports 465/587 are blocked on free.
function getTransporter(): Transporter {
  if (!config.smtp.host || !config.smtp.user || !config.smtp.pass) throw notConfigured()
  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: config.smtp.host,
      port: config.smtp.secure ? 465 : config.smtp.port,
      secure: config.smtp.secure,
      auth: { user: config.smtp.user, pass: config.smtp.pass },
      ...SMTP_TIMEOUTS,
    })
  }
  return transporter
}

async function sendViaSmtp(to: string, otp: string): Promise<void> {
  const tx = getTransporter()
  try {
    await tx.sendMail({
      from: config.smtp.from || config.smtp.user,
      to,
      subject,
      text: bodyOf(otp),
    })
  } catch (err) {
    // Log only the failure reason — never the OTP or message body.
    console.error('[EMAIL] OTP delivery failed:', err instanceof Error ? err.message : 'unknown error')
    throw new AppError('Could not send OTP email. Please try again later.', 502)
  }
}

// Delivers the OTP by email. The REST API transport is preferred when
// configured, otherwise SMTP is used.
export async function sendOtpEmail(to: string, otp: string): Promise<void> {
  if (config.mail.apiKey) return sendViaApi(to, otp)
  return sendViaSmtp(to, otp)
}
