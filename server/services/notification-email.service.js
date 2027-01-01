import Redis from 'ioredis';
import User from '../Schema/User.js';
import Post from '../Schema/Post.js';
import Comment from '../Schema/Comment.js';
import Publication from '../Schema/Publication.js';
import { sendNotificationEmail } from './email.service.js';

const SETTINGS_PATH = '/settings/notification-preferences';
const DEFAULT_EMAIL_PREFERENCES = {
    comment: true,
    reply: true,
    mention: true,
    like: false,
    follow: false,
    subscribe: false,
    poll_vote: false,
    comment_like: false,
};
const DEFAULT_DAILY_LIMIT = 25;
const SEND_TIMEOUT_MS = 3000;
const COOLDOWN_SECONDS = 300;
const localDailyCounts = new Map();

export const isSelfNotification = (recipientId, actorId) => String(recipientId) === String(actorId);
export const isActiveNotificationRecipient = (accountStatus) => accountStatus?.status === 'active';

export const createInMemoryCooldownStore = (durationMs = COOLDOWN_SECONDS * 1000) => {
    const expiries = new Map();
    return (key, now = Date.now()) => {
        for (const [entry, expiresAt] of expiries) if (expiresAt <= now) expiries.delete(entry);
        if ((expiries.get(key) || 0) > now) return false;
        expiries.set(key, now + durationMs);
        return true;
    };
};
const reserveLocalCooldown = createInMemoryCooldownStore();
let redisClient;

export const isNotificationEmailEnabled = (preferences, type) =>
    Boolean(preferences?.mute_all !== true && (preferences?.[type]?.email ?? DEFAULT_EMAIL_PREFERENCES[type]) === true);

export const isNotificationInAppEnabled = (preferences, type) =>
    preferences?.mute_all !== true && (preferences?.[type]?.in_app ?? true) === true;

export const getNotificationEmailDailyLimit = (value = process.env.NOTIFICATION_EMAIL_DAILY_LIMIT) => {
    const parsed = Number.parseInt(value, 10);
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : DEFAULT_DAILY_LIMIT;
};

const getRedis = () => {
    if (!process.env.REDIS_URL) return null;
    if (!redisClient) {
        redisClient = new Redis(process.env.REDIS_URL, {
            lazyConnect: true,
            connectTimeout: 500,
            maxRetriesPerRequest: 1,
            enableOfflineQueue: false,
        });
        redisClient.on('error', (error) => console.warn('[NotificationEmail] Redis unavailable:', error.message));
    }
    return redisClient;
};

const reserveDailySlot = async (limit) => {
    if (limit === 0) return false;
    const day = new Date().toISOString().slice(0, 10);
    const key = `notification-email:daily:${day}`;
    try {
        const redis = getRedis();
        if (redis) {
            const count = await redis.eval(
                "local count = tonumber(redis.call('GET', KEYS[1]) or '0'); if count >= tonumber(ARGV[1]) then return 0 end; if redis.call('INCR', KEYS[1]) == 1 then redis.call('EXPIRE', KEYS[1], ARGV[2]) end; return 1",
                1,
                key,
                limit,
                60 * 60 * 48,
            );
            return count === 1;
        }
    } catch (error) {
        console.warn('[NotificationEmail] Daily cap Redis fallback:', error.message);
    }

    const now = Date.now();
    for (const [entry, value] of localDailyCounts) if (value.day !== day || value.expiresAt <= now) localDailyCounts.delete(entry);
    const current = localDailyCounts.get(day)?.count || 0;
    if (current >= limit) return false;
    localDailyCounts.set(day, { day, count: current + 1, expiresAt: now + 48 * 60 * 60 * 1000 });
    return true;
};

const reserveCooldown = async (recipientId, type) => {
    const key = `notification-email:cooldown:${recipientId}:${type}`;
    try {
        const redis = getRedis();
        if (redis) return (await redis.set(key, '1', 'EX', COOLDOWN_SECONDS, 'NX')) === 'OK';
    } catch (error) {
        console.warn('[NotificationEmail] Cooldown Redis fallback:', error.message);
    }

    return reserveLocalCooldown(key);
};

const withTimeout = (work) => {
    const controller = new AbortController();
    return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
            controller.abort();
            reject(new Error('Notification email delivery timed out'));
        }, SEND_TIMEOUT_MS);
        work(controller.signal).then(resolve, reject).finally(() => clearTimeout(timer));
    });
};

const findNotificationRecipient = (recipientId) =>
    User.findById(recipientId)
        .select('personal_info.email notification_preferences account_status.status').lean();

// A failed notification lookup must not turn an already-saved interaction into a failed request.
export const loadNotificationRecipient = async (recipientId) => {
    try {
        return await withTimeout(async () => findNotificationRecipient(recipientId));
    } catch (error) {
        console.error('[Notification] Recipient lookup failed:', error.message);
        return null;
    }
};

const getContentDetails = (notification, actor, post, publication) => {
    const base = (process.env.FRONTEND_URL || 'https://kalamio.com').replace(/\/$/, '');
    const settingsUrl = `${base}${SETTINGS_PATH}`;
    const actorName = actor?.personal_info?.fullname || actor?.personal_info?.username || 'Someone';
    let contentUrl = base;
    let subject = 'New activity';
    let message = `${actorName} interacted with you on Kalamio.`;

    if (notification.type === 'follow') {
        const username = actor?.personal_info?.username;
        contentUrl = username ? `${base}/user/${encodeURIComponent(username)}` : base;
        subject = 'You have a new follower';
        message = `${actorName} started following you.`;
    } else if (post || notification.blog) {
        if (post?.blog_id) contentUrl = `${base}/blog/${encodeURIComponent(post.blog_id)}`;
        const title = post?.title || (post?.text_content || '').replace(/\s+/g, ' ').slice(0, 100);
        const suffix = title ? ` on “${title}”` : '';
        const messages = {
            like: `${actorName} liked ${title ? `“${title}”` : "your post"}.`,
            comment: `${actorName} commented on ${title ? `“${title}”` : "your post"}.`,
            reply: `${actorName} replied to your comment${suffix}.`,
            mention: `${actorName} mentioned you in ${title ? `“${title}”` : "a post"}.`,
            poll_vote: `${actorName} voted in your poll${suffix}.`,
            comment_like: `${actorName} liked your comment${suffix}.`,
        };
        message = messages[notification.type] || `${actorName} interacted with your post${suffix}.`;
        subject = {
            like: 'Someone liked your post',
            comment: 'New comment on your post',
            reply: 'New reply to your comment',
            mention: 'Someone mentioned you',
            poll_vote: 'New vote on your poll',
            comment_like: 'Someone liked your comment',
        }[notification.type] || 'New activity on your post';
    } else if (notification.publication) {
        if (publication?.slug) contentUrl = `${base}/publication/${encodeURIComponent(publication.slug)}`;
        subject = 'New publication subscriber';
        message = `${actorName} subscribed to your publication.`;
    }

    return { subject, heading: subject, message, contentUrl, settingsUrl };
};

const findContentPost = async (notification, signal) => {
    let postId = notification.blog;
    if (!postId && notification.comment) {
        const comment = await Comment.findById(notification.comment).select('blog_id').lean();
        postId = comment?.blog_id;
    }
    signal.throwIfAborted();
    return postId ? Post.findById(postId).select('blog_id title text_content').lean() : null;
};

/** Bound the request wait for lookups, reservations and SMTP together. */
export const deliverNotificationEmail = async (notification, known = {}) => {
    const type = notification?.type;
    const recipientId = notification?.notification_for;
    const actorId = notification?.user;
    if (!type || !recipientId || !actorId || isSelfNotification(recipientId, actorId)) {
        return { sent: false, reason: 'self-or-invalid-notification' };
    }

    try {
        return await withTimeout(async (signal) => {
            const [recipient, actor, post, publication] = await Promise.all([
                known.recipient ?? findNotificationRecipient(recipientId),
                known.actor ?? User.findById(actorId).select('personal_info.fullname personal_info.username').lean(),
                known.post ?? findContentPost(notification, signal),
                known.publication ?? (notification.publication
                    ? Publication.findById(notification.publication).select('slug').lean() : null),
            ]);
            signal.throwIfAborted();

            if (!recipient || !isActiveNotificationRecipient(recipient.account_status) || !recipient.personal_info?.email) {
                return { sent: false, reason: 'inactive-or-missing-recipient' };
            }
            if (!isNotificationEmailEnabled(recipient.notification_preferences, type)) {
                return { sent: false, reason: 'disabled-by-preferences' };
            }
            if (!await reserveCooldown(recipientId, type)) return { sent: false, reason: 'cooldown' };
            signal.throwIfAborted();
            if (!await reserveDailySlot(getNotificationEmailDailyLimit())) return { sent: false, reason: 'daily-cap' };
            signal.throwIfAborted();

            const details = getContentDetails(notification, actor, post, publication);
            await sendNotificationEmail({ to: recipient.personal_info.email, ...details });
            return { sent: true };
        });
    } catch (error) {
        console.error('[NotificationEmail] Delivery failed:', error.message);
        return { sent: false, reason: 'delivery-failed' };
    }
};
