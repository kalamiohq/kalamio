import mongoose, { Schema } from "mongoose";

const notificationSchema = mongoose.Schema({
    type: {
        type: String,
        enum: ["like", "comment", "reply", "follow", "subscribe", "mention", "share", "comment_like", "poll_vote"],
        required: true
    },
    blog: {
        type: Schema.Types.ObjectId,
        required: false,
        ref: 'blogs'
    },
    publication: {
        type: Schema.Types.ObjectId,
        required: false,
        ref: 'publications'
    },
    notification_for: {
        type: Schema.Types.ObjectId,
        required: true,
        ref: 'users'
    },
    user: {
        type: Schema.Types.ObjectId,
        required: true,
        ref: 'users'
    },
    comment: {
        type: Schema.Types.ObjectId,
        ref: 'comments'
    },
    reply: {
        type: Schema.Types.ObjectId,
        ref: 'comments'
    }, 
    replied_on_comment:{
        type: Schema.Types.ObjectId,
        ref: 'comments'
    },
    option_index: {
        type: Number,
    },
    seen: {
        type: Boolean,
        default: false
    }
},
{
    timestamps: true
}
)

// Indexes for performance
notificationSchema.index({ notification_for: 1, createdAt: -1 });
notificationSchema.index({ user: 1, blog: 1, type: 1 });

export default mongoose.model("notification", notificationSchema)