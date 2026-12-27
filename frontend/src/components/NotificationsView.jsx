import { Bell, CheckCheck, Heart, MessageCircle, Send, UserPlus } from 'lucide-react';
import { Avatar } from './Common.jsx';
import { formatRelativeTime } from '../utils/format.js';

function getIcon(type) {
  if (type === 'like') return <Heart size={14} fill="#e11d48" color="#e11d48" />;
  if (type === 'comment') return <MessageCircle size={14} color="#7c3aed" />;
  if (type === 'follow') return <UserPlus size={14} color="#059669" />;
  if (type === 'message') return <Send size={13} color="#0ea5e9" />;
  return <Bell size={14} color="var(--accent)" />;
}

export function NotificationsView({
  notifications,
  onMarkAllRead,
  onClickNotification,
}) {
  const unreadCount = notifications.filter((n) => !n.read).length;

  return (
    <div className="content-wide" style={{ maxWidth: 640 }}>
      <div className="notif-header">
        <div>
          <h1 className="profile-username" style={{ fontSize: 22 }}>Notifications</h1>
          <span className="form-hint">
            {unreadCount > 0 ? `${unreadCount} unread updates` : 'You are all caught up'}
          </span>
        </div>
        {unreadCount > 0 && (
          <button type="button" className="btn btn-secondary" onClick={onMarkAllRead}>
            <CheckCheck size={15} />
            Mark all read
          </button>
        )}
      </div>

      {notifications.length === 0 ? (
        <div className="empty-state">
          <Bell size={34} />
          <h3>No notifications yet</h3>
          <p>Likes, comments, new followers, and messages will appear here.</p>
        </div>
      ) : (
        <div className="notif-list">
          {notifications.map((n) => (
            <button
              key={n.id}
              type="button"
              className={`notif-row ${!n.read ? 'unread' : ''}`}
              onClick={() => onClickNotification(n)}
            >
              <div style={{ position: 'relative', flexShrink: 0 }}>
                <Avatar src={n.avatar_url} username={n.username} size={44} />
                <span className="notif-type-badge">{getIcon(n.type)}</span>
              </div>
              <div className="notif-text">
                <strong>@{n.username}</strong> {n.text}
                <span className="notif-time">{formatRelativeTime(n.created_at)}</span>
              </div>
              {!n.read && <span className="notif-unread-dot" />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
