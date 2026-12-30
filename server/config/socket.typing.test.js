import { describe, it, expect, vi } from 'vitest'

vi.mock('../Schema/Conversation.js', () => ({ default: {} }))

import { createTypingRelay } from './socket.js'

const SENDER = '64b000000000000000000001'
const FRIEND = '64b000000000000000000002'
const CONVERSATION = '64b0000000000000000000aa'

const fakeIo = () => {
  const sent = []
  return { sent, to: (room) => ({ emit: (event, data) => sent.push({ room, event, data }) }) }
}

describe('createTypingRelay', () => {
  it("tells the conversation's other participant, whatever recipient the client names", async () => {
    const io = fakeIo()
    const find = vi.fn().mockResolvedValue({ participants: [SENDER, FRIEND] })
    const relay = createTypingRelay(io, SENDER, find)

    await relay('user_typing', { conversation_id: CONVERSATION, recipient_id: '64b0000000000000000000ff' })

    expect(find).toHaveBeenCalledWith(CONVERSATION)
    expect(io.sent).toEqual([
      { room: `user:${FRIEND}`, event: 'user_typing', data: { conversation_id: CONVERSATION, user_id: SENDER } },
    ])
  })

  it('tells nobody when the sender is not in the conversation', async () => {
    const io = fakeIo()
    const relay = createTypingRelay(io, SENDER, vi.fn().mockResolvedValue(null))

    await relay('user_typing', { conversation_id: CONVERSATION, recipient_id: FRIEND })

    expect(io.sent).toEqual([])
  })

  it.each([undefined, {}, { conversation_id: 'abc' }, { conversation_id: { $ne: null } }, { recipient_id: FRIEND }])(
    'ignores %j without a database lookup',
    async (payload) => {
      const io = fakeIo()
      const find = vi.fn()
      await createTypingRelay(io, SENDER, find)('user_typing', payload)
      expect(find).not.toHaveBeenCalled()
      expect(io.sent).toEqual([])
    },
  )

  it('looks each conversation up once per socket', async () => {
    const io = fakeIo()
    const find = vi.fn().mockResolvedValue({ participants: [SENDER, FRIEND] })
    const relay = createTypingRelay(io, SENDER, find)

    await Promise.all([
      relay('user_typing', { conversation_id: CONVERSATION }),
      relay('user_typing', { conversation_id: CONVERSATION }),
    ])
    await relay('user_stop_typing', { conversation_id: CONVERSATION })

    expect(find).toHaveBeenCalledTimes(1)
    expect(io.sent.map(({ event }) => event)).toEqual(['user_typing', 'user_typing', 'user_stop_typing'])
  })

  it('tells nobody when the lookup fails', async () => {
    const io = fakeIo()
    const find = vi.fn(async () => { throw new Error('database down') })
    await createTypingRelay(io, SENDER, find)('user_typing', { conversation_id: CONVERSATION })
    expect(io.sent).toEqual([])
  })

  it('stops looking up new conversations after 50 on one socket', async () => {
    const io = fakeIo()
    const find = vi.fn().mockResolvedValue(null)
    const relay = createTypingRelay(io, SENDER, find)

    for (let i = 0; i < 60; i++) {
      await relay('user_typing', { conversation_id: i.toString(16).padStart(24, '0') })
    }

    expect(find).toHaveBeenCalledTimes(50)
  })
})
