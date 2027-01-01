import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import bcrypt from 'bcrypt';

vi.mock('../Schema/Otp.js', () => ({
    default: {
        findOneAndUpdate: vi.fn(),
        deleteOne: vi.fn(),
    },
}));

import Otp from '../Schema/Otp.js';
import { AUTH } from '../constants/auth.constants.js';
import { ERRORS } from '../constants/error-messages.js';
import { verifyOtp } from './otp.service.js';

const EMAIL = 'reader@example.com';
const CODE = '482913';
const WRONG_CODE = '111111';
const MAX = AUTH.OTP_MAX_ATTEMPTS;

const invalid = (attemptsLeft) => `${ERRORS.OTP_INVALID} (${attemptsLeft} attempts remaining)`;

let hashedCode;
let stored; // the one record in the stand-in otps collection, or null once it's deleted

const storeOtp = ({ attempts = 0, expiresAt = new Date(Date.now() + AUTH.OTP_EXPIRY_MS) } = {}) => {
    stored = { _id: 'otp-1', email: EMAIL, otp: hashedCode, attempts, expiresAt };
};

const matches = (filter) =>
    stored !== null && Object.entries(filter).every(([field, value]) => stored[field] === value);

const expectRejection = (promise, statusCode, message) =>
    expect(promise).rejects.toMatchObject({ statusCode, message });

describe('verifyOtp', () => {
    beforeAll(async () => {
        hashedCode = await bcrypt.hash(CODE, 4); // the lowest cost bcrypt allows, to keep tests quick
    });

    beforeEach(() => {
        stored = null;
        // Like MongoDB, findOneAndUpdate matches the record and applies the $inc in one step:
        // nothing in it waits between the two.
        Otp.findOneAndUpdate.mockImplementation(async (filter, update, options) => {
            if (!matches(filter)) return null;
            const before = { ...stored };
            for (const [field, by] of Object.entries(update.$inc ?? {})) stored[field] += by;
            return options?.returnDocument === 'after' ? { ...stored } : before;
        });
        Otp.deleteOne.mockImplementation(async (filter) => {
            const deletedCount = matches(filter) ? 1 : 0;
            if (deletedCount) stored = null;
            return { deletedCount };
        });
        vi.spyOn(bcrypt, 'compare');
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('accepts the right code once, then deletes it', async () => {
        storeOtp();

        await expect(verifyOtp(EMAIL, CODE)).resolves.toBe(true);

        expect(Otp.findOneAndUpdate).toHaveBeenCalledWith(
            { email: EMAIL },
            { $inc: { attempts: 1 } },
            { returnDocument: 'after' },
        );
        expect(stored).toBeNull();
        await expectRejection(verifyOtp(EMAIL, CODE), 400, ERRORS.OTP_EXPIRED);
    });

    it('counts a wrong code and says how many attempts are left', async () => {
        storeOtp();

        await expectRejection(verifyOtp(EMAIL, WRONG_CODE), 400, invalid(MAX - 1));

        expect(stored.attempts).toBe(1);
    });

    it('accepts the right code on the last attempt', async () => {
        storeOtp({ attempts: MAX - 1 });

        await expect(verifyOtp(EMAIL, CODE)).resolves.toBe(true);

        expect(stored).toBeNull();
    });

    it('refuses an expired code without comparing it, and deletes it', async () => {
        storeOtp({ expiresAt: new Date(Date.now() - 1000) });

        await expectRejection(verifyOtp(EMAIL, CODE), 400, ERRORS.OTP_EXPIRED);

        expect(bcrypt.compare).not.toHaveBeenCalled();
        expect(stored).toBeNull();
    });

    it('refuses when there is no code for the email', async () => {
        await expectRejection(verifyOtp(EMAIL, CODE), 400, ERRORS.OTP_EXPIRED);

        expect(bcrypt.compare).not.toHaveBeenCalled();
    });

    it('locks the code after the last wrong attempt, even for the right code', async () => {
        storeOtp();

        for (let attemptsLeft = MAX - 1; attemptsLeft >= 0; attemptsLeft--) {
            await expectRejection(verifyOtp(EMAIL, WRONG_CODE), 400, invalid(attemptsLeft));
        }
        await expectRejection(verifyOtp(EMAIL, CODE), 429, ERRORS.OTP_MAX_ATTEMPTS);

        expect(bcrypt.compare).toHaveBeenCalledTimes(MAX);
        expect(stored).toBeNull();
        await expectRejection(verifyOtp(EMAIL, CODE), 400, ERRORS.OTP_EXPIRED);
    });

    it('counts wrong codes sent at the same time one by one, so only the allowed number are compared', async () => {
        storeOtp();
        const sent = 20;

        const results = await Promise.allSettled(
            Array.from({ length: sent }, () => verifyOtp(EMAIL, WRONG_CODE)),
        );

        expect(bcrypt.compare).toHaveBeenCalledTimes(MAX);
        expect(results.every((result) => result.status === 'rejected')).toBe(true);
        const errors = results.map((result) => result.reason);
        const counted = errors.filter((err) => err.statusCode === 400).map((err) => err.message);
        expect(counted.sort()).toEqual(Array.from({ length: MAX }, (_, attemptsLeft) => invalid(attemptsLeft)));
        expect(errors.filter((err) => err.statusCode === 429)).toHaveLength(sent - MAX);
        expect(stored).toBeNull();
    });
});
