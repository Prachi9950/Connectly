import { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Clock, Pause, X } from 'lucide-react';
import { Avatar, MediaWithFallback } from './Common.jsx';
import { formatRelativeTime, formatStoryRemaining } from '../utils/format.js';

const STORY_DURATION_MS = 5000;

/**
 * Instagram-exact Story Viewer:
 * - Plays each user's stories from oldest (first posted) -> newest.
 * - Clicking right / ArrowRight / timer end seamlessly jumps to the NEXT user's stories.
 * - Clicking left / ArrowLeft jumps back to the previous story (or previous user's last story).
 * - Hold (pointer down) pauses the progress timer just like Instagram.
 */
export function StoryViewer({ groups, initialGroupIndex = 0, onClose, onMarkSeen }) {
  const [groupIndex, setGroupIndex] = useState(initialGroupIndex);
  const [storyIndex, setStoryIndex] = useState(0);
  const [progress, setProgress] = useState(0);
  const [paused, setPaused] = useState(false);

  const elapsedRef = useRef(0);
  const lastTickRef = useRef(Date.now());

  const activeGroup = groups[groupIndex];
  const activeStory = activeGroup?.stories?.[storyIndex];

  // When opening a user's stories, start at their first UNSEEN story (or oldest story if all seen)
  useEffect(() => {
    const startGroup = groups[initialGroupIndex];
    if (!startGroup) return;
    setGroupIndex(initialGroupIndex);
    setStoryIndex(0);
    setProgress(0);
    elapsedRef.current = 0;
  }, [initialGroupIndex]); // eslint-disable-line react-hooks/exhaustive-deps

  // Mark currently visible story as seen
  useEffect(() => {
    if (activeStory?.id) {
      onMarkSeen(activeStory.id);
    }
  }, [activeStory?.id, onMarkSeen]);

  const goNext = useCallback(() => {
    if (!activeGroup) {
      onClose();
      return;
    }
    if (storyIndex < activeGroup.stories.length - 1) {
      setStoryIndex((i) => i + 1);
    } else if (groupIndex < groups.length - 1) {
      setGroupIndex((g) => g + 1);
      setStoryIndex(0);
    } else {
      onClose();
    }
  }, [activeGroup, groupIndex, groups.length, onClose, storyIndex]);

  const goPrev = useCallback(() => {
    if (storyIndex > 0) {
      setStoryIndex((i) => i - 1);
    } else if (groupIndex > 0) {
      const prevGroup = groups[groupIndex - 1];
      setGroupIndex((g) => g - 1);
      setStoryIndex(Math.max(0, (prevGroup?.stories?.length || 1) - 1));
    } else {
      elapsedRef.current = 0;
      setProgress(0);
    }
  }, [groupIndex, groups, storyIndex]);

  // Reset progress bar whenever the active story changes
  useEffect(() => {
    elapsedRef.current = 0;
    lastTickRef.current = Date.now();
    setProgress(0);
  }, [groupIndex, storyIndex]);

  // Progress timer with hold-to-pause support
  useEffect(() => {
    if (paused) return undefined;
    lastTickRef.current = Date.now();
    const timer = setInterval(() => {
      const now = Date.now();
      elapsedRef.current += now - lastTickRef.current;
      lastTickRef.current = now;
      const pct = Math.min(100, (elapsedRef.current / STORY_DURATION_MS) * 100);
      setProgress(pct);
      if (pct >= 100) {
        clearInterval(timer);
        goNext();
      }
    }, 50);

    return () => clearInterval(timer);
  }, [goNext, paused, groupIndex, storyIndex]);

  // Keyboard navigation
  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowRight') goNext();
      if (e.key === 'ArrowLeft') goPrev();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [goNext, goPrev, onClose]);

  if (!activeGroup || !activeStory) return null;

  const hasPrev = storyIndex > 0 || groupIndex > 0;
  const hasNext = storyIndex < activeGroup.stories.length - 1 || groupIndex < groups.length - 1;
  const nextGroup = groupIndex < groups.length - 1 ? groups[groupIndex + 1] : null;

  return (
    <div className="story-viewer-backdrop" onClick={onClose}>
      {/* Desktop previous-user arrow button */}
      {hasPrev && (
        <button
          type="button"
          className="story-outer-nav prev"
          aria-label="Previous story"
          onClick={(e) => {
            e.stopPropagation();
            goPrev();
          }}
        >
          <ChevronLeft size={24} />
        </button>
      )}

      <div
        className="story-viewer-shell"
        onClick={(e) => e.stopPropagation()}
        onPointerDown={() => setPaused(true)}
        onPointerUp={() => setPaused(false)}
        onPointerLeave={() => setPaused(false)}
      >
        <div className="story-viewer-top">
          <div className="story-progress-bars">
            {activeGroup.stories.map((s, idx) => {
              const width = idx < storyIndex ? 100 : idx === storyIndex ? progress : 0;
              return (
                <div key={s.id} className="story-progress-track">
                  <div className="story-progress-fill" style={{ width: `${width}%` }} />
                </div>
              );
            })}
          </div>

          <div className="story-viewer-meta">
            <div className="story-viewer-user">
              <Avatar src={activeGroup.avatar_url} username={activeGroup.username} size={32} />
              <span>{activeGroup.username}</span>
              <span style={{ opacity: 0.72, fontWeight: 400, fontSize: 12 }}>
                {formatRelativeTime(activeStory.created_at)}
              </span>
              {paused && (
                <span className="story-expiry-pill" style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                  <Pause size={10} /> Paused
                </span>
              )}
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span className="story-expiry-pill">
                <Clock size={11} style={{ display: 'inline', marginRight: 4, verticalAlign: '-1px' }} />
                {formatStoryRemaining(activeStory.expires_at)}
              </span>
              <button
                type="button"
                aria-label="Close story"
                onClick={(e) => {
                  e.stopPropagation();
                  onClose();
                }}
                style={{ color: '#fff', display: 'grid', placeItems: 'center', padding: 4, position: 'relative', zIndex: 5 }}
              >
                <X size={20} />
              </button>
            </div>
          </div>
        </div>

        <div className="story-viewer-media">
          {activeStory.media_type === 'image' && activeStory.media_url && (
            <img
              src={activeStory.media_url}
              alt=""
              aria-hidden="true"
              className="story-viewer-bg-blur"
            />
          )}
          <MediaWithFallback
            src={activeStory.media_url}
            mediaType={activeStory.media_type}
            alt={activeGroup.username}
            controls={activeStory.media_type === 'video'}
          />
        </div>

        {/* Instagram tap zones: left = prev, right = next story / next user */}
        <button
          type="button"
          className="story-nav-zone prev"
          aria-label="Previous story"
          onClick={(e) => {
            e.stopPropagation();
            goPrev();
          }}
        />
        <button
          type="button"
          className="story-nav-zone next"
          aria-label={hasNext ? 'Next story' : 'Close story viewer'}
          onClick={(e) => {
            e.stopPropagation();
            goNext();
          }}
        />

        {/* Subtle bottom pill hinting next user's story (mobile & desktop) */}
        {nextGroup && (
          <button
            type="button"
            className="story-next-hint"
            onClick={(e) => {
              e.stopPropagation();
              setGroupIndex((g) => g + 1);
              setStoryIndex(0);
            }}
          >
            <span>Next: @{nextGroup.username}</span>
            <ChevronRight size={13} />
          </button>
        )}
      </div>

      {/* Desktop next-user arrow button */}
      {hasNext && (
        <button
          type="button"
          className="story-outer-nav next"
          aria-label="Next story"
          onClick={(e) => {
            e.stopPropagation();
            goNext();
          }}
        >
          <ChevronRight size={24} />
        </button>
      )}
    </div>
  );
}
