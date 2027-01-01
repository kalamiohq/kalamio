import crypto from 'crypto';
import bcrypt from 'bcrypt';
import Otp from '../Schema/Otp.js';
import { AUTH } from '../constants/auth.constants.js';
import { ERRORS } from '../constants/error-messages.js';

/**
 * Generates a cryptographically secure 6-digit OTP,
 * hashes it with bcrypt, and stores it in the database.
 *
 * Enforces a 60-second cooldown between OTP requests for the same email.
 * Old OTPs for the email are deleted before creating a new one.
 */
export const generateOtp = async (email) => {
    // Check cooldown — prevent OTP spam
    const existingOtp = await Otp.findOne({ email }).sort({ createdAt: -1 });

    if (existingOtp) {
        const timeSinceCreation = Date.now() - existingOtp.createdAt.getTime();
        if (timeSinceCreation < AUTH.OTP_COOLDOWN_MS) {
            const secondsRemaining = Math.ceil((AUTH.OTP_COOLDOWN_MS - timeSinceCreation) / 1000);
            throw Object.assign(
                new Error(`${ERRORS.OTP_COOLDOWN} (${secondsRemaining}s remaining)`),
                { statusCode: 429 }
            );
        }
    }

    // Delete any existing OTPs for this email
    await Otp.deleteMany({ email });

    // Generate a cryptographically secure 6-digit OTP
    const plainOtp = crypto.randomInt(100_000, 999_999).toString();

    // Hash the OTP before storing (never store plaintext)
    const hashedOtp = await bcrypt.hash(plainOtp, AUTH.SALT_ROUNDS);

    // Store with expiry
    await Otp.create({
        email,
        otp: hashedOtp,
        expiresAt: new Date(Date.now() + AUTH.OTP_EXPIRY_MS),
        attempts: 0,
    });

    // Return the plain OTP for sending via email
    return plainOtp;
};

/**
 * Verifies a user-provided OTP against the hashed OTP in the database.
 *
 * Checks:
 * 1. OTP record exists for the email
 * 2. Max attempts (5) have not been exceeded
 * 3. OTP has not expired
 * 4. OTP matches (bcrypt compare)
 *
 * Every call counts as an attempt, and it's counted before the compare.
 * On success: deletes the OTP record.
 */
export const verifyOtp = async (email, plainOtp) => {
    // Count this attempt in the same atomic update that reads the record. Each call gets its own
    // attempt number, even when several arrive at once, so no more than OTP_MAX_ATTEMPTS calls per
    // code ever reach bcrypt.compare.
    const otpRecord = await Otp.findOneAndUpdate(
        { email },
        { $inc: { attempts: 1 } },
        { returnDocument: 'after' }
    );

    if (!otpRecord) {
        throw Object.assign(
            new Error(ERRORS.OTP_EXPIRED),
            { statusCode: 400 }
        );
    }

    // Check if max attempts exceeded (`attempts` already includes this one)
    if (otpRecord.attempts > AUTH.OTP_MAX_ATTEMPTS) {
        await Otp.deleteOne({ _id: otpRecord._id });
        throw Object.assign(
            new Error(ERRORS.OTP_MAX_ATTEMPTS),
            { statusCode: 429 }
        );
    }

    // Check expiry (belt-and-suspenders — TTL index handles cleanup, but verify in-app too)
    if (otpRecord.expiresAt < new Date()) {
        await Otp.deleteOne({ _id: otpRecord._id });
        throw Object.assign(
            new Error(ERRORS.OTP_EXPIRED),
            { statusCode: 400 }
        );
    }

    // Compare hashed OTP
    const isMatch = await bcrypt.compare(plainOtp, otpRecord.otp);

    if (!isMatch) {
        const attemptsLeft = AUTH.OTP_MAX_ATTEMPTS - otpRecord.attempts;
        throw Object.assign(
            new Error(`${ERRORS.OTP_INVALID} (${attemptsLeft} attempts remaining)`),
            { statusCode: 400 }
        );
    }

    // Success — delete the OTP record
    await Otp.deleteOne({ _id: otpRecord._id });

    return true;
};

/**
 * Deletes all OTP records for a given email.
 * Called after successful verification or when generating a new OTP.
 */
export const deleteOtp = async (email) => {
    await Otp.deleteMany({ email });
};
