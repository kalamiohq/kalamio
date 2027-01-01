import { describe, it, expect, vi, beforeAll } from 'vitest'
import express from 'express'
import request from 'supertest'
import jwt from 'jsonwebtoken'

// POST /message-request/accept and /decline (auth → Zod → controller) with the database mocked.
const db = vi.hoisted(() => ({
  Conversation: { findOne: vi.fn() },
}))
vi.mock('../Schema/Conversation.js', () => ({ default: db.Conversation }))
vi.mock('../Schema/Message.js', () => ({ default: {} }))
vi.mock('../Schema/Follow.js', () => ({ default: {} }))
vi.mock('../Schema/User.js', () => ({ default: {} }))
vi.mock('../Schema/BlockedUser.js', () => ({ default: {} }))

import messageRoutes from './message.routes.js'

const emit = vi.fn()
const io = { to: vi.fn(() => ({ emit })) }
const app = express().use(express.json()).set('io', io).use('/api/v1', messageRoutes)

const SENDER = '64b000000000000000000001' // started the request
const RECIPIENT = '64b000000000000000000002'
const CONVERSATION = '64b0000000000000000000aa'

// Enough of MongoDB's matching for these filters: plain values (an array field matches when it
// contains the value), { $eq } and { $ne }.
const matches = (filter, doc) => Object.entries(filter).every(([key, cond]) => {
  const value = doc[key]
  if (cond && typeof cond === 'object' && '$eq' in cond) return String(value) === String(cond.$eq)
  if (cond && typeof cond === 'object' && '$ne' in cond) return String(value) !== String(cond.$ne)
  if (Array.isArray(value)) return value.map(String).includes(String(cond))
  return String(value) === String(cond)
})

// A pending request from SENDER to RECIPIENT, found only by filters that match it.
const storePendingRequest = () => {
  const doc = {
    _id: CONVERSATION,
    participants: [SENDER, RECIPIENT],
    type: 'request',
    request_status: 'pending',
    request_initiator: SENDER,
    save: vi.fn().mockResolvedValue(undefined),
  }
  db.Conversation.findOne.mockImplementation(async (filter) => (matches(filter, doc) ? doc : null))
  return doc
}

describe.each([
  ['accept', 'accepted'],
  ['decline', 'declined'],
])('POST /message-request/%s', (action, outcome) => {
  const tokens = {}
  const answer = (userId, body) =>
    request(app).post(`/api/v1/message-request/${action}`).set('Authorization', `Bearer ${tokens[userId]}`).send(body)

  beforeAll(() => {
    process.env.JWT_ACCESS_SECRET = 'test-access-secret'
    tokens[SENDER] = jwt.sign({ id: SENDER }, process.env.JWT_ACCESS_SECRET)
    tokens[RECIPIENT] = jwt.sign({ id: RECIPIENT }, process.env.JWT_ACCESS_SECRET)
  })

  it(`lets the person the request was sent to ${action} it`, async () => {
    const doc = storePendingRequest()

    const res = await answer(RECIPIENT, { conversation_id: CONVERSATION })

    expect(res.status).toBe(200)
    expect(res.body.status).toBe(outcome)
    expect(doc.request_status).toBe(outcome)
    expect(doc.save).toHaveBeenCalled()
  })

  it(`doesn't let the person who sent the request ${action} it`, async () => {
    const doc = storePendingRequest()

    const res = await answer(SENDER, { conversation_id: CONVERSATION })

    expect(res.status).toBe(404)
    expect(doc.request_status).toBe('pending')
    expect(doc.save).not.toHaveBeenCalled()
    expect(emit).not.toHaveBeenCalled()
  })

  it.each([[{}], [{ conversation_id: 'not-an-id' }], [{ conversation_id: { $ne: null } }]])(
    'refuses %j before touching the database',
    async (body) => {
      const res = await answer(RECIPIENT, body)
      expect(res.status).toBe(400)
      expect(db.Conversation.findOne).not.toHaveBeenCalled()
    },
  )
})
