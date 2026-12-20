import mongoose, { Schema, type InferSchemaType } from 'mongoose'

// One active OTP challenge per account. Resending replaces the previous
// challenge, so only the latest OTP can ever authorize a password change.
const otpChallengeSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    purpose: { type: String, required: true, enum: ['password-change'], default: 'password-change' },
    // bcrypt hash of the 6-digit OTP — the plain value is never stored.
    otpHash: { type: String, required: true },
    attempts: { type: Number, required: true, default: 0 },
    expiresAt: { type: Date, required: true },
    lastSentAt: { type: Date, required: true },
    // Rolling window used to limit repeated OTP requests.
    sendWindowStart: { type: Date, required: true },
    sendCount: { type: Number, required: true, default: 1 },
  },
  { timestamps: true },
)

// Mongo cleans up expired challenges automatically (code also checks expiresAt).
otpChallengeSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 })

export type OtpChallengeType = InferSchemaType<typeof otpChallengeSchema>

export const OtpChallenge = mongoose.model('OtpChallenge', otpChallengeSchema)
