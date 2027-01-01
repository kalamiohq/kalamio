import { afterEach, describe, expect, it, vi } from 'vitest';
import { deliverNotificationEmail, createInMemoryCooldownStore, getNotificationEmailDailyLimit, isActiveNotificationRecipient, isNotificationEmailEnabled, isNotificationInAppEnabled, isSelfNotification } from './notification-email.service.js';

const mocks = vi.hoisted(() => ({
    send: vi.fn(),
    findUser: vi.fn(),
    findPost: vi.fn(),
}));
vi.mock('./email.service.js', () => ({ sendNotificationEmail: mocks.send }));
vi.mock('../Schema/User.js', () => ({ default: { findById: mocks.findUser } }));
vi.mock('../Schema/Post.js', () => ({ default: { findById: mocks.findPost } }));

const actor = { personal_info: { username: 'jane.doe', fullname: 'Jane Doe' } };
const recipient = {
    account_status: { status: 'active' },
    personal_info: { email: 'reader@example.test' },
    notification_preferences: { follow: { email: true, in_app: false } },
};
const notification = id => ({ type: 'follow', notification_for: id, user: 'actor' });

afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    vi.clearAllMocks();
});

describe('notification email policy', () => {
    it('respects mute_all before individual email preferences', () => {
        expect(isNotificationEmailEnabled({ mute_all: true, comment: { email: true } }, 'comment')).toBe(false);
    });

    it('honours an explicitly disabled event toggle', () => {
        expect(isNotificationEmailEnabled({ mute_all: false, comment: { email: false } }, 'comment')).toBe(false);
    });

    it('allows enabled event types', () => {
        expect(isNotificationEmailEnabled({ mute_all: false, mention: { email: true } }, 'mention')).toBe(true);
    });

    it('uses legacy defaults for existing accounts without stored preferences', () => {
        expect(isNotificationEmailEnabled(undefined, 'comment')).toBe(true);
        expect(isNotificationEmailEnabled(undefined, 'like')).toBe(false);
    });

    it('uses a safe default for an unset or invalid daily cap', () => {
        expect(getNotificationEmailDailyLimit(undefined)).toBe(25);
        expect(getNotificationEmailDailyLimit('not-a-number')).toBe(25);
    });

    it('accepts zero to disable activity email and positive configured limits', () => {
        expect(getNotificationEmailDailyLimit('0')).toBe(0);
        expect(getNotificationEmailDailyLimit('25')).toBe(25);
    });

    it('rejects negative limits in favour of the safe default', () => {
        expect(getNotificationEmailDailyLimit('-1')).toBe(25);
    });

    it('never sends an email for an actor notifying themselves', () => {
        expect(isSelfNotification('user-1', 'user-1')).toBe(true);
        expect(isSelfNotification('user-1', 'user-2')).toBe(false);
    });

    it('skips accounts that are not active', () => {
        expect(isActiveNotificationRecipient({ status: 'active' })).toBe(true);
        expect(isActiveNotificationRecipient({ status: 'deactivated' })).toBe(false);
        expect(isActiveNotificationRecipient(undefined)).toBe(false);
    });

    it('applies a per-key cooldown and allows a retry after expiry', () => {
        const reserve = createInMemoryCooldownStore(1000);
        expect(reserve('recipient:comment', 100)).toBe(true);
        expect(reserve('recipient:comment', 500)).toBe(false);
        expect(reserve('recipient:reply', 500)).toBe(true);
        expect(reserve('recipient:comment', 1200)).toBe(true);
    });

});

describe('notification in-app policy', () => {
    const types = ['like', 'comment', 'reply', 'follow', 'subscribe', 'mention', 'poll_vote', 'comment_like'];

    it.each(types)('mutes %s even when individually enabled', type => {
        expect(isNotificationInAppEnabled({ mute_all: true, [type]: { in_app: true } }, type)).toBe(false);
    });

    it.each(types)('honours the %s in-app toggle independently of email', type => {
        expect(isNotificationInAppEnabled({ [type]: { in_app: false, email: true } }, type)).toBe(false);
        expect(isNotificationInAppEnabled({ [type]: { in_app: true, email: false } }, type)).toBe(true);
    });

    it.each(types)('defaults %s to enabled for legacy preferences', type => {
        expect(isNotificationInAppEnabled(undefined, type)).toBe(true);
        expect(isNotificationInAppEnabled({}, type)).toBe(true);
        expect(isNotificationInAppEnabled({ [type]: { email: false } }, type)).toBe(true);
    });
});

describe('deliverNotificationEmail', () => {
    const setup = (limit = '25') => {
        vi.stubEnv('REDIS_URL', '');
        vi.stubEnv('FRONTEND_URL', 'https://example.test/');
        vi.stubEnv('NOTIFICATION_EMAIL_DAILY_LIMIT', limit);
    };

    it('sends a follow email with in-app disabled, including the profile and settings links', async () => {
        setup();
        await expect(deliverNotificationEmail(notification('follow-recipient'), { actor, recipient }))
            .resolves.toEqual({ sent: true });
        expect(mocks.send).toHaveBeenCalledWith(expect.objectContaining({
            to: 'reader@example.test',
            contentUrl: 'https://example.test/user/jane.doe',
            settingsUrl: 'https://example.test/settings/notification-preferences',
        }));
        expect(mocks.findUser).not.toHaveBeenCalled();
    });

    it('uses the existing post slug for a reply link', async () => {
        setup();
        const event = { ...notification('reply-recipient'), type: 'reply', blog: 'post-id', comment: 'comment-id' };
        const post = { blog_id: 'post-slug', title: 'A post' };
        await expect(deliverNotificationEmail(event, { actor, recipient, post })).resolves.toEqual({ sent: true });
        expect(mocks.send).toHaveBeenCalledWith(expect.objectContaining({
            contentUrl: 'https://example.test/blog/post-slug',
        }));
        expect(mocks.findPost).not.toHaveBeenCalled();
    });

    it('links subscription emails to the publication slug', async () => {
        setup();
        const event = { ...notification('subscribe-recipient'), type: 'subscribe', publication: 'publication-id' };
        const enabled = { ...recipient, notification_preferences: { subscribe: { email: true } } };
        await expect(deliverNotificationEmail(event, { actor, recipient: enabled, publication: { slug: 'news' } }))
            .resolves.toEqual({ sent: true });
        expect(mocks.send).toHaveBeenCalledWith(expect.objectContaining({ contentUrl: 'https://example.test/publication/news' }));
    });

    it.each([
        ['comment', 'Jane Doe commented on “A post”.'],
        ['like', 'Jane Doe liked “A post”.'],
        ['mention', 'Jane Doe mentioned you in “A post”.'],
    ])('uses natural wording for %s emails', async (type, message) => {
        setup();
        const event = { ...notification('wording-' + type), type, blog: 'post-id' };
        const enabled = { ...recipient, notification_preferences: { [type]: { email: true } } };
        await expect(deliverNotificationEmail(event, { actor, recipient: enabled, post: { blog_id: 'post-slug', title: 'A post' } }))
            .resolves.toEqual({ sent: true });
        expect(mocks.send).toHaveBeenCalledWith(expect.objectContaining({ message }));
    });

    it('skips delivery for muted preferences, cooldown and the daily cap', async () => {
        setup();
        const muted = { ...recipient, notification_preferences: { mute_all: true } };
        await expect(deliverNotificationEmail(notification('muted'), { actor, recipient: muted }))
            .resolves.toEqual({ sent: false, reason: 'disabled-by-preferences' });
        const event = notification('cooldown-recipient');
        await expect(deliverNotificationEmail(event, { actor, recipient })).resolves.toEqual({ sent: true });
        await expect(deliverNotificationEmail(event, { actor, recipient }))
            .resolves.toEqual({ sent: false, reason: 'cooldown' });
        vi.stubEnv('NOTIFICATION_EMAIL_DAILY_LIMIT', '1');
        await expect(deliverNotificationEmail(notification('cap-recipient'), { actor, recipient }))
            .resolves.toEqual({ sent: false, reason: 'daily-cap' });
        expect(mocks.send).toHaveBeenCalledTimes(1);
    });

    it('includes lookups in the timeout and prevents SMTP after a late lookup', async () => {
        setup();
        vi.useFakeTimers();
        const warning = vi.spyOn(console, 'error').mockImplementation(() => {});
        let complete;
        mocks.findUser.mockReturnValue({ select: () => ({
            lean: () => new Promise(resolve => { complete = resolve; }),
        }) });
        try {
            const delivery = deliverNotificationEmail(notification('slow-recipient'), { actor });
            await vi.advanceTimersByTimeAsync(3000);
            await expect(delivery).resolves.toEqual({ sent: false, reason: 'delivery-failed' });
            complete(recipient);
            await vi.advanceTimersByTimeAsync(0);
            expect(mocks.send).not.toHaveBeenCalled();
        } finally {
            warning.mockRestore();
        }
    });
});
