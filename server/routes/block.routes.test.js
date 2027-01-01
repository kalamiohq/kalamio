import { describe, it, expect, vi, beforeAll } from 'vitest'
import express from 'express'
import request from 'supertest'
import jwt from 'jsonwebtoken'

// The block routes check the user id before the controller sees it. Database mocked.
const db = vi.hoisted(() => ({
  BlockedUser: { exists: vi.fn(), findOneAndDelete: vi.fn() },
}))
vi.mock('../Schema/BlockedUser.js', () => ({ default: db.BlockedUser }))
vi.mock('../Schema/Follow.js', () => ({ default: {} }))
vi.mock('../Schema/User.js', () => ({ default: {} }))

import blockRoutes from './block.routes.js'

const app = express().use(express.json()).use('/api/v1', blockRoutes)

const ME = '64b000000000000000000001'
const THEM = '64b000000000000000000002'

describe('block routes', () => {
  let token
  const post = (path, body) =>
    request(app).post(`/api/v1${path}`).set('Authorization', `Bearer ${token}`).send(body)

  beforeAll(() => {
    process.env.JWT_ACCESS_SECRET = 'test-access-secret'
    token = jwt.sign({ id: ME }, process.env.JWT_ACCESS_SECRET)
  })

  it.each(['/block-user', '/unblock-user', '/is-blocked'])('%s refuses anything but a user id', async (path) => {
    for (const body of [{}, { user_id: 'not-an-id' }, { user_id: { $ne: null } }]) {
      const res = await post(path, body)
      expect(res.status, JSON.stringify(body)).toBe(400)
    }
    expect(db.BlockedUser.exists).not.toHaveBeenCalled()
    expect(db.BlockedUser.findOneAndDelete).not.toHaveBeenCalled()
  })

  it('passes a user id through to the controller', async () => {
    db.BlockedUser.exists.mockResolvedValue(null)

    const res = await post('/is-blocked', { user_id: THEM })

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ is_blocked: false, direction: null })
    expect(db.BlockedUser.exists).toHaveBeenCalledWith({ blocker: ME, blocked: THEM })
  })
})
