import Redis from 'ioredis';
import User from '../Schema/User.js';
import Post from '../Schema/Post.js';
import Comment from '../Schema/Comment.js';
import Publication from '../Schema/Publication.js';
import { sendNotificationEmail } from './email.service.js';

const SETTINGS_PATH = '/settings/notification-preferences';
const DEFAULT_EMAIL_PREFERENCES = { comment: true, reply: true, mention: true, like: false, follow: false, subscribe: false, poll_vote: false, share: false, comment_like: false };
const DEFAULT_DAILY_LIMIT = 100;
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

const reserveDailySlot = async (recipientId, limit) => {
    if (limit === 0) return false;
    const day = new Date().toISOString().slice(0, 10);
    const key = `notification-email:daily:${day}`;
    try {
        const redis = getRedis();
        if (redis) {
            const count = await redis.eval(
                "local count = redis.call('INCR', KEYS[1]); if count == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]); end; return count",
                1,
                key,
                60 * 60 * 48,
            );
            if (count <= limit) return true;
            await redis.decr(key);
            return false;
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

const withTimeout = (promise, timeoutMs = SEND_TIMEOUT_MS) => new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Notification email send timed out')), timeoutMs);
    promise.then(
        (value) => { clearTimeout(timer); resolve(value); },
        (error) => { clearTimeout(timer); reject(error); },
    );
});

const getContentDetails = async (notification, actor) => {
    const base = (process.env.FRONTEND_URL || 'https://kalamio.com').replace(/\/$/, '');
    const settingsUrl = `${base}${SETTINGS_PATH}`;
    const actorName = actor?.personal_info?.fullname || actor?.personal_info?.username || 'Someone';
    let contentUrl = base;
    let subject = 'New activity';
    let message = `${actorName} interacted with you on Kalamio.`;

    if (notification.type === 'follow') {
        const username = actor?.personal_info?.username;
        contentUrl = username ? `${base}/@${encodeURIComponent(username)}` : base;
        subject = 'You have a new follower';
        message = `${actorName} started following you.`;
    } else if (notification.blog) {
        const post = await Post.findById(notification.blog).select('blog_id title text_content').lean();
        if (post?.blog_id) contentUrl = `${base}/blog/${encodeURIComponent(post.blog_id)}`;
        const title = post?.title || (post?.text_content || '').replace(/\s+/g, ' ').slice(0, 100);
        const suffix = title ? ` on “${title}”` : '';
        const messages = {
            like: `${actorName} liked your post${suffix}.`,
            comment: `${actorName} commented on your post${suffix}.`,
            reply: `${actorName} replied to your comment${suffix}.`,
            mention: `${actorName} mentioned you in a post${suffix}.`,
            poll_vote: `${actorName} voted in your poll${suffix}.`,
            share: `${actorName} shared your post${suffix}.`,
            comment_like: `${actorName} liked your comment${suffix}.`,
        };
        message = messages[notification.type] || `${actorName} interacted with your post${suffix}.`;
        subject = {
            like: 'Someone liked your post',
            comment: 'New comment on your post',
            reply: 'New reply to your comment',
            mention: 'Someone mentioned you',
            poll_vote: 'New vote on your poll',
            share: 'Your post was shared',
            comment_like: 'Someone liked your comment',
        }[notification.type] || 'New activity on your post';
    } else if (notification.publication) {
        const publication = await Publication.findById(notification.publication).select('slug title').lean();
        if (publication?.slug) contentUrl = `${base}/publication/${encodeURIComponent(publication.slug)}`;
        subject = 'New publication subscriber';
        message = `${actorName} subscribed to your publication.`;
    }

    if (notification.comment) {
        const comment = await Comment.findById(notification.comment).select('blog_id').lean();
        if (comment?.blog_id) {
            const post = await Post.findById(comment.blog_id).select('blog_id').lean();
            if (post?.blog_id) contentUrl = `${base}/blog/${encodeURIComponent(post.blog_id)}`;
        }
    }

    return { subject, heading: subject, message, contentUrl, settingsUrl };
};

/**
 * Called after the inbox notification has been persisted. This function is awaited by the
 * originating request with a short SMTP timeout because Cloud Run may suspend CPU after response.
 */
export const deliverNotificationEmail = async (notification) => {
    try {
        const type = notification?.type;
        const recipientId = notification?.notification_for;
        const actorId = notification?.user;
        if (!type || !recipientId || !actorId || isSelfNotification(recipientId, actorId)) {
            return { sent: false, reason: 'self-or-invalid-notification' };
        }

        const recipient = await User.findById(recipientId)
            .select('personal_info.email personal_info.fullname notification_preferences account_status.status')
            .lean();
        if (!recipient || !isActiveNotificationRecipient(recipient.account_status) || !recipient.personal_info?.email) {
            return { sent: false, reason: 'inactive-or-missing-recipient' };
        }
        if (!isNotificationEmailEnabled(recipient.notification_preferences, type)) {
            return { sent: false, reason: 'disabled-by-preferences' };
        }

        const cooldownAvailable = await reserveCooldown(recipientId, type);
        if (!cooldownAvailable) return { sent: false, reason: 'cooldown' };
        const dailyAvailable = await reserveDailySlot(recipientId, getNotificationEmailDailyLimit());
        if (!cooldownAvailable || !dailyAvailable) {
            return { sent: false, reason: !dailyAvailable ? 'daily-cap' : 'cooldown' };
        }

        const actor = await User.findById(actorId).select('personal_info.fullname personal_info.username').lean();
        const details = await getContentDetails(notification, actor);
        await withTimeout(sendNotificationEmail({ to: recipient.personal_info.email, ...details }));
        return { sent: true };
    } catch (error) {
        console.error('[NotificationEmail] Delivery failed:', error.message);
        return { sent: false, reason: 'delivery-failed' };
    }
};
