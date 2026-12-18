import { useState, useContext, useRef, useEffect, useCallback } from "react";
import { UserContext } from "../App";
import Icon from "./Icon";
import Avatar from "./Avatar";
import api from "../common/api";
import toast from "react-hot-toast";
import { getDay } from "../common/date";
import { usePostAttachments } from "../hooks/usePostAttachments";
import { AttachedImages, PollEditor, AttachmentButtons } from "./post-attachments.component";

const MAX_CHARS = 9999;

const TextPostComposer = ({ isOpen, onClose, onPosted, editBlogId }) => {

    const { userAuth: { access_token, profile_img, fullname, username } } = useContext(UserContext);

    // ── Composer state ──
    const [textContent, setTextContent] = useState("");
    // Images and poll (shared with the comment field's replies to short posts)
    const attachments = usePostAttachments();
    const { load: loadAttachments, reset: resetAttachments } = attachments;
    const [posting, setPosting] = useState(false);

    // ── Publication state ──
    const [publications, setPublications] = useState([]);
    const [selectedPub, setSelectedPub] = useState(null);
    const [showPubDropdown, setShowPubDropdown] = useState(false);

    // ── Mentions state ──
    const [mentionQuery, setMentionQuery] = useState("");
    const [showMentions, setShowMentions] = useState(false);
    const [mentionResults, setMentionResults] = useState([]);
    const [mentionIndex, setMentionIndex] = useState(-1);
    const mentionTimeoutRef = useRef(null);

    // ── View state: 'compose' or 'drafts' ──
    const [view, setView] = useState("compose");

    // ── Draft editing state ──
    const [editingDraftId, setEditingDraftId] = useState(null); // blog_id of draft being edited
    const [editingPublishedId, setEditingPublishedId] = useState(null); // blog_id of live post being edited
    const [showDraftPopup, setShowDraftPopup] = useState(null); // 'save' | 'update' | null
    const [showDiscard, setShowDiscard] = useState(false);

    // ── Drafts list state ──
    const [drafts, setDrafts] = useState(null);
    const [draftSearch, setDraftSearch] = useState("");
    const [loadingDrafts, setLoadingDrafts] = useState(false);
    const [draftMenuOpen, setDraftMenuOpen] = useState(null); // blog_id of open menu

    const textareaRef = useRef(null);
    const searchTimeoutRef = useRef(null);

    // Auto-focus textarea when modal opens
    useEffect(() => {
        if (isOpen && view === 'compose' && textareaRef.current) {
            setTimeout(() => textareaRef.current.focus(), 100);
        }
    }, [isOpen, view]);

    // Fetch user's publications on open
    useEffect(() => {
        if (isOpen && access_token) {
            api.post("/my-publications")
            .then(({ data }) => {
                setPublications(data.publications || []);
            })
            .catch(() => {});
        }
    }, [isOpen, access_token]);

    // Clears what's being written. It only calls stable functions, so it keeps one identity and the
    // effect below can depend on it.
    const resetComposer = useCallback(() => {
        setTextContent("");
        resetAttachments();
        setEditingDraftId(null);
        setEditingPublishedId(null);
        setSelectedPub(null);
    }, [resetAttachments]);

    // Reset everything when modal closes
    useEffect(() => {
        if (!isOpen) {
            setView("compose");
            resetComposer();
            setDrafts(null);
            setDraftSearch("");
            setEditingDraftId(null);
            setEditingPublishedId(null);
            setShowDraftPopup(null);
            setShowDiscard(false);
            setDraftMenuOpen(null);
        }
    }, [isOpen, resetComposer]);

    // Load existing post for editing
    useEffect(() => {
        if (isOpen && editBlogId) {
            api.post("/get-blog", { blog_id: editBlogId, mode: "edit" })
            .then(({ data: { blog } }) => {
                setTextContent(blog.text_content || "");
                loadAttachments(blog);
                if (blog.publication) {
                    setSelectedPub(blog.publication._id || blog.publication);
                } else {
                    setSelectedPub(null);
                }
                if (blog.draft) {
                    setEditingDraftId(blog.blog_id);
                    setEditingPublishedId(null);
                } else {
                    setEditingDraftId(null);
                    setEditingPublishedId(blog.blog_id);
                }
                setView("compose");
            })
            .catch(() => {
                toast.error("Failed to load post for editing");
            });
        }
    }, [isOpen, editBlogId, loadAttachments]);

    // ── Helpers ──
    const hasContent = textContent.trim().length > 0 || attachments.images.length > 0;
    const activeEditId = editingDraftId || editingPublishedId;
    const isExternalEditPending = Boolean(editBlogId && !editingDraftId && !editingPublishedId);
    const isEditingPublishedPost = Boolean(editingPublishedId || isExternalEditPending);

    const resetAndClose = () => {
        resetComposer();
        onClose();
    };

    // ── Fetch drafts ──
    const fetchDrafts = useCallback((query = "") => {
        setLoadingDrafts(true);
        api.post("/user-written-blogs", {
            page: 1,
            draft: true,
            content_type: "text_post",
            query: query || undefined
        }).then(({ data }) => {
            setDrafts(data.blogs || []);
        }).catch(() => {
            toast.error("Failed to load drafts");
            setDrafts([]);
        }).finally(() => {
            setLoadingDrafts(false);
        });
    }, []);

    // Fetch drafts when entering draft view
    useEffect(() => {
        if (view === "drafts") {
            fetchDrafts(draftSearch);
        }
    }, [view]);

    // Search drafts with debounce
    const handleDraftSearch = (val) => {
        setDraftSearch(val);
        clearTimeout(searchTimeoutRef.current);
        searchTimeoutRef.current = setTimeout(() => {
            fetchDrafts(val);
        }, 400);
    };

    // ── Textarea ──
    const detectMention = (textarea) => {
        const val = textarea.value;
        const cursorPosition = textarea.selectionStart;
        const textBeforeCursor = val.slice(0, cursorPosition);
        const match = textBeforeCursor.match(/(?:^|[\s\n])@([\w.]*)$/);
        
        if (match) {
            const query = match[1];
            setMentionQuery(query);
            setShowMentions(true);
            setMentionIndex(textBeforeCursor.lastIndexOf("@"));
            
            clearTimeout(mentionTimeoutRef.current);
            mentionTimeoutRef.current = setTimeout(() => {
                fetchMentions(query);
            }, 300);
        } else {
            setShowMentions(false);
        }
    };

    const handleTextChange = (e) => {
        const val = e.target.value;
        if (val.length <= MAX_CHARS) {
            setTextContent(val);
        }
        e.target.style.height = "auto";
        e.target.style.height = e.target.scrollHeight + "px";
        detectMention(e.target);
    };

    const handleCursorMove = (e) => {
        detectMention(e.target);
    };

    const fetchMentions = async (query) => {
        try {
            const { data } = await api.post("/search-connections-follows", { query });
            setMentionResults(data.users || []);
        } catch (err) {
            setMentionResults([]);
        }
    };

    const handleMentionIconClick = () => {
        if (!textareaRef.current) return;
        const cursorPosition = textareaRef.current.selectionStart;
        const textBefore = textContent.slice(0, cursorPosition);
        const textAfter = textContent.slice(cursorPosition);
        
        setTextContent(`${textBefore}@${textAfter}`);
        
        setTimeout(() => {
            if (textareaRef.current) {
                textareaRef.current.focus();
                textareaRef.current.setSelectionRange(cursorPosition + 1, cursorPosition + 1);
                detectMention(textareaRef.current);
            }
        }, 0);
    };

    const insertMention = (username) => {
        const textBefore = textContent.slice(0, mentionIndex);
        // mentionIndex points to '@', skip '@' + whatever query was typed
        const afterMentionPos = mentionIndex + 1 + mentionQuery.length;
        const textAfter = textContent.slice(afterMentionPos);
        const newText = `${textBefore}@${username} ${textAfter}`;
        
        setTextContent(newText);
        setShowMentions(false);
        setMentionResults([]);
        setMentionQuery("");
        
        setTimeout(() => {
            if (textareaRef.current) {
                textareaRef.current.focus();
                const newCursorPos = mentionIndex + username.length + 2; // @username + space
                textareaRef.current.setSelectionRange(newCursorPos, newCursorPos);
                textareaRef.current.style.height = "auto";
                textareaRef.current.style.height = textareaRef.current.scrollHeight + "px";
            }
        }, 0);
    };

    // ── Build blog payload ──
    const buildPayload = (draft = false) => {
        return {
            text_content: textContent,
            images: attachments.images,
            poll: attachments.buildPoll(),
            draft,
            publication: selectedPub || null,
            ...(activeEditId ? { id: activeEditId } : {})
        };
    };

    // ── Post (publish) ──
    const handlePost = async () => {
        if (!textContent.trim()) return toast.error("Write something to post");
        if (attachments.showPoll && !attachments.buildPoll()) return toast.error("Poll needs at least 2 options");
        setPosting(true);
        const loadingToast = toast.loading(activeEditId ? "Updating…" : "Posting…");
        try {
            await api.post("/create-text-post", buildPayload(false));
            toast.dismiss(loadingToast);
            toast.success("Posted");
            resetAndClose();
            if (onPosted) onPosted();
        } catch (err) {
            toast.dismiss(loadingToast);
            toast.error(err?.response?.data?.error || "Failed to post");
        } finally {
            setPosting(false);
        }
    };

    // ── Save / Update draft ──
    const saveDraftAndGoToList = async () => {
        setShowDraftPopup(null);
        if (isEditingPublishedPost) {
            toast.error("Published posts can't be moved back to drafts");
            return;
        }
        if (!textContent.trim()) {
            toast.error("Can't save an empty draft");
            return;
        }
        const loadingToast = toast.loading(editingDraftId ? "Updating draft…" : "Saving draft…");
        try {
            await api.post("/create-text-post", buildPayload(true));
            toast.dismiss(loadingToast);
            toast.success(editingDraftId ? "Draft updated" : "Saved to drafts");
            resetComposer();
            setView("drafts");
            fetchDrafts("");
            setDraftSearch("");
        } catch (err) {
            toast.dismiss(loadingToast);
            toast.error(err?.response?.data?.error || "Failed to save draft");
        }
    };

    // ── Don't update, just go to list ──
    const skipAndGoToList = () => {
        setShowDraftPopup(null);
        setView("drafts");
        fetchDrafts("");
        setDraftSearch("");
    };

    // ── Drafts button click logic ──
    const handleDraftsClick = () => {
        if (isEditingPublishedPost) return;

        if (editingDraftId) {
            // Case 3: Editing existing draft
            if (hasContent) {
                setShowDraftPopup("update");
            } else {
                // Draft was emptied out, just go to list
                resetComposer();
                setView("drafts");
                fetchDrafts("");
            }
        } else if (hasContent) {
            // Case 2: New post with content
            setShowDraftPopup("save");
        } else {
            // Case 1: Empty editor
            setView("drafts");
            fetchDrafts("");
        }
    };

    // ── Load a draft into editor ──
    const loadDraft = (draft) => {
        setTextContent(draft.text_content || "");
        attachments.load(draft);
        setEditingDraftId(draft.blog_id);
        setEditingPublishedId(null);
        setDraftMenuOpen(null);
        setView("compose");
    };

    // ── Delete a draft ──
    const deleteDraft = async (blogId) => {
        setDraftMenuOpen(null);
        const loadingToast = toast.loading("Deleting…");
        try {
            await api.post("/delete-blog", { blog_id: blogId });
            toast.dismiss(loadingToast);
            toast.success("Draft deleted");
            setDrafts(prev => prev.filter(d => d.blog_id !== blogId));
        } catch {
            toast.dismiss(loadingToast);
            toast.error("Failed to delete draft");
        }
    };

    // ── Cancel button logic ──
    const handleCancel = () => {
        if (hasContent) {
            setShowDiscard(true);
        } else {
            resetAndClose();
        }
    };

    const confirmDiscard = () => {
        setShowDiscard(false);
        resetAndClose();
    };
    const cancelDiscard = () => setShowDiscard(false);

    const saveDraftFromDiscard = async () => {
        setShowDiscard(false);
        if (isEditingPublishedPost) {
            toast.error("Published posts can't be moved back to drafts");
            return;
        }
        if (!textContent.trim()) {
            toast.error("Can't save an empty draft");
            return;
        }
        const loadingToast = toast.loading(editingDraftId ? "Updating draft…" : "Saving draft…");
        try {
            await api.post("/create-text-post", buildPayload(true));
            toast.dismiss(loadingToast);
            toast.success(editingDraftId ? "Draft updated" : "Saved to drafts");
            resetAndClose();
        } catch (err) {
            toast.dismiss(loadingToast);
            toast.error(err?.response?.data?.error || "Failed to save draft");
        }
    };

    // ── Handle overlay click ──
    const handleOverlayClick = (e) => {
        if (e.target === e.currentTarget) handleCancel();
    };

    // Char count styling
    const charRemaining = MAX_CHARS - textContent.length;
    const charClass = charRemaining < 100 ? (charRemaining < 0 ? "tp-composer__char-count--danger" : "tp-composer__char-count--warn") : "";

    if (!isOpen) return null;

    // ═══════════════════════════════════════════════════
    // DRAFTS VIEW
    // ═══════════════════════════════════════════════════
    if (view === "drafts") {
        return (
            <div className="tp-composer-overlay" onClick={handleOverlayClick}>
                <div className="tp-composer">

                    {/* Drafts Header */}
                    <div className="tp-composer__header">
                        <button className="tp-drafts__back" onClick={() => {
                            setView("compose");
                        }}>
                            <Icon name="arrow_back" className="text-xl" />
                        </button>
                        <span className="tp-drafts__title">Drafts</span>
                        <div style={{ width: 36 }} /> {/* spacer for centering */}
                    </div>

                    {/* Search */}
                    <div className="tp-drafts__search">
                        <Icon name="search" className="tp-drafts__search-icon" />
                        <input
                            type="text"
                            className="tp-drafts__search-input"
                            placeholder="Search drafts..."
                            value={draftSearch}
                            onChange={(e) => handleDraftSearch(e.target.value)}
                        />
                        {draftSearch && (
                            <button className="tp-drafts__search-clear" onClick={() => { setDraftSearch(""); fetchDrafts(""); }}>
                                <Icon name="close" className="text-lg" />
                            </button>
                        )}
                    </div>

                    {/* Draft List */}
                    <div className="tp-drafts__list" onClick={() => setDraftMenuOpen(null)}>
                        {/* Create New button */}
                        <button className="tp-drafts__new-btn" onClick={() => {
                            resetComposer();
                            setView("compose");
                        }}>
                            <div className="tp-drafts__new-icon">
                                <Icon name="add" className="text-xl" />
                            </div>
                            <span>Create new</span>
                        </button>

                        {loadingDrafts ? (
                            <div className="tp-drafts__empty">
                                <Icon name="hourglass_empty" className="text-3xl" style={{ opacity: 0.4 }} />
                                <span>Loading drafts...</span>
                            </div>
                        ) : drafts && drafts.length === 0 ? (
                            <div className="tp-drafts__empty">
                                <Icon name="draft" className="text-3xl" style={{ opacity: 0.3 }} />
                                <span>{draftSearch ? "No matching drafts" : "No drafts yet"}</span>
                            </div>
                        ) : (
                            drafts && drafts.map(draft => (
                                <div key={draft.blog_id} className="tp-drafts__item" onClick={() => loadDraft(draft)}>
                                    <div className="tp-drafts__item-avatar">
                                        <Avatar src={profile_img} alt={fullname} size={36} />
                                    </div>
                                    <div className="tp-drafts__item-content">
                                        <p className="tp-drafts__item-text">
                                            {draft.text_content
                                                ? draft.text_content.substring(0, 100) + (draft.text_content.length > 100 ? '...' : '')
                                                : 'Empty draft'}
                                        </p>
                                        <span className="tp-drafts__item-meta">
                                            {draft.publishedAt ? getDay(draft.publishedAt) : 'No date'}
                                            {draft.images && draft.images.length > 0 && (
                                                <><span className="tp-drafts__dot">·</span><Icon name="image" className="text-sm" /> {draft.images.length}</>
                                            )}
                                            {draft.poll && draft.poll.options?.length > 0 && (
                                                <><span className="tp-drafts__dot">·</span><Icon name="poll" className="text-sm" /></>
                                            )}
                                        </span>
                                    </div>
                                    <button className="tp-drafts__item-menu" onClick={(e) => {
                                        e.stopPropagation();
                                        setDraftMenuOpen(draftMenuOpen === draft.blog_id ? null : draft.blog_id);
                                    }}>
                                        <Icon name="more_horiz" />
                                    </button>

                                    {draftMenuOpen === draft.blog_id && (
                                        <div className="tp-drafts__item-dropdown">
                                            <button className="tp-drafts__item-dropdown-btn tp-drafts__item-dropdown-btn--delete"
                                                onClick={(e) => { e.stopPropagation(); deleteDraft(draft.blog_id); }}>
                                                <Icon name="delete" className="text-lg" /> Delete
                                            </button>
                                        </div>
                                    )}
                                </div>
                            ))
                        )}
                    </div>

                </div>
            </div>
        );
    }

    // ═══════════════════════════════════════════════════
    // COMPOSE VIEW
    // ═══════════════════════════════════════════════════
    return (
        <div className="tp-composer-overlay" onClick={handleOverlayClick}>
            <div className="tp-composer">

                {/* Header (Current User) */}
                <div className="tp-composer__header">
                    <div className="tp-composer__author">
                        <Avatar src={profile_img} alt={fullname} size={40} />
                        <div>
                            <div className="tp-composer__author-name">{fullname}</div>
                            {editingDraftId && <span className="tp-composer__draft-badge">Editing draft</span>}
                        </div>
                    </div>
                    <div className="flex items-center gap-3">
                        <div className="relative flex items-center">
                            <button 
                                className={`tp-composer__drafts-btn ${isEditingPublishedPost ? 'cursor-default opacity-80' : ''}`}
                                onClick={() => !isEditingPublishedPost && setShowPubDropdown(!showPubDropdown)}
                            >
                                <span className="truncate max-w-[120px]">
                                    {selectedPub && publications ? publications.find(p => p._id === selectedPub)?.title || "My Profile" : "My Profile"}
                                </span>
                                {!isEditingPublishedPost && <Icon name="expand_more" className="text-dark-grey pointer-events-none text-lg" />}
                            </button>
                            
                            {showPubDropdown && !isEditingPublishedPost && (
                                <>
                                    <div className="fixed inset-0 z-40" onClick={() => setShowPubDropdown(false)} />
                                    <div className="absolute top-full right-0 mt-2 w-max min-w-[150px] max-w-[220px] bg-white border border-grey rounded-xl shadow-lg z-50 overflow-hidden py-1 flex flex-col">
                                        <button 
                                            className="w-full text-left px-4 py-2.5 text-sm text-dark-grey hover:bg-grey hover:text-black transition-colors"
                                            onClick={() => { setSelectedPub(null); setShowPubDropdown(false); }}
                                        >
                                            My Profile
                                        </button>
                                        {publications && publications.map(pub => (
                                            <button 
                                                key={pub._id}
                                                className="w-full text-left px-4 py-2.5 text-sm text-dark-grey hover:bg-grey hover:text-black transition-colors truncate"
                                                onClick={() => { setSelectedPub(pub._id); setShowPubDropdown(false); }}
                                            >
                                                {pub.title}
                                            </button>
                                        ))}
                                    </div>
                                </>
                            )}
                        </div>
                        {!isEditingPublishedPost && (
                            // Mirrors the blog editor: label/icon read as "Save draft" exactly when a
                            // click will save the current work, and "Drafts" (open the list) otherwise.
                            <button className="tp-composer__drafts-btn" onClick={handleDraftsClick}>
                                <Icon name={hasContent ? "save" : "draft"} className="text-lg" />
                                {hasContent ? "Save draft" : "Drafts"}
                            </button>
                        )}
                    </div>
                </div>

                {/* Body */}
                <div className="tp-composer__body">
                    <textarea
                        ref={textareaRef}
                        className="tp-composer__textarea"
                        placeholder="Write to the world..."
                        value={textContent}
                        onChange={handleTextChange}
                        onClick={handleCursorMove}
                        onKeyUp={handleCursorMove}
                        maxLength={MAX_CHARS}
                    />

                    {/* Mentions Dropdown */}
                    {showMentions && (
                        <div className="mention-dropdown">
                            <div className="mention-dropdown__header">
                                <Icon name="search" className="mention-dropdown__search-icon" />
                                <input 
                                    type="text" 
                                    className="mention-dropdown__search-input" 
                                    placeholder="Search people..."
                                    value={mentionQuery}
                                    onChange={(e) => {
                                        setMentionQuery(e.target.value);
                                        clearTimeout(mentionTimeoutRef.current);
                                        mentionTimeoutRef.current = setTimeout(() => {
                                            fetchMentions(e.target.value);
                                        }, 300);
                                    }}
                                />
                                <button className="mention-dropdown__close" onClick={() => setShowMentions(false)}>
                                    <Icon name="close" className="text-base" />
                                </button>
                            </div>
                            <div className="mention-dropdown__list">
                                {mentionResults.length > 0 ? (
                                    mentionResults.map((user, i) => (
                                        <div 
                                            key={i} 
                                            className="mention-dropdown__item"
                                            onClick={() => insertMention(user.personal_info.username)}
                                        >
                                            <Avatar src={user.personal_info.profile_img} alt={user.personal_info.fullname} size={28} />
                                            <div className="mention-dropdown__info">
                                                <span className="mention-dropdown__fullname">{user.personal_info.fullname}</span>
                                                <span className="mention-dropdown__username">@{user.personal_info.username}</span>
                                            </div>
                                        </div>
                                    ))
                                ) : (
                                    <div className="p-3 text-center text-sm text-dark-grey">No users found</div>
                                )}
                            </div>
                        </div>
                    )}

                    <div className={`tp-composer__char-count ${charClass}`}>
                        {textContent.length > 0 && `${textContent.length.toLocaleString()} / ${MAX_CHARS.toLocaleString()}`}
                    </div>

                    {/* Images */}
                    <AttachedImages attachments={attachments} />

                    {/* Poll Creator */}
                    <PollEditor attachments={attachments} />
                </div>

                {/* Footer */}
                <div className="tp-composer__footer">
                    <div className="tp-composer__toolbar">
                        <AttachmentButtons attachments={attachments} />

                        <button
                            className={`tp-composer__tool-btn`}
                            onClick={handleMentionIconClick}
                            title="Mention someone"
                        >
                            <Icon name="alternate_email" />
                        </button>
                    </div>

                    <div className="tp-composer__actions">
                        <button className="tp-composer__cancel-btn" onClick={handleCancel}>
                            Cancel
                        </button>
                        <button
                            className="tp-composer__post-btn"
                            onClick={handlePost}
                            disabled={!textContent.trim() || posting || attachments.uploading}
                        >
                            {posting ? "Posting..." : "Post"}
                        </button>
                    </div>
                </div>

            </div>

            {/* ── Discard Confirmation (Cancel button) ── */}
            {showDiscard && (
                <div className="tp-discard-overlay" onClick={cancelDiscard}>
                    <div className="tp-discard" onClick={(e) => e.stopPropagation()}>
                        <div className="tp-discard__icon">
                            <Icon name="delete_sweep" />
                        </div>
                        <h3 className="tp-discard__title">{isEditingPublishedPost ? "Discard changes?" : "Discard post?"}</h3>
                        <p className="tp-discard__desc">
                            {isEditingPublishedPost ? "Your published post will stay live." : "You can save it as a draft to finish later."}
                        </p>
                        <div className="tp-discard__actions-col">
                            {!isEditingPublishedPost && (
                                <button className="tp-discard__btn tp-discard__btn--draft" onClick={saveDraftFromDiscard}>
                                    <Icon name="draft" className="text-lg" />
                                    Save as Draft
                                </button>
                            )}
                            <button className="tp-discard__btn tp-discard__btn--discard" onClick={confirmDiscard}>
                                <Icon name="delete" className="text-lg" />
                                {isEditingPublishedPost ? "Discard changes" : "Discard"}
                            </button>
                            <button className="tp-discard__btn tp-discard__btn--cancel" onClick={cancelDiscard}>
                                Keep editing
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* ── Save to Drafts popup (Drafts button, Case 2: new post with content) ── */}
            {showDraftPopup === "save" && (
                <div className="tp-discard-overlay" onClick={() => setShowDraftPopup(null)}>
                    <div className="tp-discard" onClick={(e) => e.stopPropagation()}>
                        <div className="tp-discard__icon" style={{ background: 'rgb(var(--c-brand) / 0.1)', color: 'rgb(var(--c-brand))' }}>
                            <Icon name="draft" />
                        </div>
                        <h3 className="tp-discard__title">Save to drafts?</h3>
                        <p className="tp-discard__desc">Save this post to finish and publish later.</p>
                        <div className="tp-discard__actions-col">
                            <button className="tp-discard__btn tp-discard__btn--draft" onClick={saveDraftAndGoToList}>
                                <Icon name="draft" className="text-lg" />
                                Save
                            </button>
                            <button className="tp-discard__btn tp-discard__btn--discard" onClick={skipAndGoToList}>
                                <Icon name="delete" className="text-lg" />
                                Discard
                            </button>
                            <button className="tp-discard__btn tp-discard__btn--cancel" onClick={() => setShowDraftPopup(null)}>
                                Keep editing
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* ── Update Draft popup (Drafts button, Case 3: editing existing draft) ── */}
            {showDraftPopup === "update" && (
                <div className="tp-discard-overlay" onClick={() => setShowDraftPopup(null)}>
                    <div className="tp-discard" onClick={(e) => e.stopPropagation()}>
                        <div className="tp-discard__icon" style={{ background: 'rgb(var(--c-brand) / 0.1)', color: 'rgb(var(--c-brand))' }}>
                            <Icon name="update" />
                        </div>
                        <h3 className="tp-discard__title">Update draft?</h3>
                        <p className="tp-discard__desc">Update draft and save it to post at a later time.</p>
                        <div className="tp-discard__actions-col">
                            <button className="tp-discard__btn tp-discard__btn--draft" onClick={saveDraftAndGoToList}>
                                <Icon name="draft" className="text-lg" />
                                Update
                            </button>
                            <button className="tp-discard__btn tp-discard__btn--discard" onClick={skipAndGoToList}>
                                Don't update
                            </button>
                            <button className="tp-discard__btn tp-discard__btn--cancel" onClick={() => setShowDraftPopup(null)}>
                                Keep editing
                            </button>
                        </div>
                    </div>
                </div>
            )}

        </div>
    );
};

export default TextPostComposer;
