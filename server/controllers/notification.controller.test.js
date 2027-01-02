import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../Schema/Notification.js', () => ({
    default: {
        find: vi.fn(),
        updateMany: vi.fn(),
    },
}));

import Notification from '../Schema/Notification.js';
import { getNotifications } from './notification.controller.js';

const mockRes = () => {
    const res = {};
    res.status = vi.fn(() => res);
    res.json = vi.fn(() => res);
    return res;
};

const makeFindChain = (notifications = []) => {
    const chain = {
        skip: vi.fn(() => chain),
        limit: vi.fn(() => chain),
        populate: vi.fn(() => chain),
        sort: vi.fn(() => chain),
        select: vi.fn(() => Promise.resolve(notifications)),
    };
    return chain;
};

describe('getNotifications pagination offset', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        Notification.updateMany.mockResolvedValue({ modifiedCount: 0 });
    });

    it('clamps skip to 0 when deletedDocCount exceeds the page offset', async () => {
        const chain = makeFindChain([]);
        Notification.find.mockReturnValue(chain);

        const req = {
            user: 'user-1',
            body: { page: 1, filter: 'all', deletedDocCount: 3 },
        };
        const res = mockRes();

        getNotifications(req, res);

        await vi.waitFor(() => {
            expect(res.status).toHaveBeenCalledWith(200);
            expect(res.json).toHaveBeenCalledWith({ notifications: [] });
        });

        expect(chain.skip).toHaveBeenCalledWith(0);
        expect(chain.limit).toHaveBeenCalledWith(10);
    });

    it('clamps skip to 0 when deletedDocCount is larger than a multi-page offset', async () => {
        const chain = makeFindChain([]);
        Notification.find.mockReturnValue(chain);

        const req = {
            user: 'user-1',
            body: { page: 2, filter: 'like', deletedDocCount: 15 },
        };
        const res = mockRes();

        getNotifications(req, res);

        await vi.waitFor(() => {
            expect(res.status).toHaveBeenCalledWith(200);
        });

        expect(Notification.find).toHaveBeenCalledWith({
            notification_for: 'user-1',
            user: { $ne: 'user-1' },
            type: 'like',
        });
        expect(chain.skip).toHaveBeenCalledWith(0);
    });

    it('defaults missing or non-positive page to 1 without producing NaN or negative skip', async () => {
        const chain = makeFindChain([]);
        Notification.find.mockReturnValue(chain);

        const req = {
            user: 'user-1',
            body: { page: 0, filter: 'all' },
        };
        const res = mockRes();

        getNotifications(req, res);

        await vi.waitFor(() => {
            expect(res.status).toHaveBeenCalledWith(200);
        });

        expect(chain.skip).toHaveBeenCalledWith(0);
    });

    it('computes the adjusted skip offset normally when within bounds', async () => {
        const chain = makeFindChain([]);
        Notification.find.mockReturnValue(chain);

        const req = {
            user: 'user-1',
            body: { page: 2, filter: 'all', deletedDocCount: 3 },
        };
        const res = mockRes();

        getNotifications(req, res);

        await vi.waitFor(() => {
            expect(res.status).toHaveBeenCalledWith(200);
        });

        expect(chain.skip).toHaveBeenCalledWith(7);
    });
});
