import TextPost from '../Schema/TextPost.js';
import PollVote from '../Schema/PollVote.js';
import User from '../Schema/User.js';
import Notification from '../Schema/Notification.js';
import Publication from '../Schema/Publication.js';
import { emitNotification, emitBlogUpdate } from '../utils/notify.js';
import {
    deliverNotificationEmail,
    isActiveNotificationRecipient,
    isNotificationEmailEnabled,
    isNotificationInAppEnabled,
    loadNotificationRecipient,
} from '../services/notification-email.service.js';

const MENTION_EMAIL_LIMIT = 5;
import { nanoid } from 'nanoid';
import sanitizeHtml from 'sanitize-html';

const isSamePoll = (storedPoll, incomingPoll) => {
    if (!storedPoll || !incomingPoll) return !storedPoll && !incomingPoll;

    const storedOptions = storedPoll.options || [];
    const incomingOptions = incomingPoll.options || [];

    if ((storedPoll.question || '') !== (incomingPoll.question || '')) {
        return false;
    }
    if (storedOptions.length !== incomingOptions.length) {
        return false;
    }
    return storedOptions.every((opt, index) => (opt.text || '') === (incomingOptions[index].text || ''));
};

const pollHasVotes = (poll) => {
    if (!poll) return false;
    if ((poll.total_votes || 0) > 0) return true;
    return (poll.options || []).some(opt => (opt.votes || 0) > 0);
};

// Create or update a text post
export const createTextPost = async (req, res) => {

    let authorId = req.user;

    let { text_content, images, poll, draft, id, publication } = req.body;

    // `publication` must be an ObjectId string, or null/'' to detach (undefined = unchanged) —
    // same early guard as create-blog so a malformed value can't cast garbage onto the post.
    if (publication != null && publication !== '' &&
        !(typeof publication === 'string' && /^[0-9a-fA-F]{24}$/.test(publication))) {
        return res.status(400).json({ error: "Invalid publication id" });
    }

    // Sanitize text content (strip all HTML)
    text_content = text_content ? sanitizeHtml(text_content, { allowedTags: [], allowedAttributes: {} }) : '';

    // ── Validation ────────────────────────────────
    if (!text_content || !text_content.trim().length) {
        return res.status(403).json({ error: "Text post cannot be empty" });
    }
    if (text_content.length > 9999) {
        return res.status(403).json({ error: "Text post cannot exceed 9,999 characters" });
    }
    if (images && images.length > 4) {
        return res.status(403).json({ error: "Maximum 4 images per text post" });
    }

    // Sanitize poll
    if (poll && poll.options) {
        if (poll.options.length < 2) {
            return res.status(403).json({ error: "Poll must have at least 2 options" });
        }
        if (poll.options.length > 6) {
            return res.status(403).json({ error: "Poll cannot have more than 6 options" });
        }
        poll.options = poll.options.map(opt => ({
            text: sanitizeHtml(opt.text || '', { allowedTags: [], allowedAttributes: {} }),
            votes: 0
        }));
        poll.total_votes = 0;
        poll.question = poll.question ? sanitizeHtml(poll.question, { allowedTags: [], allowedAttributes: {} }) : '';
    }

    // Generate blog_id
    let blog_id = id || ('tp-' + nanoid());

    if(id){

        TextPost.findOne({ blog_id, author: authorId })
        .then(async existingPost => {
            if (!existingPost) return res.status(403).json({ error: "You don't have permission to edit this post" });

            if (!existingPost.draft && draft) {
                return res.status(403).json({ error: "Published posts can't be moved back to drafts" });
            }

            const shouldBeDraft = existingPost.draft ? Boolean(draft) : false;

            let unvotedFilter = {};
            let updateData = {
                text_content,
                images: images || [],
                draft: shouldBeDraft,
                edited: true
            };

            // Omit poll when unchanged so a vote arriving between the read and write isn't
            // overwritten. Once votes exist, reject edits that alter or remove the poll so
            // the tally and PollVote records can't drift apart.
            if (existingPost.poll && isSamePoll(existingPost.poll, poll)) {
                // Leave updateData.poll unset to preserve concurrent votes.
            } else if (existingPost.poll && pollHasVotes(existingPost.poll)) {
                return res.status(400).json({ error: "Cannot edit a poll after votes have been cast" });
            } else if (poll) {
                updateData.poll = poll;
            } else if (existingPost.poll) {
                updateData.$unset = { poll: 1 };
                // Re-check the tally in the write itself so a vote that lands after the read above
                // can't be deleted along with the poll.
                unvotedFilter = {
                    'poll.total_votes': { $not: { $gt: 0 } },
                    'poll.options': { $not: { $elemMatch: { votes: { $gt: 0 } } } },
                };
            }

            // If publishing a draft, update publishedAt to now
            if (existingPost.draft && !shouldBeDraft) {
                updateData.publishedAt = new Date();
            }

            // Handle publication change on update
            if (publication !== undefined) {
                updateData.publication = publication || null;
            }

            const post = await TextPost.findOneAndUpdate({ blog_id, author: authorId, ...unvotedFilter }, updateData);
            if (!post) {
                if (updateData.$unset) return res.status(409).json({ error: "Cannot edit a poll after votes have been cast" });
                return res.status(403).json({ error: "You don't have permission to edit this post" });
            }

            // Text posts don't affect Publication.total_posts (only articles are counted). Their
            // appearance in the cached publication feed is handled by the route's postWriteTags
            // invalidation (see blog.routes.js).

            return res.status(200).json({ id: blog_id });
        })
        .catch(err => {
            return res.status(500).json({ error: err.message });
        })

    } else{
        
        let post = new TextPost({
            text_content,
            images: images || [],
            poll: poll || undefined,
            author: authorId,
            blog_id,
            draft: Boolean(draft),
            publication: publication || undefined,
        })

        try {
            const savedPost = await post.save();
            const actor = await User.findOneAndUpdate({ _id: authorId }, { $push: { blogs: savedPost._id } });

            if (text_content && !draft) {
                try {
                    const usernames = new Set();
                    for (const match of text_content.matchAll(/@(\w[\w.]*)/g)) {
                        let end = match[1].length;
                        while (match[1][end - 1] === '.') end--;
                        usernames.add(match[1].slice(0, end));
                    }
                    if (usernames.size) {
                        const users = await User.find({ "personal_info.username": { $in: [...usernames] } })
                            .select("_id personal_info.username personal_info.email account_status.status notification_preferences");
                        const recipients = users.filter(user => String(user._id) !== String(authorId));
                        const emailJobs = [];
                        for (const recipient of recipients) {
                            const notification = {
                                type: "mention",
                                blog: savedPost._id,
                                notification_for: recipient._id,
                                user: authorId,
                            };
                            if (isNotificationInAppEnabled(recipient.notification_preferences, notification.type)) {
                                new Notification(notification).save()
                                    .then(() => emitNotification(req, recipient._id, { type: "mention" }))
                                    .catch(err => console.error('[Mention] Notification error:', err.message));
                            }
                            if (
                                emailJobs.length < MENTION_EMAIL_LIMIT
                                && isActiveNotificationRecipient(recipient.account_status)
                                && recipient.personal_info?.email
                                && isNotificationEmailEnabled(recipient.notification_preferences, "mention")
                            ) {
                                emailJobs.push(deliverNotificationEmail(notification, { actor, recipient, post: savedPost }));
                            }
                        }
                        await Promise.all(emailJobs);
                    }
                } catch (err) {
                    console.error('[Mention] Notification error:', err.message);
                }
            }
            return res.status(200).json({ id: savedPost.blog_id });
        } catch (err) {
            console.error('[TextPost] Failed to create post:', err.message);
            return res.status(500).json({ error: err.message });
        }

    }

};

// Vote on a poll option in a text post
export const votePoll = (req, res) => {
    const user_id = req.user;
    const { blog_id, option_index } = req.body;

    if (blog_id === undefined || option_index === undefined) {
        return res.status(400).json({ error: "blog_id and option_index are required" });
    }

    // Check if user already voted
    PollVote.findOne({ blog_id, user: user_id })
    .then(existingVote => {
        if (existingVote) {
            return res.status(400).json({ error: "You have already voted on this poll" });
        }

        TextPost.findOne({ blog_id })
        .then(post => {
            if (!post) return res.status(404).json({ error: "Text post not found" });
            if (!post.poll || !post.poll.options || !post.poll.options.length) {
                return res.status(400).json({ error: "This post has no poll" });
            }
            if (option_index < 0 || option_index >= post.poll.options.length) {
                return res.status(400).json({ error: "Invalid option index" });
            }

            post.poll.options[option_index].votes += 1;
            post.poll.total_votes += 1;
            post.markModified('poll');

            // Save vote record and post in parallel
            Promise.all([
                post.save(),
                new PollVote({ blog_id, user: user_id, option_index }).save()
            ])
            .then(async ([updated]) => {
                // Push the fresh tally to everyone viewing this post so poll results move live, the
                // same way likes/comments do (carried under `activity.poll`; the client applies it to
                // blog.poll). post._id is the room key clients join as blog:<_id>.
                emitBlogUpdate(req, post._id, { poll: updated.poll });

                // Create notification for poll creator (skip self-vote)
                const authorId = post.author.toString();
                if (authorId !== user_id) {
                    try {
                        const notification = {
                                type: "poll_vote",
                                blog: post._id,
                                notification_for: post.author,
                                user: user_id,
                                option_index,
                            };
                        const recipient = await loadNotificationRecipient(post.author);
                        if (recipient) {
                            await Promise.all([
                                isNotificationInAppEnabled(recipient.notification_preferences, notification.type)
                                    ? Notification.findOne({ user: user_id, blog: post._id, type: "poll_vote" }).then(existing => {
                                        if (!existing) return new Notification(notification).save()
                                            .then(() => emitNotification(req, post.author, { type: "poll_vote", blog_id }));
                                    }).catch(err => console.error('[PollVote] Notification error:', err.message))
                                    : null,
                                deliverNotificationEmail(notification, { recipient, post }),
                            ]);
                        }
                    } catch (err) {
                        console.error('[PollVote] Notification error:', err.message);
                    }
                }

                return res.status(200).json({ poll: updated.poll, voted_option: option_index });
            })
            .catch(err => res.status(500).json({ error: err.message }));
        })
        .catch(err => res.status(500).json({ error: err.message }));
    })
    .catch(err => res.status(500).json({ error: err.message }));
};

// Check if user has voted on a poll
export const checkPollVote = (req, res) => {
    const user_id = req.user;
    const { blog_id } = req.body;

    if (!blog_id) {
        return res.status(400).json({ error: "blog_id is required" });
    }

    PollVote.findOne({ blog_id, user: user_id })
    .then(vote => {
        if (vote) {
            return res.status(200).json({ hasVoted: true, option_index: vote.option_index });
        }
        return res.status(200).json({ hasVoted: false });
    })
    .catch(err => res.status(500).json({ error: err.message }));
};

// Get poll voters (creator only)
export const getPollVoters = (req, res) => {
    const user_id = req.user;
    const { blog_id } = req.body;

    if (!blog_id) {
        return res.status(400).json({ error: "blog_id is required" });
    }

    // Verify the requesting user is the poll creator
    TextPost.findOne({ blog_id })
    .then(post => {
        if (!post) return res.status(404).json({ error: "Post not found" });
        if (post.author.toString() !== user_id) {
            return res.status(403).json({ error: "Only the poll creator can view voters" });
        }
        if (!post.poll || !post.poll.options || !post.poll.options.length) {
            return res.status(400).json({ error: "This post has no poll" });
        }

        PollVote.find({ blog_id })
        .populate("user", "personal_info.fullname personal_info.username personal_info.profile_img")
        .sort({ createdAt: -1 })
        .then(votes => {
            const voters = votes.map(v => ({
                user: v.user,
                option_index: v.option_index,
                option_text: post.poll.options[v.option_index]?.text || 'Unknown',
                createdAt: v.createdAt,
            }));
            return res.status(200).json({ voters, poll: post.poll });
        })
        .catch(err => res.status(500).json({ error: err.message }));
    })
    .catch(err => res.status(500).json({ error: err.message }));
};
