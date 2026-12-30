import { describe, it, expect, vi, beforeAll } from 'vitest'
import express from 'express'
import request from 'supertest'
import jwt from 'jsonwebtoken'

// POST /messages/mark-read (auth → Zod → controller) with the database mocked.
const db = vi.hoisted(() => ({
  Conversation: { findOne: vi.fn(), updateOne: vi.fn() },
  Message: { updateMany: vi.fn() },
}))
vi.mock('../Schema/Conversation.js', () => ({ default: db.Conversation }))
vi.mock('../Schema/Message.js', () => ({ default: db.Message }))
vi.mock('../Schema/Follow.js', () => ({ default: {} }))
vi.mock('../Schema/User.js', () => ({ default: {} }))
vi.mock('../Schema/BlockedUser.js', () => ({ default: {} }))

import messageRoutes from './message.routes.js'

const emit = vi.fn()
const io = { to: vi.fn(() => ({ emit })) }
const app = express().use(express.json()).set('io', io).use('/api/v1', messageRoutes)

const READER = '64b000000000000000000001'
const FRIEND = '64b000000000000000000002'
const CONVERSATION = '64b0000000000000000000aa'

// Mongoose's query.select().lean() chain, resolving to `value`.
const query = (value) => ({ select: () => ({ lean: () => Promise.resolve(value) }) })

describe('POST /messages/mark-read', () => {
  let token
  const markRead = (body) =>
    request(app).post('/api/v1/messages/mark-read').set('Authorization', `Bearer ${token}`).send(body)

  beforeAll(() => {
    process.env.JWT_ACCESS_SECRET = 'test-access-secret'
    token = jwt.sign({ id: READER }, process.env.JWT_ACCESS_SECRET)
  })

  it('marks a conversation read for one of its participants', async () => {
    db.Conversation.findOne.mockReturnValue(query({ _id: CONVERSATION, participants: [READER, FRIEND] }))
    db.Message.updateMany.mockResolvedValue({})
    db.Conversation.updateOne.mockResolvedValue({})

    const res = await markRead({ conversation_id: CONVERSATION })

    expect(res.status).toBe(200)
    expect(db.Conversation.findOne).toHaveBeenCalledWith({ _id: { $eq: CONVERSATION }, participants: READER })
    expect(db.Message.updateMany).toHaveBeenCalledWith(
      { conversation: CONVERSATION, sender: { $ne: READER }, read: false },
      { $set: { read: true } },
    )
    expect(db.Conversation.updateOne).toHaveBeenCalledWith(
      { _id: CONVERSATION },
      { $set: { [`unread_counts.${READER}`]: 0 } },
    )
    expect(io.to).toHaveBeenCalledWith(`user:${FRIEND}`)
    expect(emit).toHaveBeenCalledWith('messages_read', { conversation_id: CONVERSATION, reader: READER })
  })

  it('changes nothing in a conversation the caller is not part of', async () => {
    db.Conversation.findOne.mockReturnValue(query(null))

    const res = await markRead({ conversation_id: CONVERSATION })

    expect(res.status).toBe(404)
    expect(db.Message.updateMany).not.toHaveBeenCalled()
    expect(db.Conversation.updateOne).not.toHaveBeenCalled()
    expect(emit).not.toHaveBeenCalled()
  })

  it.each([[{}], [{ conversation_id: 'not-an-id' }], [{ conversation_id: { $ne: null } }]])(
    'refuses %j before touching the database',
    async (body) => {
      const res = await markRead(body)
      expect(res.status).toBe(400)
      expect(db.Conversation.findOne).not.toHaveBeenCalled()
    },
  )
})
