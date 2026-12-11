import React, { useState, useEffect, useMemo } from 'react';
import { collection, onSnapshot, doc, updateDoc, writeBatch } from 'firebase/firestore';
import { db } from '../firebase/firebase';

export default function AdminPremiumFeaturesTab() {
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all'); // all | enabled | disabled
  const [featureKey, setFeatureKey] = useState('promptVault'); // promptVault | passwordVault
  const [toastMsg, setToastMsg] = useState(null);

  const showToast = (msg, type = 'success') => {
    setToastMsg({ msg, type });
    setTimeout(() => setToastMsg(null), 2500);
  };

  useEffect(() => {
    return onSnapshot(
      collection(db, 'users'),
      (snap) => {
        setUsers(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
        setLoading(false);
      },
      () => {
        showToast('Failed to load users', 'error');
        setLoading(false);
      }
    );
  }, []);

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return users.filter((u) => {
      const enabled = Boolean(u.premiumFeatures?.[featureKey]);
      if (filter === 'enabled' && !enabled) return false;
      if (filter === 'disabled' && enabled) return false;
      if (!q) return true;
      return (
        u.displayName?.toLowerCase().includes(q) ||
        u.name?.toLowerCase().includes(q) ||
        u.email?.toLowerCase().includes(q) ||
        u.id.toLowerCase().includes(q)
      );
    });
  }, [users, search, filter, featureKey]);

  const enabledCount = useMemo(
    () => users.filter((u) => Boolean(u.premiumFeatures?.[featureKey])).length,
    [users, featureKey]
  );

  const togglePromptVault = async (user) => {
    const nextVal = !Boolean(user.premiumFeatures?.[featureKey]);
    try {
      await updateDoc(doc(db, 'users', user.id), { [`premiumFeatures.${featureKey}`]: nextVal });
      showToast(`${user.displayName || user.email || 'User'} ${nextVal ? 'unlocked' : 'locked'}`);
    } catch {
      showToast('Failed to update user permission', 'error');
    }
  };

  const handleBulkToggle = async (enable) => {
    if (filteredUsers.length === 0) return;
    try {
      const batch = writeBatch(db);
      filteredUsers.forEach((u) => {
        batch.update(doc(db, 'users', u.id), { [`premiumFeatures.${featureKey}`]: enable });
      });
      await batch.commit();
      showToast(`${enable ? 'Enabled' : 'Locked'} ${filteredUsers.length} users`);
    } catch {
      showToast('Bulk update failed', 'error');
    }
  };

  return (
    <section className="admin-section-card">
      {toastMsg && (
        <div
          style={{
            position: 'fixed',
            bottom: '1.25rem',
            right: '1.25rem',
            zIndex: 9999,
            padding: '0.65rem 1rem',
            borderRadius: '12px',
            fontSize: '0.82rem',
            fontWeight: 600,
            color: '#fff',
            background: toastMsg.type === 'error' ? '#e11d48' : '#059669',
            boxShadow: '0 10px 25px rgba(0,0,0,0.18)',
          }}
        >
          {toastMsg.msg}
        </div>
      )}

      <div className="admin-section-heading">
        <div>
          <small>PREMIUM ACCESS</small>
          <h2>{featureKey === 'promptVault' ? '🔐 Prompt Vault' : '🛡️ Password Vault'} Permissions</h2>
        </div>
        <span
          className="badge rounded-pill px-3 py-2"
          style={{ background: 'linear-gradient(135deg, #d946ef, #06b6d4)', color: '#fff', fontSize: '0.78rem' }}
        >
          {enabledCount} / {users.length} Enabled
        </span>
      </div>

      {/* Feature Selector */}
      <div className="d-flex gap-2 mb-3">
        {[
          { id: 'promptVault', label: '🔐 Prompt Vault' },
          { id: 'passwordVault', label: '🛡️ Password Vault' },
        ].map((f) => (
          <button
            key={f.id}
            onClick={() => setFeatureKey(f.id)}
            className="btn btn-sm rounded-3 fw-semibold"
            style={{
              background: featureKey === f.id ? 'linear-gradient(135deg, #6366f1, #06b6d4)' : '#f1f5f9',
              color: featureKey === f.id ? '#fff' : '#334155',
              border: 'none',
            }}
          >
            {f.label}
          </button>
        ))}
      </div>

      {/* Search */}
      <div className="admin-search mb-3">
        <i className="bi bi-search" />
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search name, email, or UID"
        />
      </div>

      {/* Filters + Bulk Actions */}
      <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-3">
        <div className="d-flex gap-1">
          {['all', 'enabled', 'disabled'].map((f) => (
            <button
              key={f}
              onClick={() => setFilter(f)}
              className="btn btn-sm rounded-pill px-3 text-capitalize"
              style={{
                fontSize: '0.75rem',
                fontWeight: 600,
                background: filter === f ? '#0f172a' : '#f1f5f9',
                color: filter === f ? '#fff' : '#475569',
                border: 'none',
              }}
            >
              {f}
            </button>
          ))}
        </div>
        <div className="d-flex gap-2">
          <button
            onClick={() => handleBulkToggle(true)}
            className="btn btn-sm rounded-3"
            style={{ background: '#dcfce7', color: '#15803d', fontSize: '0.75rem', fontWeight: 600 }}
          >
            🔓 Enable All
          </button>
          <button
            onClick={() => handleBulkToggle(false)}
            className="btn btn-sm rounded-3"
            style={{ background: '#fee2e2', color: '#b91c1c', fontSize: '0.75rem', fontWeight: 600 }}
          >
            🔒 Lock All
          </button>
        </div>
      </div>

      {/* Responsive User Grid */}
      {loading ? (
        <div className="text-center py-4 text-muted small">Loading users...</div>
      ) : (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))',
            gap: '0.75rem',
          }}
        >
          {filteredUsers.map((user) => {
            const isEnabled = Boolean(user.premiumFeatures?.[featureKey]);
            const displayName = user.displayName || user.name || 'Unnamed User';
            const initials = displayName.slice(0, 2).toUpperCase();

            return (
              <div
                key={user.id}
                onClick={() => togglePromptVault(user)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '0.75rem',
                  padding: '0.75rem 0.9rem',
                  borderRadius: '14px',
                  border: isEnabled ? '1px solid #10b981' : '1px solid #e2e8f0',
                  background: isEnabled ? 'rgba(16, 185, 129, 0.06)' : '#fff',
                  cursor: 'pointer',
                  transition: 'all 0.2s ease',
                }}
              >
                <div className="d-flex align-items-center gap-2 min-w-0" style={{ minWidth: 0 }}>
                  <div
                    style={{
                      width: 36,
                      height: 36,
                      borderRadius: '50%',
                      background: isEnabled ? '#10b981' : '#cbd5e1',
                      color: '#fff',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontWeight: 700,
                      fontSize: '0.78rem',
                      flexShrink: 0,
                    }}
                  >
                    {initials}
                  </div>
                  <div style={{ minWidth: 0 }}>
                    <div className="fw-semibold text-truncate" style={{ fontSize: '0.85rem', color: '#0f172a' }}>
                      {displayName}
                    </div>
                    <div className="text-truncate" style={{ fontSize: '0.72rem', color: '#64748b' }}>
                      {user.email || user.id}
                    </div>
                  </div>
                </div>

                {/* iOS-style Toggle Switch */}
                <div
                  style={{
                    width: 44,
                    height: 24,
                    borderRadius: 999,
                    background: isEnabled ? '#10b981' : '#cbd5e1',
                    padding: 2,
                    transition: 'background 0.2s ease',
                    flexShrink: 0,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: isEnabled ? 'flex-end' : 'flex-start',
                  }}
                >
                  <div
                    style={{
                      width: 20,
                      height: 20,
                      borderRadius: '50%',
                      background: '#fff',
                      boxShadow: '0 1px 3px rgba(0,0,0,0.2)',
                    }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
