import nodemailer from 'nodemailer'
import type { Transporter } from 'nodemailer'
import { config } from '../config/index.js'
import { AppError } from '../utils/errors.js'

let transporter: Transporter | null = null

function getTransporter(): Transporter {
  if (!config.smtp.host || !config.smtp.user || !config.smtp.pass) {
    throw new AppError(
      'Email service is not configured. Ask the administrator to set the SMTP environment variables.',
      503,
    )
  }
  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: config.smtp.host,
      port: config.smtp.secure ? 465 : config.smtp.port,
      secure: config.smtp.secure,
      auth: { user: config.smtp.user, pass: config.smtp.pass },
    })
  }
  return transporter
}

// Delivers the OTP by email. The OTP only ever exists in the message body —
// it is never written to logs, and failures never include message content.
export async function sendOtpEmail(to: string, otp: string): Promise<void> {
  const tx = getTransporter()
  try {
    await tx.sendMail({
      from: config.smtp.from || config.smtp.user,
      to,
      subject: 'IPL Auction - your password change verification code',
      text:
        `Your verification code is: ${otp}\n\n` +
        `It expires in 5 minutes and can only be used once.\n` +
        `If you did not request a password change, you can safely ignore this email.`,
    })
  } catch (err) {
    // Log only the failure reason — never the OTP or message body.
    console.error('[EMAIL] OTP delivery failed:', err instanceof Error ? err.message : 'unknown error')
    throw new AppError('Could not send OTP email. Please try again later.', 502)
  }
}
