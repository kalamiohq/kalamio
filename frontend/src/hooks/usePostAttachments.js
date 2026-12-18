// The images and poll that a short post, or a reply to one, can carry. The text-post composer and the
// comment field both use this hook (and the pieces in components/post-attachments.component.jsx), so
// they keep to the limits the server checks: up to 4 images, and polls of 2 to 6 options.

import { useCallback, useState } from 'react';
import toast from 'react-hot-toast';
import { uploadImage } from '../common/aws';

export const MAX_IMAGES = 4;
export const MAX_POLL_OPTIONS = 6;
const MIN_POLL_OPTIONS = 2;
const EMPTY_POLL_OPTIONS = ['', ''];

export const usePostAttachments = () => {
    const [images, setImages] = useState([]);
    const [uploading, setUploading] = useState(false);
    const [showPoll, setShowPoll] = useState(false);
    const [pollQuestion, setPollQuestion] = useState('');
    const [pollOptions, setPollOptions] = useState(EMPTY_POLL_OPTIONS);

    // Uploads the picked files, up to MAX_IMAGES images in all.
    const addImages = async (fileList) => {
        const files = Array.from(fileList || []);
        if (!files.length) return;
        const remaining = MAX_IMAGES - images.length;
        if (remaining <= 0) {
            toast.error(`Maximum ${MAX_IMAGES} images allowed`);
            return;
        }
        setUploading(true);
        try {
            for (const file of files.slice(0, remaining)) {
                if (!file.type.startsWith('image/')) {
                    toast.error('Please select image files only');
                    continue;
                }
                const url = await uploadImage(file);
                if (url) setImages(prev => [...prev, url]);
            }
        } catch {
            toast.error('Image upload failed');
        } finally {
            setUploading(false);
        }
    };

    const removeImage = (index) => setImages(prev => prev.filter((_, i) => i !== index));

    // clearPoll, load and reset only call state setters, so they keep one identity across renders
    // and effects can list them as dependencies.
    const clearPoll = useCallback(() => {
        setShowPoll(false);
        setPollQuestion('');
        setPollOptions(EMPTY_POLL_OPTIONS);
    }, []);

    const togglePoll = () => (showPoll ? clearPoll() : setShowPoll(true));

    const addPollOption = () => {
        if (pollOptions.length < MAX_POLL_OPTIONS) setPollOptions(prev => [...prev, '']);
    };

    const updatePollOption = (index, value) => {
        setPollOptions(prev => prev.map((opt, i) => (i === index ? value : opt)));
    };

    const removePollOption = (index) => {
        if (pollOptions.length > MIN_POLL_OPTIONS) setPollOptions(prev => prev.filter((_, i) => i !== index));
    };

    // Puts a saved post's images and poll back, to keep editing it.
    const load = useCallback(({ images: savedImages, poll } = {}) => {
        setImages(savedImages || []);
        if (poll && poll.options && poll.options.length > 0) {
            setShowPoll(true);
            setPollQuestion(poll.question || '');
            setPollOptions(poll.options.map(opt => opt.text || ''));
        } else {
            clearPoll();
        }
    }, [clearPoll]);

    const reset = useCallback(() => {
        setImages([]);
        clearPoll();
    }, [clearPoll]);

    // The poll to send: null when there's no poll, or when fewer than 2 options are filled in.
    const buildPoll = () => {
        const filled = pollOptions.filter(opt => opt.trim());
        if (!showPoll || filled.length < MIN_POLL_OPTIONS) return null;
        return {
            question: pollQuestion.trim(),
            options: filled.map(text => ({ text: text.trim(), votes: 0 })),
            total_votes: 0,
        };
    };

    return {
        images, uploading, addImages, removeImage,
        showPoll, pollQuestion, setPollQuestion, pollOptions,
        togglePoll, addPollOption, updatePollOption, removePollOption,
        load, reset, buildPoll,
    };
};
