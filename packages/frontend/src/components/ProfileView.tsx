import { useEffect, useState, type FormEvent } from 'react';
import type { UserPublic } from '@tessera/shared';
import { ApiError, formatCents, profileApi } from '../api/client';

interface ProfileViewProps {
  user: UserPublic | null;
  onUpdated: (user: UserPublic) => void;
  onRequireLogin: () => void;
}

export function ProfileView({ user, onUpdated, onRequireLogin }: ProfileViewProps) {
  const [displayName, setDisplayName] = useState(user?.displayName ?? '');
  const [bio, setBio] = useState(user?.bio ?? '');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    setDisplayName(user?.displayName ?? '');
    setBio(user?.bio ?? '');
  }, [user?.id, user?.displayName, user?.bio]);

  useEffect(() => {
    setMessage(null);
  }, [user?.id]);

  if (!user) {
    return (
      <section className="view-section card">
        <h2>Profile Settings</h2>
        <p className="muted">Sign in to edit your display name and profile bio.</p>
        <div className="btn-row">
          <button type="button" className="btn-primary" onClick={onRequireLogin}>
            Sign In
          </button>
        </div>
      </section>
    );
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setMessage(null);
    try {
      const res = await profileApi.update({ displayName, bio });
      onUpdated(res.user);
      setMessage({ type: 'ok', text: 'Profile updated successfully.' });
    } catch (err) {
      setMessage({
        type: 'err',
        text: err instanceof ApiError ? `${err.message} (HTTP ${err.status})` : 'Update failed',
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="view-section">
      <div className="section-head">
        <div>
          <h2>Profile Settings</h2>
          <p className="muted">Manage your public reviewer name and academic biography</p>
        </div>
      </div>

      <div className="two-col">
        <div className="card">
          <h3>Account Summary</h3>
          <dl className="kv-grid">
            <div>
              <dt>Email</dt>
              <dd className="mono">{user.email}</dd>
            </div>
            <div>
              <dt>Role</dt>
              <dd>
                <span className="pill">{user.role}</span>
              </dd>
            </div>
            <div>
              <dt>Wallet Balance</dt>
              <dd className="mono">{formatCents(user.walletCents)}</dd>
            </div>
            <div>
              <dt>Member Since</dt>
              <dd className="mono">{new Date(user.createdAt).toLocaleDateString()}</dd>
            </div>
          </dl>
        </div>

        <form onSubmit={handleSubmit} className="card stack-form">
          <h3>Update Public Profile</h3>
          <label className="field">
            <span>Display Name</span>
            <input
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              required
            />
          </label>
          <label className="field">
            <span>Biography</span>
            <textarea
              rows={4}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder="Tell classmates or campus vendors about your lab setup..."
            />
          </label>
          {message && (
            <div className={`alert ${message.type === 'ok' ? 'alert-success' : 'alert-error'}`}>
              {message.text}
            </div>
          )}
          <button type="submit" className="btn-primary" disabled={saving}>
            {saving ? 'Saving...' : 'Save Profile'}
          </button>
        </form>
      </div>
    </section>
  );
}
