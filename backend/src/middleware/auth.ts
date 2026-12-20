import type { Request, Response, NextFunction } from 'express'
import jwt from 'jsonwebtoken'
import { config } from '../config/index.js'
import type { TokenPayload } from '../utils/token.js'
import { APP_ROLE } from '../models/enums.js'
import { User } from '../models/User.js'

declare module 'express-serve-static-core' {
  interface Request {
    user?: TokenPayload
  }
}

function authError(message: string) {
  return Object.assign(new Error(message), { statusCode: 401 })
}

export async function authenticate(req: Request, _res: Response, next: NextFunction) {
  const header = req.headers.authorization || ''
  const token = header.startsWith('Bearer ') ? header.slice(7) : null
  if (!token) {
    return next(authError('Authentication required'))
  }
  let payload: TokenPayload
  try {
    payload = jwt.verify(token, config.jwtSecret) as TokenPayload
  } catch {
    return next(authError('Invalid or expired token'))
  }
  try {
    // Reject tokens issued before the account's password was last changed.
    const user = await User.findById(payload.sub).select('tokenVersion')
    if (!user) {
      return next(authError('Invalid or expired token'))
    }
    if ((user.tokenVersion ?? 0) !== (payload.tv ?? 0)) {
      return next(authError('Session expired. Please log in again.'))
    }
  } catch (err) {
    return next(err)
  }
  req.user = payload
  return next()
}

export function requireRole(...roles: APP_ROLE[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) {
      return next(Object.assign(new Error('Authentication required'), { statusCode: 401 }))
    }
    if (!roles.includes(req.user.role)) {
      return next(Object.assign(new Error('Access denied'), { statusCode: 403 }))
    }
    return next()
  }
}
