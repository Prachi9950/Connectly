import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BadgeCheck,
  Bookmark,
  Clapperboard,
  Check,
  Compass,
  Heart,
  Home,
  LogIn,
  LogOut,
  MapPin,
  Moon,
  Plus,
  PlusSquare,
  Search,
  Send,
  Sparkles,
  Sun,
  User,
  X,
} from 'lucide-react';
import {
  apiRequest,
  getStoredToken,
  MOCK_FALLBACK_ENABLED,
  setStoredToken,
  uploadToR2Direct,
} from './services/api.js';
import {
  clearDemoSession,
  demoLogin,
  demoSignup,
  demoUpdateProfile,
  ensureSeededAccounts,
  getDemoSessionUser,
  saveDemoSession,
} from './services/demoAuth.js';
import {
  MOCK_CONVERSATIONS,
  MOCK_NOTIFICATIONS,
  MOCK_POSTS,
  MOCK_REELS,
  MOCK_STORIES,
  MOCK_USERS,
} from './data/mockData.js';
import { Avatar, FeedSkeleton, MediaWithFallback } from './components/Common.jsx';
import { groupStoriesInstagramOrder, StoryBar } from './components/StoryBar.jsx';
import { StoryViewer } from './components/StoryViewer.jsx';
import { PostCard } from './components/PostCard.jsx';
import { CreateModal } from './components/CreateModal.jsx';
import { AuthModal } from './components/AuthModal.jsx';
import { ProfileView } from './components/ProfileView.jsx';
import { SearchView } from './components/SearchView.jsx';
import { ReelsView } from './components/ReelsView.jsx';
import { MessagesView } from './components/MessagesView.jsx';
import { NotificationsView } from './components/NotificationsView.jsx';
import { EditProfileModal, FollowListModal, PostDetailModal } from './components/Modals.jsx';
import { ShareModal } from './components/ShareModal.jsx';
import { formatCount } from './utils/format.js';

const DEMO_POSTS_KEY = 'connectly_demo_posts_v1';
const DEMO_STORIES_KEY = 'connectly_demo_stories_v1';
const DEMO_REELS_KEY = 'connectly_demo_reels_v3';
const DEMO_FOLLOWS_KEY = 'connectly_demo_follows_v1';
const DEMO_MESSAGES_KEY = 'connectly_demo_messages_v1';
const DEMO_NOTIFS_KEY = 'connectly_demo_notifs_v1';
const DEMO_SHARES_KEY = 'connectly_demo_shares_v1';

function readFollowMap() {
  try {
    const raw = JSON.parse(localStorage.getItem(DEMO_FOLLOWS_KEY) || '{}');
    return raw && typeof raw === 'object' ? raw : {};
  } catch {
    return {};
  }
}

function getFollowedSetForUser(username) {
  if (!username) return new Set();
  const map = readFollowMap();
  const list = map[username.toLowerCase()];
  if (Array.isArray(list)) return new Set(list);
  return new Set();
}

function saveFollowedSetForUser(username, setObj) {
  if (!username) return;
  try {
    const map = readFollowMap();
    map[username.toLowerCase()] = Array.from(setObj);
    localStorage.setItem(DEMO_FOLLOWS_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage errors
  }
}

function applyFollowStateToUsers(baseUsers, followedSet) {
  return baseUsers.map((u) => {
    const baseIsFollowing = Boolean(u.is_following);
    const nowFollowing = followedSet.has(u.username);
    const delta = (nowFollowing ? 1 : 0) - (baseIsFollowing ? 1 : 0);
    return {
      ...u,
      is_following: nowFollowing,
      followers_count: Math.max(0, (u.followers_count || 0) + delta),
    };
  });
}

function applyFollowStateToItems(items, followedSet) {
  return items.map((item) => ({
    ...item,
    is_following: followedSet.has(item.username),
  }));
}

function hydrateReels(stored) {
  if (!Array.isArray(stored) || stored.length === 0) return MOCK_REELS;
  const storedById = new Map(stored.map((r) => [r.id, r]));
  const userReels = stored.filter((r) => !MOCK_REELS.some((m) => m.id === r.id));
  // Preserve user engagement (likes, saves, shares, comments) while keeping verified MP4 video URLs
  const hydratedMock = MOCK_REELS.map((mockReel) => {
    const saved = storedById.get(mockReel.id);
    if (!saved) return mockReel;
    return {
      ...mockReel,
      likes_count: saved.likes_count ?? mockReel.likes_count,
      shares_count: saved.shares_count ?? mockReel.shares_count,
      is_liked: Boolean(saved.is_liked),
      is_saved: Boolean(saved.is_saved),
      is_following: Boolean(saved.is_following),
      comments: Array.isArray(saved.comments) ? saved.comments : mockReel.comments,
    };
  });
  return [...userReels, ...hydratedMock];
}

const AUTO_REPLIES = [
  'Haha love that! 😊',
  'Totally agree with you!',
  'Sounds awesome, let’s catch up soon ✨',
  'Just saw this — looks amazing 🔥',
  'Thanks for sending that!',
];

function readJsonStorage(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(new Error('Could not save media locally.'));
    reader.readAsDataURL(blob);
  });
}

const SEEN_STORIES_KEY = 'connectly_seen_stories_v1';

function mergeById(existing, incoming) {
  const seen = new Set(existing.map((item) => item.id));
  const merged = [...existing];
  for (const item of incoming) {
    if (!seen.has(item.id)) {
      merged.push(item);
      seen.add(item.id);
    }
  }
  return merged;
}

function readSeenStories() {
  try {
    const raw = JSON.parse(localStorage.getItem(SEEN_STORIES_KEY) || '[]');
    return new Set(Array.isArray(raw) ? raw : []);
  } catch {
    return new Set();
  }
}

function readStoredPosts() {
  try {
    const raw = localStorage.getItem(DEMO_POSTS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : null;
  } catch {
    return null;
  }
}

function saveStoredPosts(posts) {
  try {
    // Keep remote URLs and persisted data:image URLs (skip ephemeral blob: URLs)
    const clean = posts.filter((p) => !String(p.media_url || '').startsWith('blob:'));
    localStorage.setItem(DEMO_POSTS_KEY, JSON.stringify(clean));
  } catch {
    // Ignore storage quota errors
  }
}

function readStoredStories() {
  try {
    const raw = localStorage.getItem(DEMO_STORIES_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length === 0) return null;
    // Keep only active (non-expired) 24h stories
    const now = Date.now();
    const active = parsed.filter(
      (s) => s.expires_at && new Date(s.expires_at).getTime() > now
    );
    return active.length > 0 ? active : null;
  } catch {
    return null;
  }
}

function saveStoredStories(stories) {
  try {
    const now = Date.now();
    const clean = stories.filter(
      (s) =>
        !String(s.media_url || '').startsWith('blob:') &&
        s.expires_at &&
        new Date(s.expires_at).getTime() > now
    );
    localStorage.setItem(DEMO_STORIES_KEY, JSON.stringify(clean));
  } catch {
    // Ignore storage quota errors
  }
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export default function App() {
  const [theme, setTheme] = useState(() => {
    try {
      return localStorage.getItem('connectly_theme') || 'light';
    } catch {
      return 'light';
    }
  });
  const [loading, setLoading] = useState(true);
  const [apiMode, setApiMode] = useState('demo'); // 'live' | 'demo'
  const [activeView, setActiveView] = useState('home'); // 'home' | 'reels' | 'messages' | 'search' | 'notifications' | 'saved' | 'profile'
  const [selectedUsername, setSelectedUsername] = useState(null);
  const [chatPeerUsername, setChatPeerUsername] = useState(null);

  const [currentUser, setCurrentUser] = useState(null);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [users, setUsers] = useState(MOCK_USERS);
  const [posts, setPosts] = useState(MOCK_POSTS);
  const [stories, setStories] = useState(MOCK_STORIES);
  const [reels, setReels] = useState(() =>
    hydrateReels(readJsonStorage(DEMO_REELS_KEY, null))
  );
  const [conversations, setConversations] = useState(() =>
    readJsonStorage(DEMO_MESSAGES_KEY, MOCK_CONVERSATIONS)
  );
  const [notifications, setNotifications] = useState(() =>
    readJsonStorage(DEMO_NOTIFS_KEY, MOCK_NOTIFICATIONS)
  );
  const [seenStoryIds, setSeenStoryIds] = useState(() => readSeenStories());

  // Freeze story queue snapshot while viewer is open so marking stories seen doesn't jump order mid-view
  const [viewerSession, setViewerSession] = useState(null); // { groups, initialGroupIndex } | null
  const [createModalMode, setCreateModalMode] = useState(null); // null | 'post' | 'story'
  const [authModalTab, setAuthModalTab] = useState(null); // null | 'login' | 'signup'
  const [showEditProfile, setShowEditProfile] = useState(false);
  const [followModal, setFollowModal] = useState(null); // { title, users }
  const [detailPostId, setDetailPostId] = useState(null);
  const [sharePost, setSharePost] = useState(null);
  const [quickSearch, setQuickSearch] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [toasts, setToasts] = useState([]);

  const showToast = useCallback((message) => {
    const id = Date.now() + Math.random();
    setToasts((prev) => [...prev, { id, message }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 2800);
  }, []);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    try {
      localStorage.setItem('connectly_theme', theme);
    } catch {
      // Ignore storage errors
    }
  }, [theme]);

  // Initial load: try Live Backend API, gracefully fall back to mock data for instant preview
  useEffect(() => {
    let cancelled = false;
    async function bootstrap() {
      try {
        const health = await apiRequest('/health');
        if (!health || health.status !== 'ok') throw new Error('API degraded');

        const [postsRes, storiesRes, usersRes] = await Promise.all([
          apiRequest('/posts'),
          apiRequest('/stories'),
          apiRequest('/users/search'),
        ]);

        if (cancelled) return;
        setApiMode('live');
        setPosts(postsRes.posts || []);
        setStories(storiesRes.stories || []);
        setUsers(usersRes.users || []);

        const token = getStoredToken();
        if (token) {
          try {
            const meRes = await apiRequest('/auth/me');
            if (!cancelled && meRes.user) {
              setCurrentUser(meRes.user);
              setIsAuthenticated(true);
            }
          } catch {
            setStoredToken('');
            setIsAuthenticated(false);
            setCurrentUser(null);
          }
        } else {
          setIsAuthenticated(false);
          setCurrentUser(null);
        }
      } catch {
        if (cancelled) return;
        if (MOCK_FALLBACK_ENABLED) {
          setApiMode('demo');
          await ensureSeededAccounts();
          const storedPosts = readStoredPosts();
          const storedStories = readStoredStories();
          // Preserve user-uploaded posts/stories while merging in newly added mock content
          const mergedPosts = storedPosts ? mergeById(storedPosts, MOCK_POSTS) : MOCK_POSTS;
          mergedPosts.sort(
            (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
          );
          const mergedStories = storedStories
            ? mergeById(storedStories, MOCK_STORIES)
            : MOCK_STORIES;
          // Oldest -> newest internally for Instagram sequence
          mergedStories.sort(
            (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
          );
          const restored = getDemoSessionUser();
          const followedSet = restored ? getFollowedSetForUser(restored.username) : new Set();

          setPosts(applyFollowStateToItems(mergedPosts, followedSet));
          setReels((prev) => applyFollowStateToItems(prev, followedSet));
          setStories(mergedStories);
          setUsers(applyFollowStateToUsers(MOCK_USERS, followedSet));

          if (restored && restored.is_verified) {
            const syncedUser = { ...restored, following_count: followedSet.size };
            setCurrentUser(syncedUser);
            setIsAuthenticated(true);
            saveDemoSession(syncedUser);
          } else {
            setCurrentUser(null);
            setIsAuthenticated(false);
          }
        }
      } finally {
        if (!cancelled) {
          setTimeout(() => setLoading(false), 260);
        }
      }
    }
    bootstrap();
    return () => {
      cancelled = true;
    };
  }, []);

  const markStorySeen = useCallback((storyId) => {
    setSeenStoryIds((prev) => {
      if (prev.has(storyId)) return prev;
      const next = new Set(prev);
      next.add(storyId);
      try {
        localStorage.setItem(SEEN_STORIES_KEY, JSON.stringify(Array.from(next)));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  }, []);

  const storyGroups = useMemo(
    () => groupStoriesInstagramOrder(stories, seenStoryIds),
    [stories, seenStoryIds]
  );

  const handleOpenStoryGroup = useCallback(
    (index) => {
      setViewerSession({ groups: storyGroups, initialGroupIndex: index });
    },
    [storyGroups]
  );

  const requireSession = useCallback(() => {
    if (!isAuthenticated || !currentUser || currentUser.is_verified === false) {
      setAuthModalTab('login');
      return false;
    }
    return true;
  }, [isAuthenticated, currentUser]);

  // Optimistic Like
  const handleToggleLike = useCallback(
    async (postId) => {
      if (!requireSession()) return;
      const target = posts.find((p) => p.id === postId);
      if (!target) return;
      const nextLiked = !target.is_liked;

      setPosts((prev) =>
        prev.map((p) =>
          p.id === postId
            ? {
                ...p,
                is_liked: nextLiked,
                likes_count: Math.max(0, p.likes_count + (nextLiked ? 1 : -1)),
              }
            : p
        )
      );

      if (apiMode === 'live') {
        try {
          await apiRequest(`/posts/${postId}/like`, { method: nextLiked ? 'POST' : 'DELETE' });
        } catch (err) {
          showToast(err.message);
        }
      }
    },
    [apiMode, posts, requireSession, showToast]
  );

  // Optimistic Save/Bookmark
  const handleToggleSave = useCallback(
    async (postId) => {
      if (!requireSession()) return;
      const target = posts.find((p) => p.id === postId);
      if (!target) return;
      const nextSaved = !target.is_saved;

      setPosts((prev) =>
        prev.map((p) => (p.id === postId ? { ...p, is_saved: nextSaved } : p))
      );
      showToast(nextSaved ? 'Saved to bookmarks' : 'Removed from bookmarks');

      if (apiMode === 'live') {
        try {
          await apiRequest(`/posts/${postId}/save`, { method: nextSaved ? 'POST' : 'DELETE' });
        } catch (err) {
          showToast(err.message);
        }
      }
    },
    [apiMode, posts, requireSession, showToast]
  );

  // Persist posts & active 24h stories in local preview mode
  useEffect(() => {
    if (!loading && apiMode === 'demo') {
      saveStoredPosts(posts);
    }
  }, [apiMode, loading, posts]);

  useEffect(() => {
    if (!loading && apiMode === 'demo') {
      saveStoredStories(stories);
    }
  }, [apiMode, loading, stories]);

  useEffect(() => {
    if (!loading && apiMode === 'demo') {
      try {
        const clean = reels.filter((r) => !String(r.media_url || '').startsWith('blob:'));
        localStorage.setItem(DEMO_REELS_KEY, JSON.stringify(clean));
      } catch {
        // Ignore storage errors
      }
    }
  }, [apiMode, loading, reels]);

  useEffect(() => {
    if (!loading) {
      try {
        localStorage.setItem(DEMO_MESSAGES_KEY, JSON.stringify(conversations));
      } catch {
        // Ignore storage errors
      }
    }
  }, [conversations, loading]);

  useEffect(() => {
    if (!loading) {
      try {
        localStorage.setItem(DEMO_NOTIFS_KEY, JSON.stringify(notifications));
      } catch {
        // Ignore storage errors
      }
    }
  }, [loading, notifications]);

  const unreadNotifCount = useMemo(
    () => notifications.filter((n) => !n.read).length,
    [notifications]
  );

  const unreadMsgCount = useMemo(
    () => notifications.filter((n) => !n.read && n.type === 'message').length,
    [notifications]
  );

  const pushNotification = useCallback((notif) => {
    setNotifications((prev) => [
      {
        id: `n-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        read: false,
        created_at: new Date().toISOString(),
        ...notif,
      },
      ...prev,
    ]);
  }, []);

  // Deep-link support: opening #post/:id opens that post detail modal automatically
  useEffect(() => {
    const syncFromHash = () => {
      const match = window.location.hash.match(/^#post\/([^/]+)$/);
      if (match && match[1]) {
        setDetailPostId(match[1]);
      }
    };
    syncFromHash();
    window.addEventListener('hashchange', syncFromHash);
    return () => window.removeEventListener('hashchange', syncFromHash);
  }, []);

  const handleLoadComments = useCallback(
    async (postId) => {
      if (apiMode !== 'live') return;
      try {
        const res = await apiRequest(`/posts/${postId}/comments`);
        setPosts((prev) =>
          prev.map((p) =>
            p.id === postId
              ? {
                  ...p,
                  comments: res.comments || [],
                  comments_count: (res.comments || []).length,
                }
              : p
          )
        );
      } catch {
        // Keep currently loaded comments on error
      }
    },
    [apiMode]
  );

  // Optimistic Comment (returns boolean so composer preserves draft when login prompt fires)
  const handleAddComment = useCallback(
    async (postId, body, parentId = null) => {
      if (!requireSession()) return false;
      const optimisticComment = {
        id: `c-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        post_id: postId,
        user_id: currentUser.id,
        parent_id: parentId,
        username: currentUser.username,
        avatar_url: currentUser.avatar_url || '',
        body,
        likes_count: 0,
        is_liked: false,
        created_at: new Date().toISOString(),
        updated_at: null,
      };

      setPosts((prev) =>
        prev.map((p) =>
          p.id === postId
            ? {
                ...p,
                comments: [...(p.comments || []), optimisticComment],
                comments_count: (p.comments || []).length + 1,
              }
            : p
        )
      );
      showToast('Comment posted');

      if (apiMode === 'live') {
        try {
          const res = await apiRequest(`/posts/${postId}/comments`, {
            method: 'POST',
            body: { body, parentId },
          });
          setPosts((prev) =>
            prev.map((p) =>
              p.id === postId
                ? {
                    ...p,
                    comments: (p.comments || []).map((c) =>
                      c.id === optimisticComment.id ? res.comment : c
                    ),
                  }
                : p
            )
          );
        } catch (err) {
          showToast(err.message);
          return false;
        }
      }
      return true;
    },
    [apiMode, currentUser, requireSession, showToast]
  );

  const handleEditComment = useCallback(
    async (postId, commentId, body) => {
      if (!requireSession()) return false;
      const now = new Date().toISOString();
      setPosts((prev) =>
        prev.map((p) =>
          p.id === postId
            ? {
                ...p,
                comments: (p.comments || []).map((c) =>
                  c.id === commentId ? { ...c, body, updated_at: now } : c
                ),
              }
            : p
        )
      );
      showToast('Comment updated');

      if (apiMode === 'live') {
        try {
          await apiRequest(`/posts/${postId}/comments/${commentId}`, {
            method: 'PATCH',
            body: { body },
          });
        } catch (err) {
          showToast(err.message);
          return false;
        }
      }
      return true;
    },
    [apiMode, requireSession, showToast]
  );

  const handleDeleteComment = useCallback(
    async (postId, commentId) => {
      if (!requireSession()) return;
      setPosts((prev) =>
        prev.map((p) => {
          if (p.id !== postId) return p;
          const remaining = (p.comments || []).filter(
            (c) => c.id !== commentId && c.parent_id !== commentId
          );
          return { ...p, comments: remaining, comments_count: remaining.length };
        })
      );
      showToast('Comment deleted');

      if (apiMode === 'live') {
        try {
          await apiRequest(`/posts/${postId}/comments/${commentId}`, { method: 'DELETE' });
        } catch (err) {
          showToast(err.message);
        }
      }
    },
    [apiMode, requireSession, showToast]
  );

  const handleToggleCommentLike = useCallback(
    async (postId, commentId) => {
      if (!requireSession()) return;
      let nextLiked = true;
      setPosts((prev) =>
        prev.map((p) => {
          if (p.id !== postId) return p;
          return {
            ...p,
            comments: (p.comments || []).map((c) => {
              if (c.id !== commentId) return c;
              nextLiked = !c.is_liked;
              return {
                ...c,
                is_liked: nextLiked,
                likes_count: Math.max(0, (c.likes_count || 0) + (nextLiked ? 1 : -1)),
              };
            }),
          };
        })
      );

      if (apiMode === 'live') {
        try {
          await apiRequest(`/posts/${postId}/comments/${commentId}/like`, {
            method: nextLiked ? 'POST' : 'DELETE',
          });
        } catch (err) {
          showToast(err.message);
        }
      }
    },
    [apiMode, requireSession, showToast]
  );

  // Optimistic Follow/Unfollow (Single Source of Truth persisted immediately in localStorage)
  const handleToggleFollow = useCallback(
    async (username) => {
      if (!requireSession()) return;
      const followedSet = getFollowedSetForUser(currentUser.username);
      const nextFollow = !followedSet.has(username);

      if (nextFollow) {
        followedSet.add(username);
      } else {
        followedSet.delete(username);
      }

      if (apiMode === 'demo') {
        saveFollowedSetForUser(currentUser.username, followedSet);
      }

      const nextCount = followedSet.size;

      setUsers((prev) => applyFollowStateToUsers(
        prev.map((u) => {
          const base = MOCK_USERS.find((m) => m.username === u.username);
          return base ? { ...u, followers_count: base.followers_count, is_following: base.is_following } : u;
        }),
        followedSet
      ));
      setPosts((prev) => applyFollowStateToItems(prev, followedSet));
      setReels((prev) => applyFollowStateToItems(prev, followedSet));
      setFollowModal((prev) =>
        prev
          ? {
              ...prev,
              users: prev.users.map((u) =>
                u.username === username ? { ...u, is_following: nextFollow } : u
              ),
            }
          : prev
      );
      setCurrentUser((prev) => {
        if (!prev) return prev;
        const updated = { ...prev, following_count: nextCount };
        if (apiMode === 'demo') {
          saveDemoSession(updated);
        }
        return updated;
      });

      showToast(nextFollow ? `Following @${username}` : `Unfollowed @${username}`);

      if (apiMode === 'live') {
        try {
          await apiRequest(`/users/${username}/follow`, {
            method: nextFollow ? 'POST' : 'DELETE',
          });
        } catch (err) {
          showToast(err.message);
        }
      }
    },
    [apiMode, currentUser, requireSession, showToast]
  );

  const handleDeletePost = useCallback(
    async (postId) => {
      setPosts((prev) => prev.filter((p) => p.id !== postId));
      showToast('Post deleted');
      if (apiMode === 'live') {
        try {
          await apiRequest(`/posts/${postId}`, { method: 'DELETE' });
        } catch (err) {
          showToast(err.message);
        }
      }
    },
    [apiMode, showToast]
  );

  // Publish Post (Direct-to-R2 presigned PUT workflow in live mode; smooth preview in demo mode)
  const handlePublishPost = useCallback(
    async ({ media, mediaType, caption, locationTag, onStep }) => {
      if (!requireSession()) throw new Error('Please log in first.');

      onStep('compress');
      await sleep(220);

      let mediaUrl = media.previewUrl;

      if (apiMode === 'live') {
        const uploaded = await uploadToR2Direct({
          file: media.file,
          contentType: media.mimeType,
          folder: 'posts',
          onProgress: (phase) => onStep(phase === 'presigning' ? 'presign' : 'upload'),
        });
        mediaUrl = uploaded.publicUrl;

        onStep('save');
        const created = await apiRequest('/posts', {
          method: 'POST',
          body: {
            mediaUrl,
            mediaType,
            caption,
            locationTag,
          },
        });
        setPosts((prev) => [{ ...created.post, comments: [] }, ...prev]);
      } else {
        onStep('presign');
        await sleep(320);
        onStep('upload');
        await sleep(360);
        onStep('save');
        await sleep(260);

        // Persist compressed WebP images as data URL so they survive page refresh in preview mode
        let persistedUrl = mediaUrl;
        if (mediaType === 'image' && media.blob && media.blob.size <= 1.5 * 1024 * 1024) {
          try {
            persistedUrl = await blobToDataUrl(media.blob);
          } catch {
            persistedUrl = mediaUrl;
          }
        }

        const newPost = {
          id: `p-${Date.now()}`,
          user_id: currentUser.id,
          username: currentUser.username,
          avatar_url: currentUser.avatar_url || '',
          media_url: persistedUrl,
          media_type: mediaType,
          caption,
          location_tag: locationTag,
          created_at: new Date().toISOString(),
          likes_count: 0,
          comments_count: 0,
          shares_count: 0,
          is_liked: false,
          is_saved: false,
          is_following: false,
          comments: [],
        };
        setPosts((prev) => [newPost, ...prev]);
      }

      setActiveView('home');
      showToast('Post published!');
    },
    [apiMode, currentUser, requireSession, showToast]
  );

  // Publish 24-Hour Story
  const handlePublishStory = useCallback(
    async ({ media, mediaType, onStep }) => {
      if (!requireSession()) throw new Error('Please log in first.');

      onStep('compress');
      await sleep(200);

      let mediaUrl = media.previewUrl;

      if (apiMode === 'live') {
        const uploaded = await uploadToR2Direct({
          file: media.file,
          contentType: media.mimeType,
          folder: 'stories',
          onProgress: (phase) => onStep(phase === 'presigning' ? 'presign' : 'upload'),
        });
        mediaUrl = uploaded.publicUrl;

        onStep('save');
        const created = await apiRequest('/stories', {
          method: 'POST',
          body: { mediaUrl, mediaType },
        });
        setStories((prev) => [...prev, created.story]);
      } else {
        onStep('presign');
        await sleep(300);
        onStep('upload');
        await sleep(320);
        onStep('save');
        await sleep(240);

        // Convert compressed WebP story image to data URL so it survives refresh in preview mode
        let persistedUrl = mediaUrl;
        if (mediaType === 'image' && media.blob && media.blob.size <= 1.5 * 1024 * 1024) {
          try {
            persistedUrl = await blobToDataUrl(media.blob);
          } catch {
            persistedUrl = mediaUrl;
          }
        }

        const newStory = {
          id: `s-${Date.now()}`,
          user_id: currentUser.id,
          username: currentUser.username,
          avatar_url: currentUser.avatar_url || '',
          media_url: persistedUrl,
          media_type: mediaType,
          created_at: new Date().toISOString(),
          expires_at: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
        };
        setStories((prev) => {
          // Append newest story at the end so oldest plays FIRST -> newest plays AFTER (Instagram order)
          const next = [...prev, newStory];
          saveStoredStories(next);
          return next;
        });
      }

      setActiveView('home');
      showToast('Story shared · expires in 24h');
    },
    [apiMode, currentUser, requireSession, showToast]
  );

  // Simple 1-step Auth handlers (real credential checking & hashed passwords)
  const handleLogin = useCallback(
    async ({ identifier, password }) => {
      if (apiMode === 'live') {
        const res = await apiRequest('/auth/login', {
          method: 'POST',
          body: { identifier, password },
        });
        setStoredToken(res.token);
        setCurrentUser(res.user);
        setIsAuthenticated(true);
        showToast(`Welcome back, @${res.user.username}`);
        return;
      }
      const res = await demoLogin({ identifier, password });
      const followedSet = getFollowedSetForUser(res.user.username);
      const syncedUser = { ...res.user, following_count: followedSet.size };
      saveDemoSession(syncedUser);
      setCurrentUser(syncedUser);
      setIsAuthenticated(true);
      setUsers(applyFollowStateToUsers(MOCK_USERS, followedSet));
      setPosts((prev) => applyFollowStateToItems(prev, followedSet));
      setReels((prev) => applyFollowStateToItems(prev, followedSet));
      showToast(`Welcome back, @${syncedUser.username}`);
    },
    [apiMode, showToast]
  );

  const handleSignup = useCallback(
    async ({ username, email, password }) => {
      if (apiMode === 'live') {
        const res = await apiRequest('/auth/signup', {
          method: 'POST',
          body: { username, email, password },
        });
        setStoredToken(res.token);
        setCurrentUser(res.user);
        setIsAuthenticated(true);
        showToast(`Welcome to Connectly, @${res.user.username}!`);
        return res;
      }
      const res = await demoSignup({ username, email, password });
      const followedSet = new Set();
      saveFollowedSetForUser(res.user.username, followedSet);
      const syncedUser = { ...res.user, following_count: 0 };
      saveDemoSession(syncedUser);
      setCurrentUser(syncedUser);
      setIsAuthenticated(true);
      setUsers(applyFollowStateToUsers(MOCK_USERS, followedSet));
      setPosts((prev) => applyFollowStateToItems(prev, followedSet));
      setReels((prev) => applyFollowStateToItems(prev, followedSet));
      showToast(`Welcome to Connectly, @${syncedUser.username}!`);
      return res;
    },
    [apiMode, showToast]
  );

  const handleLogout = useCallback(async () => {
    if (apiMode === 'live') {
      await apiRequest('/auth/logout', { method: 'POST' }).catch(() => {});
    }
    setStoredToken('');
    clearDemoSession();
    setIsAuthenticated(false);
    setCurrentUser(null);
    const emptySet = new Set();
    setUsers(applyFollowStateToUsers(MOCK_USERS, emptySet));
    setPosts((prev) => applyFollowStateToItems(prev, emptySet));
    setReels((prev) => applyFollowStateToItems(prev, emptySet));
    setActiveView('home');
    showToast('Logged out');
  }, [apiMode, showToast]);

  const handleSaveProfile = useCallback(
    async ({ username, bio, avatarUrl, avatarMedia }) => {
      let finalAvatarUrl = avatarUrl;

      if (apiMode === 'live') {
        if (avatarMedia) {
          const uploaded = await uploadToR2Direct({
            file: avatarMedia.file,
            contentType: avatarMedia.mimeType,
            folder: 'avatars',
          });
          finalAvatarUrl = uploaded.publicUrl;
        }
        const res = await apiRequest('/users/me', {
          method: 'PATCH',
          body: { username, bio, avatarUrl: finalAvatarUrl },
        });
        setCurrentUser((prev) => ({ ...prev, ...res.user }));
      } else {
        const oldUsername = currentUser.username;
        // Convert avatar WebP blob to persistent data URL so it shows in mobile bottom bar after refresh
        if (avatarMedia?.blob) {
          try {
            finalAvatarUrl = await blobToDataUrl(avatarMedia.blob);
          } catch {
            finalAvatarUrl = avatarUrl;
          }
        }
        const res = await demoUpdateProfile(currentUser, {
          username,
          bio,
          avatarUrl: finalAvatarUrl,
        });
        if (oldUsername.toLowerCase() !== username.toLowerCase()) {
          const existingFollows = getFollowedSetForUser(oldUsername);
          saveFollowedSetForUser(username, existingFollows);
        }
        setCurrentUser(res.user);
        setPosts((prev) =>
          prev.map((p) =>
            p.username === oldUsername ? { ...p, username, avatar_url: finalAvatarUrl } : p
          )
        );
      }

      setSelectedUsername(username);
      showToast('Profile updated');
    },
    [apiMode, currentUser, showToast]
  );

  const handleSearchUsers = useCallback(
    async (term) => {
      if (apiMode === 'live') {
        try {
          const res = await apiRequest(`/users/search?q=${encodeURIComponent(term)}`);
          return res.users || [];
        } catch {
          return [];
        }
      }
      const lower = term.toLowerCase();
      return users.filter(
        (u) => u.username.toLowerCase().includes(lower) || (u.bio || '').toLowerCase().includes(lower)
      );
    },
    [apiMode, users]
  );

  const handleOpenProfile = useCallback((username) => {
    setSelectedUsername(username);
    setActiveView('profile');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleOpenFollowList = useCallback(
    async (type, targetUser) => {
      const title = type === 'followers' ? 'Followers' : 'Following';
      if (apiMode === 'live') {
        try {
          const res = await apiRequest(`/users/${targetUser.username}/${type}`);
          setFollowModal({ title, users: res.users || [] });
          return;
        } catch {
          setFollowModal({ title, users: [] });
          return;
        }
      }
      const list =
        type === 'following'
          ? users.filter((u) => u.is_following)
          : users.slice(0, 4);
      setFollowModal({ title, users: list });
    },
    [apiMode, users]
  );

  const handleShare = useCallback((post) => {
    setSharePost(post);
  }, []);

  const handleRecordShare = useCallback(
    async (postId, { channel, recipients, note } = {}) => {
      setPosts((prev) =>
        prev.map((p) =>
          p.id === postId ? { ...p, shares_count: (p.shares_count || 0) + 1 } : p
        )
      );
      setReels((prev) =>
        prev.map((r) =>
          r.id === postId ? { ...r, shares_count: (r.shares_count || 0) + 1 } : r
        )
      );
      setSharePost((prev) =>
        prev && prev.id === postId
          ? { ...prev, shares_count: (prev.shares_count || 0) + 1 }
          : prev
      );

      if (channel === 'copy_link') {
        showToast('Post link copied to clipboard!');
      } else if (channel === 'direct' && recipients?.length) {
        const targetPost = posts.find((p) => p.id === postId) || reels.find((r) => r.id === postId);
        // Actually deliver the shared post into each selected friend's DM conversation!
        if (targetPost) {
          setConversations((prev) => {
            const next = { ...prev };
            for (const recipient of recipients) {
              const list = next[recipient] || [];
              next[recipient] = [
                ...list,
                {
                  id: `m-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                  from: currentUser?.username || 'you',
                  text: note || '',
                  sharedPost: {
                    id: targetPost.id,
                    username: targetPost.username,
                    media_url: targetPost.media_url,
                    media_type: targetPost.media_type,
                    caption: targetPost.caption,
                  },
                  created_at: new Date().toISOString(),
                },
              ];
            }
            return next;
          });
        }
        showToast(`Sent to ${recipients.map((u) => `@${u}`).join(', ')} in Messages`);
        try {
          const log = JSON.parse(localStorage.getItem(DEMO_SHARES_KEY) || '[]');
          log.unshift({
            postId,
            from: currentUser?.username || 'guest',
            recipients,
            note: note || '',
            createdAt: new Date().toISOString(),
          });
          localStorage.setItem(DEMO_SHARES_KEY, JSON.stringify(log.slice(0, 50)));
        } catch {
          // Ignore storage error
        }
      } else if (channel) {
        showToast(`Shared via ${channel}`);
      }

      if (apiMode === 'live') {
        await apiRequest(`/posts/${postId}/share`, { method: 'POST' }).catch(() => {});
      }
    },
    [apiMode, currentUser, posts, reels, showToast]
  );

  // Reel handlers
  const handleToggleReelLike = useCallback(
    (reelId) => {
      if (!requireSession()) return;
      setReels((prev) =>
        prev.map((r) =>
          r.id === reelId
            ? {
                ...r,
                is_liked: !r.is_liked,
                likes_count: Math.max(0, r.likes_count + (!r.is_liked ? 1 : -1)),
              }
            : r
        )
      );
    },
    [requireSession]
  );

  const handleToggleReelSave = useCallback(
    (reelId) => {
      if (!requireSession()) return;
      setReels((prev) =>
        prev.map((r) => (r.id === reelId ? { ...r, is_saved: !r.is_saved } : r))
      );
      showToast('Reel bookmark updated');
    },
    [requireSession, showToast]
  );

  const handleAddReelComment = useCallback(
    (reelId, body) => {
      if (!requireSession()) return false;
      setReels((prev) =>
        prev.map((r) =>
          r.id === reelId
            ? {
                ...r,
                comments: [
                  ...(r.comments || []),
                  {
                    id: `rc-${Date.now()}`,
                    username: currentUser.username,
                    body,
                    created_at: new Date().toISOString(),
                  },
                ],
              }
            : r
        )
      );
      showToast('Comment posted on reel');
      return true;
    },
    [currentUser, requireSession, showToast]
  );

  const handlePublishReel = useCallback(
    async ({ media, mediaType, caption, onStep }) => {
      if (!requireSession()) throw new Error('Please log in first.');
      onStep('compress');
      await sleep(200);
      let persistedUrl = media.previewUrl;
      if (apiMode === 'live') {
        const uploaded = await uploadToR2Direct({
          file: media.file,
          contentType: media.mimeType,
          folder: 'posts',
          onProgress: (phase) => onStep(phase === 'presigning' ? 'presign' : 'upload'),
        });
        persistedUrl = uploaded.publicUrl;
      } else {
        onStep('presign');
        await sleep(260);
        onStep('upload');
        await sleep(260);
        if (mediaType === 'image' && media.blob && media.blob.size <= 1.5 * 1024 * 1024) {
          try {
            persistedUrl = await blobToDataUrl(media.blob);
          } catch {
            persistedUrl = media.previewUrl;
          }
        }
      }
      onStep('save');
      await sleep(200);
      const newReel = {
        id: `r-${Date.now()}`,
        user_id: currentUser.id,
        username: currentUser.username,
        avatar_url: currentUser.avatar_url || '',
        media_url: persistedUrl,
        media_type: mediaType,
        caption,
        audio_name: `Original audio · ${currentUser.username}`,
        created_at: new Date().toISOString(),
        likes_count: 0,
        shares_count: 0,
        is_liked: false,
        is_saved: false,
        is_following: false,
        comments: [],
      };
      setReels((prev) => [newReel, ...prev]);
      setActiveView('reels');
      showToast('Reel published!');
    },
    [apiMode, currentUser, requireSession, showToast]
  );

  // Direct Messages handler (persistent + realistic auto-reply)
  const handleSendMessage = useCallback(
    (peerUsername, text) => {
      if (!requireSession()) return;
      const msg = {
        id: `m-${Date.now()}`,
        from: currentUser.username,
        text,
        created_at: new Date().toISOString(),
      };
      setConversations((prev) => ({
        ...prev,
        [peerUsername]: [...(prev[peerUsername] || []), msg],
      }));

      // Friendly simulated reply in local preview mode so chat feels interactive
      if (apiMode === 'demo') {
        const peerObj = users.find((u) => u.username === peerUsername);
        const replyText = AUTO_REPLIES[Math.floor(Math.random() * AUTO_REPLIES.length)];
        setTimeout(() => {
          setConversations((prev) => ({
            ...prev,
            [peerUsername]: [
              ...(prev[peerUsername] || []),
              {
                id: `m-reply-${Date.now()}`,
                from: peerUsername,
                text: replyText,
                created_at: new Date().toISOString(),
              },
            ],
          }));
          pushNotification({
            type: 'message',
            username: peerUsername,
            avatar_url: peerObj?.avatar_url || '',
            text: `sent you a message: "${replyText}"`,
          });
        }, 1200);
      }
    },
    [apiMode, currentUser, pushNotification, requireSession, users]
  );

  const handleMessageUser = useCallback(
    (username) => {
      setChatPeerUsername(username);
      setActiveView('messages');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    []
  );

  const handleMarkAllNotifsRead = useCallback(() => {
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
    showToast('All notifications marked read');
  }, [showToast]);

  const handleClickNotification = useCallback(
    (notif) => {
      setNotifications((prev) =>
        prev.map((n) => (n.id === notif.id ? { ...n, read: true } : n))
      );
      if (notif.type === 'message') {
        setChatPeerUsername(notif.username);
        setActiveView('messages');
      } else if (notif.post_id && posts.some((p) => p.id === notif.post_id)) {
        setDetailPostId(notif.post_id);
      } else {
        handleOpenProfile(notif.username);
      }
    },
    [handleOpenProfile, posts]
  );

  const savedPosts = useMemo(() => posts.filter((p) => p.is_saved), [posts]);

  const activeProfileUser = useMemo(() => {
    if (selectedUsername && currentUser && selectedUsername === currentUser.username) {
      return currentUser;
    }
    if (selectedUsername) {
      return users.find((u) => u.username === selectedUsername) || currentUser;
    }
    return currentUser || users[0];
  }, [currentUser, selectedUsername, users]);

  const detailPost = useMemo(
    () => posts.find((p) => p.id === detailPostId) || null,
    [detailPostId, posts]
  );

  const suggestedUsers = useMemo(
    () => users.filter((u) => !currentUser || u.username !== currentUser.username).slice(0, 5),
    [currentUser, users]
  );

  const quickSearchResults = useMemo(() => {
    const q = quickSearch.trim().toLowerCase();
    if (!q) return { users: [], posts: [] };
    return {
      users: users
        .filter(
          (u) =>
            u.username.toLowerCase().includes(q) || (u.bio || '').toLowerCase().includes(q)
        )
        .slice(0, 4),
      posts: posts
        .filter(
          (p) =>
            (p.caption || '').toLowerCase().includes(q) ||
            (p.location_tag || '').toLowerCase().includes(q) ||
            p.username.toLowerCase().includes(q)
        )
        .slice(0, 4),
    };
  }, [posts, quickSearch, users]);

  const goHome = () => {
    setActiveView('home');
    setSelectedUsername(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const goProfile = () => {
    if (!isAuthenticated || !currentUser) {
      setSelectedUsername(null);
      setActiveView('profile');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    setSelectedUsername(currentUser.username);
    setActiveView('profile');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div className="app-shell">
      {/* Desktop Left Navigation Rail */}
      <aside className="sidebar">
        <button type="button" className="brand" onClick={goHome}>
          <span className="brand-mark">
            <Sparkles size={19} strokeWidth={2.4} />
          </span>
          <span className="brand-name">Connectly</span>
        </button>

        <nav className="nav-list" aria-label="Primary navigation">
          <button
            type="button"
            className={`nav-item ${activeView === 'home' ? 'active' : ''}`}
            onClick={goHome}
          >
            <Home size={22} />
            <span className="nav-label">Home</span>
          </button>

          <button
            type="button"
            className={`nav-item ${activeView === 'reels' ? 'active' : ''}`}
            onClick={() => setActiveView('reels')}
          >
            <Clapperboard size={22} />
            <span className="nav-label">Reels</span>
          </button>

          <button
            type="button"
            className={`nav-item ${activeView === 'messages' ? 'active' : ''}`}
            onClick={() => setActiveView('messages')}
          >
            <span className="nav-icon-badge-wrap">
              <Send size={21} />
              {unreadMsgCount > 0 && <span className="nav-unread-dot" />}
            </span>
            <span className="nav-label">Messages</span>
          </button>

          <button
            type="button"
            className={`nav-item ${activeView === 'search' ? 'active' : ''}`}
            onClick={() => setActiveView('search')}
          >
            <Search size={22} />
            <span className="nav-label">Search</span>
          </button>

          <button
            type="button"
            className={`nav-item ${activeView === 'notifications' ? 'active' : ''}`}
            onClick={() => setActiveView('notifications')}
          >
            <span className="nav-icon-badge-wrap">
              <Heart size={22} />
              {unreadNotifCount > 0 && <span className="nav-unread-dot" />}
            </span>
            <span className="nav-label">Notifications</span>
          </button>

          <button
            type="button"
            className={`nav-item ${
              activeView === 'profile' && (!currentUser || selectedUsername === currentUser?.username) ? 'active' : ''
            }`}
            onClick={goProfile}
          >
            {currentUser?.avatar_url ? (
              <Avatar src={currentUser.avatar_url} username={currentUser.username} size={24} />
            ) : (
              <User size={22} />
            )}
            <span className="nav-label">Profile</span>
          </button>

          <div className="sidebar-section-divider">
            <span className="nav-label sidebar-section-caption">Create new</span>
            <button
              type="button"
              className="nav-item"
              onClick={() => requireSession() && setCreateModalMode('post')}
            >
              <PlusSquare size={22} />
              <span className="nav-label">Post / Reel</span>
            </button>
          </div>
        </nav>

        <div className="sidebar-footer">
          <button
            type="button"
            className="nav-item"
            title={theme === 'dark' ? 'Light mode' : 'Dark mode'}
            onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
          >
            {theme === 'dark' ? <Sun size={20} /> : <Moon size={20} />}
            <span className="nav-label">{theme === 'dark' ? 'Light mode' : 'Dark mode'}</span>
          </button>

          {isAuthenticated ? (
            <button type="button" className="nav-item" onClick={handleLogout}>
              <LogOut size={20} />
              <span className="nav-label">Log out</span>
            </button>
          ) : (
            <button type="button" className="nav-item" onClick={() => setAuthModalTab('login')}>
              <LogIn size={20} />
              <span className="nav-label">Sign in / Sign up</span>
            </button>
          )}
        </div>
      </aside>

      {/* Mobile Top Bar (Instagram layout: + Create left | Connectly center | Dark + Notifications heart right) */}
      <header className="mobile-topbar">
        <button
          type="button"
          className="icon-btn"
          aria-label="Create post, reel, or story"
          onClick={() => requireSession() && setCreateModalMode('post')}
        >
          <Plus size={25} strokeWidth={2.2} />
        </button>

        <button type="button" className="brand" onClick={goHome}>
          <span className="brand-mark" style={{ width: 28, height: 28 }}>
            <Sparkles size={15} strokeWidth={2.4} />
          </span>
          <span className="brand-name" style={{ fontSize: 19 }}>Connectly</span>
        </button>

        <div className="mobile-topbar-actions">
          <button
            type="button"
            className="theme-toggle-btn compact"
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
          >
            {theme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}
          </button>
          <button
            type="button"
            className={`icon-btn notif-top-btn ${activeView === 'notifications' ? 'active' : ''}`}
            aria-label="Notifications"
            onClick={() => setActiveView('notifications')}
          >
            <span className="nav-icon-badge-wrap">
              <Heart size={22} fill={activeView === 'notifications' ? 'currentColor' : 'none'} />
              {unreadNotifCount > 0 && <span className="nav-unread-dot" />}
            </span>
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className={`main-area ${activeView === 'reels' ? 'reels-mode' : ''}`}>
        {/* Floating Sticky Quick Search Bar (only on Home feed) */}
        {activeView === 'home' && (
          <div className="floating-search-wrap">
          <div className={`floating-search-bar ${searchFocused ? 'focused' : ''}`}>
            <Search size={17} className="floating-search-icon" />
            <input
              type="text"
              placeholder="Search users, captions, or locations..."
              value={quickSearch}
              onChange={(e) => setQuickSearch(e.target.value)}
              onFocus={() => setSearchFocused(true)}
              onBlur={() => setTimeout(() => setSearchFocused(false), 180)}
              aria-label="Search posts or usernames"
            />
            {quickSearch && (
              <button
                type="button"
                className="floating-search-clear"
                aria-label="Clear search"
                onClick={() => setQuickSearch('')}
              >
                <X size={15} />
              </button>
            )}
          </div>

          {searchFocused && quickSearch.trim().length > 0 && (
            <div className="quick-search-popover">
              {quickSearchResults.users.length === 0 && quickSearchResults.posts.length === 0 ? (
                <div className="quick-search-empty">
                  No results for &ldquo;{quickSearch.trim()}&rdquo;
                </div>
              ) : (
                <>
                  {quickSearchResults.users.length > 0 && (
                    <div className="quick-search-group">
                      <div className="quick-search-heading">People</div>
                      {quickSearchResults.users.map((u) => (
                        <button
                          key={u.id}
                          type="button"
                          className="quick-search-item"
                          onMouseDown={() => {
                            handleOpenProfile(u.username);
                            setQuickSearch('');
                            setSearchFocused(false);
                          }}
                        >
                          <Avatar src={u.avatar_url} username={u.username} size={32} />
                          <div className="quick-search-meta">
                            <strong>@{u.username}</strong>
                            <span>{formatCount(u.followers_count || 0)} followers</span>
                          </div>
                        </button>
                      ))}
                    </div>
                  )}

                  {quickSearchResults.posts.length > 0 && (
                    <div className="quick-search-group">
                      <div className="quick-search-heading">Posts</div>
                      {quickSearchResults.posts.map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          className="quick-search-item"
                          onMouseDown={() => {
                            setDetailPostId(p.id);
                            setQuickSearch('');
                            setSearchFocused(false);
                          }}
                        >
                          <div className="quick-search-thumb">
                            <MediaWithFallback
                              src={p.media_url}
                              mediaType={p.media_type}
                              alt={p.caption}
                              controls={false}
                            />
                          </div>
                          <div className="quick-search-meta">
                            <strong>@{p.username}</strong>
                            <span>
                              {p.location_tag ? (
                                <>
                                  <MapPin size={10} style={{ display: 'inline', verticalAlign: '-1px', marginRight: 2 }} />
                                  {p.location_tag} ·{' '}
                                </>
                              ) : null}
                              {(p.caption || 'Shared post').slice(0, 48)}
                            </span>
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>
          )}
        </div>
        )}

        {loading ? (
          <div className="feed-layout">
            <div className="feed-column">
              <FeedSkeleton />
            </div>
          </div>
        ) : activeView === 'home' ? (
          <div className="feed-layout">
            <div className="feed-column">
              <StoryBar
                groups={storyGroups}
                currentUser={currentUser}
                onOpenStoryGroup={handleOpenStoryGroup}
                onAddStory={() => requireSession() && setCreateModalMode('story')}
              />

              {posts.length === 0 ? (
                <div className="empty-state">
                  <Compass size={34} />
                  <h3>Your feed is quiet</h3>
                  <p>Share your first WebP-compressed photo or follow creators to populate your feed.</p>
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => requireSession() && setCreateModalMode('post')}
                  >
                    Create first post
                  </button>
                </div>
              ) : (
                posts.map((post) => (
                  <PostCard
                    key={post.id}
                    post={post}
                    currentUser={currentUser}
                    onToggleLike={handleToggleLike}
                    onToggleSave={handleToggleSave}
                    onLoadComments={handleLoadComments}
                    onAddComment={handleAddComment}
                    onEditComment={handleEditComment}
                    onDeleteComment={handleDeleteComment}
                    onToggleCommentLike={handleToggleCommentLike}
                    onDeletePost={handleDeletePost}
                    onOpenProfile={handleOpenProfile}
                    onToggleFollow={handleToggleFollow}
                    onShare={handleShare}
                  />
                ))
              )}
            </div>

            {/* Right Rail (Desktop) */}
            <aside className="right-rail">
              <div className="rail-card">
                {currentUser ? (
                  <div className="current-user-row">
                    <button type="button" onClick={goProfile}>
                      <Avatar src={currentUser.avatar_url} username={currentUser.username} size={46} />
                    </button>
                    <button type="button" className="current-user-meta" style={{ textAlign: 'left' }} onClick={goProfile}>
                      <div className="current-user-name">@{currentUser.username}</div>
                      <div className="current-user-sub">{currentUser.email}</div>
                    </button>
                    <button type="button" className="btn-ghost" onClick={goProfile}>
                      View
                    </button>
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                      <BadgeCheck size={17} color="var(--accent)" />
                      <div className="current-user-name">Join Connectly</div>
                    </div>
                    <div className="current-user-sub" style={{ whiteSpace: 'normal', lineHeight: 1.45 }}>
                      Sign in or create an account in seconds to share posts, stories, likes, and comments.
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                      <button
                        type="button"
                        className="btn btn-primary"
                        style={{ padding: '8px 10px', fontSize: 13 }}
                        onClick={() => setAuthModalTab('login')}
                      >
                        Sign In
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary"
                        style={{ padding: '8px 10px', fontSize: 13 }}
                        onClick={() => setAuthModalTab('signup')}
                      >
                        Sign Up
                      </button>
                    </div>
                  </div>
                )}
              </div>

              <div className="rail-card">
                <div className="rail-section-header">
                  <span className="rail-section-title">Suggested for you</span>
                  <button type="button" className="btn-ghost" onClick={() => setActiveView('search')}>
                    See all
                  </button>
                </div>

                <div className="suggestion-list">
                  {suggestedUsers.map((u) => (
                    <div key={u.id} className="suggestion-row">
                      <button type="button" onClick={() => handleOpenProfile(u.username)}>
                        <Avatar src={u.avatar_url} username={u.username} size={38} />
                      </button>
                      <button
                        type="button"
                        className="suggestion-info"
                        onClick={() => handleOpenProfile(u.username)}
                      >
                        <span className="suggestion-username">{u.username}</span>
                        <div className="suggestion-bio">
                          {formatCount(u.followers_count || 0)} followers
                        </div>
                      </button>
                      <button
                        type="button"
                        className={`btn-follow ${u.is_following ? 'following' : ''}`}
                        onClick={() => handleToggleFollow(u.username)}
                      >
                        {u.is_following ? 'Following' : 'Follow'}
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              <div className="rail-card cloud-card">
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }}>
                  <span className="rail-section-title">Cloud Status</span>
                  <span className={`status-badge ${apiMode === 'live' ? 'live' : 'demo'}`}>
                    <span className="status-dot" />
                    {apiMode === 'live' ? 'Live OCI' : 'Mock Preview'}
                  </span>
                </div>
                <div className="infra-pills">
                  <span className="infra-pill">Vercel UI</span>
                  <span className="infra-pill">OCI Always-Free</span>
                  <span className="infra-pill">Postgres 16</span>
                </div>
              </div>

              <div className="rail-footer">
                Connectly · Privacy-first manual location tags (No GPS tracking) · 60 req/min rate limit
              </div>
            </aside>
          </div>
        ) : activeView === 'reels' ? (
          <ReelsView
            reels={reels}
            currentUser={currentUser}
            onToggleLike={handleToggleReelLike}
            onToggleSave={handleToggleReelSave}
            onToggleFollow={handleToggleFollow}
            onAddReelComment={handleAddReelComment}
            onShareReel={(reel) => setSharePost(reel)}
            onOpenProfile={handleOpenProfile}
            onCreateReel={() => requireSession() && setCreateModalMode('reel')}
          />
        ) : activeView === 'messages' ? (
          <MessagesView
            users={users}
            currentUser={currentUser}
            conversations={conversations}
            initialPeerUsername={chatPeerUsername}
            onSendMessage={handleSendMessage}
            onOpenProfile={handleOpenProfile}
            onOpenPostDetail={(id) => setDetailPostId(id)}
            onRequireAuth={() => setAuthModalTab('login')}
          />
        ) : activeView === 'notifications' ? (
          <NotificationsView
            notifications={notifications}
            onMarkAllRead={handleMarkAllNotifsRead}
            onClickNotification={handleClickNotification}
          />
        ) : activeView === 'search' ? (
          <SearchView
            users={users}
            posts={posts}
            currentUser={currentUser}
            onSearchUsers={handleSearchUsers}
            onToggleFollow={handleToggleFollow}
            onOpenProfile={handleOpenProfile}
            onOpenPostDetail={(id) => setDetailPostId(id)}
          />
        ) : activeView === 'saved' ? (
          <div className="content-wide">
            <h1 className="profile-username">Saved posts</h1>
            {savedPosts.length === 0 ? (
              <div className="empty-state">
                <Bookmark size={34} />
                <h3>Nothing bookmarked yet</h3>
                <p>Save posts from your feed to revisit them here anytime.</p>
              </div>
            ) : (
              <div className="explore-grid">
                {savedPosts.map((post) => (
                  <button
                    key={post.id}
                    type="button"
                    className="grid-tile"
                    onClick={() => setDetailPostId(post.id)}
                  >
                    <MediaWithFallback
                      src={post.media_url}
                      mediaType={post.media_type}
                      alt={post.caption}
                      controls={false}
                    />
                  </button>
                ))}
              </div>
            )}
          </div>
        ) : (
          <ProfileView
            profileUser={activeProfileUser}
            posts={posts}
            savedPosts={savedPosts}
            isOwnProfile={Boolean(!selectedUsername || (currentUser && activeProfileUser?.username === currentUser.username))}
            isAuthenticated={isAuthenticated}
            onOpenAuth={(tab) => setAuthModalTab(tab)}
            onToggleFollow={handleToggleFollow}
            onMessageUser={handleMessageUser}
            onOpenEditProfile={() => setShowEditProfile(true)}
            onOpenFollowList={handleOpenFollowList}
            onOpenPostDetail={(id) => setDetailPostId(id)}
          />
        )}
      </main>

      {/* Floating Desktop Messages Pill (Instagram style) */}
      {activeView !== 'messages' && (
        <button
          type="button"
          className="floating-messages-pill"
          onClick={() => setActiveView('messages')}
          aria-label="Open messages"
        >
          <span className="nav-icon-badge-wrap">
            <Send size={17} />
            {unreadMsgCount > 0 && <span className="nav-unread-dot" />}
          </span>
          <span>Messages</span>
          <div className="pill-avatar-stack">
            {users.slice(0, 3).map((u) => (
              <Avatar key={u.id} src={u.avatar_url} username={u.username} size={22} />
            ))}
          </div>
        </button>
      )}

      {/* Mobile Bottom Navigation Bar — EXACTLY 5 Instagram features: Home, Reels, Messages, Search, Profile */}
      <nav className="mobile-bottombar" aria-label="Mobile navigation">
        <button
          type="button"
          className={`mobile-tab ${activeView === 'home' ? 'active' : ''}`}
          onClick={goHome}
          aria-label="Home"
        >
          <Home size={23} strokeWidth={activeView === 'home' ? 2.5 : 2} />
        </button>
        <button
          type="button"
          className={`mobile-tab ${activeView === 'reels' ? 'active' : ''}`}
          onClick={() => setActiveView('reels')}
          aria-label="Reels"
        >
          <Clapperboard size={23} strokeWidth={activeView === 'reels' ? 2.5 : 2} />
        </button>
        <button
          type="button"
          className={`mobile-tab ${activeView === 'messages' ? 'active' : ''}`}
          onClick={() => setActiveView('messages')}
          aria-label="Messages"
        >
          <span className="nav-icon-badge-wrap">
            <Send size={22} strokeWidth={activeView === 'messages' ? 2.5 : 2} />
            {unreadMsgCount > 0 && <span className="nav-unread-dot" />}
          </span>
        </button>
        <button
          type="button"
          className={`mobile-tab ${activeView === 'search' ? 'active' : ''}`}
          onClick={() => setActiveView('search')}
          aria-label="Search"
        >
          <Search size={23} strokeWidth={activeView === 'search' ? 2.5 : 2} />
        </button>
        <button
          type="button"
          className={`mobile-tab ${activeView === 'profile' ? 'active' : ''}`}
          onClick={goProfile}
          aria-label="Profile"
        >
          <span className={`mobile-profile-ring ${activeView === 'profile' ? 'active' : ''}`}>
            <Avatar
              src={currentUser?.avatar_url}
              username={currentUser?.username || 'Me'}
              size={26}
              useIconFallback
            />
          </span>
        </button>
      </nav>

      {/* Modals & Overlays */}
      {viewerSession && (
        <StoryViewer
          groups={viewerSession.groups}
          initialGroupIndex={viewerSession.initialGroupIndex}
          onClose={() => setViewerSession(null)}
          onMarkSeen={markStorySeen}
        />
      )}

      {createModalMode && (
        <CreateModal
          initialMode={createModalMode}
          apiMode={apiMode}
          onClose={() => setCreateModalMode(null)}
          onPublishPost={handlePublishPost}
          onPublishStory={handlePublishStory}
          onPublishReel={handlePublishReel}
        />
      )}

      {authModalTab && (
        <AuthModal
          initialTab={authModalTab}
          apiMode={apiMode}
          onClose={() => setAuthModalTab(null)}
          onLogin={handleLogin}
          onSignup={handleSignup}
        />
      )}

      {showEditProfile && currentUser && (
        <EditProfileModal
          user={currentUser}
          onClose={() => setShowEditProfile(false)}
          onSave={handleSaveProfile}
        />
      )}

      {followModal && (
        <FollowListModal
          title={followModal.title}
          users={followModal.users}
          currentUser={currentUser}
          onClose={() => setFollowModal(null)}
          onToggleFollow={handleToggleFollow}
          onOpenProfile={handleOpenProfile}
        />
      )}

      {detailPost && (
        <PostDetailModal
          post={detailPost}
          currentUser={currentUser}
          onClose={() => {
            setDetailPostId(null);
            if (window.location.hash.startsWith('#post/')) {
              window.history.replaceState(null, '', window.location.pathname + window.location.search);
            }
          }}
          onToggleLike={handleToggleLike}
          onToggleSave={handleToggleSave}
          onAddComment={handleAddComment}
          onEditComment={handleEditComment}
          onDeleteComment={handleDeleteComment}
          onToggleCommentLike={handleToggleCommentLike}
          onDeletePost={handleDeletePost}
          onOpenProfile={handleOpenProfile}
          onShare={handleShare}
        />
      )}

      {sharePost && (
        <ShareModal
          post={sharePost}
          users={users}
          currentUser={currentUser}
          onClose={() => setSharePost(null)}
          onRecordShare={handleRecordShare}
        />
      )}

      {/* Toasts */}
      <div className="toast-container" aria-live="polite">
        {toasts.map((toast) => (
          <div key={toast.id} className="toast">
            <Check size={15} color="#10b981" />
            <span>{toast.message}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
