import { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Link2,
  Mail,
  MessageSquare,
  Search,
  Send,
  Share2,
  X,
} from 'lucide-react';
import { Avatar, MediaWithFallback } from './Common.jsx';
import { formatCount } from '../utils/format.js';

function copyTextFallback(text) {
  if (navigator.clipboard && window.isSecureContext) {
    return navigator.clipboard.writeText(text).catch(() => legacyCopy(text));
  }
  return legacyCopy(text);
}

function legacyCopy(text) {
  return new Promise((resolve, reject) => {
    try {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.focus();
      textarea.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(textarea);
      if (ok) resolve();
      else reject(new Error('Copy command failed'));
    } catch (err) {
      reject(err);
    }
  });
}

export function ShareModal({ post, users, currentUser, onClose, onRecordShare }) {
  const [search, setSearch] = useState('');
  const [selectedUsernames, setSelectedUsernames] = useState([]);
  const [message, setMessage] = useState('');
  const [copied, setCopied] = useState(false);
  const [sent, setSent] = useState(false);

  const shareUrl = `${window.location.origin}${window.location.pathname}#post/${post.id}`;
  const shareTitle = `Check out @${post.username}'s post on Connectly`;
  const shareText = post.caption
    ? `${shareTitle}: "${post.caption.slice(0, 120)}${post.caption.length > 120 ? '…' : ''}"`
    : shareTitle;

  const canNativeShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  const recipients = useMemo(() => {
    const q = search.trim().toLowerCase();
    return users
      .filter((u) => !currentUser || u.username !== currentUser.username)
      .filter((u) => !q || u.username.toLowerCase().includes(q) || (u.bio || '').toLowerCase().includes(q));
  }, [currentUser, search, users]);

  const toggleRecipient = (username) => {
    setSelectedUsernames((prev) =>
      prev.includes(username) ? prev.filter((name) => name !== username) : [...prev, username]
    );
  };

  const handleCopyLink = async () => {
    await copyTextFallback(shareUrl);
    setCopied(true);
    onRecordShare(post.id, { channel: 'copy_link' });
    setTimeout(() => setCopied(false), 2200);
  };

  const handleNativeShare = async () => {
    try {
      await navigator.share({
        title: shareTitle,
        text: shareText,
        url: shareUrl,
      });
      onRecordShare(post.id, { channel: 'native' });
      onClose();
    } catch {
      // User cancelled native share sheet
    }
  };

  const handleExternalShare = (channel, url) => {
    window.open(url, '_blank', 'noopener,noreferrer');
    onRecordShare(post.id, { channel });
  };

  const handleSendInApp = () => {
    if (selectedUsernames.length === 0) return;
    setSent(true);
    onRecordShare(post.id, {
      channel: 'direct',
      recipients: selectedUsernames,
      note: message.trim(),
    });
    setTimeout(() => onClose(), 550);
  };

  const encodedUrl = encodeURIComponent(shareUrl);
  const encodedText = encodeURIComponent(`${shareText}\n${shareUrl}`);

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card share-modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2 className="modal-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Share2 size={17} color="var(--accent)" />
            Share post
          </h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close share dialog">
            <X size={19} />
          </button>
        </div>

        <div className="modal-body" style={{ gap: 14 }}>
          {/* Compact Post Preview */}
          <div className="share-preview-row">
            <div className="share-preview-thumb">
              <MediaWithFallback
                src={post.media_url}
                mediaType={post.media_type}
                alt={post.caption}
                controls={false}
              />
            </div>
            <div className="share-preview-meta">
              <strong>@{post.username}</strong>
              <p>{post.caption || 'Shared moment on Connectly'}</p>
              <span>{formatCount(post.shares_count || 0)} shares</span>
            </div>
          </div>

          {/* Copy Link Row */}
          <div className="share-link-box">
            <Link2 size={16} color="var(--text-muted)" />
            <input type="text" readOnly value={shareUrl} aria-label="Post share link" />
            <button
              type="button"
              className={`share-copy-btn ${copied ? 'copied' : ''}`}
              onClick={handleCopyLink}
            >
              {copied ? <Check size={14} /> : <Copy size={14} />}
              <span>{copied ? 'Copied!' : 'Copy'}</span>
            </button>
          </div>

          {/* External Platform Share Targets */}
          <div className="share-platforms">
            <button
              type="button"
              className="share-platform-btn"
              onClick={() =>
                handleExternalShare('whatsapp', `https://wa.me/?text=${encodedText}`)
              }
            >
              <span className="platform-icon whatsapp">
                <MessageSquare size={17} />
              </span>
              <span>WhatsApp</span>
            </button>

            <button
              type="button"
              className="share-platform-btn"
              onClick={() =>
                handleExternalShare(
                  'twitter',
                  `https://twitter.com/intent/tweet?text=${encodeURIComponent(shareText)}&url=${encodedUrl}`
                )
              }
            >
              <span className="platform-icon x">
                <span style={{ fontWeight: 800, fontSize: 15 }}>𝕏</span>
              </span>
              <span>Post on X</span>
            </button>

            <button
              type="button"
              className="share-platform-btn"
              onClick={() =>
                handleExternalShare(
                  'telegram',
                  `https://t.me/share/url?url=${encodedUrl}&text=${encodeURIComponent(shareText)}`
                )
              }
            >
              <span className="platform-icon telegram">
                <Send size={16} />
              </span>
              <span>Telegram</span>
            </button>

            <button
              type="button"
              className="share-platform-btn"
              onClick={() =>
                handleExternalShare(
                  'email',
                  `mailto:?subject=${encodeURIComponent(shareTitle)}&body=${encodedText}`
                )
              }
            >
              <span className="platform-icon email">
                <Mail size={16} />
              </span>
              <span>Email</span>
            </button>

            {canNativeShare && (
              <button type="button" className="share-platform-btn" onClick={handleNativeShare}>
                <span className="platform-icon native">
                  <Share2 size={16} />
                </span>
                <span>More</span>
              </button>
            )}
          </div>

          {/* Send Direct inside Connectly */}
          <div className="share-direct-section">
            <div className="form-label">Send to people on Connectly</div>

            <div className="share-search">
              <Search size={15} color="var(--text-muted)" />
              <input
                type="text"
                placeholder="Search username..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>

            <div className="share-recipients-list">
              {recipients.length === 0 ? (
                <p className="form-hint" style={{ textAlign: 'center', margin: '10px 0' }}>
                  No users found.
                </p>
              ) : (
                recipients.map((user) => {
                  const isSelected = selectedUsernames.includes(user.username);
                  return (
                    <button
                      key={user.id}
                      type="button"
                      className={`share-recipient-row ${isSelected ? 'selected' : ''}`}
                      onClick={() => toggleRecipient(user.username)}
                    >
                      <Avatar src={user.avatar_url} username={user.username} size={36} />
                      <div className="suggestion-info">
                        <span className="suggestion-username">@{user.username}</span>
                        <div className="suggestion-bio">{user.bio || 'Connectly creator'}</div>
                      </div>
                      <span className={`recipient-check ${isSelected ? 'checked' : ''}`}>
                        {isSelected && <Check size={13} strokeWidth={3} />}
                      </span>
                    </button>
                  );
                })
              )}
            </div>

            {selectedUsernames.length > 0 && (
              <>
                <input
                  type="text"
                  className="text-input"
                  placeholder="Write an optional message..."
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  maxLength={240}
                />
                <button
                  type="button"
                  className="btn btn-primary"
                  style={{ width: '100%' }}
                  onClick={handleSendInApp}
                  disabled={sent}
                >
                  {sent ? (
                    <>
                      <Check size={16} />
                      Sent to {selectedUsernames.length} {selectedUsernames.length === 1 ? 'person' : 'people'}!
                    </>
                  ) : (
                    <>
                      <Send size={15} />
                      Send to {selectedUsernames.length} selected
                    </>
                  )}
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
