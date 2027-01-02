import { describe, it, expect } from 'vitest';
import { fillMonths, getWindowStart } from './follower-growth.js';

describe('follower growth months', () => {
    const now = new Date('2027-01-02T10:00:00Z');

    it('starts on the 1st, five months back, across a year boundary', () => {
        expect(getWindowStart(now).toISOString()).toBe('2026-08-01T00:00:00.000Z');
    });

    it('returns six months, oldest first, with zeros for quiet months', () => {
        const rows = [{ _id: '2026-12', count: 3 }, { _id: '2026-08', count: 1 }];

        expect(fillMonths(rows, now)).toEqual([
            { month: '2026-08', count: 1 },
            { month: '2026-09', count: 0 },
            { month: '2026-10', count: 0 },
            { month: '2026-11', count: 0 },
            { month: '2026-12', count: 3 },
            { month: '2027-01', count: 0 },
        ]);
    });

    it('does not skip a month on the 31st', () => {
        const months = fillMonths([], new Date('2027-07-31T23:59:59Z')).map((g) => g.month);

        expect(months).toEqual(['2027-02', '2027-03', '2027-04', '2027-05', '2027-06', '2027-07']);
    });
});
