import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import jwt from 'jsonwebtoken';

const state = vi.hoisted(() => ({ middleware: null }));

vi.mock('socket.io', () => ({
    Server: class {
        use(middleware) { state.middleware = middleware; }
        on() {}
        adapter() {}
    },
}));
vi.mock('@socket.io/redis-adapter', () => ({ createAdapter: vi.fn() }));
vi.mock('ioredis', () => ({ default: class {} }));
vi.mock('../Schema/Conversation.js', () => ({ default: { findOne: vi.fn() } }));

import Conversation from '../Schema/Conversation.js';
import { initSocket, registerSocketHandlers } from './socket.js';

const CONVERSATION_ID = 'aaaaaaaaaaaaaaaaaaaaaaaa';

const makeFixture = (userId = 'writer-1') => {
    const handlers = new Map();
    const emissions = [];
    const socket = {
        userId,
        join: vi.fn(),
        on: vi.fn((event, handler) => handlers.set(event, handler)),
    };
    const io = {
        to: vi.fn(room => ({ emit: (event, payload) => emissions.push({ room, event, payload }) })),
    };
    return { socket, io, handlers, emissions };
};

const setConversation = (conversation) => {
    Conversation.findOne.mockReturnValue({
        select: vi.fn().mockReturnValue({ lean: vi.fn().mockResolvedValue(conversation) }),
    });
};

describe('Socket.IO conversation authorization', () => {
    beforeAll(() => {
        process.env.JWT_ACCESS_SECRET = 'socket-test-access-secret';
    });

    beforeEach(() => {
        vi.clearAllMocks();
        delete process.env.REDIS_URL;
        state.middleware = null;
    });

    it('rejects a socket connection without an access token', async () => {
        initSocket({}, []);
        const error = await new Promise(resolve => state.middleware({ handshake: { auth: {} } }, resolve));
        expect(error).toBeInstanceOf(Error);
        expect(error.message).toBe('Authentication required');
    });

    it('sets the socket identity from a valid JWT', async () => {
        initSocket({}, []);
        const socket = { handshake: { auth: { token: jwt.sign({ id: 'writer-1' }, process.env.JWT_ACCESS_SECRET) } } };
        const error = await new Promise(resolve => state.middleware(socket, resolve));
        expect(error).toBeUndefined();
        expect(socket.userId).toBe('writer-1');
    });

    it('sends typing only to the other authenticated participant, ignoring a forged recipient', async () => {
        setConversation({ _id: CONVERSATION_ID, participants: ['writer-1', 'reader-2'] });
        const fixture = makeFixture();
        registerSocketHandlers(fixture.io, fixture.socket);

        await fixture.handlers.get('typing')({ conversation_id: CONVERSATION_ID, recipient_id: 'victim-3' });

        expect(Conversation.findOne).toHaveBeenCalledWith({ _id: CONVERSATION_ID, participants: 'writer-1' });
        expect(fixture.emissions).toEqual([{
            room: 'user:reader-2',
            event: 'user_typing',
            payload: { conversation_id: CONVERSATION_ID, user_id: 'writer-1' },
        }]);
    });

    it('does not broadcast for a socket user who is not in the conversation', async () => {
        setConversation(null);
        const fixture = makeFixture('outsider-1');
        registerSocketHandlers(fixture.io, fixture.socket);

        await fixture.handlers.get('typing')({ conversation_id: CONVERSATION_ID, recipient_id: 'reader-2' });

        expect(fixture.emissions).toEqual([]);
    });

    it('does not query or broadcast an invalid conversation ID', async () => {
        const fixture = makeFixture();
        registerSocketHandlers(fixture.io, fixture.socket);

        await fixture.handlers.get('typing')({ conversation_id: 'not-an-id', recipient_id: 'reader-2' });

        expect(Conversation.findOne).not.toHaveBeenCalled();
        expect(fixture.emissions).toEqual([]);
    });

    it('cleans up a typing state when the socket disconnects', async () => {
        setConversation({ _id: CONVERSATION_ID, participants: ['writer-1', 'reader-2'] });
        const fixture = makeFixture();
        registerSocketHandlers(fixture.io, fixture.socket);

        await fixture.handlers.get('typing')({ conversation_id: CONVERSATION_ID });
        fixture.handlers.get('disconnect')();

        expect(fixture.emissions.map(({ event }) => event)).toEqual(['user_typing', 'user_stop_typing']);
        expect(fixture.emissions[1]).toMatchObject({ room: 'user:reader-2', payload: { user_id: 'writer-1' } });
    });
});
