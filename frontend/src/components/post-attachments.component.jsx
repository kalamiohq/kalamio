import { useRef } from "react";
import Icon from "./Icon";
import { MAX_IMAGES, MAX_POLL_OPTIONS } from "../hooks/usePostAttachments";

// The images and poll of a short post, or of a reply to one. Each piece takes the object that
// usePostAttachments() returns. The text-post composer and the comment field both use them.

// Thumbnails of the uploaded images, each with a button that removes it.
export const AttachedImages = ({ attachments }) => {
    const { images, removeImage } = attachments;
    if (!images.length) return null;

    return (
        <div className={`tp-composer__images tp-composer__images--${Math.min(images.length, 4)}`}>
            {images.map((url, i) => (
                <div key={i} className="tp-composer__image-wrapper">
                    <img src={url} alt={`Upload ${i + 1}`} />
                    <button
                        type="button"
                        className="tp-composer__image-remove"
                        onClick={() => removeImage(i)}
                        aria-label={`Remove image ${i + 1}`}
                    >
                        <Icon name="close" />
                    </button>
                </div>
            ))}
        </div>
    );
};

// The poll being written: a question, 2 to 6 options, and buttons to add or remove options.
export const PollEditor = ({ attachments }) => {
    const { showPoll, pollQuestion, setPollQuestion, pollOptions, updatePollOption, removePollOption, addPollOption, togglePoll } = attachments;
    if (!showPoll) return null;

    return (
        <div className="tp-composer__poll">
            <div className="tp-composer__poll-header">
                <span className="tp-composer__poll-title flex-1 flex items-center">
                    <Icon name="poll" className="text-base align-middle mr-2" />
                    <input
                        type="text"
                        placeholder="Ask a question..."
                        aria-label="Poll question"
                        value={pollQuestion}
                        onChange={(e) => setPollQuestion(e.target.value)}
                        className="bg-transparent border-none outline-none text-[15px] w-full font-medium placeholder:font-normal placeholder:opacity-70"
                    />
                </span>
                <button type="button" className="tp-composer__poll-remove" onClick={togglePoll} aria-label="Remove poll">
                    <Icon name="close" />
                </button>
            </div>

            {pollOptions.map((opt, i) => (
                <div key={i} className="tp-composer__poll-option">
                    <input
                        type="text"
                        placeholder={`Option ${i + 1}`}
                        aria-label={`Option ${i + 1}`}
                        value={opt}
                        onChange={(e) => updatePollOption(i, e.target.value)}
                        maxLength={100}
                    />
                    {pollOptions.length > 2 && (
                        <button
                            type="button"
                            className="tp-composer__poll-remove"
                            onClick={() => removePollOption(i)}
                            aria-label={`Remove option ${i + 1}`}
                        >
                            <Icon name="close" className="text-base" />
                        </button>
                    )}
                </div>
            ))}

            {pollOptions.length < MAX_POLL_OPTIONS && (
                <button type="button" className="tp-composer__poll-add" onClick={addPollOption}>
                    <Icon name="add" className="text-lg" />
                    Add another option
                </button>
            )}
        </div>
    );
};

// Toolbar buttons that add images (through a hidden file picker) or a poll. `className` is added to
// both buttons, so they can match the other buttons in the toolbar they sit in.
export const AttachmentButtons = ({ attachments, className = "" }) => {
    const { images, uploading, addImages, showPoll, togglePoll } = attachments;
    const fileInputRef = useRef(null);

    const handleFiles = async (e) => {
        const input = e.target;
        await addImages(input.files);
        // Clear the picker, so picking the same file again still counts as a change.
        input.value = "";
    };

    return (
        <>
            <button
                type="button"
                className={`tp-composer__tool-btn ${images.length > 0 ? 'tp-composer__tool-btn--active' : ''} ${className}`}
                onClick={() => fileInputRef.current?.click()}
                disabled={images.length >= MAX_IMAGES || uploading}
                title="Add images"
                aria-label="Add images"
            >
                <Icon name="image" />
            </button>
            <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                multiple
                hidden
                onChange={handleFiles}
            />
            <button
                type="button"
                className={`tp-composer__tool-btn ${showPoll ? 'tp-composer__tool-btn--active' : ''} ${className}`}
                onClick={togglePoll}
                title={showPoll ? "Remove poll" : "Add poll"}
                aria-label={showPoll ? "Remove poll" : "Add poll"}
            >
                <Icon name="poll" />
            </button>
        </>
    );
};
