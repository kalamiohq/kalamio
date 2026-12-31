import { describe, it, expect, vi, beforeAll } from 'vitest'
import express from 'express'
import request from 'supertest'
import jwt from 'jsonwebtoken'

// POST /message/send (auth → Zod → controller) with the database mocked.
const db = vi.hoisted(() => {
  class Message {
    constructor(data) { Object.assign(this, data, { _id: '64b0000000000000000000ff', sentAt: new Date(0) }) }
    save() { Message.saved.push(this); return Promise.resolve(this) }
    static saved = []
    static countDocuments = vi.fn()
    static findById = vi.fn()
  }
  return {
    Conversation: { findOne: vi.fn() },
    Message,
    User: { findOne: vi.fn() },
    BlockedUser: { exists: vi.fn() },
  }
})
vi.mock('../Schema/Conversation.js', () => ({ default: db.Conversation }))
vi.mock('../Schema/Message.js', () => ({ default: db.Message }))
vi.mock('../Schema/Follow.js', () => ({ default: {} }))
vi.mock('../Schema/User.js', () => ({ default: db.User }))
vi.mock('../Schema/BlockedUser.js', () => ({ default: db.BlockedUser }))

import messageRoutes from './message.routes.js'

const emit = vi.fn()
const io = { to: vi.fn(() => ({ emit })) }
const app = express().use(express.json()).set('io', io).use('/api/v1', messageRoutes)

const SENDER = '64b000000000000000000001'
const OTHER = '64b000000000000000000002'
const CONVERSATION = '64b0000000000000000000aa'

// Mongoose's query.select().lean() chain, resolving to `value`.
const query = (value) => ({ select: () => ({ lean: () => Promise.resolve(value) }) })

const existingConversation = () => ({
  _id: CONVERSATION,
  participants: [SENDER, OTHER],
  type: 'dm',
  unread_counts: new Map([[SENDER, 0], [OTHER, 0]]),
  save: vi.fn().mockResolvedValue(undefined),
})

// The other person exists and takes messages from everyone, and nobody has blocked anyone.
const allowed = (privacy_settings = { who_can_message: 'everyone' }) => {
  db.User.findOne.mockReturnValue(query({ _id: OTHER, privacy_settings }))
  db.BlockedUser.exists.mockResolvedValue(null)
}

const eitherDirection = (a, b) => ({
  $or: [
    { blocker: a, blocked: { $eq: b } },
    { blocker: { $eq: b }, blocked: a },
  ],
})

describe('POST /message/send', () => {
  let token
  const send = (body) =>
    request(app).post('/api/v1/message/send').set('Authorization', `Bearer ${token}`).send(body)

  beforeAll(() => {
    process.env.JWT_ACCESS_SECRET = 'test-access-secret'
    token = jwt.sign({ id: SENDER }, process.env.JWT_ACCESS_SECRET)
  })

  const expectNothingSent = () => {
    expect(db.Message.saved).toHaveLength(0)
    expect(emit).not.toHaveBeenCalled()
  }

  describe('in an existing conversation', () => {
    it('sends when nobody is blocked and the other person takes messages', async () => {
      db.Message.saved.length = 0
      const conversation = existingConversation()
      db.Conversation.findOne.mockResolvedValue(conversation)
      allowed()
      db.Message.findById.mockReturnValue({ populate: () => Promise.resolve({ content: 'hi' }) })

      const res = await send({ conversation_id: CONVERSATION, content: 'hi' })

      expect(res.status).toBe(200)
      expect(db.Conversation.findOne).toHaveBeenCalledWith({ _id: { $eq: CONVERSATION }, participants: SENDER })
      expect(db.User.findOne).toHaveBeenCalledWith({ _id: { $eq: OTHER } })
      expect(db.BlockedUser.exists).toHaveBeenCalledWith(eitherDirection(SENDER, OTHER))
      expect(db.Message.saved).toHaveLength(1)
      expect(conversation.unread_counts.get(OTHER)).toBe(1)
      expect(io.to).toHaveBeenCalledWith(`user:${OTHER}`)
    })

    it('refuses when either person has blocked the other', async () => {
      db.Message.saved.length = 0
      db.Conversation.findOne.mockResolvedValue(existingConversation())
      allowed()
      db.BlockedUser.exists.mockResolvedValue({ _id: 'block' })

      const res = await send({ conversation_id: CONVERSATION, content: 'still here' })

      expect(res.status).toBe(403)
      expect(res.body.error).toBe('Cannot message this user')
      expectNothingSent()
    })

    it('refuses when the other person set Who Can Message Me to Nobody', async () => {
      db.Message.saved.length = 0
      db.Conversation.findOne.mockResolvedValue(existingConversation())
      allowed({ who_can_message: 'nobody' })

      const res = await send({ conversation_id: CONVERSATION, content: 'hello?' })

      expect(res.status).toBe(403)
      expect(res.body.error).toBe('This user is not accepting messages')
      expectNothingSent()
    })

    it('still holds a pending request to its first message', async () => {
      db.Message.saved.length = 0
      db.Conversation.findOne.mockResolvedValue({
        ...existingConversation(),
        type: 'request',
        request_status: 'pending',
        request_initiator: SENDER,
      })
      allowed()
      db.Message.countDocuments.mockResolvedValue(1)

      const res = await send({ conversation_id: CONVERSATION, content: 'again' })

      expect(res.status).toBe(403)
      expect(db.Message.countDocuments).toHaveBeenCalledWith({ conversation: CONVERSATION, sender: SENDER })
      expectNothingSent()
    })
  })

  describe('to a person, by id', () => {
    it('refuses before finding or starting a conversation when either person is blocked', async () => {
      db.Message.saved.length = 0
      allowed()
      db.BlockedUser.exists.mockResolvedValue({ _id: 'block' })

      const res = await send({ recipient_id: OTHER, content: 'hi' })

      expect(res.status).toBe(403)
      expect(db.BlockedUser.exists).toHaveBeenCalledWith(eitherDirection(SENDER, OTHER))
      expect(db.Conversation.findOne).not.toHaveBeenCalled()
      expectNothingSent()
    })

    it('refuses when the person set Who Can Message Me to Nobody', async () => {
      db.Message.saved.length = 0
      allowed({ who_can_message: 'nobody' })

      const res = await send({ recipient_id: OTHER, content: 'hi' })

      expect(res.status).toBe(403)
      expect(db.Conversation.findOne).not.toHaveBeenCalled()
      expectNothingSent()
    })
  })

  it.each([
    [{ content: 'hi', conversation_id: 'not-an-id' }],
    [{ content: 'hi', conversation_id: { $ne: null } }],
    [{ content: 'hi', recipient_id: 'not-an-id' }],
    [{ content: 'hi', recipient_id: { $ne: null } }],
  ])('refuses %j before touching the database', async (body) => {
    const res = await send(body)
    expect(res.status).toBe(400)
    expect(db.Conversation.findOne).not.toHaveBeenCalled()
    expect(db.User.findOne).not.toHaveBeenCalled()
  })
})
