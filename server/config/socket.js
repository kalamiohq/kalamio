import { Server } from 'socket.io';
import jwt from 'jsonwebtoken';
import { createAdapter } from '@socket.io/redis-adapter';
import Redis from 'ioredis';
import { AUTH } from '../constants/auth.constants.js';
import Conversation from '../Schema/Conversation.js';

const OBJECT_ID = /^[0-9a-f]{24}$/i;
// How many conversations one socket may ask about. A real chat only types in a handful; the cap
// stops a client from sending endless made-up IDs to the database.
const MAX_TYPING_CONVERSATIONS = 50;

/**
 * Relays "is typing" for one socket. The recipients are the conversation's other participants,
 * looked up from the database, never taken from the client; a user who isn't in the conversation
 * reaches nobody. Typing fires on every keystroke, so each conversation is looked up once per socket.
 */
export const createTypingRelay = (io, userId, findConversation = (id) =>
    Conversation.findOne({ _id: id, participants: userId }).select('participants').lean()) => {
    const recipientsByConversation = new Map();

    return async (event, payload) => {
        const conversationId = payload?.conversation_id;
        if (typeof conversationId !== 'string' || !OBJECT_ID.test(conversationId)) return;

        let recipients = recipientsByConversation.get(conversationId);
        if (!recipients) {
            if (recipientsByConversation.size >= MAX_TYPING_CONVERSATIONS) return;
            recipients = Promise.resolve()
                .then(() => findConversation(conversationId))
                .then((conversation) => (conversation?.participants || [])
                    .map(String)
                    .filter((id) => id !== String(userId)))
                .catch(() => []);
            recipientsByConversation.set(conversationId, recipients);
        }

        for (const recipientId of await recipients) {
            io.to(`user:${recipientId}`).emit(event, { conversation_id: conversationId, user_id: userId });
        }
    };
};

/**
 * Cross-instance broadcast. Without a Redis adapter, `io.to(room).emit(...)` only reaches sockets
 * on the SAME process — so on Cloud Run (which autoscales to many instances) real-time silently
 * breaks whenever the emitting request and the recipient's socket land on different instances.
 *
 * Uses the Upstash REDIS PROTOCOL endpoint (REDIS_URL = rediss://default:<pw>@host:port), which is
 * distinct from the REST client used for response caching (the REST API can't do pub/sub). Degrades
 * gracefully to single-instance if REDIS_URL is unset, so nothing crashes before it's configured.
 */
const attachRedisAdapter = (io) => {
    const url = process.env.REDIS_URL;
    if (!url) {
        console.warn('[Socket] REDIS_URL not set — single-instance mode. Real-time will NOT broadcast across multiple Cloud Run instances until REDIS_URL is configured.');
        return;
    }
    try {
        // maxRetriesPerRequest: null is required for the long-lived pub/sub (subscriber) connection.
        const pubClient = new Redis(url, { maxRetriesPerRequest: null });
        const subClient = pubClient.duplicate();
        pubClient.on('error', (e) => console.error('[Socket] Redis pub error:', e.message));
        subClient.on('error', (e) => console.error('[Socket] Redis sub error:', e.message));
        io.adapter(createAdapter(pubClient, subClient));
        io.redisClients = [pubClient, subClient]; // exposed so graceful shutdown can quit them
        console.log('[Socket] Redis adapter enabled — multi-instance broadcast active');
    } catch (err) {
        console.error('[Socket] Redis adapter setup failed; falling back to single-instance:', err.message);
    }
};

/**
 * Initialize Socket.IO with JWT authentication.
 * Users join a personal room `user:<userId>`; viewers of a post join `blog:<blogId>`.
 */
export const initSocket = (httpServer, allowedOrigins) => {
    const io = new Server(httpServer, {
        cors: {
            origin: allowedOrigins,
            methods: ['GET', 'POST'],
            credentials: true
        },
        // Reduce connection overhead
        pingInterval: 25000,
        pingTimeout: 20000,
    });

    attachRedisAdapter(io);

    // Auth middleware — verify JWT from handshake
    io.use((socket, next) => {
        const token = socket.handshake.auth?.token;
        if (!token) {
            return next(new Error('Authentication required'));
        }

        try {
            const decoded = jwt.verify(token, process.env.JWT_ACCESS_SECRET, { clockTolerance: AUTH.CLOCK_TOLERANCE_S });
            socket.userId = decoded.id;
            next();
        } catch (err) {
            return next(new Error('Invalid token'));
        }
    });

    io.on('connection', (socket) => {
        const userId = socket.userId;

        // Join personal room for targeted event delivery
        socket.join(`user:${userId}`);

        // Blog rooms — a client viewing a post joins so live like/comment counts can be pushed to it.
        socket.on('join_blog', (blogId) => { if (blogId) socket.join(`blog:${blogId}`); });
        socket.on('leave_blog', (blogId) => { if (blogId) socket.leave(`blog:${blogId}`); });

        // Typing indicator, relayed only to the other participants of the conversation.
        const relayTyping = createTypingRelay(io, userId);
        socket.on('typing', (payload) => { relayTyping('user_typing', payload); });
        socket.on('stop_typing', (payload) => { relayTyping('user_stop_typing', payload); });

        socket.on('disconnect', () => {
            // Cleanup handled by Socket.IO automatically
        });
    });

    return io;
};
