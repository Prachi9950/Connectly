import { useRef, useState } from 'react';
import {
  Bookmark,
  Camera,
  Check,
  Heart,
  Loader2,
  MapPin,
  Pencil,
  Reply,
  Send,
  Smile,
  Trash2,
  X,
} from 'lucide-react';
import { Avatar, MediaWithFallback } from './Common.jsx';
import { compressImageToWebP } from '../utils/compressImage.js';
import { formatCount, formatRelativeTime } from '../utils/format.js';

const QUICK_EMOJIS = ['❤️', '🔥', '👏', '😍', '😂', '✨', '🙌', '💯'];

export function FollowListModal({ title, users, currentUser, onClose, onToggleFollow, onOpenProfile }) {
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" style={{ maxWidth: 400 }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2 className="modal-title">{title}</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={19} />
          </button>
        </div>
        <div className="modal-body" style={{ gap: 12 }}>
          {users.length === 0 ? (
            <p style={{ textAlign: 'center', color: 'var(--text-muted)', margin: '18px 0' }}>
              No users here yet.
            </p>
          ) : (
            users.map((u) => {
              const isSelf = currentUser && currentUser.username === u.username;
              return (
                <div key={u.id} className="suggestion-row">
                  <button
                    type="button"
                    onClick={() => {
                      onOpenProfile(u.username);
                      onClose();
                    }}
                  >
                    <Avatar src={u.avatar_url} username={u.username} size={42} />
                  </button>
                  <button
                    type="button"
                    className="suggestion-info"
                    onClick={() => {
                      onOpenProfile(u.username);
                      onClose();
                    }}
                  >
                    <span className="suggestion-username">@{u.username}</span>
                    <div className="suggestion-bio">{u.bio || 'Connectly member'}</div>
                  </button>
                  {!isSelf && (
                    <button
                      type="button"
                      className={`btn-follow ${u.is_following ? 'following' : ''}`}
                      onClick={() => onToggleFollow(u.username)}
                    >
                      {u.is_following ? 'Following' : 'Follow'}
                    </button>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}

export function EditProfileModal({ user, onClose, onSave }) {
  const fileRef = useRef(null);
  const [username, setUsername] = useState(user.username || '');
  const [bio, setBio] = useState(user.bio || '');
  const [avatarUrl, setAvatarUrl] = useState(user.avatar_url || '');
  const [avatarBlob, setAvatarBlob] = useState(null);
  const [compressing, setCompressing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const handleAvatarPick = async (file) => {
    if (!file || !file.type.startsWith('image/')) return;
    setCompressing(true);
    try {
      const compressed = await compressImageToWebP(file, {
        maxWidth: 400,
        targetBytes: 50 * 1024,
      });
      setAvatarUrl(compressed.previewUrl);
      setAvatarBlob(compressed);
    } catch (err) {
      setError(err.message || 'Could not process avatar image.');
    } finally {
      setCompressing(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSaving(true);
    try {
      await onSave({
        username: username.trim(),
        bio: bio.trim(),
        avatarUrl,
        avatarMedia: avatarBlob,
      });
      onClose();
    } catch (err) {
      setError(err.message || 'Could not update profile.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" style={{ maxWidth: 440 }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2 className="modal-title">Edit profile</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={19} />
          </button>
        </div>

        <form className="modal-body" onSubmit={handleSubmit}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
            <Avatar src={avatarUrl} username={username || 'you'} size={70} />
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              hidden
              onChange={(e) => handleAvatarPick(e.target.files?.[0])}
            />
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => fileRef.current?.click()}
              disabled={compressing}
            >
              {compressing ? <Loader2 size={15} className="spinner" /> : <Camera size={15} />}
              {compressing ? 'Compressing...' : 'Change avatar'}
            </button>
          </div>

          <div className="form-field">
            <label className="form-label" htmlFor="edit-username">
              Username
            </label>
            <input
              id="edit-username"
              type="text"
              className="text-input"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              minLength={3}
              maxLength={30}
              required
            />
          </div>

          <div className="form-field">
            <label className="form-label" htmlFor="edit-bio">
              Bio
            </label>
            <textarea
              id="edit-bio"
              className="text-area"
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              maxLength={300}
              placeholder="Tell people a little about yourself..."
            />
          </div>

          {error && <div className="alert-error">{error}</div>}

          <button type="submit" className="btn btn-primary" disabled={saving || compressing}>
            {saving ? <Loader2 size={15} className="spinner" /> : null}
            {saving ? 'Saving...' : 'Save changes'}
          </button>
        </form>
      </div>
    </div>
  );
}

export function PostDetailModal({
  post,
  currentUser,
  onClose,
  onToggleLike,
  onToggleSave,
  onAddComment,
  onEditComment,
  onDeleteComment,
  onToggleCommentLike,
  onDeletePost,
  onOpenProfile,
  onShare,
}) {
  const inputRef = useRef(null);
  const [commentText, setCommentText] = useState('');
  const [replyTo, setReplyTo] = useState(null);
  const [editingCommentId, setEditingCommentId] = useState(null);
  const [editBody, setEditBody] = useState('');
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);

  if (!post) return null;

  const isOwner = currentUser && currentUser.username === post.username;
  const comments = post.comments || [];

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!commentText.trim()) return;
    const ok = await onAddComment(post.id, commentText.trim(), replyTo?.id || null);
    if (ok) {
      setCommentText('');
      setReplyTo(null);
      setShowEmojiPicker(false);
    }
  };

  const handleSaveEdit = async (commentId) => {
    if (!editBody.trim()) return;
    const ok = await onEditComment(post.id, commentId, editBody.trim());
    if (ok) {
      setEditingCommentId(null);
      setEditBody('');
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card wide" style={{ overflow: 'hidden' }} onClick={(e) => e.stopPropagation()}>
        <div className="post-detail-grid">
          <div className="post-detail-media">
            <MediaWithFallback src={post.media_url} mediaType={post.media_type} alt={post.caption} />
          </div>

          <div className="post-detail-side">
            <div className="modal-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <button
                  type="button"
                  onClick={() => {
                    onOpenProfile(post.username);
                    onClose();
                  }}
                >
                  <Avatar src={post.avatar_url} username={post.username} size={34} />
                </button>
                <div>
                  <div className="post-username">{post.username}</div>
                  {post.location_tag && (
                    <div className="post-location">
                      <MapPin size={10} /> {post.location_tag}
                    </div>
                  )}
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                {isOwner && (
                  <button
                    type="button"
                    className="icon-btn"
                    onClick={() => {
                      onDeletePost(post.id);
                      onClose();
                    }}
                    aria-label="Delete post"
                  >
                    <Trash2 size={16} />
                  </button>
                )}
                <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
                  <X size={19} />
                </button>
              </div>
            </div>

            <div className="post-detail-scroll">
              {post.caption && (
                <div className="comment-main-row" style={{ paddingBottom: 8, borderBottom: '1px solid var(--border-subtle)' }}>
                  <div className="comment-text">
                    <span className="comment-user">{post.username}</span>
                    {post.caption}
                  </div>
                  <span className="comment-time">{formatRelativeTime(post.created_at)}</span>
                </div>
              )}

              {comments.length === 0 ? (
                <p style={{ fontSize: 13, color: 'var(--text-muted)' }}>No comments yet. Start the conversation!</p>
              ) : (
                comments.map((c) => {
                  const isCommentOwner = currentUser && currentUser.username === c.username;
                  const isEditing = editingCommentId === c.id;
                  return (
                    <div key={c.id} className={`comment-item ${c.parent_id ? 'is-reply' : ''}`}>
                      <div className="comment-main-row">
                        <div className="comment-text">
                          <span className="comment-user">{c.username}</span>
                          {isEditing ? (
                            <span className="comment-edit-inline">
                              <input
                                type="text"
                                value={editBody}
                                onChange={(e) => setEditBody(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') handleSaveEdit(c.id);
                                  if (e.key === 'Escape') setEditingCommentId(null);
                                }}
                                autoFocus
                              />
                              <button type="button" className="mini-icon-btn ok" onClick={() => handleSaveEdit(c.id)}>
                                <Check size={13} />
                              </button>
                              <button type="button" className="mini-icon-btn" onClick={() => setEditingCommentId(null)}>
                                <X size={13} />
                              </button>
                            </span>
                          ) : (
                            <>
                              <span>{c.body}</span>
                              {c.updated_at && <span className="comment-edited-tag"> (edited)</span>}
                            </>
                          )}
                        </div>
                        {!isEditing && (
                          <button
                            type="button"
                            className={`comment-like-btn ${c.is_liked ? 'liked' : ''}`}
                            onClick={() => onToggleCommentLike(post.id, c.id)}
                            aria-label="Like comment"
                          >
                            <Heart size={12} fill={c.is_liked ? '#e11d48' : 'none'} />
                          </button>
                        )}
                      </div>

                      <div className="comment-meta-bar">
                        <span>{formatRelativeTime(c.created_at)}</span>
                        {(c.likes_count || 0) > 0 && <span>{c.likes_count} likes</span>}
                        <button
                          type="button"
                          className="comment-meta-btn"
                          onClick={() => {
                            setReplyTo({ id: c.id, username: c.username });
                            setCommentText(`@${c.username} `);
                            inputRef.current?.focus();
                          }}
                        >
                          <Reply size={11} /> Reply
                        </button>
                        {isCommentOwner && !isEditing && (
                          <>
                            <button
                              type="button"
                              className="comment-meta-btn"
                              onClick={() => {
                                setEditingCommentId(c.id);
                                setEditBody(c.body);
                              }}
                            >
                              <Pencil size={10} /> Edit
                            </button>
                            <button
                              type="button"
                              className="comment-meta-btn danger"
                              onClick={() => onDeleteComment(post.id, c.id)}
                            >
                              <Trash2 size={10} /> Delete
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <div style={{ borderTop: '1px solid var(--border-subtle)', padding: '8px 14px' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <button
                    type="button"
                    className={`action-btn with-count ${post.is_liked ? 'liked' : ''}`}
                    onClick={() => onToggleLike(post.id)}
                  >
                    <Heart size={21} fill={post.is_liked ? '#e11d48' : 'none'} />
                    <span>{formatCount(post.likes_count)}</span>
                  </button>
                  <button
                    type="button"
                    className="action-btn with-count"
                    onClick={() => onShare(post)}
                    aria-label="Share post"
                  >
                    <Send size={19} />
                    {(post.shares_count || 0) > 0 && <span>{formatCount(post.shares_count)}</span>}
                  </button>
                </div>
                <button
                  type="button"
                  className="action-btn"
                  onClick={() => onToggleSave(post.id)}
                >
                  <Bookmark size={21} fill={post.is_saved ? 'currentColor' : 'none'} />
                </button>
              </div>
            </div>

            {replyTo && (
              <div className="replying-chip">
                <span>
                  Replying to <strong>@{replyTo.username}</strong>
                </span>
                <button type="button" onClick={() => setReplyTo(null)}>
                  <X size={13} />
                </button>
              </div>
            )}

            {showEmojiPicker && (
              <div className="emoji-picker-row">
                {QUICK_EMOJIS.map((emoji) => (
                  <button
                    key={emoji}
                    type="button"
                    className="emoji-btn"
                    onClick={() => {
                      setCommentText((prev) => `${prev}${emoji}`);
                      inputRef.current?.focus();
                    }}
                  >
                    {emoji}
                  </button>
                ))}
              </div>
            )}

            <form className="comment-form" onSubmit={handleSubmit}>
              <button
                type="button"
                className="emoji-toggle-btn"
                onClick={() => setShowEmojiPicker((v) => !v)}
                aria-label="Insert emoji"
              >
                <Smile size={18} />
              </button>
              <input
                ref={inputRef}
                type="text"
                className="comment-input"
                placeholder={replyTo ? `Reply to @${replyTo.username}...` : 'Add a comment...'}
                value={commentText}
                onChange={(e) => setCommentText(e.target.value)}
              />
              <button type="submit" className="btn-ghost" disabled={!commentText.trim()}>
                Post
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}
