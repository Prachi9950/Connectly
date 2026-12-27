import { useEffect, useRef } from 'react';
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { useState } from 'react';
import { Avatar } from './Common.jsx';

/**
 * Groups active 24h stories by user with Instagram-exact ordering:
 * - Within each user: oldest (first posted) story plays FIRST, newer stories play AFTER.
 * - Across users: unviewed story rings appear first, viewed rings move to the end.
 */
export function groupStoriesInstagramOrder(stories, seenStoryIds) {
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

  const groups = Array.from(groupedMap.values()).map((group) => {
    // Oldest story FIRST -> newest story LAST (exact Instagram sequence)
    const sorted = [...group.stories].sort(
      (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
    );
    const allSeen = sorted.every((s) => seenStoryIds.has(s.id));
    const latestTs = new Date(sorted[sorted.length - 1]?.created_at || 0).getTime();
    return { ...group, stories: sorted, allSeen, latestTs };
  });

  // Unviewed rings first (newest activity first), viewed rings pushed to the end
  groups.sort((a, b) => {
    if (a.allSeen !== b.allSeen) return a.allSeen ? 1 : -1;
    return b.latestTs - a.latestTs;
  });

  return groups;
}

export function StoryBar({ groups, currentUser, onOpenStoryGroup, onAddStory }) {
  const scrollRef = useRef(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);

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
          onClick={() => scrollBy(-240)}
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
          const isLiveFeatured = idx === 0 && !group.allSeen;

          return (
            <button
              key={group.user_id}
              type="button"
              className="story-item"
              onClick={() => onOpenStoryGroup(idx)}
            >
              <div className="story-avatar-shell">
                <Avatar
                  src={group.avatar_url}
                  username={group.username}
                  size={64}
                  hasRing
                  seen={group.allSeen}
                />
                {isLiveFeatured && <span className="story-live-pill">LIVE</span>}
              </div>
              <span className={`story-label ${group.allSeen ? 'seen' : ''}`}>
                {group.username}
              </span>
            </button>
          );
        })}
      </div>

      {canScrollRight && (
        <button
          type="button"
          className="stories-scroll-btn right"
          aria-label="Scroll stories right"
          onClick={() => scrollBy(240)}
        >
          <ChevronRight size={16} />
        </button>
      )}
    </section>
  );
}
