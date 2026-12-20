import { beforeAll, afterAll, beforeEach, afterEach, describe, it, expect } from 'vitest'
import request from 'supertest'
import { connect, disconnect, cleanDB, buildApp, createUser } from './helpers.js'
import { UserRole } from '../src/models/enums.js'

let app: ReturnType<typeof buildApp>

beforeAll(async () => {
  await connect()
  app = buildApp()
})

afterAll(async () => {
  await disconnect()
})

beforeEach(async () => {
  await cleanDB()
})

afterEach(async () => {
  await cleanDB()
})

async function loginAs(email: string, password: string) {
  const res = await request(app).post('/api/auth/login').send({ email, password })
  return res
}

describe('Admin change password', () => {
  it('changes the admin password after verifying the current one', async () => {
    await createUser(UserRole.ADMIN, 'admin@test.com', 'OldPass1!')
    const login = await loginAs('admin@test.com', 'OldPass1!')
    const token = login.body.data.token as string

    const res = await request(app)
      .post('/api/auth/change-password')
      .set('Authorization', `Bearer ${token}`)
      .send({ currentPassword: 'OldPass1!', newPassword: 'jmc', confirmPassword: 'jmc' })

    expect(res.status).toBe(200)
    expect(res.body.success).toBe(true)
    // No password material in the response.
    expect(JSON.stringify(res.body)).not.toMatch(/passwordHash|\$2[aby]\$/)

    // Old password no longer works.
    const oldLogin = await loginAs('admin@test.com', 'OldPass1!')
    expect(oldLogin.status).toBe(401)

    // New password works.
    const newLogin = await loginAs('admin@test.com', 'jmc')
    expect(newLogin.status).toBe(200)
    expect(newLogin.body.data.user.role).toBe('ADMIN')
  })

  it('revokes previously issued tokens after a password change', async () => {
    await createUser(UserRole.ADMIN, 'admin@test.com', 'OldPass1!')
    const login = await loginAs('admin@test.com', 'OldPass1!')
    const oldToken = login.body.data.token as string

    // Sanity: old token works before the change.
    const before = await request(app).get('/api/players').set('Authorization', `Bearer ${oldToken}`)
    expect(before.status).toBe(200)

    const res = await request(app)
      .post('/api/auth/change-password')
      .set('Authorization', `Bearer ${oldToken}`)
      .send({ currentPassword: 'OldPass1!', newPassword: 'jmc', confirmPassword: 'jmc' })
    expect(res.status).toBe(200)

    // The same token is now rejected.
    const after = await request(app).get('/api/players').set('Authorization', `Bearer ${oldToken}`)
    expect(after.status).toBe(401)

    // A fresh login issues a working token again.
    const newLogin = await loginAs('admin@test.com', 'jmc')
    const fresh = await request(app).get('/api/players').set('Authorization', `Bearer ${newLogin.body.data.token}`)
    expect(fresh.status).toBe(200)
  })

  it('rejects a wrong current password and keeps the old one valid', async () => {
    await createUser(UserRole.ADMIN, 'admin@test.com', 'OldPass1!')
    const login = await loginAs('admin@test.com', 'OldPass1!')
    const token = login.body.data.token as string

    const res = await request(app)
      .post('/api/auth/change-password')
      .set('Authorization', `Bearer ${token}`)
      .send({ currentPassword: 'WrongPass', newPassword: 'jmc', confirmPassword: 'jmc' })
    expect(res.status).toBe(401)

    // Password unchanged: old password still logs in.
    const again = await loginAs('admin@test.com', 'OldPass1!')
    expect(again.status).toBe(200)
  })

  it('rejects mismatched confirmation passwords', async () => {
    await createUser(UserRole.ADMIN, 'admin@test.com', 'OldPass1!')
    const login = await loginAs('admin@test.com', 'OldPass1!')
    const token = login.body.data.token as string

    const res = await request(app)
      .post('/api/auth/change-password')
      .set('Authorization', `Bearer ${token}`)
      .send({ currentPassword: 'OldPass1!', newPassword: 'jmc', confirmPassword: 'different' })
    expect(res.status).toBe(400)
  })

  it('rejects empty passwords', async () => {
    await createUser(UserRole.ADMIN, 'admin@test.com', 'OldPass1!')
    const login = await loginAs('admin@test.com', 'OldPass1!')
    const token = login.body.data.token as string

    const res = await request(app)
      .post('/api/auth/change-password')
      .set('Authorization', `Bearer ${token}`)
      .send({ currentPassword: '', newPassword: '', confirmPassword: '' })
    expect(res.status).toBe(400)
  })

  it('does not allow a conductor to use the endpoint', async () => {
    await createUser(UserRole.CONDUCTOR, 'cond@test.com', 'CondPass1!')
    const login = await loginAs('cond@test.com', 'CondPass1!')
    const token = login.body.data.token as string

    const res = await request(app)
      .post('/api/auth/change-password')
      .set('Authorization', `Bearer ${token}`)
      .send({ currentPassword: 'CondPass1!', newPassword: 'jmc', confirmPassword: 'jmc' })
    expect(res.status).toBe(403)

    // Conductor password untouched — still logs in with the old one.
    const again = await loginAs('cond@test.com', 'CondPass1!')
    expect(again.status).toBe(200)
  })

  it('requires authentication', async () => {
    const res = await request(app)
      .post('/api/auth/change-password')
      .send({ currentPassword: 'a', newPassword: 'b', confirmPassword: 'b' })
    expect(res.status).toBe(401)
  })
})
