import { describe, expect, it } from 'vitest';
import { getNotificationEmailDailyLimit, isNotificationEmailEnabled } from './notification-email.service.js';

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
        expect(getNotificationEmailDailyLimit(undefined)).toBe(100);
        expect(getNotificationEmailDailyLimit('not-a-number')).toBe(100);
    });

    it('accepts zero to disable activity email and positive configured limits', () => {
        expect(getNotificationEmailDailyLimit('0')).toBe(0);
        expect(getNotificationEmailDailyLimit('25')).toBe(25);
    });

    it('rejects negative limits in favour of the safe default', () => {
        expect(getNotificationEmailDailyLimit('-1')).toBe(100);
    });
});
