import { useEffect, useState } from 'react';
import { Heart, MessageCircle, Search, X } from 'lucide-react';
import { Avatar, MediaWithFallback } from './Common.jsx';
import { formatCount } from '../utils/format.js';

export function SearchView({
  users,
  posts,
  currentUser,
  onSearchUsers,
  onToggleFollow,
  onOpenProfile,
  onOpenPostDetail,
}) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState(users);

  useEffect(() => {
    const timer = setTimeout(async () => {
      const trimmed = query.trim();
      if (!trimmed) {
        setResults(users);
        return;
      }
      const matched = await onSearchUsers(trimmed);
      setResults(matched);
    }, 180);
    return () => clearTimeout(timer);
  }, [query, users, onSearchUsers]);

  return (
    <div className="content-wide">
      <div className="search-box">
        <Search size={18} color="var(--text-muted)" />
        <input
          type="text"
          className="search-input"
          placeholder="Search users by username or bio..."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          autoFocus
        />
        {query && (
          <button type="button" className="icon-btn" onClick={() => setQuery('')} aria-label="Clear">
            <X size={16} />
          </button>
        )}
      </div>

      <section>
        <div className="section-label">
          {query.trim() ? `People matching "${query.trim()}"` : 'Discover creators'}
        </div>

        {results.length === 0 ? (
          <div className="empty-state" style={{ padding: 28 }}>
            <p>No users matched "{query}".</p>
          </div>
        ) : (
          <div className="user-results-grid">
            {results.map((user) => {
              const isSelf = currentUser && currentUser.username === user.username;
              return (
                <div key={user.id} className="user-card">
                  <button type="button" onClick={() => onOpenProfile(user.username)}>
                    <Avatar src={user.avatar_url} username={user.username} size={46} />
                  </button>
                  <button
                    type="button"
                    className="suggestion-info"
                    onClick={() => onOpenProfile(user.username)}
                  >
                    <span className="suggestion-username">@{user.username}</span>
                    <div className="suggestion-bio">
                      {formatCount(user.followers_count || 0)} followers
                    </div>
                  </button>
                  {!isSelf && (
                    <button
                      type="button"
                      className={`btn-follow ${user.is_following ? 'following' : ''}`}
                      onClick={() => onToggleFollow(user.username)}
                    >
                      {user.is_following ? 'Following' : 'Follow'}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      <section>
        <div className="section-label">Explore posts</div>
        <div className="explore-grid">
          {posts.map((post) => (
            <button
              key={post.id}
              type="button"
              className="grid-tile"
              onClick={() => onOpenPostDetail(post.id)}
            >
              <MediaWithFallback
                src={post.media_url}
                mediaType={post.media_type}
                alt={post.caption}
                controls={false}
              />
              <div className="grid-tile-overlay">
                <span className="grid-stat">
                  <Heart size={16} fill="#fff" /> {formatCount(post.likes_count)}
                </span>
                <span className="grid-stat">
                  <MessageCircle size={16} fill="#fff" /> {post.comments?.length ?? post.comments_count ?? 0}
                </span>
              </div>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
