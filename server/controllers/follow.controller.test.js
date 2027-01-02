import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../Schema/Follow.js', () => {
    class Follow {
        constructor(data) {
            Object.assign(this, data);
        }
        save() {
            Follow.saved.push(this);
            return Promise.resolve(this);
        }
    }
    Follow.saved = [];
    Follow.findOne = vi.fn();
    Follow.find = vi.fn();
    return { default: Follow };
});

vi.mock('../Schema/User.js', () => ({
    default: {
        findById: vi.fn(),
        findByIdAndUpdate: vi.fn(),
    },
}));

vi.mock('../Schema/BlockedUser.js', () => ({
    default: {
        exists: vi.fn(),
    },
}));

vi.mock('../Schema/Notification.js', () => {
    class Notification {
        constructor(data) {
            Object.assign(this, data);
        }
        save() {
            Notification.saved.push(this);
            return Promise.resolve(this);
        }
    }
    Notification.saved = [];
    return { default: Notification };
});

vi.mock('../utils/notify.js', () => ({
    emitNotification: vi.fn(),
}));

vi.mock('../services/notification-email.service.js', async importOriginal => ({
    ...await importOriginal(),
    deliverNotificationEmail: vi.fn(),
}));

import BlockedUser from '../Schema/BlockedUser.js';
import Follow from '../Schema/Follow.js';
import Notification from '../Schema/Notification.js';
import User from '../Schema/User.js';
import { deliverNotificationEmail } from '../services/notification-email.service.js';
import { emitNotification } from '../utils/notify.js';
import { followUser, getFollowers, getFollowing } from './follow.controller.js';

const FOLLOWER = '64b000000000000000000001';
const TARGET = '64b000000000000000000002';
const SOMEONE_ELSE = '64b000000000000000000003';

const targetUser = { _id: TARGET, account_status: { status: 'active' } };

const runFollowUser = async (userId, targetId) => {
    let statusCode = 200;
    let body;
    const res = {
        status(code) {
            statusCode = code;
            return res;
        },
        json(payload) {
            body = payload;
            return res;
        },
    };
    await followUser({ user: userId, body: { user_id: targetId } }, res);
    return { statusCode, body };
};

// Answers BlockedUser.exists the way MongoDB would if these [blocker, blocked] pairs were stored.
const storeBlocks = (...pairs) => {
    const value = (v) => (v !== null && typeof v === 'object' && '$eq' in v ? v.$eq : v);
    BlockedUser.exists.mockImplementation(async ({ $or }) => {
        const found = pairs.some(([blocker, blocked]) =>
            $or.some((clause) => value(clause.blocker) === blocker && value(clause.blocked) === blocked));
        return found ? { _id: 'block' } : null;
    });
};

const expectNoFollow = () => {
    expect(Follow.saved).toHaveLength(0);
    expect(User.findByIdAndUpdate).not.toHaveBeenCalled();
    expect(Notification.saved).toHaveLength(0);
    expect(deliverNotificationEmail).not.toHaveBeenCalled();
};

describe('followUser and blocks', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        Follow.saved.length = 0;
        Notification.saved.length = 0;
        User.findById.mockReturnValue({ select: () => Promise.resolve(targetUser) });
        User.findByIdAndUpdate.mockResolvedValue({});
        Follow.findOne.mockResolvedValue(null);
        storeBlocks();
    });

    it('follows, notifies and emails when neither user has blocked the other', async () => {
        // A block between other people doesn't matter.
        storeBlocks([TARGET, SOMEONE_ELSE], [SOMEONE_ELSE, FOLLOWER]);

        const res = await runFollowUser(FOLLOWER, TARGET);

        expect(res).toEqual({ statusCode: 200, body: { followed: true } });
        expect(BlockedUser.exists).toHaveBeenCalledWith({
            $or: [
                { blocker: FOLLOWER, blocked: { $eq: TARGET } },
                { blocker: { $eq: TARGET }, blocked: FOLLOWER },
            ],
        });
        expect(Follow.saved).toEqual([expect.objectContaining({ follower: FOLLOWER, following: TARGET })]);
        expect(User.findByIdAndUpdate).toHaveBeenCalledWith(FOLLOWER, {
            $inc: { 'account_info.total_following': 1 },
        });
        expect(User.findByIdAndUpdate).toHaveBeenCalledWith(TARGET, {
            $inc: { 'account_info.total_followers': 1 },
        });
        expect(Notification.saved).toEqual([
            expect.objectContaining({ type: 'follow', notification_for: TARGET, user: FOLLOWER }),
        ]);
        expect(deliverNotificationEmail).toHaveBeenCalledWith(
            { type: 'follow', notification_for: TARGET, user: FOLLOWER },
            { recipient: targetUser },
        );
    });

    it('still follows and delivers independently configured email when in-app is off', async () => {
        const recipient = { ...targetUser, notification_preferences: { follow: { in_app: false, email: true } } };
        User.findById.mockReturnValue({ select: () => Promise.resolve(recipient) });

        expect(await runFollowUser(FOLLOWER, TARGET)).toEqual({ statusCode: 200, body: { followed: true } });
        expect(Follow.saved).toHaveLength(1);
        expect(User.findById).toHaveBeenCalledTimes(1);
        expect(Notification.saved).toHaveLength(0);
        expect(emitNotification).not.toHaveBeenCalled();
        expect(deliverNotificationEmail).toHaveBeenCalledWith(
            { type: 'follow', notification_for: TARGET, user: FOLLOWER },
            { recipient },
        );
    });

    it.each([
        ['the target has blocked the follower', [TARGET, FOLLOWER]],
        ['the follower has blocked the target', [FOLLOWER, TARGET]],
    ])('refuses with 403 when %s, with no notification or email', async (_label, block) => {
        storeBlocks(block);

        const res = await runFollowUser(FOLLOWER, TARGET);

        expect(res).toEqual({ statusCode: 403, body: { error: 'Cannot follow this user' } });
        expectNoFollow();
    });

    it('refuses before the already-following shortcut', async () => {
        storeBlocks([TARGET, FOLLOWER]);
        Follow.findOne.mockResolvedValue({ follower: FOLLOWER, following: TARGET });

        const res = await runFollowUser(FOLLOWER, TARGET);

        expect(res).toEqual({ statusCode: 403, body: { error: 'Cannot follow this user' } });
        expectNoFollow();
    });

    it('returns 400 when user_id is missing or not a string', async () => {
        for (const badId of [undefined, null, '', 123, { $ne: null }]) {
            const res = await runFollowUser(FOLLOWER, badId);
            expect(res).toEqual({ statusCode: 400, body: { error: 'User ID is required' } });
        }
        expect(User.findById).not.toHaveBeenCalled();
        expect(BlockedUser.exists).not.toHaveBeenCalled();
        expectNoFollow();
    });

    it('still answers 404 for a user that does not exist', async () => {
        User.findById.mockReturnValue({ select: () => Promise.resolve(null) });

        const res = await runFollowUser(FOLLOWER, TARGET);

        expect(res).toEqual({ statusCode: 404, body: { error: 'User not found' } });
        expectNoFollow();
    });
});

describe('getFollowers and getFollowing with deleted users', () => {
    const mockFollowQuery = (docs) => {
        const chain = {
            populate: vi.fn().mockReturnThis(),
            sort: vi.fn().mockReturnThis(),
            skip: vi.fn().mockReturnThis(),
            limit: vi.fn().mockReturnThis(),
            select: vi.fn().mockResolvedValue(docs),
        };
        Follow.find.mockReturnValue(chain);
        return chain;
    };

    const runList = async (handler, body) => {
        let statusCode = 200;
        let payload;
        const res = {
            status(code) {
                statusCode = code;
                return res;
            },
            json(data) {
                payload = data;
                return res;
            },
        };
        await handler({ body }, res);
        return { statusCode, body: payload };
    };

    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('getFollowers skips Follow records whose populated follower is null', async () => {
        const activeDate = new Date('2026-01-02T00:00:00Z');
        mockFollowQuery([
            {
                follower: {
                    toObject: () => ({
                        _id: FOLLOWER,
                        personal_info: { fullname: 'Ada Lovelace', username: 'ada', profile_img: '' },
                    }),
                },
                followedAt: activeDate,
            },
            { follower: null, followedAt: new Date('2026-01-01T00:00:00Z') },
        ]);

        const res = await runList(getFollowers, { user_id: TARGET, page: 1 });

        expect(res).toEqual({
            statusCode: 200,
            body: {
                users: [
                    {
                        _id: FOLLOWER,
                        personal_info: { fullname: 'Ada Lovelace', username: 'ada', profile_img: '' },
                        followedAt: activeDate,
                    },
                ],
            },
        });
    });

    it('getFollowing skips Follow records whose populated following user is null', async () => {
        const activeDate = new Date('2026-01-02T00:00:00Z');
        mockFollowQuery([
            { following: null, followedAt: new Date('2026-01-01T00:00:00Z') },
            {
                following: {
                    toObject: () => ({
                        _id: TARGET,
                        personal_info: { fullname: 'Grace Hopper', username: 'grace', profile_img: '' },
                    }),
                },
                followedAt: activeDate,
            },
        ]);

        const res = await runList(getFollowing, { user_id: FOLLOWER, page: 1 });

        expect(res).toEqual({
            statusCode: 200,
            body: {
                users: [
                    {
                        _id: TARGET,
                        personal_info: { fullname: 'Grace Hopper', username: 'grace', profile_img: '' },
                        followedAt: activeDate,
                    },
                ],
            },
        });
    });
});
