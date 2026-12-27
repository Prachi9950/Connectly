import { useRef, useState } from 'react';
import {
  CheckCircle2,
  CloudUpload,
  ImagePlus,
  Loader2,
  MapPin,
  Sparkles,
  X,
} from 'lucide-react';
import { compressImageToWebP } from '../utils/compressImage.js';
import { formatBytes } from '../utils/format.js';

const STEPS = [
  { id: 'compress', label: 'Client-side HTML5 Canvas WebP compression (~150 KB)' },
  { id: 'presign', label: 'Request 5-min presigned PUT URL (POST /api/media/presign)' },
  { id: 'upload', label: 'Direct PUT upload to Cloudflare R2 (0 server RAM)' },
  { id: 'save', label: 'Save caption, metadata & CDN URL to PostgreSQL 16' },
];

export function CreateModal({
  initialMode = 'post',
  onClose,
  onPublishPost,
  onPublishStory,
  onPublishReel,
  apiMode,
}) {
  const fileInputRef = useRef(null);
  const [mode, setMode] = useState(initialMode); // 'post' | 'reel' | 'story'
  const [dragging, setDragging] = useState(false);
  const [compressing, setCompressing] = useState(false);
  const [compressed, setCompressed] = useState(null); // WebP result or video info
  const [mediaType, setMediaType] = useState('image');
  const [caption, setCaption] = useState('');
  const [locationTag, setLocationTag] = useState('');
  const [uploadStep, setUploadStep] = useState(null); // null | 'compress' | 'presign' | 'upload' | 'save' | 'done'
  const [error, setError] = useState('');

  const isBusy = compressing || (uploadStep !== null && uploadStep !== 'done');

  const handleSelectedFile = async (file) => {
    if (!file) return;
    setError('');

    if (file.type.startsWith('video/')) {
      if (file.size > 25 * 1024 * 1024) {
        setError('Please keep short videos under 25 MB.');
        return;
      }
      setMediaType('video');
      setCompressed({
        blob: file,
        file,
        originalBytes: file.size,
        compressedBytes: file.size,
        width: null,
        height: null,
        savingsPercent: 0,
        mimeType: file.type || 'video/mp4',
        previewUrl: URL.createObjectURL(file),
        isVideo: true,
      });
      return;
    }

    if (!file.type.startsWith('image/')) {
      setError('Please choose an image (JPEG, PNG, WebP) or short video (MP4, WebM).');
      return;
    }

    setMediaType('image');
    setCompressing(true);
    try {
      const result = await compressImageToWebP(file, {
        maxWidth: 1080,
        targetBytes: 150 * 1024,
      });
      setCompressed(result);
    } catch (err) {
      setError(err.message || 'Could not compress image.');
    } finally {
      setCompressing(false);
    }
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer?.files?.[0];
    handleSelectedFile(file);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!compressed) {
      setError('Please select a photo or short video first.');
      return;
    }
    setError('');

    try {
      if (mode === 'story') {
        await onPublishStory({
          media: compressed,
          mediaType,
          onStep: setUploadStep,
        });
      } else if (mode === 'reel') {
        await onPublishReel({
          media: compressed,
          mediaType,
          caption: caption.trim(),
          onStep: setUploadStep,
        });
      } else {
        await onPublishPost({
          media: compressed,
          mediaType,
          caption: caption.trim(),
          locationTag: locationTag.trim() || null,
          onStep: setUploadStep,
        });
      }
      setUploadStep('done');
      setTimeout(() => onClose(), 420);
    } catch (err) {
      setUploadStep(null);
      setError(err.message || 'Upload failed. Please try again.');
    }
  };

  const stepIndex =
    uploadStep === 'done'
      ? STEPS.length
      : STEPS.findIndex((s) => s.id === uploadStep);

  return (
    <div className="modal-backdrop" onClick={() => !isBusy && onClose()}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2 className="modal-title">
            {mode === 'story' ? 'Share 24-Hour Story' : mode === 'reel' ? 'Create New Reel' : 'Create New Post'}
          </h2>
          <button
            type="button"
            className="icon-btn"
            onClick={onClose}
            disabled={isBusy}
            aria-label="Close"
          >
            <X size={19} />
          </button>
        </div>

        <form className="modal-body" onSubmit={handleSubmit}>
          <div className="segmented" style={{ gridTemplateColumns: '1fr 1fr 1fr' }}>
            <button
              type="button"
              className={mode === 'post' ? 'active' : ''}
              onClick={() => setMode('post')}
              disabled={isBusy}
            >
              Post
            </button>
            <button
              type="button"
              className={mode === 'reel' ? 'active' : ''}
              onClick={() => setMode('reel')}
              disabled={isBusy}
            >
              Reel
            </button>
            <button
              type="button"
              className={mode === 'story' ? 'active' : ''}
              onClick={() => setMode('story')}
              disabled={isBusy}
            >
              24h Story
            </button>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept="image/*,video/mp4,video/webm"
            hidden
            onChange={(e) => handleSelectedFile(e.target.files?.[0])}
          />

          {!compressed ? (
            <div
              className={`dropzone ${dragging ? 'dragging' : ''}`}
              onClick={() => fileInputRef.current?.click()}
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={handleDrop}
            >
              {compressing ? (
                <>
                  <Loader2 size={32} className="spinner" color="#e1306c" />
                  <strong style={{ fontSize: 14 }}>Compressing to WebP via Canvas...</strong>
                  <span className="form-hint">Resizing to max 1080px (~150 KB target)</span>
                </>
              ) : (
                <>
                  <ImagePlus size={36} color="#e1306c" />
                  <strong style={{ fontSize: 15 }}>Drop photo or short video here</strong>
                  <span className="form-hint">
                    Images auto-compress client-side to WebP (~150 KB) before R2 upload
                  </span>
                  <span className="btn btn-secondary" style={{ marginTop: 4 }}>
                    Select from device
                  </span>
                </>
              )}
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div className="preview-box">
                {mediaType === 'video' ? (
                  <video src={compressed.previewUrl} controls muted playsInline />
                ) : (
                  <img src={compressed.previewUrl} alt="Preview" />
                )}
                <button
                  type="button"
                  onClick={() => setCompressed(null)}
                  disabled={isBusy}
                  style={{
                    position: 'absolute',
                    top: 10,
                    right: 10,
                    background: 'rgba(0,0,0,0.65)',
                    color: '#fff',
                    borderRadius: '50%',
                    width: 30,
                    height: 30,
                    display: 'grid',
                    placeItems: 'center',
                  }}
                  aria-label="Remove media"
                >
                  <X size={16} />
                </button>
              </div>

              <div className="compression-card">
                <div className="compression-stats">
                  <Sparkles size={15} />
                  {compressed.isVideo ? (
                    <span>
                      Video ready · {formatBytes(compressed.originalBytes)} ({compressed.mimeType})
                    </span>
                  ) : (
                    <span>
                      {formatBytes(compressed.originalBytes)} →{' '}
                      <strong>{formatBytes(compressed.compressedBytes)} WebP</strong> (
                      {compressed.width}×{compressed.height}px · {compressed.savingsPercent}% saved)
                    </span>
                  )}
                </div>
              </div>
            </div>
          )}

          {(mode === 'post' || mode === 'reel') && (
            <>
              <div className="form-field">
                <label className="form-label" htmlFor="post-caption">
                  Caption
                </label>
                <textarea
                  id="post-caption"
                  className="text-area"
                  placeholder={mode === 'reel' ? 'Write a reel caption...' : 'Write a caption...'}
                  value={caption}
                  onChange={(e) => setCaption(e.target.value)}
                  maxLength={2200}
                  disabled={isBusy}
                />
              </div>

              {mode === 'post' && (
                <div className="form-field">
                  <label className="form-label" htmlFor="post-location">
                    <MapPin size={13} />
                    Location tag (optional)
                  </label>
                  <input
                    id="post-location"
                    type="text"
                    className="text-input"
                    placeholder="e.g., Indiranagar, Bengaluru"
                    value={locationTag}
                    onChange={(e) => setLocationTag(e.target.value)}
                    maxLength={120}
                    disabled={isBusy}
                  />
                  <span className="form-hint">
                    Manual text label only — Connectly never tracks GPS coordinates.
                  </span>
                </div>
              )}
            </>
          )}

          {uploadStep && (
            <div className="upload-steps">
              {STEPS.map((step, idx) => {
                const isDone = idx < stepIndex || uploadStep === 'done';
                const isActive = idx === stepIndex && uploadStep !== 'done';
                return (
                  <div
                    key={step.id}
                    className={`upload-step-row ${isDone ? 'done' : isActive ? 'active' : ''}`}
                  >
                    {isDone ? (
                      <CheckCircle2 size={15} />
                    ) : isActive ? (
                      <Loader2 size={15} className="spinner" />
                    ) : (
                      <span
                        style={{
                          width: 15,
                          height: 15,
                          borderRadius: '50%',
                          border: '1.5px solid var(--border)',
                          display: 'inline-block',
                          flexShrink: 0,
                        }}
                      />
                    )}
                    <span>{step.label}</span>
                  </div>
                );
              })}
              {apiMode === 'demo' && (
                <span className="form-hint" style={{ marginTop: 2 }}>
                  Demo mode active: simulating 5-min R2 presign &amp; saving locally so you can preview immediately.
                </span>
              )}
            </div>
          )}

          {error && <div className="alert-error">{error}</div>}

          <button
            type="submit"
            className="btn btn-primary"
            style={{ width: '100%', padding: '11px 16px' }}
            disabled={!compressed || isBusy}
          >
            {isBusy ? (
              <>
                <Loader2 size={16} className="spinner" />
                Publishing...
              </>
            ) : (
              <>
                <CloudUpload size={16} />
                {mode === 'story' ? 'Share 24h Story' : mode === 'reel' ? 'Share Reel' : 'Share Post'}
              </>
            )}
          </button>
        </form>
      </div>
    </div>
  );
}
