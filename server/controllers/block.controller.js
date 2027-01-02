import BlockedUser from '../Schema/BlockedUser.js';
import Follow from '../Schema/Follow.js';
import User from '../Schema/User.js';

/**
 * POST /api/v1/block-user
 * Block a user. Removes follows in both directions.
 */
export const blockUser = async (req, res) => {
    try {
        const user_id = req.user;
        const { user_id: target_id } = req.body;

        if (!target_id || typeof target_id !== 'string') {
            return res.status(400).json({ error: "User ID is required" });
        }

        if (user_id === target_id) {
            return res.status(400).json({ error: "You cannot block yourself" });
        }

        // Create block relationship
        await new BlockedUser({ blocker: user_id, blocked: target_id }).save();

        // Remove follows in both directions individually so we know exactly which direction(s) existed
        const [userFollowedRes, targetFollowedRes] = await Promise.allSettled([
            Follow.findOneAndDelete({ follower: user_id, following: target_id }),
            Follow.findOneAndDelete({ follower: target_id, following: user_id }),
        ]);

        const updateOps = [];
        if (userFollowedRes.status === 'fulfilled' && userFollowedRes.value) {
            updateOps.push(
                User.findByIdAndUpdate(user_id, { $inc: { "account_info.total_following": -1 } }),
                User.findByIdAndUpdate(target_id, { $inc: { "account_info.total_followers": -1 } }),
            );
        }
        if (targetFollowedRes.status === 'fulfilled' && targetFollowedRes.value) {
            updateOps.push(
                User.findByIdAndUpdate(target_id, { $inc: { "account_info.total_following": -1 } }),
                User.findByIdAndUpdate(user_id, { $inc: { "account_info.total_followers": -1 } }),
            );
        }

        if (updateOps.length) await Promise.all(updateOps);

        const rejected = [userFollowedRes, targetFollowedRes].find((r) => r.status === 'rejected');
        if (rejected) {
            throw rejected.reason;
        }

        return res.status(200).json({ blocked: true });

    } catch (err) {
        // Handle duplicate key error (already blocked)
        if (err.code === 11000) {
            return res.status(409).json({ error: "User is already blocked" });
        }
        console.error('[Block] blockUser failed:', err.message);
        return res.status(500).json({ error: err.message });
    }
};

/**
 * POST /api/v1/unblock-user
 * Unblock a user.
 */
export const unblockUser = async (req, res) => {
    try {
        const user_id = req.user;
        const { user_id: target_id } = req.body;

        if (!target_id || typeof target_id !== 'string') {
            return res.status(400).json({ error: "User ID is required" });
        }

        const result = await BlockedUser.findOneAndDelete({ blocker: user_id, blocked: target_id });

        if (!result) {
            return res.status(404).json({ error: "Block not found" });
        }

        return res.status(200).json({ blocked: false });

    } catch (err) {
        console.error('[Block] unblockUser failed:', err.message);
        return res.status(500).json({ error: err.message });
    }
};

/**
 * POST /api/v1/blocked-users
 * Get paginated list of blocked users.
 */
export const getBlockedUsers = async (req, res) => {
    try {
        const user_id = req.user;
        const { page = 1 } = req.body;
        const maxLimit = 10;

        const blockedUsers = await BlockedUser.find({ blocker: user_id })
            .populate("blocked", "personal_info.fullname personal_info.username personal_info.profile_img")
            .sort({ blockedAt: -1 })
            .skip((page - 1) * maxLimit)
            .limit(maxLimit)
            .select("blocked blockedAt");

        const results = blockedUsers
            .filter(b => b.blocked)
            .map(b => ({
                ...b.blocked.toObject(),
                blockedAt: b.blockedAt
            }));

        return res.status(200).json({ users: results });

    } catch (err) {
        console.error('[Block] getBlockedUsers failed:', err.message);
        return res.status(500).json({ error: err.message });
    }
};

/**
 * POST /api/v1/blocked-users-count
 * Count total blocked users for the current user.
 */
export const getBlockedUsersCount = async (req, res) => {
    try {
        const user_id = req.user;

        const count = await BlockedUser.countDocuments({ blocker: user_id });
        return res.status(200).json({ totalDocs: count });

    } catch (err) {
        console.error('[Block] getBlockedUsersCount failed:', err.message);
        return res.status(500).json({ error: err.message });
    }
};

/**
 * POST /api/v1/is-blocked
 * Check if a block exists in either direction between current user and target.
 */
export const isBlocked = async (req, res) => {
    try {
        const user_id = req.user;
        const { user_id: target_id } = req.body;

        if (!target_id || typeof target_id !== 'string') {
            return res.status(400).json({ error: "User ID is required" });
        }

        // Check if current user blocked the target
        const blockedByMe = await BlockedUser.exists({ blocker: user_id, blocked: target_id });
        if (blockedByMe) {
            return res.status(200).json({ is_blocked: true, direction: 'blocker' });
        }

        // Check if target blocked the current user
        const blockedByThem = await BlockedUser.exists({ blocker: target_id, blocked: user_id });
        if (blockedByThem) {
            return res.status(200).json({ is_blocked: true, direction: 'blocked' });
        }

        return res.status(200).json({ is_blocked: false, direction: null });

    } catch (err) {
        console.error('[Block] isBlocked failed:', err.message);
        return res.status(500).json({ error: err.message });
    }
};
