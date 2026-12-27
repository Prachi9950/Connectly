import { useState } from 'react';
import { User } from 'lucide-react';
import { getInitials } from '../utils/format.js';

export function Avatar({
  src,
  username = 'user',
  size = 40,
  hasRing = false,
  seen = false,
  useIconFallback = false,
}) {
  const [failed, setFailed] = useState(false);

  const outerClass = `avatar-wrap ${hasRing ? (seen ? 'ring-seen' : 'has-ring') : ''}`;
  const fontSize = Math.max(11, Math.round(size * 0.34));
  const iconSize = Math.max(14, Math.round(size * 0.44));

  return (
    <div className={outerClass} style={{ width: size, height: size }}>
      <div className={`avatar-inner ${useIconFallback && (!src || failed) ? 'icon-fallback' : ''}`} style={{ fontSize }}>
        {src && !failed ? (
          <img src={src} alt={username} onError={() => setFailed(true)} loading="lazy" />
        ) : useIconFallback ? (
          <User size={iconSize} strokeWidth={2} />
        ) : (
          <span>{getInitials(username)}</span>
        )}
      </div>
    </div>
  );
}

export function FeedSkeleton() {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div className="stories-card" style={{ display: 'flex', gap: 14, overflow: 'hidden' }}>
        {[0, 1, 2, 3, 4].map((i) => (
          <div key={i} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8 }}>
            <div className="skeleton" style={{ width: 62, height: 62, borderRadius: '50%' }} />
            <div className="skeleton" style={{ width: 48, height: 10 }} />
          </div>
        ))}
      </div>
      {[0, 1].map((i) => (
        <div key={i} className="post-card">
          <div className="post-header">
            <div className="skeleton" style={{ width: 38, height: 38, borderRadius: '50%' }} />
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 6 }}>
              <div className="skeleton" style={{ width: 130, height: 12 }} />
              <div className="skeleton" style={{ width: 90, height: 10 }} />
            </div>
          </div>
          <div className="skeleton" style={{ width: '100%', height: 360, borderRadius: 0 }} />
          <div className="post-body" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div className="skeleton" style={{ width: 110, height: 13 }} />
            <div className="skeleton" style={{ width: '88%', height: 12 }} />
            <div className="skeleton" style={{ width: '60%', height: 12 }} />
          </div>
        </div>
      ))}
    </div>
  );
}

export function MediaWithFallback({ src, mediaType = 'image', alt = '', controls = true }) {
  const [failed, setFailed] = useState(false);

  if (failed || !src) {
    return (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'grid',
          placeItems: 'center',
          background: 'linear-gradient(135deg, #f43f5e 0%, #8b5cf6 100%)',
          color: '#fff',
          padding: 20,
          textAlign: 'center',
          fontSize: 13,
          fontWeight: 600,
        }}
      >
        <span>{alt || 'Connectly Media'}</span>
      </div>
    );
  }

  if (mediaType === 'video') {
    return (
      <video
        src={src}
        controls={controls}
        muted
        loop
        playsInline
        preload="metadata"
        onError={() => setFailed(true)}
      />
    );
  }

  return <img src={src} alt={alt} loading="lazy" onError={() => setFailed(true)} />;
}
