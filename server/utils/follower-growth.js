// Month buckets for the follower growth chart. Everything is in UTC, because
// $dateToString groups follows by their UTC month.
const MONTHS_SHOWN = 6;

const monthStart = (now, monthsBack) =>
    new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - monthsBack, 1));

/** First instant of the oldest month on the chart. */
export const getWindowStart = (now) => monthStart(now, MONTHS_SHOWN - 1);

/**
 * Turns the grouped rows ({ _id: 'YYYY-MM', count }) into one entry per month,
 * oldest first, with 0 for months that have no follows.
 */
export const fillMonths = (rows, now) => {
    const counts = new Map(rows.map(({ _id, count }) => [_id, count]));

    return Array.from({ length: MONTHS_SHOWN }, (_, i) => {
        const month = monthStart(now, MONTHS_SHOWN - 1 - i).toISOString().slice(0, 7);
        return { month, count: counts.get(month) ?? 0 };
    });
};
