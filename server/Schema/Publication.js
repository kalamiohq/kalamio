import mongoose, { Schema } from "mongoose";

const publicationSchema = mongoose.Schema({
    title: {
        type: String,
        required: true,
        trim: true,
        maxlength: [100, 'Title must be under 100 characters']
    },
    slug: {
        type: String,
        required: true,
        unique: true,
        lowercase: true,
        trim: true
    },
    description: {
        type: String,
        maxlength: [500, 'Description must be under 500 characters'],
        default: ""
    },
    banner: {
        type: String,
        default: ""
    },
    profile_photo: {
        type: String,
        default: ""
    },
    owner: {
        type: Schema.Types.ObjectId,
        required: true,
        ref: 'users'
    },
    tags: {
        type: [String],
        default: []
    },
    total_subscribers: {
        type: Number,
        default: 0
    },
    total_posts: {
        type: Number,
        default: 0
    },
    total_reads: {
        type: Number,
        default: 0
    },
    social_links: {
        youtube: { type: String, default: "" },
        instagram: { type: String, default: "" },
        facebook: { type: String, default: "" },
        twitter: { type: String, default: "" },
        github: { type: String, default: "" },
        website: { type: String, default: "" }
    },
    visibility: {
        type: String,
        enum: ['public', 'private'],
        default: 'public'
    }
},
{
    timestamps: {
        createdAt: 'createdAt',
        updatedAt: 'updatedAt'
    }
});

// The unique { slug: 1 } index comes from `unique: true` on the field above. Declaring it here as
// well made Mongoose 9 print a "Duplicate schema index" warning on every start.

// Find all publications by owner
publicationSchema.index({ owner: 1, createdAt: -1 });

// Discover popular publications
publicationSchema.index({ total_subscribers: -1 });

export default mongoose.model("publications", publicationSchema);
