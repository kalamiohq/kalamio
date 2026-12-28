import { describe, it, expect } from 'vitest';
import { appendMessage, hasHistoryGap, mergeNewestMessages } from './chat-messages';

const msg = (id, extra = {}) => ({ _id: id, ...extra });

describe('hasHistoryGap', () => {
  it('is false when the page overlaps what is on screen', () => {
    expect(hasHistoryGap([msg('a'), msg('b')], [msg('b'), msg('c')])).toBe(false);
  });

  it('is true when the page shares nothing with what is on screen', () => {
    expect(hasHistoryGap([msg('a'), msg('b')], [msg('x'), msg('y')])).toBe(true);
  });

  it('is false when either side is empty', () => {
    expect(hasHistoryGap([], [msg('a')])).toBe(false);
    expect(hasHistoryGap([msg('a')], [])).toBe(false);
  });
});

describe('mergeNewestMessages', () => {
  it('adds unknown messages to the end, keeping older history', () => {
    const merged = mergeNewestMessages([msg('a'), msg('b')], [msg('b'), msg('c')]);
    expect(merged.map((m) => m._id)).toEqual(['a', 'b', 'c']);
  });

  it('takes the fresh copy of a known message, so missed read receipts land', () => {
    const merged = mergeNewestMessages(
      [msg('a', { read: false })],
      [msg('a', { read: true })],
    );
    expect(merged).toEqual([msg('a', { read: true })]);
  });

  it('is a no-op in content when nothing changed', () => {
    const current = [msg('a'), msg('b')];
    expect(mergeNewestMessages(current, [msg('a'), msg('b')])).toEqual(current);
  });

  it('replaces the list across a gap, instead of hiding the hole', () => {
    const merged = mergeNewestMessages([msg('a')], [msg('x'), msg('y')]);
    expect(merged.map((m) => m._id)).toEqual(['x', 'y']);
  });
  it('keeps chronological order when a live message arrives before reconnect history resolves', () => {
    const a = msg('a', { sentAt: '2026-12-26T10:00:00.000Z' });
    const b = msg('b', { sentAt: '2026-12-26T10:02:00.000Z' });
    const c = msg('c', { sentAt: '2026-12-26T10:04:00.000Z' });

    const current = appendMessage([a], c);
    const merged = mergeNewestMessages(current, [a, b, c]);

    expect(merged).toEqual([a, b, c]);
  });

  it('preserves live messages missing from the reconnect response', () => {
    const a = msg('a', { sentAt: '2026-12-26T10:00:00.000Z' });
    const b = msg('b', { sentAt: '2026-12-26T10:02:00.000Z' });
    const c = msg('c', { sentAt: '2026-12-26T10:04:00.000Z' });

    const current = appendMessage([a], c);
    const merged = mergeNewestMessages(current, [a, b]);

    expect(merged).toEqual([a, b, c]);
  });

  it('keeps repeated reconnect merges ordered and free of duplicates', () => {
    const a = msg('a', { sentAt: '2026-12-26T10:00:00.000Z' });
    const b = msg('b', { sentAt: '2026-12-26T10:02:00.000Z' });
    const c = msg('c', { sentAt: '2026-12-26T10:04:00.000Z' });

    const newest = [a, b, c];
    const merged = mergeNewestMessages([a, c], newest);
    const mergedAgain = mergeNewestMessages(merged, newest);

    expect(mergedAgain).toEqual([a, b, c]);
    expect(mergedAgain).toEqual(merged);
  });

  it('retains older history and applies fresh read receipts while reordering', () => {
    const older = msg('older', { sentAt: '2026-12-26T09:58:00.000Z' });
    const a = msg('a', { sentAt: '2026-12-26T10:00:00.000Z', read: false });
    const b = msg('b', { sentAt: '2026-12-26T10:02:00.000Z' });
    const c = msg('c', { sentAt: '2026-12-26T10:04:00.000Z' });
    const freshA = { ...a, read: true };

    const merged = mergeNewestMessages([older, a, c], [freshA, b, c]);

    expect(merged).toEqual([older, freshA, b, c]);
  });
});

describe('appendMessage', () => {
  it('appends a new message', () => {
    expect(appendMessage([msg('a')], msg('b')).map((m) => m._id)).toEqual(['a', 'b']);
  });

  it('skips a message a reload already brought in', () => {
    const current = [msg('a'), msg('b')];
    expect(appendMessage(current, msg('b'))).toBe(current);
  });
});
