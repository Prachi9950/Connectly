import { useState } from 'react';
import {
  Bookmark,
  Heart,
  MessageCircle,
  Music2,
  Plus,
  Send,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { Avatar, MediaWithFallback } from './Common.jsx';
import { formatCount, formatRelativeTime } from '../utils/format.js';

export function ReelsView({
  reels,
  currentUser,
  onToggleLike,
  onToggleSave,
  onToggleFollow,
  onAddReelComment,
  onShareReel,
  onOpenProfile,
  onCreateReel,
}) {
  const [muted, setMuted] = useState(true);
  const [burstId, setBurstId] = useState(null);
  const [commentReelId, setCommentReelId] = useState(null);
  const [commentText, setCommentText] = useState('');

  const activeCommentReel = reels.find((r) => r.id === commentReelId) || null;

  const handleDoubleTap = (reel) => {
    setBurstId(reel.id);
    setTimeout(() => setBurstId(null), 820);
    if (!reel.is_liked) onToggleLike(reel.id);
  };

  const handleCommentSubmit = (e) => {
    e.preventDefault();
    const trimmed = commentText.trim();
    if (!trimmed || !activeCommentReel) return;
    const ok = onAddReelComment(activeCommentReel.id, trimmed);
    if (ok) setCommentText('');
  };

  return (
    <div className="reels-page">
      <div className="reels-top-actions">
        <span className="reels-badge-title">Reels</span>
        <button type="button" className="btn btn-primary" style={{ padding: '7px 14px', borderRadius: 999, fontSize: 12.5 }} onClick={onCreateReel}>
          <Plus size={15} />
          New Reel
        </button>
      </div>

      <div className="reels-feed-snap">
        {reels.map((reel) => {
          const isOwner = currentUser && currentUser.username === reel.username;
          return (
            <article
              key={reel.id}
              className="reel-card"
              onDoubleClick={() => handleDoubleTap(reel)}
            >
              <div className="reel-media-layer">
                <MediaWithFallback
                  src={reel.media_url}
                  mediaType={reel.media_type}
                  alt={reel.caption}
                  controls={false}
                />
                <div className="reel-gradient-overlay" />
              </div>

              {burstId === reel.id && (
                <div className="heart-burst">
                  <Heart size={96} fill="#ff3366" color="#ff3366" />
                </div>
              )}

              {/* Top-right mute button */}
              <button
                type="button"
                className="reel-mute-btn"
                aria-label={muted ? 'Unmute' : 'Mute'}
                onClick={(e) => {
                  e.stopPropagation();
                  setMuted((m) => !m);
                }}
              >
                {muted ? <VolumeX size={17} /> : <Volume2 size={17} />}
              </button>

              {/* Right-side Instagram-style action column */}
              <div className="reel-actions-col">
                <button
                  type="button"
                  className={`reel-action-btn ${reel.is_liked ? 'liked' : ''}`}
                  onClick={() => onToggleLike(reel.id)}
                  aria-label="Like reel"
                >
                  <Heart size={26} fill={reel.is_liked ? '#ff3366' : 'none'} />
                  <span>{formatCount(reel.likes_count)}</span>
                </button>

                <button
                  type="button"
                  className="reel-action-btn"
                  onClick={() => setCommentReelId(reel.id)}
                  aria-label="Comments"
                >
                  <MessageCircle size={25} />
                  <span>{reel.comments?.length || 0}</span>
                </button>

                <button
                  type="button"
                  className="reel-action-btn"
                  onClick={() => onShareReel(reel)}
                  aria-label="Share reel"
                >
                  <Send size={24} />
                  <span>{formatCount(reel.shares_count || 0)}</span>
                </button>

                <button
                  type="button"
                  className={`reel-action-btn ${reel.is_saved ? 'saved' : ''}`}
                  onClick={() => onToggleSave(reel.id)}
                  aria-label="Save reel"
                >
                  <Bookmark size={24} fill={reel.is_saved ? '#fbbf24' : 'none'} />
                </button>

                <div className="reel-audio-disc">
                  <Music2 size={13} />
                </div>
              </div>

              {/* Bottom creator info & caption */}
              <div className="reel-bottom-info">
                <div className="reel-creator-row">
                  <button type="button" onClick={() => onOpenProfile(reel.username)}>
                    <Avatar src={reel.avatar_url} username={reel.username} size={36} />
                  </button>
                  <button
                    type="button"
                    className="reel-username"
                    onClick={() => onOpenProfile(reel.username)}
                  >
                    {reel.username}
                  </button>
                  {!isOwner && (
                    <button
                      type="button"
                      className={`reel-follow-chip ${reel.is_following ? 'following' : ''}`}
                      onClick={() => onToggleFollow(reel.username)}
                    >
                      {reel.is_following ? 'Following' : 'Follow'}
                    </button>
                  )}
                </div>

                <p className="reel-caption">{reel.caption}</p>

                <div className="reel-audio-line">
                  <Music2 size={12} />
                  <span>{reel.audio_name || `Original audio · ${reel.username}`}</span>
                </div>
              </div>
            </article>
          );
        })}
      </div>

      {/* Reels Comments Drawer */}
      {activeCommentReel && (
        <div className="modal-backdrop" onClick={() => setCommentReelId(null)}>
          <div className="modal-card reel-comments-drawer" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 className="modal-title">
                Comments ({activeCommentReel.comments?.length || 0})
              </h3>
              <button type="button" className="icon-btn" onClick={() => setCommentReelId(null)} aria-label="Close">
                <X size={19} />
              </button>
            </div>
            <div className="modal-body" style={{ maxHeight: 340, overflowY: 'auto' }}>
              {(activeCommentReel.comments || []).length === 0 ? (
                <p className="form-hint" style={{ textAlign: 'center', padding: '18px 0' }}>
                  No comments yet. Be the first!
                </p>
              ) : (
                activeCommentReel.comments.map((c) => (
                  <div key={c.id} className="comment-row">
                    <div className="comment-text">
                      <span className="comment-user">{c.username}</span>
                      <span>{c.body}</span>
                    </div>
                    <span className="comment-time">{formatRelativeTime(c.created_at)}</span>
                  </div>
                ))
              )}
            </div>
            <form className="comment-form" onSubmit={handleCommentSubmit}>
              <input
                type="text"
                className="comment-input"
                placeholder={`Comment on @${activeCommentReel.username}'s reel...`}
                value={commentText}
                onChange={(e) => setCommentText(e.target.value)}
                autoFocus
              />
              <button type="submit" className="btn-ghost" disabled={!commentText.trim()}>
                Post
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
