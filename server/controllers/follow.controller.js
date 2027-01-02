import Follow from '../Schema/Follow.js';
import User from '../Schema/User.js';
import BlockedUser from '../Schema/BlockedUser.js';
import Notification from '../Schema/Notification.js';
import { emitNotification } from '../utils/notify.js';
import { deliverNotificationEmail, isNotificationInAppEnabled } from '../services/notification-email.service.js';

/**
 * POST /api/follow
 * Follow a user. One-way, instant, no approval needed.
 */
export const followUser = async (req, res) => {
    try {
        const follower_id = req.user;
        const { user_id } = req.body;

        if (!user_id || typeof user_id !== 'string') {
            return res.status(400).json({ error: "User ID is required" });
        }

        if (follower_id === user_id) {
            return res.status(400).json({ error: "You cannot follow yourself" });
        }

        // Verify target user exists, and that neither user has blocked the other. Blocking removes
        // follows in both directions (block.controller.js) and the block dialog says "They won't be
        // able to follow you", so a block in either direction also stops a new follow. Both lookups
        // run at once to keep this to one round trip.
        const [targetUser, blocked] = await Promise.all([
            User.findById(user_id).select("_id personal_info.email account_status.status notification_preferences"),
            BlockedUser.exists({
                $or: [
                    { blocker: follower_id, blocked: { $eq: user_id } },
                    { blocker: { $eq: user_id }, blocked: follower_id }
                ]
            }),
        ]);
        if (!targetUser) {
            return res.status(404).json({ error: "User not found" });
        }
        if (blocked) {
            return res.status(403).json({ error: "Cannot follow this user" });
        }

        // Idempotent: if already following, return success
        const existing = await Follow.findOne({ follower: follower_id, following: user_id });
        if (existing) {
            return res.status(200).json({ followed: true });
        }

        // Create follow relationship
        await new Follow({ follower: follower_id, following: user_id }).save();

        // Update counters atomically
        await Promise.all([
            User.findByIdAndUpdate(follower_id, { $inc: { "account_info.total_following": 1 } }),
            User.findByIdAndUpdate(user_id, { $inc: { "account_info.total_followers": 1 } })
        ]);

        const notification = {
            type: "follow",
            notification_for: user_id,
            user: follower_id,
        };
        try {
            if (isNotificationInAppEnabled(targetUser.notification_preferences, notification.type)) {
                void new Notification(notification).save()
                    .then(() => emitNotification(req, user_id, { type: "follow" }))
                    .catch(err => console.error('[Follow] Notification error:', err.message));
            }
        } catch (err) {
            console.error('[Follow] Notification error:', err.message);
        }
        await deliverNotificationEmail(notification, { recipient: targetUser });

        return res.status(200).json({ followed: true });

    } catch (err) {
        // Handle duplicate key error (race condition)
        if (err.code === 11000) {
            return res.status(200).json({ followed: true });
        }
        console.error('[Follow] followUser failed:', err.message);
        return res.status(500).json({ error: err.message });
    }
};

/**
 * POST /api/unfollow
 * Unfollow a user.
 */
export const unfollowUser = async (req, res) => {
    try {
        const follower_id = req.user;
        const { user_id } = req.body;

        if (!user_id) {
            return res.status(400).json({ error: "User ID is required" });
        }

        const result = await Follow.findOneAndDelete({ follower: follower_id, following: user_id });

        if (!result) {
            // Already not following — idempotent
            return res.status(200).json({ followed: false });
        }

        // Update counters atomically
        await Promise.all([
            User.findByIdAndUpdate(follower_id, { $inc: { "account_info.total_following": -1 } }),
            User.findByIdAndUpdate(user_id, { $inc: { "account_info.total_followers": -1 } })
        ]);

        // Remove the follow notification
        Notification.findOneAndDelete({ type: "follow", notification_for: user_id, user: follower_id })
            .catch(err => console.error('[Follow] Notification cleanup error:', err.message));

        return res.status(200).json({ followed: false });

    } catch (err) {
        console.error('[Follow] unfollowUser failed:', err.message);
        return res.status(500).json({ error: err.message });
    }
};

/**
 * POST /api/is-following
 * Check if logged-in user follows a target user.
 */
export const isFollowing = async (req, res) => {
    try {
        const follower_id = req.user;
        const { user_id } = req.body;

        if (!user_id) {
            return res.status(400).json({ error: "User ID is required" });
        }

        const exists = await Follow.exists({ follower: follower_id, following: user_id });

        return res.status(200).json({ following: !!exists });

    } catch (err) {
        console.error('[Follow] isFollowing failed:', err.message);
        return res.status(500).json({ error: err.message });
    }
};

/**
 * POST /api/followers
 * Get paginated list of a user's followers.
 */
export const getFollowers = async (req, res) => {
    try {
        const { user_id, page = 1 } = req.body;
        const maxLimit = 15;

        if (!user_id) {
            return res.status(400).json({ error: "User ID is required" });
        }

        const followers = await Follow.find({ following: user_id })
            .populate("follower", "personal_info.fullname personal_info.username personal_info.profile_img")
            .sort({ followedAt: -1 })
            .skip((page - 1) * maxLimit)
            .limit(maxLimit)
            .select("follower followedAt");

        const results = followers
            .filter(f => f.follower)
            .map(f => ({
                ...f.follower.toObject(),
                followedAt: f.followedAt
            }));

        return res.status(200).json({ users: results });

    } catch (err) {
        console.error('[Follow] getFollowers failed:', err.message);
        return res.status(500).json({ error: err.message });
    }
};

/**
 * POST /api/followers-count
 * Count a user's followers.
 */
export const getFollowersCount = async (req, res) => {
    try {
        const { user_id } = req.body;

        if (!user_id) {
            return res.status(400).json({ error: "User ID is required" });
        }

        const count = await Follow.countDocuments({ following: user_id });
        return res.status(200).json({ totalDocs: count });

    } catch (err) {
        console.error('[Follow] getFollowersCount failed:', err.message);
        return res.status(500).json({ error: err.message });
    }
};

/**
 * POST /api/following
 * Get paginated list of who a user follows.
 */
export const getFollowing = async (req, res) => {
    try {
        const { user_id, page = 1 } = req.body;
        const maxLimit = 15;

        if (!user_id) {
            return res.status(400).json({ error: "User ID is required" });
        }

        const following = await Follow.find({ follower: user_id })
            .populate("following", "personal_info.fullname personal_info.username personal_info.profile_img")
            .sort({ followedAt: -1 })
            .skip((page - 1) * maxLimit)
            .limit(maxLimit)
            .select("following followedAt");

        const results = following
            .filter(f => f.following)
            .map(f => ({
                ...f.following.toObject(),
                followedAt: f.followedAt
            }));

        return res.status(200).json({ users: results });

    } catch (err) {
        console.error('[Follow] getFollowing failed:', err.message);
        return res.status(500).json({ error: err.message });
    }
};

/**
 * POST /api/following-count
 * Count how many users someone follows.
 */
export const getFollowingCount = async (req, res) => {
    try {
        const { user_id } = req.body;

        if (!user_id) {
            return res.status(400).json({ error: "User ID is required" });
        }

        const count = await Follow.countDocuments({ follower: user_id });
        return res.status(200).json({ totalDocs: count });

    } catch (err) {
        console.error('[Follow] getFollowingCount failed:', err.message);
        return res.status(500).json({ error: err.message });
    }
};

/**
 * POST /api/follow-feed
 * Get blogs from users the logged-in user follows (personalized feed).
 */
export const followFeed = async (req, res) => {
    try {
        const user_id = req.user;
        const { page = 1 } = req.body;
        const maxLimit = 5;

        // Get all user IDs this person follows
        const followDocs = await Follow.find({ follower: user_id }).select("following").lean();
        const followingIds = followDocs.map(f => f.following);

        if (followingIds.length === 0) {
            return res.status(200).json({ blogs: [] });
        }

        // Import Post dynamically to avoid circular deps (it's already cached by mongoose)
        const Post = (await import('../Schema/Post.js')).default;

        const blogs = await Post.find({ author: { $in: followingIds }, draft: false })
            .populate("author", "personal_info.profile_img personal_info.username personal_info.fullname")
            .sort({ publishedAt: -1 })
            .select("blog_id title des banner activity tags readTime publishedAt type text_content images poll edited author")
            .skip((page - 1) * maxLimit)
            .limit(maxLimit);

        return res.status(200).json({ blogs });

    } catch (err) {
        console.error('[Follow] followFeed failed:', err.message);
        return res.status(500).json({ error: err.message });
    }
};

/**
 * POST /api/follow-feed-count
 * Count total blogs in the follow feed.
 */
export const followFeedCount = async (req, res) => {
    try {
        const user_id = req.user;

        const followDocs = await Follow.find({ follower: user_id }).select("following").lean();
        const followingIds = followDocs.map(f => f.following);

        if (followingIds.length === 0) {
            return res.status(200).json({ totalDocs: 0 });
        }

        const Post = (await import('../Schema/Post.js')).default;
        const count = await Post.countDocuments({ author: { $in: followingIds }, draft: false });

        return res.status(200).json({ totalDocs: count });

    } catch (err) {
        console.error('[Follow] followFeedCount failed:', err.message);
        return res.status(500).json({ error: err.message });
    }
};

/**
 * POST /api/is-following-back
 * Check if a target user follows the logged-in user back (for "Follows you" badge).
 */
export const isFollowingBack = async (req, res) => {
    try {
        const current_user_id = req.user;
        const { user_id } = req.body;

        if (!user_id) {
            return res.status(400).json({ error: "User ID is required" });
        }

        const exists = await Follow.exists({ follower: user_id, following: current_user_id });

        return res.status(200).json({ follows_you: !!exists });

    } catch (err) {
        console.error('[Follow] isFollowingBack failed:', err.message);
        return res.status(500).json({ error: err.message });
    }
};

/**
 * POST /api/v1/batch-follow-status
 * Batch check follow status for multiple users.
 * Returns which users the logged-in user follows and which follow back.
 */
export const batchFollowStatus = async (req, res) => {
    try {
        const current_user_id = req.user;
        const { user_ids } = req.body;

        if (!user_ids || !Array.isArray(user_ids) || user_ids.length === 0) {
            return res.status(200).json({ following: [], followers: [] });
        }

        // Cap at 20 to prevent abuse
        const ids = user_ids.slice(0, 20);

        const [followingDocs, followerDocs] = await Promise.all([
            // Which of these users does the current user follow?
            Follow.find({ follower: current_user_id, following: { $in: ids } }).select("following").lean(),
            // Which of these users follow the current user back?
            Follow.find({ follower: { $in: ids }, following: current_user_id }).select("follower").lean(),
        ]);

        return res.status(200).json({
            following: followingDocs.map(d => d.following.toString()),
            followers: followerDocs.map(d => d.follower.toString()),
        });

    } catch (err) {
        console.error('[Follow] batchFollowStatus failed:', err.message);
        return res.status(500).json({ error: err.message });
    }
};
