import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  MessageCircle,
  Search,
  Send,
  Smile,
} from 'lucide-react';
import { Avatar, MediaWithFallback } from './Common.jsx';
import { formatRelativeTime } from '../utils/format.js';

const DM_EMOJIS = ['❤️', '😂', '🔥', '👍', '😍', '🙌', '✨', '😊'];

export function MessagesView({
  users,
  currentUser,
  conversations,
  initialPeerUsername,
  onSendMessage,
  onOpenProfile,
  onOpenPostDetail,
  onRequireAuth,
}) {
  const [selectedPeer, setSelectedPeer] = useState(initialPeerUsername || null);
  const [search, setSearch] = useState('');
  const [draft, setDraft] = useState('');
  const [showEmojis, setShowEmojis] = useState(false);
  const threadEndRef = useRef(null);

  useEffect(() => {
    if (initialPeerUsername) {
      setSelectedPeer(initialPeerUsername);
    }
  }, [initialPeerUsername]);

  const chatList = useMemo(() => {
    const q = search.trim().toLowerCase();
    return users
      .filter((u) => !currentUser || u.username !== currentUser.username)
      .filter((u) => !q || u.username.toLowerCase().includes(q) || (u.bio || '').toLowerCase().includes(q))
      .map((u) => {
        const msgs = conversations[u.username] || [];
        const last = msgs[msgs.length - 1] || null;
        return { user: u, lastMessage: last, count: msgs.length };
      })
      .sort((a, b) => {
        const tsA = a.lastMessage ? new Date(a.lastMessage.created_at).getTime() : 0;
        const tsB = b.lastMessage ? new Date(b.lastMessage.created_at).getTime() : 0;
        return tsB - tsA;
      });
  }, [conversations, currentUser, search, users]);

  const activePeerObj = useMemo(
    () => users.find((u) => u.username === selectedPeer) || null,
    [selectedPeer, users]
  );

  const activeMessages = selectedPeer ? conversations[selectedPeer] || [] : [];

  useEffect(() => {
    threadEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [activeMessages.length, selectedPeer]);

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!selectedPeer || !draft.trim()) return;
    if (!currentUser) {
      onRequireAuth();
      return;
    }
    onSendMessage(selectedPeer, draft.trim());
    setDraft('');
    setShowEmojis(false);
  };

  if (!currentUser) {
    return (
      <div className="content-wide">
        <div className="empty-state" style={{ padding: '56px 24px' }}>
          <MessageCircle size={38} color="var(--accent)" />
          <h3>Your Messages</h3>
          <p>Sign in or create an account to chat directly with friends and creators you follow.</p>
          <button type="button" className="btn btn-primary" onClick={onRequireAuth}>
            Sign In / Sign Up
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className={`messages-shell ${selectedPeer ? 'chat-open' : ''}`}>
      {/* Left Conversation List */}
      <aside className="messages-sidebar">
        <div className="messages-sidebar-header">
          <h2>@{currentUser.username}</h2>
          <span className="messages-subtitle">Messages</span>
        </div>

        <div className="messages-search-wrap">
          <Search size={15} color="var(--text-muted)" />
          <input
            type="text"
            placeholder="Search friends..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        <div className="conversations-list">
          {chatList.map(({ user, lastMessage }) => {
            const isActive = selectedPeer === user.username;
            return (
              <button
                key={user.id}
                type="button"
                className={`conversation-row ${isActive ? 'active' : ''}`}
                onClick={() => setSelectedPeer(user.username)}
              >
                <div style={{ position: 'relative', flexShrink: 0 }}>
                  <Avatar src={user.avatar_url} username={user.username} size={46} />
                  <span className="online-dot" />
                </div>
                <div className="conversation-meta">
                  <div className="conversation-top">
                    <strong>{user.username}</strong>
                    {lastMessage && <span>{formatRelativeTime(lastMessage.created_at)}</span>}
                  </div>
                  <p>
                    {lastMessage
                      ? lastMessage.sharedPost
                        ? 'Sent a post'
                        : `${lastMessage.from === currentUser.username ? 'You: ' : ''}${lastMessage.text}`
                      : 'Tap to start chatting'}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </aside>

      {/* Right Active Chat Panel */}
      <section className="messages-chat-panel">
        {!activePeerObj ? (
          <div className="messages-empty-chat">
            <div className="messages-empty-icon">
              <Send size={30} />
            </div>
            <h3>Direct Messages</h3>
            <p>Select a friend or follower from the list to send private messages and share posts.</p>
          </div>
        ) : (
          <>
            <header className="chat-header">
              <button
                type="button"
                className="icon-btn chat-back-btn"
                aria-label="Back to messages"
                onClick={() => setSelectedPeer(null)}
              >
                <ArrowLeft size={20} />
              </button>

              <button
                type="button"
                className="chat-header-user"
                onClick={() => onOpenProfile(activePeerObj.username)}
              >
                <Avatar src={activePeerObj.avatar_url} username={activePeerObj.username} size={38} />
                <div>
                  <strong>@{activePeerObj.username}</strong>
                  <span className="chat-active-label">Active now</span>
                </div>
              </button>

              <button
                type="button"
                className="btn btn-secondary"
                style={{ padding: '6px 12px', fontSize: 12.5 }}
                onClick={() => onOpenProfile(activePeerObj.username)}
              >
                Profile
              </button>
            </header>

            <div className="chat-thread">
              {activeMessages.length === 0 ? (
                <div className="chat-thread-intro">
                  <Avatar src={activePeerObj.avatar_url} username={activePeerObj.username} size={74} />
                  <strong>@{activePeerObj.username}</strong>
                  <span>{activePeerObj.bio || 'Connectly creator'}</span>
                  <p>Say hi to start your conversation 👋</p>
                </div>
              ) : (
                activeMessages.map((msg) => {
                  const isMine = msg.from === currentUser.username;
                  return (
                    <div key={msg.id} className={`chat-bubble-row ${isMine ? 'mine' : 'theirs'}`}>
                      {!isMine && (
                        <Avatar src={activePeerObj.avatar_url} username={activePeerObj.username} size={28} />
                      )}
                      <div className={`chat-bubble ${isMine ? 'mine' : 'theirs'} ${msg.sharedPost ? 'has-post' : ''}`}>
                        {msg.sharedPost && (
                          <button
                            type="button"
                            className="chat-shared-post"
                            onClick={() => onOpenPostDetail(msg.sharedPost.id)}
                          >
                            <div className="chat-shared-thumb">
                              <MediaWithFallback
                                src={msg.sharedPost.media_url}
                                mediaType={msg.sharedPost.media_type}
                                alt={msg.sharedPost.caption}
                                controls={false}
                              />
                            </div>
                            <div className="chat-shared-meta">
                              <strong>@{msg.sharedPost.username}</strong>
                              <span>{(msg.sharedPost.caption || 'Shared post').slice(0, 56)}</span>
                            </div>
                          </button>
                        )}
                        {msg.text && <p>{msg.text}</p>}
                        <span className="chat-time">{formatRelativeTime(msg.created_at)}</span>
                      </div>
                    </div>
                  );
                })
              )}
              <div ref={threadEndRef} />
            </div>

            {showEmojis && (
              <div className="emoji-picker-row">
                {DM_EMOJIS.map((em) => (
                  <button
                    key={em}
                    type="button"
                    className="emoji-btn"
                    onClick={() => setDraft((prev) => `${prev}${em}`)}
                  >
                    {em}
                  </button>
                ))}
              </div>
            )}

            <form className="chat-composer" onSubmit={handleSubmit}>
              <button
                type="button"
                className="emoji-toggle-btn"
                aria-label="Emoji"
                onClick={() => setShowEmojis((v) => !v)}
              >
                <Smile size={20} />
              </button>
              <input
                type="text"
                placeholder={`Message @${activePeerObj.username}...`}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
              />
              <button
                type="submit"
                className="chat-send-btn"
                disabled={!draft.trim()}
                aria-label="Send message"
              >
                <Send size={16} />
              </button>
            </form>
          </>
        )}
      </section>
    </div>
  );
}
