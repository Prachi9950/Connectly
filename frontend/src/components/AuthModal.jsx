import { useState } from 'react';
import { Eye, EyeOff, Loader2, Sparkles, X } from 'lucide-react';

export function AuthModal({
  initialTab = 'login',
  onClose,
  onLogin,
  onSignup,
  apiMode,
}) {
  const [tab, setTab] = useState(initialTab); // 'login' | 'signup'
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      if (tab === 'signup') {
        await onSignup({
          username: username.trim(),
          email: email.trim().toLowerCase(),
          password,
        });
      } else {
        await onLogin({
          identifier: identifier.trim(),
          password,
        });
      }
      onClose();
    } catch (err) {
      setError(err.message || 'Something went wrong. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card auth-modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="auth-hero">
          <button
            type="button"
            className="auth-close-btn"
            onClick={onClose}
            aria-label="Close"
          >
            <X size={18} />
          </button>

          <div className="auth-brand-row">
            <span className="auth-brand-icon">
              <Sparkles size={20} strokeWidth={2.4} />
            </span>
            <div>
              <h2 className="auth-hero-title">Connectly</h2>
              <p className="auth-hero-sub">
                {tab === 'login' ? 'Welcome back — sign in to continue' : 'Create your account in seconds'}
              </p>
            </div>
          </div>
        </div>

        <form className="modal-body" style={{ gap: 14 }} onSubmit={handleSubmit}>
          <div className="segmented">
            <button
              type="button"
              className={tab === 'login' ? 'active' : ''}
              onClick={() => {
                setTab('login');
                setError('');
              }}
            >
              Sign In
            </button>
            <button
              type="button"
              className={tab === 'signup' ? 'active' : ''}
              onClick={() => {
                setTab('signup');
                setError('');
              }}
            >
              Sign Up
            </button>
          </div>

          {tab === 'signup' ? (
            <>
              <div className="form-field">
                <label className="form-label" htmlFor="auth-username">
                  Username
                </label>
                <input
                  id="auth-username"
                  type="text"
                  className="text-input"
                  placeholder="your.name"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  minLength={3}
                  maxLength={30}
                  autoComplete="username"
                  autoFocus
                  required
                />
              </div>

              <div className="form-field">
                <label className="form-label" htmlFor="auth-email">
                  Email
                </label>
                <input
                  id="auth-email"
                  type="email"
                  className="text-input"
                  placeholder="you@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  autoComplete="email"
                  required
                />
              </div>
            </>
          ) : (
            <div className="form-field">
              <label className="form-label" htmlFor="auth-identifier">
                Username or Email
              </label>
              <input
                id="auth-identifier"
                type="text"
                className="text-input"
                placeholder="rohan.dev or you@example.com"
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                autoComplete="username"
                autoFocus
                required
              />
            </div>
          )}

          <div className="form-field">
            <label className="form-label" htmlFor="auth-password">
              Password
            </label>
            <div className="password-input-wrap">
              <input
                id="auth-password"
                type={showPassword ? 'text' : 'password'}
                className="text-input"
                placeholder={tab === 'signup' ? 'Min 6 characters' : 'Enter your password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                minLength={tab === 'signup' ? 6 : 1}
                autoComplete={tab === 'signup' ? 'new-password' : 'current-password'}
                required
              />
              <button
                type="button"
                className="password-eye-btn"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
              </button>
            </div>
          </div>

          {tab === 'login' && apiMode === 'demo' && (
            <div className="demo-creds-box">
              <div className="demo-creds-row">
                <span>
                  Demo: <code>rohan.dev</code> / <code>Connectly@123</code>
                </span>
                <button
                  type="button"
                  className="btn-ghost"
                  style={{ padding: '2px 8px', fontSize: 12 }}
                  onClick={() => {
                    setIdentifier('rohan.dev');
                    setPassword('Connectly@123');
                    setError('');
                  }}
                >
                  Autofill
                </button>
              </div>
            </div>
          )}

          {error && <div className="alert-error">{error}</div>}

          <button type="submit" className="btn btn-primary auth-submit-btn" disabled={loading}>
            {loading ? (
              <>
                <Loader2 size={16} className="spinner" />
                {tab === 'login' ? 'Signing in...' : 'Creating account...'}
              </>
            ) : tab === 'login' ? (
              'Sign In'
            ) : (
              'Create Account'
            )}
          </button>

          <p className="form-hint" style={{ textAlign: 'center', margin: 0 }}>
            {tab === 'login' ? (
              <>
                New here?{' '}
                <button
                  type="button"
                  className="btn-ghost"
                  style={{ padding: 0, fontSize: 12 }}
                  onClick={() => {
                    setTab('signup');
                    setError('');
                  }}
                >
                  Create an account
                </button>
              </>
            ) : (
              <>
                Already have an account?{' '}
                <button
                  type="button"
                  className="btn-ghost"
                  style={{ padding: 0, fontSize: 12 }}
                  onClick={() => {
                    setTab('login');
                    setError('');
                  }}
                >
                  Sign in
                </button>
              </>
            )}
          </p>
        </form>
      </div>
    </div>
  );
}
