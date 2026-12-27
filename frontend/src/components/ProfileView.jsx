import { useState } from 'react';
import { Bookmark, Grid, Heart, LogIn, MessageCircle, Send, Settings2, Sparkles } from 'lucide-react';
import { Avatar, MediaWithFallback } from './Common.jsx';
import { formatCount } from '../utils/format.js';

export function ProfileView({
  profileUser,
  posts,
  savedPosts,
  isOwnProfile,
  isAuthenticated,
  onOpenAuth,
  onToggleFollow,
  onMessageUser,
  onOpenEditProfile,
  onOpenFollowList,
  onOpenPostDetail,
}) {
  const [activeTab, setActiveTab] = useState('posts'); // 'posts' | 'saved'

  // When logged out and user taps Profile -> show clean Sign In / Sign Up right here
  if (!profileUser || (!isAuthenticated && isOwnProfile)) {
    return (
      <div className="content-wide" style={{ maxWidth: 460 }}>
        <div className="empty-state" style={{ padding: '48px 28px', gap: 14 }}>
          <span className="brand-mark" style={{ width: 52, height: 52, borderRadius: 16 }}>
            <Sparkles size={26} />
          </span>
          <h2 style={{ margin: 0, fontSize: 22 }}>Your Connectly Profile</h2>
          <p style={{ lineHeight: 1.5 }}>
            Sign in or create an account to view your profile, upload a photo, share posts, reels, 24h stories, and chat with friends.
          </p>
          <div style={{ display: 'flex', gap: 10, width: '100%', maxWidth: 280, marginTop: 4 }}>
            <button
              type="button"
              className="btn btn-primary"
              style={{ flex: 1 }}
              onClick={() => onOpenAuth?.('login')}
            >
              <LogIn size={15} />
              Sign In
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              style={{ flex: 1 }}
              onClick={() => onOpenAuth?.('signup')}
            >
              Sign Up
            </button>
          </div>
        </div>
      </div>
    );
  }

  const userPosts = posts.filter((p) => p.username === profileUser.username);
  const displayedPosts = activeTab === 'saved' ? savedPosts : userPosts;

  return (
    <div className="content-wide">
      <section className="profile-header">
        <Avatar src={profileUser.avatar_url} username={profileUser.username} size={108} />

        <div className="profile-info">
          <div className="profile-top-row">
            <h1 className="profile-username">@{profileUser.username}</h1>
            {isOwnProfile ? (
              <button type="button" className="btn btn-secondary" onClick={onOpenEditProfile}>
                <Settings2 size={15} />
                Edit profile
              </button>
            ) : (
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className={`btn-follow ${profileUser.is_following ? 'following' : ''}`}
                  style={{ padding: '8px 18px', fontSize: 13.5 }}
                  onClick={() => onToggleFollow(profileUser.username)}
                >
                  {profileUser.is_following ? 'Following' : 'Follow'}
                </button>
                <button
                  type="button"
                  className="btn btn-secondary"
                  style={{ padding: '7px 14px', fontSize: 13.5 }}
                  onClick={() => onMessageUser?.(profileUser.username)}
                >
                  <Send size={14} />
                  Message
                </button>
              </div>
            )}
          </div>

          <div className="profile-stats">
            <div className="stat-item">
              <strong>{formatCount(userPosts.length)}</strong> posts
            </div>
            <button
              type="button"
              className="stat-item stat-btn"
              onClick={() => onOpenFollowList('followers', profileUser)}
            >
              <strong>{formatCount(profileUser.followers_count || 0)}</strong> followers
            </button>
            <button
              type="button"
              className="stat-item stat-btn"
              onClick={() => onOpenFollowList('following', profileUser)}
            >
              <strong>{formatCount(profileUser.following_count || 0)}</strong> following
            </button>
          </div>

          <p className="profile-bio">
            {profileUser.bio || 'No bio yet. Click Edit profile to add one.'}
          </p>
        </div>
      </section>

      <div className="tabs-bar">
        <button
          type="button"
          className={`tab-btn ${activeTab === 'posts' ? 'active' : ''}`}
          onClick={() => setActiveTab('posts')}
        >
          <Grid size={15} />
          Posts
        </button>
        {isOwnProfile && (
          <button
            type="button"
            className={`tab-btn ${activeTab === 'saved' ? 'active' : ''}`}
            onClick={() => setActiveTab('saved')}
          >
            <Bookmark size={15} />
            Saved
          </button>
        )}
      </div>

      {displayedPosts.length === 0 ? (
        <div className="empty-state">
          {activeTab === 'saved' ? <Bookmark size={32} /> : <Grid size={32} />}
          <h3>{activeTab === 'saved' ? 'No saved posts yet' : 'No posts yet'}</h3>
          <p>
            {activeTab === 'saved'
              ? 'Tap the bookmark icon on any post to save it here.'
              : 'Moments shared to Connectly will appear in this grid.'}
          </p>
        </div>
      ) : (
        <div className="explore-grid">
          {displayedPosts.map((post) => (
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
      )}
    </div>
  );
}
