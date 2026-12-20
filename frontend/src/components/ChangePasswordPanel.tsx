import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../hooks/useAuth'
import { api, ApiError } from '../services/api'

function PasswordField({
  label,
  value,
  onChange,
  placeholder,
  autoComplete,
  disabled,
}: {
  label: string
  value: string
  onChange: (v: string) => void
  placeholder: string
  autoComplete: string
  disabled?: boolean
}) {
  const [show, setShow] = useState(false)
  return (
    <div>
      <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-400">{label}</label>
      <div className="relative">
        <input
          type={show ? 'text' : 'password'}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          autoComplete={autoComplete}
          disabled={disabled}
          className="w-full rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 pr-16 text-white outline-none focus:border-yellow-400 disabled:opacity-60"
        />
        <button
          type="button"
          onClick={() => setShow((s) => !s)}
          aria-label={show ? `Hide ${label}` : `Show ${label}`}
          disabled={disabled}
          className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded px-2 py-1 text-xs font-bold text-slate-400 hover:text-yellow-300 disabled:opacity-40"
        >
          {show ? 'Hide' : 'Show'}
        </button>
      </div>
    </div>
  )
}

export default function ChangePasswordPanel() {
  const { logout } = useAuth()
  const navigate = useNavigate()

  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [confirm, setConfirm] = useState('')
  const [otp, setOtp] = useState('')
  const [maskedEmail, setMaskedEmail] = useState<string | null>(null)
  const [cooldown, setCooldown] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)
  const [busySend, setBusySend] = useState(false)
  const [busyVerify, setBusyVerify] = useState(false)

  const otpSent = maskedEmail !== null

  // Resend cooldown countdown (server-driven, 60s by default).
  useEffect(() => {
    if (cooldown <= 0) return
    const timer = setInterval(() => setCooldown((c) => (c <= 1 ? 0 : c - 1)), 1000)
    return () => clearInterval(timer)
  }, [cooldown])

  const validatePasswords = (): string | null => {
    if (!current || !next || !confirm) return 'All three fields are required.'
    if (next !== confirm) return 'New passwords do not match.'
    return null
  }

  // Step 2: verify current password on the backend and email the OTP.
  const sendOtp = async () => {
    setError(null)
    setSuccess(null)
    const invalid = validatePasswords()
    if (invalid) {
      setError(invalid)
      return
    }
    setBusySend(true)
    try {
      const res = await api.post<{ data: { maskedEmail: string; resendCooldownSeconds: number } }>(
        '/auth/change-password/request-otp',
        { currentPassword: current },
      )
      setMaskedEmail(res.data.maskedEmail)
      setOtp('')
      setCooldown(res.data.resendCooldownSeconds)
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not send OTP. Please try again.')
    } finally {
      setBusySend(false)
    }
  }

  const startOver = () => {
    setMaskedEmail(null)
    setOtp('')
    setCooldown(0)
    setError(null)
    setSuccess(null)
  }

  // Step 3: only a verified OTP updates the password.
  const verify = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    setSuccess(null)
    if (!/^\d{6}$/.test(otp)) {
      setError('Enter the 6-digit OTP from your email.')
      return
    }
    setBusyVerify(true)
    try {
      await api.post('/auth/change-password/verify-otp', {
        otp,
        newPassword: next,
        confirmPassword: confirm,
      })
      // Server revoked every existing session — force a fresh login.
      setSuccess('Password updated successfully. Logging you out...')
      setTimeout(() => {
        logout()
        navigate('/login', { replace: true })
      }, 1500)
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not update password. Please try again.')
      setBusyVerify(false)
    }
  }

  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-900 p-4">
      <h2 className="text-lg font-bold">Account Settings</h2>
      <p className="mb-4 text-xs text-slate-400">
        Change your admin login password. A one-time code is emailed to you, and all existing sessions are signed
        out after updating.
      </p>
      {error && (
        <div className="mb-4 rounded-lg border border-red-700 bg-red-950/40 px-3 py-2 text-sm text-red-300">{error}</div>
      )}
      {success && (
        <div className="mb-4 rounded-lg border border-emerald-700 bg-emerald-950/40 px-3 py-2 text-sm text-emerald-300">
          {success}
        </div>
      )}

      <form onSubmit={otpSent ? verify : (e) => { e.preventDefault(); void sendOtp() }} className="space-y-3">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <PasswordField
            label="Current Password"
            value={current}
            onChange={setCurrent}
            placeholder="••••••••"
            autoComplete="current-password"
            disabled={otpSent || busySend || busyVerify}
          />
          <PasswordField
            label="New Password"
            value={next}
            onChange={setNext}
            placeholder="••••••••"
            autoComplete="new-password"
            disabled={otpSent || busySend || busyVerify}
          />
          <PasswordField
            label="Confirm New Password"
            value={confirm}
            onChange={setConfirm}
            placeholder="••••••••"
            autoComplete="new-password"
            disabled={otpSent || busySend || busyVerify}
          />
        </div>

        {!otpSent ? (
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="submit"
              disabled={busySend}
              className="rounded-lg bg-yellow-400 px-4 py-2 text-sm font-bold text-slate-900 hover:bg-yellow-300 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {busySend ? 'Sending OTP...' : 'Send OTP to Email'}
            </button>
          </div>
        ) : (
          <>
            <div className="rounded-lg border border-slate-700 bg-slate-800/60 px-3 py-2 text-sm text-slate-300">
              We sent a 6-digit code to <span className="font-bold text-yellow-300">{maskedEmail}</span>. It expires
              in 5 minutes.
            </div>
            <div className="flex flex-wrap items-end gap-3">
              <div>
                <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-400">OTP</label>
                <input
                  value={otp}
                  onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  placeholder="123456"
                  maxLength={6}
                  disabled={busyVerify}
                  className="w-40 rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-center text-base tracking-[0.4em] text-white outline-none focus:border-yellow-400 disabled:opacity-60"
                />
              </div>
              <button
                type="submit"
                disabled={busyVerify || otp.length !== 6}
                className="rounded-lg bg-yellow-400 px-4 py-2 text-sm font-bold text-slate-900 hover:bg-yellow-300 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {busyVerify ? 'Verifying...' : 'Verify OTP & Update Password'}
              </button>
              <button
                type="button"
                onClick={() => void sendOtp()}
                disabled={busySend || busyVerify || cooldown > 0}
                className="rounded-lg border border-slate-700 px-4 py-2 text-sm font-semibold text-slate-200 hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {busySend ? 'Sending...' : cooldown > 0 ? `Resend OTP (${cooldown}s)` : 'Resend OTP'}
              </button>
              <button
                type="button"
                onClick={startOver}
                disabled={busySend || busyVerify}
                className="pb-2 text-xs font-semibold text-slate-400 underline-offset-2 hover:text-yellow-300 hover:underline disabled:opacity-40"
              >
                Start Over
              </button>
            </div>
          </>
        )}
      </form>
    </div>
  )
}
