import type { Request, Response, NextFunction } from 'express'

interface RateLimitOptions {
  windowMs: number
  max: number
  keyFn?: (req: Request) => string
  message?: string
}

// Minimal fixed-window in-memory limiter for sensitive endpoints.
// Used on the OTP routes as a backstop behind the per-challenge cooldown,
// send-window, and attempt limits.
export function rateLimit(options: RateLimitOptions) {
  const hits = new Map<string, { count: number; resetAt: number }>()
  const timer = setInterval(() => {
    const now = Date.now()
    for (const [key, entry] of hits) {
      if (entry.resetAt <= now) hits.delete(key)
    }
  }, options.windowMs)
  timer.unref?.()

  return (req: Request, res: Response, next: NextFunction) => {
    const key = options.keyFn ? options.keyFn(req) : req.ip || 'unknown'
    const now = Date.now()
    let entry = hits.get(key)
    if (!entry || entry.resetAt <= now) {
      entry = { count: 0, resetAt: now + options.windowMs }
      hits.set(key, entry)
    }
    entry.count += 1
    if (entry.count > options.max) {
      res.setHeader('Retry-After', String(Math.ceil((entry.resetAt - now) / 1000)))
      return res.status(429).json({
        success: false,
        message: options.message || 'Too many requests. Please try again later.',
      })
    }
    return next()
  }
}
