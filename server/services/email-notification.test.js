import { describe, expect, it, vi } from 'vitest';

const { sendMail } = vi.hoisted(() => ({ sendMail: vi.fn().mockResolvedValue({ messageId: 'test-message' }) }));
vi.mock('nodemailer', () => ({ default: { createTransport: () => ({ sendMail }) } }));

import { sendNotificationEmail } from './email.service.js';

describe('sendNotificationEmail', () => {
    it('sends a branded HTML and plain-text email with both required links', async () => {
        await sendNotificationEmail({
            to: 'reader@example.com',
            subject: 'New comment',
            heading: 'New comment on your post',
            message: 'A reader commented on your post.',
            contentUrl: 'https://kalamio.com/blog/example',
            settingsUrl: 'https://kalamio.com/settings/notification-preferences',
        });

        const mail = sendMail.mock.calls[0][0];
        expect(mail.to).toBe('reader@example.com');
        expect(mail.subject).toBe('New comment — Kalamio');
        expect(mail.html).toContain('href="https://kalamio.com/blog/example"');
        expect(mail.html).toContain('href="https://kalamio.com/settings/notification-preferences"');
        expect(mail.text).toContain('View on Kalamio: https://kalamio.com/blog/example');
        expect(mail.text).toContain('Notification settings: https://kalamio.com/settings/notification-preferences');
    });

    it('escapes link attributes before inserting URLs into HTML', async () => {
        sendMail.mockClear();
        await sendNotificationEmail({
            to: 'reader@example.com',
            subject: 'New comment',
            heading: 'New comment',
            message: 'A reader commented.',
            contentUrl: 'https://kalamio.com/?q="unsafe"',
            settingsUrl: 'https://kalamio.com/settings',
        });
        expect(sendMail.mock.calls[0][0].html).toContain('q=&quot;unsafe&quot;');
    });
});
