import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Clock, X } from 'lucide-react';
import { Avatar, MediaWithFallback } from './Common.jsx';
import { formatRelativeTime, formatStoryRemaining } from '../utils/format.js';

const STORY_DURATION_MS = 5000;

export function StoryViewer({ group, onClose, onMarkSeen }) {
  const [index, setIndex] = useState(0);
  const [progress, setProgress] = useState(0);

  const activeStory = group.stories[index];

  useEffect(() => {
    if (activeStory) {
      onMarkSeen(activeStory.id);
    }
  }, [activeStory, onMarkSeen]);

  useEffect(() => {
    setProgress(0);
    const start = Date.now();
    const timer = setInterval(() => {
      const pct = Math.min(100, ((Date.now() - start) / STORY_DURATION_MS) * 100);
      setProgress(pct);
      if (pct >= 100) {
        clearInterval(timer);
        if (index < group.stories.length - 1) {
          setIndex((i) => i + 1);
        } else {
          onClose();
        }
      }
    }, 60);

    return () => clearInterval(timer);
  }, [index, group.stories.length, onClose]);

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowRight') {
        if (index < group.stories.length - 1) setIndex((i) => i + 1);
        else onClose();
      }
      if (e.key === 'ArrowLeft' && index > 0) {
        setIndex((i) => i - 1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [index, group.stories.length, onClose]);

  if (!activeStory) return null;

  return (
    <div className="story-viewer-backdrop" onClick={onClose}>
      <div className="story-viewer-shell" onClick={(e) => e.stopPropagation()}>
        <div className="story-viewer-top">
          <div className="story-progress-bars">
            {group.stories.map((s, idx) => {
              const width = idx < index ? 100 : idx === index ? progress : 0;
              return (
                <div key={s.id} className="story-progress-track">
                  <div className="story-progress-fill" style={{ width: `${width}%` }} />
                </div>
              );
            })}
          </div>

          <div className="story-viewer-meta">
            <div className="story-viewer-user">
              <Avatar src={group.avatar_url} username={group.username} size={32} />
              <span>{group.username}</span>
              <span style={{ opacity: 0.72, fontWeight: 400, fontSize: 12 }}>
                {formatRelativeTime(activeStory.created_at)}
              </span>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span className="story-expiry-pill">
                <Clock size={11} style={{ display: 'inline', marginRight: 4, verticalAlign: '-1px' }} />
                {formatStoryRemaining(activeStory.expires_at)}
              </span>
              <button
                type="button"
                aria-label="Close story"
                onClick={onClose}
                style={{ color: '#fff', display: 'grid', placeItems: 'center', padding: 4 }}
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
            alt={group.username}
            controls={activeStory.media_type === 'video'}
          />
        </div>

        <button
          type="button"
          className="story-nav-zone prev"
          aria-label="Previous story"
          onClick={() => index > 0 && setIndex((i) => i - 1)}
        />
        <button
          type="button"
          className="story-nav-zone next"
          aria-label="Next story"
          onClick={() => (index < group.stories.length - 1 ? setIndex((i) => i + 1) : onClose())}
        />

        {index > 0 && (
          <ChevronLeft
            size={28}
            color="rgba(255,255,255,0.6)"
            style={{ position: 'absolute', left: 10, top: '50%', pointerEvents: 'none' }}
          />
        )}
        {index < group.stories.length - 1 && (
          <ChevronRight
            size={28}
            color="rgba(255,255,255,0.6)"
            style={{ position: 'absolute', right: 10, top: '50%', pointerEvents: 'none' }}
          />
        )}
      </div>
    </div>
  );
}
