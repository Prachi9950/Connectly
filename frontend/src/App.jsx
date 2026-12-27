import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BadgeCheck,
  Bookmark,
  Check,
  Compass,
  Home,
  LogIn,
  LogOut,
  MapPin,
  Moon,
  PlusSquare,
  Search,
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
} from './services/demoAuth.js';
import { MOCK_POSTS, MOCK_STORIES, MOCK_USERS } from './data/mockData.js';
import { Avatar, FeedSkeleton, MediaWithFallback } from './components/Common.jsx';
import { groupStoriesInstagramOrder, StoryBar } from './components/StoryBar.jsx';
import { StoryViewer } from './components/StoryViewer.jsx';
import { PostCard } from './components/PostCard.jsx';
import { CreateModal } from './components/CreateModal.jsx';
import { AuthModal } from './components/AuthModal.jsx';
import { ProfileView } from './components/ProfileView.jsx';
import { SearchView } from './components/SearchView.jsx';
import { EditProfileModal, FollowListModal, PostDetailModal } from './components/Modals.jsx';
import { ShareModal } from './components/ShareModal.jsx';
import { formatCount } from './utils/format.js';

const DEMO_POSTS_KEY = 'connectly_demo_posts_v1';
const DEMO_STORIES_KEY = 'connectly_demo_stories_v1';
const DEMO_SHARES_KEY = 'connectly_demo_shares_v1';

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
  const [activeView, setActiveView] = useState('home'); // 'home' | 'search' | 'saved' | 'profile'
  const [selectedUsername, setSelectedUsername] = useState(null);

  const [currentUser, setCurrentUser] = useState(null);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [users, setUsers] = useState(MOCK_USERS);
  const [posts, setPosts] = useState(MOCK_POSTS);
  const [stories, setStories] = useState(MOCK_STORIES);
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
          setPosts(mergedPosts);
          setStories(mergedStories);
          setUsers(MOCK_USERS);
          const restored = getDemoSessionUser();
          if (restored && restored.is_verified) {
            setCurrentUser(restored);
            setIsAuthenticated(true);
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

  // Optimistic Follow/Unfollow
  const handleToggleFollow = useCallback(
    async (username) => {
      if (!requireSession()) return;
      const targetUser = users.find((u) => u.username === username);
      const nextFollow = targetUser ? !targetUser.is_following : true;

      setUsers((prev) =>
        prev.map((u) =>
          u.username === username
            ? {
                ...u,
                is_following: nextFollow,
                followers_count: Math.max(0, (u.followers_count || 0) + (nextFollow ? 1 : -1)),
              }
            : u
        )
      );
      setPosts((prev) =>
        prev.map((p) => (p.username === username ? { ...p, is_following: nextFollow } : p))
      );
      setCurrentUser((prev) =>
        prev
          ? {
              ...prev,
              following_count: Math.max(0, (prev.following_count || 0) + (nextFollow ? 1 : -1)),
            }
          : prev
      );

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
    [apiMode, requireSession, showToast, users]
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
      } else {
        const res = await demoLogin({ identifier, password });
        setCurrentUser(res.user);
        setIsAuthenticated(true);
        showToast(`Welcome back, @${res.user.username}`);
      }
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
      setCurrentUser(res.user);
      setIsAuthenticated(true);
      setUsers((prev) =>
        prev.some((u) => u.id === res.user.id) ? prev : [res.user, ...prev]
      );
      showToast(`Welcome to Connectly, @${res.user.username}!`);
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
        const res = await demoUpdateProfile(currentUser, {
          username,
          bio,
          avatarUrl: finalAvatarUrl,
        });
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
      setSharePost((prev) =>
        prev && prev.id === postId
          ? { ...prev, shares_count: (prev.shares_count || 0) + 1 }
          : prev
      );

      if (channel === 'copy_link') {
        showToast('Post link copied to clipboard!');
      } else if (channel === 'direct' && recipients?.length) {
        showToast(
          `Shared with ${recipients.map((u) => `@${u}`).join(', ')}`
        );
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
    [apiMode, currentUser, showToast]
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
    if (!requireSession()) return;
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
            <Home size={21} />
            <span className="nav-label">Home</span>
          </button>

          <button
            type="button"
            className={`nav-item ${activeView === 'search' ? 'active' : ''}`}
            onClick={() => setActiveView('search')}
          >
            <Search size={21} />
            <span className="nav-label">Search &amp; Explore</span>
          </button>

          <button
            type="button"
            className={`nav-item ${activeView === 'saved' ? 'active' : ''}`}
            onClick={() => setActiveView('saved')}
          >
            <Bookmark size={21} />
            <span className="nav-label">Saved</span>
          </button>

          <button
            type="button"
            className={`nav-item ${
              activeView === 'profile' && selectedUsername === currentUser?.username ? 'active' : ''
            }`}
            onClick={goProfile}
          >
            <User size={21} />
            <span className="nav-label">Profile</span>
          </button>

          <button
            type="button"
            className="nav-item nav-create-pill"
            onClick={() => requireSession() && setCreateModalMode('post')}
          >
            <PlusSquare size={21} />
            <span className="nav-label">Create</span>
          </button>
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

      {/* Mobile Top Bar */}
      <header className="mobile-topbar">
        <button type="button" className="brand" onClick={goHome}>
          <span className="brand-mark" style={{ width: 30, height: 30 }}>
            <Sparkles size={16} strokeWidth={2.4} />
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
            <span>{theme === 'dark' ? 'Light' : 'Dark'}</span>
          </button>
          <button
            type="button"
            className="icon-btn"
            aria-label="Create post"
            onClick={() => requireSession() && setCreateModalMode('post')}
          >
            <PlusSquare size={20} />
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="main-area">
        {/* Floating Sticky Quick Search Bar (Desktop & Tablet — no duplicate logo/theme/sign-in) */}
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
            isOwnProfile={Boolean(currentUser && activeProfileUser?.username === currentUser.username)}
            onToggleFollow={handleToggleFollow}
            onOpenEditProfile={() => setShowEditProfile(true)}
            onOpenFollowList={handleOpenFollowList}
            onOpenPostDetail={(id) => setDetailPostId(id)}
          />
        )}
      </main>

      {/* Mobile Bottom Navigation Bar */}
      <nav className="mobile-bottombar" aria-label="Mobile navigation">
        <button
          type="button"
          className={`mobile-tab ${activeView === 'home' ? 'active' : ''}`}
          onClick={goHome}
          aria-label="Home"
        >
          <Home size={22} />
          <span>Home</span>
        </button>
        <button
          type="button"
          className={`mobile-tab ${activeView === 'search' ? 'active' : ''}`}
          onClick={() => setActiveView('search')}
          aria-label="Explore"
        >
          <Compass size={22} />
          <span>Explore</span>
        </button>
        <button
          type="button"
          className="mobile-tab create-tab"
          onClick={() => requireSession() && setCreateModalMode('post')}
          aria-label="Create"
        >
          <PlusSquare size={22} />
          <span>Create</span>
        </button>
        <button
          type="button"
          className={`mobile-tab ${activeView === 'saved' ? 'active' : ''}`}
          onClick={() => setActiveView('saved')}
          aria-label="Saved"
        >
          <Bookmark size={21} />
          <span>Saved</span>
        </button>
        <button
          type="button"
          className={`mobile-tab ${activeView === 'profile' ? 'active' : ''}`}
          onClick={goProfile}
          aria-label="Profile"
        >
          <Avatar
            src={currentUser?.avatar_url}
            username={currentUser?.username || 'Me'}
            size={24}
            useIconFallback
          />
          <span>Profile</span>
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
