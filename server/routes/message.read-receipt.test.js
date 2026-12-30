import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import express from 'express';
import request from 'supertest';
import jwt from 'jsonwebtoken';

vi.mock('../Schema/Conversation.js', () => ({ default: { findOne: vi.fn(), updateOne: vi.fn() } }));
vi.mock('../Schema/Message.js', () => ({ default: { updateMany: vi.fn() } }));
vi.mock('../Schema/Follow.js', () => ({ default: { countDocuments: vi.fn() } }));
vi.mock('../Schema/User.js', () => ({ default: { findById: vi.fn() } }));
vi.mock('../Schema/BlockedUser.js', () => ({ default: { findOne: vi.fn() } }));

import Conversation from '../Schema/Conversation.js';
import Message from '../Schema/Message.js';
import messageRoutes from './message.routes.js';

const app = express().use(express.json()).use('/api/v1', messageRoutes);
const CONVERSATION_ID = 'aaaaaaaaaaaaaaaaaaaaaaaa';
const OTHER_CONVERSATION_ID = 'bbbbbbbbbbbbbbbbbbbbbbbb';
const participants = ['writer-1', 'reader-2'];

const setConversation = (conversation) => {
    Conversation.findOne.mockReturnValue({
        select: vi.fn().mockReturnValue({ lean: vi.fn().mockResolvedValue(conversation) }),
    });
};

describe('POST /messages/mark-read', () => {
    let token;

    beforeAll(() => {
        process.env.JWT_ACCESS_SECRET = 'test-access-secret';
        token = jwt.sign({ id: 'writer-1' }, process.env.JWT_ACCESS_SECRET);
    });

    beforeEach(() => {
        vi.clearAllMocks();
        setConversation({ _id: CONVERSATION_ID, participants });
        Conversation.updateOne.mockResolvedValue({ acknowledged: true });
        Message.updateMany.mockResolvedValue({ modifiedCount: 1 });
    });

    const markRead = (body, { auth = true } = {}) => {
        const req = request(app).post('/api/v1/messages/mark-read').send(body);
        if (auth) req.set('Authorization', `Bearer ${token}`);
        return req;
    };

    it('lets a conversation participant update messages in that conversation', async () => {
        const res = await markRead({ conversation_id: CONVERSATION_ID });
        expect(res.status).toBe(200);
        expect(Conversation.findOne).toHaveBeenCalledWith({ _id: CONVERSATION_ID, participants: 'writer-1' });
        expect(Message.updateMany).toHaveBeenCalledWith(
            { conversation: CONVERSATION_ID, sender: { $ne: 'writer-1' }, read: false },
            { $set: { read: true } },
        );
        expect(Conversation.updateOne).toHaveBeenCalledWith(
            { _id: CONVERSATION_ID, participants: 'writer-1' },
            { $set: { 'unread_counts.writer-1': 0 } },
        );
    });

    it('rejects a non-participant without changing messages or counters', async () => {
        setConversation(null);
        const res = await markRead({ conversation_id: CONVERSATION_ID });
        expect(res.status).toBe(404);
        expect(res.body.error).toBe('Conversation not found');
        expect(Message.updateMany).not.toHaveBeenCalled();
        expect(Conversation.updateOne).not.toHaveBeenCalled();
    });

    it('derives the reader from the JWT and ignores a supplied participant ID', async () => {
        const res = await markRead({ conversation_id: CONVERSATION_ID, user_id: 'reader-2' });
        expect(res.status).toBe(200);
        expect(Message.updateMany.mock.calls[0][0].sender).toEqual({ $ne: 'writer-1' });
        expect(Conversation.updateOne.mock.calls[0][1]).toEqual({ $set: { 'unread_counts.writer-1': 0 } });
    });

    it('only changes messages whose conversation is the authorized conversation', async () => {
        setConversation({ _id: CONVERSATION_ID, participants });
        await markRead({ conversation_id: CONVERSATION_ID, message_id: 'message-in-another-conversation' });
        expect(Message.updateMany.mock.calls[0][0].conversation).toBe(CONVERSATION_ID);
        expect(Message.updateMany.mock.calls[0][0].conversation).not.toBe(OTHER_CONVERSATION_ID);
    });

    it('requires authentication', async () => {
        const res = await markRead({ conversation_id: CONVERSATION_ID }, { auth: false });
        expect(res.status).toBe(401);
        expect(Conversation.findOne).not.toHaveBeenCalled();
    });

    it.each(['not-an-id', { $ne: null }, ''])('rejects invalid conversation IDs: %j', async (conversation_id) => {
        const res = await markRead({ conversation_id });
        expect(res.status).toBe(400);
        expect(Conversation.findOne).not.toHaveBeenCalled();
    });
});
