import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { Avatar } from './Common.jsx';

export function StoryBar({ stories, currentUser, seenStoryIds, onOpenStory, onAddStory }) {
  const scrollRef = useRef(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);

  // Group active stories by user so each user has one ring
  const groupedMap = new Map();
  for (const story of stories) {
    if (!groupedMap.has(story.user_id)) {
      groupedMap.set(story.user_id, {
        user_id: story.user_id,
        username: story.username,
        avatar_url: story.avatar_url,
        stories: [],
      });
    }
    groupedMap.get(story.user_id).stories.push(story);
  }
  const groups = Array.from(groupedMap.values());

  const updateScrollButtons = () => {
    const el = scrollRef.current;
    if (!el) return;
    setCanScrollLeft(el.scrollLeft > 4);
    setCanScrollRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 4);
  };

  useEffect(() => {
    updateScrollButtons();
    window.addEventListener('resize', updateScrollButtons);
    return () => window.removeEventListener('resize', updateScrollButtons);
  }, [groups.length]);

  const scrollBy = (delta) => {
    scrollRef.current?.scrollBy({ left: delta, behavior: 'smooth' });
  };

  return (
    <section className="stories-card" aria-label="24-Hour Stories">
      {canScrollLeft && (
        <button
          type="button"
          className="stories-scroll-btn left"
          aria-label="Scroll stories left"
          onClick={() => scrollBy(-220)}
        >
          <ChevronLeft size={16} />
        </button>
      )}

      <div ref={scrollRef} className="stories-scroll" onScroll={updateScrollButtons}>
        <button type="button" className="story-item" onClick={onAddStory}>
          <div className="story-avatar-shell">
            <Avatar
              src={currentUser?.avatar_url}
              username={currentUser?.username || 'You'}
              size={64}
              useIconFallback
            />
            <span className="story-add-badge">
              <Plus size={13} strokeWidth={3} />
            </span>
          </div>
          <span className="story-label">Your story</span>
        </button>

        {groups.map((group, idx) => {
          const allSeen = group.stories.every((s) => seenStoryIds.has(s.id));
          const isLiveFeatured = idx === 0 && !allSeen;

          return (
            <button
              key={group.user_id}
              type="button"
              className="story-item"
              onClick={() => onOpenStory(group)}
            >
              <div className="story-avatar-shell">
                <Avatar
                  src={group.avatar_url}
                  username={group.username}
                  size={64}
                  hasRing
                  seen={allSeen}
                />
                {isLiveFeatured && <span className="story-live-pill">LIVE</span>}
              </div>
              <span className={`story-label ${allSeen ? 'seen' : ''}`}>{group.username}</span>
            </button>
          );
        })}
      </div>

      {canScrollRight && (
        <button
          type="button"
          className="stories-scroll-btn right"
          aria-label="Scroll stories right"
          onClick={() => scrollBy(220)}
        >
          <ChevronRight size={16} />
        </button>
      )}
    </section>
  );
}
