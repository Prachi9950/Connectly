import { useRef, useState } from 'react';
import {
  Bookmark,
  Check,
  Heart,
  MapPin,
  MessageCircle,
  Pencil,
  Reply,
  Send,
  Smile,
  Trash2,
  X,
} from 'lucide-react';
import { Avatar, MediaWithFallback } from './Common.jsx';
import { formatCount, formatRelativeTime } from '../utils/format.js';

const QUICK_EMOJIS = ['❤️', '🔥', '👏', '😍', '😂', '✨', '🙌', '💯'];

export function PostCard({
  post,
  currentUser,
  onToggleLike,
  onToggleSave,
  onLoadComments,
  onAddComment,
  onEditComment,
  onDeleteComment,
  onToggleCommentLike,
  onDeletePost,
  onOpenProfile,
  onToggleFollow,
  onShare,
}) {
  const inputRef = useRef(null);
  const [showAllComments, setShowAllComments] = useState(false);
  const [commentText, setCommentText] = useState('');
  const [replyTo, setReplyTo] = useState(null); // { id, username }
  const [editingCommentId, setEditingCommentId] = useState(null);
  const [editBody, setEditBody] = useState('');
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [heartBurst, setHeartBurst] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [loadingComments, setLoadingComments] = useState(false);

  const isOwner = currentUser && currentUser.username === post.username;
  const comments = post.comments || [];
  const totalCommentCount = Math.max(comments.length, post.comments_count || 0);
  const visibleComments = showAllComments ? comments : comments.slice(-2);

  const handleDoubleTap = () => {
    setHeartBurst(true);
    setTimeout(() => setHeartBurst(false), 850);
    if (!post.is_liked) {
      onToggleLike(post.id);
    }
  };

  const handleOpenComments = async () => {
    setShowAllComments(true);
    if (onLoadComments) {
      setLoadingComments(true);
      await onLoadComments(post.id).finally(() => setLoadingComments(false));
    }
    setTimeout(() => inputRef.current?.focus(), 60);
  };

  const handleReplyClick = (comment) => {
    setShowAllComments(true);
    setReplyTo({ id: comment.id, username: comment.username });
    const mention = `@${comment.username} `;
    setCommentText((prev) => (prev.startsWith(mention) ? prev : `${mention}${prev}`));
    setTimeout(() => inputRef.current?.focus(), 40);
  };

  const handleCommentSubmit = async (e) => {
    e.preventDefault();
    const trimmed = commentText.trim();
    if (!trimmed) return;
    setSubmitting(true);
    try {
      const ok = await onAddComment(post.id, trimmed, replyTo?.id || null);
      if (ok) {
        setCommentText('');
        setReplyTo(null);
        setShowEmojiPicker(false);
        setShowAllComments(true);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleStartEdit = (comment) => {
    setEditingCommentId(comment.id);
    setEditBody(comment.body);
  };

  const handleSaveEdit = async (commentId) => {
    const trimmed = editBody.trim();
    if (!trimmed) return;
    const ok = await onEditComment(post.id, commentId, trimmed);
    if (ok) {
      setEditingCommentId(null);
      setEditBody('');
    }
  };

  return (
    <article className="post-card" id={`post-card-${post.id}`}>
      <header className="post-header">
        <button type="button" onClick={() => onOpenProfile(post.username)}>
          <Avatar src={post.avatar_url} username={post.username} size={38} />
        </button>

        <div className="post-author-info">
          <div className="post-author-line">
            <button
              type="button"
              className="post-username"
              onClick={() => onOpenProfile(post.username)}
            >
              {post.username}
            </button>
            <span className="post-time">· {formatRelativeTime(post.created_at)}</span>
          </div>
          {post.location_tag && (
            <div className="post-location" title="Manual location tag (no GPS tracking)">
              <MapPin size={11} />
              <span>{post.location_tag}</span>
            </div>
          )}
        </div>

        {isOwner ? (
          <button
            type="button"
            className="icon-btn"
            aria-label="Delete post"
            title="Delete post"
            onClick={() => onDeletePost(post.id)}
          >
            <Trash2 size={16} />
          </button>
        ) : (
          <button
            type="button"
            className={`btn-follow ${post.is_following ? 'following' : ''}`}
            onClick={() => onToggleFollow(post.username)}
          >
            {post.is_following ? 'Following' : 'Follow'}
          </button>
        )}
      </header>

      <div className="post-media-wrap" onDoubleClick={handleDoubleTap}>
        <MediaWithFallback src={post.media_url} mediaType={post.media_type} alt={post.caption} />
        {heartBurst && (
          <div className="heart-burst">
            <Heart size={94} fill="#ff3366" color="#ff3366" />
          </div>
        )}
      </div>

      <div className="post-body">
        <div className="post-actions">
          <div className="post-actions-left">
            <button
              type="button"
              className={`action-btn with-count ${post.is_liked ? 'liked' : ''}`}
              aria-label={post.is_liked ? 'Unlike post' : 'Like post'}
              onClick={() => onToggleLike(post.id)}
            >
              <Heart size={22} fill={post.is_liked ? '#e11d48' : 'none'} />
              <span>{formatCount(post.likes_count)}</span>
            </button>

            <button
              type="button"
              className="action-btn with-count"
              aria-label="Open comments"
              onClick={handleOpenComments}
            >
              <MessageCircle size={21} />
              <span>{totalCommentCount}</span>
            </button>

            <button
              type="button"
              className="action-btn with-count"
              aria-label="Share post"
              onClick={() => onShare(post)}
            >
              <Send size={20} />
              {(post.shares_count || 0) > 0 && <span>{formatCount(post.shares_count)}</span>}
            </button>
          </div>

          <button
            type="button"
            className={`action-btn ${post.is_saved ? 'saved' : ''}`}
            aria-label={post.is_saved ? 'Remove bookmark' : 'Save post'}
            onClick={() => onToggleSave(post.id)}
          >
            <Bookmark size={22} fill={post.is_saved ? 'currentColor' : 'none'} />
          </button>
        </div>

        <div className="post-likes">{formatCount(post.likes_count)} likes</div>

        {post.caption && (
          <div className="post-caption">
            <button
              type="button"
              className="post-caption-user"
              onClick={() => onOpenProfile(post.username)}
            >
              {post.username}
            </button>
            <span>{post.caption}</span>
          </div>
        )}

        {totalCommentCount > 2 && !showAllComments && (
          <button
            type="button"
            className="post-comments-toggle"
            onClick={handleOpenComments}
          >
            View all {totalCommentCount} comments
          </button>
        )}

        {loadingComments && (
          <p className="form-hint" style={{ margin: '6px 0 0' }}>Loading comments...</p>
        )}

        {visibleComments.length > 0 && (
          <div className="comments-list">
            {visibleComments.map((c) => {
              const isCommentOwner = currentUser && currentUser.username === c.username;
              const isEditing = editingCommentId === c.id;

              return (
                <div key={c.id} className={`comment-item ${c.parent_id ? 'is-reply' : ''}`}>
                  <div className="comment-main-row">
                    <div className="comment-text">
                      <button
                        type="button"
                        className="comment-user"
                        onClick={() => onOpenProfile(c.username)}
                      >
                        {c.username}
                      </button>

                      {isEditing ? (
                        <span className="comment-edit-inline">
                          <input
                            type="text"
                            value={editBody}
                            maxLength={1000}
                            onChange={(e) => setEditBody(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') handleSaveEdit(c.id);
                              if (e.key === 'Escape') setEditingCommentId(null);
                            }}
                            autoFocus
                          />
                          <button
                            type="button"
                            className="mini-icon-btn ok"
                            onClick={() => handleSaveEdit(c.id)}
                            aria-label="Save comment edit"
                          >
                            <Check size={13} />
                          </button>
                          <button
                            type="button"
                            className="mini-icon-btn"
                            onClick={() => setEditingCommentId(null)}
                            aria-label="Cancel edit"
                          >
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
                        aria-label={c.is_liked ? 'Unlike comment' : 'Like comment'}
                        onClick={() => onToggleCommentLike(post.id, c.id)}
                      >
                        <Heart size={12} fill={c.is_liked ? '#e11d48' : 'none'} />
                      </button>
                    )}
                  </div>

                  <div className="comment-meta-bar">
                    <span>{formatRelativeTime(c.created_at)}</span>
                    {(c.likes_count || 0) > 0 && (
                      <span>
                        {c.likes_count} {c.likes_count === 1 ? 'like' : 'likes'}
                      </span>
                    )}
                    <button
                      type="button"
                      className="comment-meta-btn"
                      onClick={() => handleReplyClick(c)}
                    >
                      <Reply size={11} />
                      Reply
                    </button>
                    {isCommentOwner && !isEditing && (
                      <>
                        <button
                          type="button"
                          className="comment-meta-btn"
                          onClick={() => handleStartEdit(c)}
                        >
                          <Pencil size={10} />
                          Edit
                        </button>
                        <button
                          type="button"
                          className="comment-meta-btn danger"
                          onClick={() => onDeleteComment(post.id, c.id)}
                        >
                          <Trash2 size={10} />
                          Delete
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Reply chip + Emoji bar */}
      {replyTo && (
        <div className="replying-chip">
          <span>
            Replying to <strong>@{replyTo.username}</strong>
          </span>
          <button
            type="button"
            onClick={() => setReplyTo(null)}
            aria-label="Cancel reply"
          >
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

      <form className="comment-form" onSubmit={handleCommentSubmit}>
        <button
          type="button"
          className="emoji-toggle-btn"
          aria-label="Insert emoji"
          onClick={() => setShowEmojiPicker((v) => !v)}
        >
          <Smile size={18} />
        </button>

        <input
          ref={inputRef}
          type="text"
          className="comment-input"
          placeholder={
            replyTo ? `Reply to @${replyTo.username}...` : 'Add a comment...'
          }
          value={commentText}
          onChange={(e) => setCommentText(e.target.value)}
          maxLength={1000}
        />

        {commentText.length > 800 && (
          <span className="comment-char-count">{1000 - commentText.length}</span>
        )}

        <button
          type="submit"
          className="btn-ghost"
          disabled={!commentText.trim() || submitting}
        >
          {submitting ? '...' : 'Post'}
        </button>
      </form>
    </article>
  );
}
