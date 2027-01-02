import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../Schema/BlockedUser.js', () => {
    class BlockedUser {
        constructor(data) {
            Object.assign(this, data);
        }
        save() {
            return Promise.resolve(this);
        }
    }
    BlockedUser.findOneAndDelete = vi.fn();
    BlockedUser.exists = vi.fn();
    BlockedUser.find = vi.fn();
    return { default: BlockedUser };
});

vi.mock('../Schema/Follow.js', () => ({
    default: {
        findOneAndDelete: vi.fn(),
    },
}));

vi.mock('../Schema/User.js', () => ({
    default: {
        findByIdAndUpdate: vi.fn().mockResolvedValue({}),
    },
}));

import BlockedUser from '../Schema/BlockedUser.js';
import Follow from '../Schema/Follow.js';
import User from '../Schema/User.js';
import { blockUser, getBlockedUsers, isBlocked, unblockUser } from './block.controller.js';

const runHandler = async (handler, userId, targetId) => {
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
    await handler({ user: userId, body: { user_id: targetId } }, res);
    return { statusCode, body };
};

const runBlockUser = (userId, targetId) => runHandler(blockUser, userId, targetId);

describe('blockUser follow count updates', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        User.findByIdAndUpdate.mockResolvedValue({});
    });

    it('returns 400 when target_id is missing or not a string', async () => {
        for (const badId of [undefined, null, '', 123, { $ne: null }]) {
            const res = await runBlockUser('user-a', badId);
            expect(res).toEqual({ statusCode: 400, body: { error: 'User ID is required' } });
        }
        expect(Follow.findOneAndDelete).not.toHaveBeenCalled();
        expect(User.findByIdAndUpdate).not.toHaveBeenCalled();
    });

    it('does not decrement any counts when neither user follows the other', async () => {
        Follow.findOneAndDelete.mockResolvedValue(null);

        const res = await runBlockUser('user-a', 'user-b');

        expect(res).toEqual({ statusCode: 200, body: { blocked: true } });
        expect(Follow.findOneAndDelete).toHaveBeenCalledTimes(2);
        expect(User.findByIdAndUpdate).not.toHaveBeenCalled();
    });

    it('decrements user_id following and target_id followers when only user_id follows target_id', async () => {
        Follow.findOneAndDelete.mockImplementation(async ({ follower, following }) => {
            if (follower === 'user-a' && following === 'user-b') {
                return { follower: 'user-a', following: 'user-b' };
            }
            return null;
        });

        const res = await runBlockUser('user-a', 'user-b');

        expect(res).toEqual({ statusCode: 200, body: { blocked: true } });
        expect(User.findByIdAndUpdate).toHaveBeenCalledTimes(2);
        expect(User.findByIdAndUpdate).toHaveBeenCalledWith('user-a', {
            $inc: { 'account_info.total_following': -1 },
        });
        expect(User.findByIdAndUpdate).toHaveBeenCalledWith('user-b', {
            $inc: { 'account_info.total_followers': -1 },
        });
    });

    it('decrements target_id following and user_id followers when only target_id follows user_id', async () => {
        Follow.findOneAndDelete.mockImplementation(async ({ follower, following }) => {
            if (follower === 'user-b' && following === 'user-a') {
                return { follower: 'user-b', following: 'user-a' };
            }
            return null;
        });

        const res = await runBlockUser('user-a', 'user-b');

        expect(res).toEqual({ statusCode: 200, body: { blocked: true } });
        expect(User.findByIdAndUpdate).toHaveBeenCalledTimes(2);
        expect(User.findByIdAndUpdate).toHaveBeenCalledWith('user-b', {
            $inc: { 'account_info.total_following': -1 },
        });
        expect(User.findByIdAndUpdate).toHaveBeenCalledWith('user-a', {
            $inc: { 'account_info.total_followers': -1 },
        });
    });

    it('decrements all four directional counters when both users follow each other', async () => {
        Follow.findOneAndDelete.mockImplementation(async ({ follower, following }) => ({
            follower,
            following,
        }));

        const res = await runBlockUser('user-a', 'user-b');

        expect(res).toEqual({ statusCode: 200, body: { blocked: true } });
        expect(User.findByIdAndUpdate).toHaveBeenCalledTimes(4);
        expect(User.findByIdAndUpdate).toHaveBeenCalledWith('user-a', {
            $inc: { 'account_info.total_following': -1 },
        });
        expect(User.findByIdAndUpdate).toHaveBeenCalledWith('user-b', {
            $inc: { 'account_info.total_followers': -1 },
        });
        expect(User.findByIdAndUpdate).toHaveBeenCalledWith('user-b', {
            $inc: { 'account_info.total_following': -1 },
        });
        expect(User.findByIdAndUpdate).toHaveBeenCalledWith('user-a', {
            $inc: { 'account_info.total_followers': -1 },
        });
    });

    it('still decrements counters for a fulfilled deletion when the other delete rejects', async () => {
        Follow.findOneAndDelete.mockImplementation(async ({ follower, following }) => {
            if (follower === 'user-a' && following === 'user-b') {
                return { follower: 'user-a', following: 'user-b' };
            }
            throw new Error('transient db error');
        });

        const res = await runBlockUser('user-a', 'user-b');

        expect(res).toEqual({ statusCode: 500, body: { error: 'transient db error' } });
        expect(User.findByIdAndUpdate).toHaveBeenCalledTimes(2);
        expect(User.findByIdAndUpdate).toHaveBeenCalledWith('user-a', {
            $inc: { 'account_info.total_following': -1 },
        });
        expect(User.findByIdAndUpdate).toHaveBeenCalledWith('user-b', {
            $inc: { 'account_info.total_followers': -1 },
        });
    });
});

describe('unblockUser and isBlocked target_id validation', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('returns 400 without querying DB when target_id is missing or not a string', async () => {
        for (const badId of [undefined, null, '', 123, { $ne: null }]) {
            expect(await runHandler(unblockUser, 'user-a', badId)).toEqual({
                statusCode: 400,
                body: { error: 'User ID is required' },
            });
            expect(await runHandler(isBlocked, 'user-a', badId)).toEqual({
                statusCode: 400,
                body: { error: 'User ID is required' },
            });
        }
        expect(BlockedUser.findOneAndDelete).not.toHaveBeenCalled();
        expect(BlockedUser.exists).not.toHaveBeenCalled();
    });

    it('preserves normal behavior for valid string target_id', async () => {
        BlockedUser.findOneAndDelete.mockResolvedValue({ blocker: 'user-a', blocked: 'user-b' });
        BlockedUser.exists.mockResolvedValueOnce({ _id: 'block-1' });

        expect(await runHandler(unblockUser, 'user-a', 'user-b')).toEqual({
            statusCode: 200,
            body: { blocked: false },
        });
        expect(await runHandler(isBlocked, 'user-a', 'user-b')).toEqual({
            statusCode: 200,
            body: { is_blocked: true, direction: 'blocker' },
        });
    });
});

describe('getBlockedUsers with deleted users', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('skips BlockedUser records whose populated blocked user is null', async () => {
        const blockedAt = new Date('2026-02-01T00:00:00Z');
        const chain = {
            populate: vi.fn().mockReturnThis(),
            sort: vi.fn().mockReturnThis(),
            skip: vi.fn().mockReturnThis(),
            limit: vi.fn().mockReturnThis(),
            select: vi.fn().mockResolvedValue([
                {
                    blocked: {
                        toObject: () => ({
                            _id: 'user-b',
                            personal_info: { fullname: 'Bob', username: 'bob', profile_img: '' },
                        }),
                    },
                    blockedAt,
                },
                { blocked: null, blockedAt: new Date('2026-01-15T00:00:00Z') },
            ]),
        };
        BlockedUser.find.mockReturnValue(chain);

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
        await getBlockedUsers({ user: 'user-a', body: { page: 1 } }, res);

        expect({ statusCode, body }).toEqual({
            statusCode: 200,
            body: {
                users: [
                    {
                        _id: 'user-b',
                        personal_info: { fullname: 'Bob', username: 'bob', profile_img: '' },
                        blockedAt,
                    },
                ],
            },
        });
    });
});
