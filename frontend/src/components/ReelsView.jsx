import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Bookmark,
  ChevronDown,
  ChevronUp,
  Heart,
  MessageCircle,
  Music2,
  Play,
  Plus,
  Send,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { Avatar } from './Common.jsx';
import { formatCount, formatRelativeTime } from '../utils/format.js';

function ReelSlide({
  reel,
  isActive,
  muted,
  onToggleMute,
  currentUser,
  onToggleLike,
  onToggleSave,
  onToggleFollow,
  onOpenComments,
  onShareReel,
  onOpenProfile,
}) {
  const videoRef = useRef(null);
  const lastTapRef = useRef(0);
  const [isPaused, setIsPaused] = useState(false);
  const [showBurst, setShowBurst] = useState(false);

  // Auto-play ONLY when this slide is snapped into view (exact YouTube Shorts / Reels behavior)
  useEffect(() => {
    const vid = videoRef.current;
    if (!vid) return;

    if (isActive && !isPaused) {
      vid.play().catch(() => {});
    } else {
      vid.pause();
      if (!isActive) {
        vid.currentTime = 0;
        setIsPaused(false);
      }
    }
  }, [isActive, isPaused]);

  useEffect(() => {
    const vid = videoRef.current;
    if (vid) vid.muted = muted;
  }, [muted]);

  const handleSurfaceClick = () => {
    const now = Date.now();
    if (now - lastTapRef.current < 260) {
      // Double tap -> Like + burst
      setShowBurst(true);
      setTimeout(() => setShowBurst(false), 820);
      if (!reel.is_liked) onToggleLike(reel.id);
    } else if (reel.media_type === 'video') {
      // Single tap -> Play / Pause toggle
      setIsPaused((prev) => !prev);
    }
    lastTapRef.current = now;
  };

  const isOwner = currentUser && currentUser.username === reel.username;

  return (
    <article className="reel-slide" data-reel-id={reel.id}>
      <div className="reel-stage" onClick={handleSurfaceClick}>
        {/* Ambient blur backdrop behind video for seamless full-bleed feel */}
        {reel.poster_url && (
          <img src={reel.poster_url} alt="" aria-hidden="true" className="reel-bg-blur" />
        )}

        {reel.media_type === 'video' ? (
          <video
            ref={videoRef}
            className="reel-video"
            src={reel.media_url}
            poster={reel.poster_url}
            loop
            muted={muted}
            playsInline
            preload={isActive ? 'auto' : 'metadata'}
          />
        ) : (
          <img className="reel-video" src={reel.media_url} alt={reel.caption} />
        )}

        <div className="reel-gradient-overlay" />

        {showBurst && (
          <div className="heart-burst">
            <Heart size={96} fill="#ff3366" color="#ff3366" />
          </div>
        )}

        {isPaused && reel.media_type === 'video' && (
          <div className="reel-pause-indicator">
            <Play size={34} fill="#fff" color="#fff" />
          </div>
        )}

        {/* Top-right Mute/Unmute button */}
        <button
          type="button"
          className="reel-mute-btn"
          aria-label={muted ? 'Unmute video' : 'Mute video'}
          onClick={(e) => {
            e.stopPropagation();
            onToggleMute();
          }}
        >
          {muted ? <VolumeX size={18} /> : <Volume2 size={18} />}
        </button>

        {/* Right-side engagement rail */}
        <div className="reel-actions-col" onClick={(e) => e.stopPropagation()}>
          <button
            type="button"
            className={`reel-action-btn ${reel.is_liked ? 'liked' : ''}`}
            onClick={() => onToggleLike(reel.id)}
            aria-label="Like reel"
          >
            <Heart size={27} fill={reel.is_liked ? '#ff3366' : 'none'} />
            <span>{formatCount(reel.likes_count)}</span>
          </button>

          <button
            type="button"
            className="reel-action-btn"
            onClick={() => onOpenComments(reel.id)}
            aria-label="Comments"
          >
            <MessageCircle size={26} />
            <span>{reel.comments?.length || 0}</span>
          </button>

          <button
            type="button"
            className="reel-action-btn"
            onClick={() => onShareReel(reel)}
            aria-label="Share reel"
          >
            <Send size={25} />
            <span>{formatCount(reel.shares_count || 0)}</span>
          </button>

          <button
            type="button"
            className={`reel-action-btn ${reel.is_saved ? 'saved' : ''}`}
            onClick={() => onToggleSave(reel.id)}
            aria-label="Save reel"
          >
            <Bookmark size={25} fill={reel.is_saved ? '#fbbf24' : 'none'} />
          </button>

          <div className={`reel-audio-disc ${isActive && !isPaused ? 'spinning' : ''}`}>
            <Music2 size={13} />
          </div>
        </div>

        {/* Bottom creator info & caption */}
        <div className="reel-bottom-info" onClick={(e) => e.stopPropagation()}>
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
      </div>
    </article>
  );
}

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
  const viewportRef = useRef(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const [muted, setMuted] = useState(true);
  const [commentReelId, setCommentReelId] = useState(null);
  const [commentText, setCommentText] = useState('');

  const activeCommentReel = reels.find((r) => r.id === commentReelId) || null;

  // Detect which full-screen reel slide is snapped into view
  useEffect(() => {
    const container = viewportRef.current;
    if (!container) return undefined;

    const slides = Array.from(container.querySelectorAll('.reel-slide'));
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting && entry.intersectionRatio >= 0.6) {
            const idx = slides.indexOf(entry.target);
            if (idx >= 0) setActiveIndex(idx);
          }
        }
      },
      { root: container, threshold: [0.6] }
    );

    slides.forEach((slide) => observer.observe(slide));
    return () => observer.disconnect();
  }, [reels.length]);

  const scrollToSlide = useCallback(
    (nextIndex) => {
      const container = viewportRef.current;
      if (!container) return;
      const clamped = Math.max(0, Math.min(reels.length - 1, nextIndex));
      const slides = container.querySelectorAll('.reel-slide');
      slides[clamped]?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    },
    [reels.length]
  );

  // Keyboard ArrowUp / ArrowDown navigation (just like YouTube Shorts)
  useEffect(() => {
    const onKeyDown = (e) => {
      if (commentReelId) return;
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        scrollToSlide(activeIndex + 1);
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        scrollToSlide(activeIndex - 1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeIndex, commentReelId, scrollToSlide]);

  const handleCommentSubmit = (e) => {
    e.preventDefault();
    const trimmed = commentText.trim();
    if (!trimmed || !activeCommentReel) return;
    const ok = onAddReelComment(activeCommentReel.id, trimmed);
    if (ok) setCommentText('');
  };

  return (
    <div className="reels-fullscreen-shell">
      {/* Subtle floating + Reel button */}
      <button
        type="button"
        className="reels-create-fab"
        onClick={onCreateReel}
        aria-label="Create new reel"
      >
        <Plus size={16} />
        <span>New Reel</span>
      </button>

      {/* True full-height snap-scrolling Shorts/Reels viewport */}
      <div ref={viewportRef} className="reels-viewport">
        {reels.map((reel, idx) => (
          <ReelSlide
            key={reel.id}
            reel={reel}
            isActive={idx === activeIndex}
            muted={muted}
            onToggleMute={() => setMuted((m) => !m)}
            currentUser={currentUser}
            onToggleLike={onToggleLike}
            onToggleSave={onToggleSave}
            onToggleFollow={onToggleFollow}
            onOpenComments={(id) => setCommentReelId(id)}
            onShareReel={onShareReel}
            onOpenProfile={onOpenProfile}
          />
        ))}
      </div>

      {/* Desktop YouTube Shorts-style Up / Down scroll buttons */}
      <div className="reels-desktop-controls">
        <button
          type="button"
          className="reels-nav-arrow"
          disabled={activeIndex <= 0}
          aria-label="Previous reel"
          onClick={() => scrollToSlide(activeIndex - 1)}
        >
          <ChevronUp size={22} />
        </button>
        <button
          type="button"
          className="reels-nav-arrow"
          disabled={activeIndex >= reels.length - 1}
          aria-label="Next reel"
          onClick={() => scrollToSlide(activeIndex + 1)}
        >
          <ChevronDown size={22} />
        </button>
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
