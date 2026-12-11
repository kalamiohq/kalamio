import { describe, expect, it } from 'vitest';
import { createInMemoryCooldownStore, getNotificationEmailDailyLimit, isActiveNotificationRecipient, isNotificationEmailEnabled, isSelfNotification } from './notification-email.service.js';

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
