// Helpers for a chat's on-screen message list, which is kept oldest-first.

/**
 * True when `newest` (page 1 from the server) shares nothing with what's on screen: more than a
 * full page arrived while the socket was down, so appending it would hide a hole in the history.
 */
export const hasHistoryGap = (current, newest) => {
    if (!current.length || !newest.length) return false;
    const onScreen = new Set(current.map((m) => m._id));
    return !newest.some((m) => onScreen.has(m._id));
};

/**
 * Merge page 1 into the on-screen messages, keeping fresh server copies for
 * read receipts and restoring chronological order when live messages arrive
 * during the request. A gap replaces the list instead.
 */
export const mergeNewestMessages = (current, newest) => {
    if (hasHistoryGap(current, newest)) return newest;

    const merged = new Map(current.map((m) => [m._id, m]));

    for (const message of newest) {
        merged.set(message._id, message);
    }

    return [...merged.values()].sort(
        (a, b) => Date.parse(a.sentAt) - Date.parse(b.sentAt),
    );
};

/** Append a message unless a reload after a reconnect already brought it in. */
export const appendMessage = (current, message) =>
    current.some((m) => m._id === message._id) ? current : [...current, message];
