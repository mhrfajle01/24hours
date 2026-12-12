import React, { useState, useEffect, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  collection,
  addDoc,
  updateDoc,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  writeBatch,
  onSnapshot,
  query,
  orderBy,
  serverTimestamp,
} from 'firebase/firestore';
import { db } from '../firebase/firebase';

const PRESET_CATEGORIES = ['Social', 'Banking', 'Work', 'Email'];

// --- Web Crypto AES-256-GCM Helpers ---
const enc = new TextEncoder();
const dec = new TextDecoder();

async function deriveKey(masterPass, salt) {
  const keyMat = await window.crypto.subtle.importKey('raw', enc.encode(masterPass), 'PBKDF2', false, ['deriveKey']);
  return window.crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: enc.encode(salt), iterations: 100000, hash: 'SHA-256' },
    keyMat,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

async function encryptText(plainText, masterPass, uid) {
  const iv = window.crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(masterPass, uid);
  const cipher = await window.crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(plainText));
  return {
    ct: btoa(String.fromCharCode(...new Uint8Array(cipher))),
    iv: btoa(String.fromCharCode(...iv)),
  };
}

async function decryptText(ctB64, ivB64, masterPass, uid) {
  const key = await deriveKey(masterPass, uid);
  const ct = Uint8Array.from(atob(ctB64), (c) => c.charCodeAt(0));
  const iv = Uint8Array.from(atob(ivB64), (c) => c.charCodeAt(0));
  const plain = await window.crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, ct);
  return dec.decode(plain);
}

function generateStrongPassword({ length, upper, lower, numbers, symbols }) {
  let chars = '';
  if (upper) chars += 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  if (lower) chars += 'abcdefghijklmnopqrstuvwxyz';
  if (numbers) chars += '0123456789';
  if (symbols) chars += '!@#$%^&*()_+-=[]{}|;:,.<>?';
  if (!chars) chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
  const arr = new Uint32Array(length);
  window.crypto.getRandomValues(arr);
  return Array.from(arr, (x) => chars[x % chars.length]).join('');
}

function getStrength(pwd) {
  if (!pwd) return { label: 'Empty', color: '#94a3b8', pct: 0 };
  let score = 0;
  if (pwd.length >= 10) score++;
  if (pwd.length >= 16) score++;
  if (/[A-Z]/.test(pwd) && /[a-z]/.test(pwd)) score++;
  if (/\d/.test(pwd)) score++;
  if (/[^A-Za-z0-9]/.test(pwd)) score++;
  if (score <= 2) return { label: 'Weak', color: '#ef4444', pct: 35 };
  if (score <= 3) return { label: 'Medium', color: '#f59e0b', pct: 65 };
  return { label: 'Strong', color: '#10b981', pct: 100 };
}

export default function PasswordVaultPage({ currentUser, onBack }) {
  const [activeView, setActiveView] = useState(() =>
    window.location.pathname === '/password-generator' ? 'generator' : 'manager'
  );
  const [masterPass, setMasterPass] = useState('');
  const [confirmPass, setConfirmPass] = useState('');
  const [remember24h, setRemember24h] = useState(false);
  const [showMaster, setShowMaster] = useState(false);
  const [verifier, setVerifier] = useState(undefined); // undefined=loading, null=not set, {ct,iv}=set
  const [checkingSession, setCheckingSession] = useState(true);
  const [authError, setAuthError] = useState('');
  const [unlocked, setUnlocked] = useState(false);
  const [items, setItems] = useState([]);
  const [decryptedMap, setDecryptedMap] = useState({});
  const [revealedIds, setRevealedIds] = useState({});
  const [search, setSearch] = useState('');
  const [selectedCat, setSelectedCat] = useState('All');
  const [showTrash, setShowTrash] = useState(false);
  const [toastMsg, setToastMsg] = useState(null);

  // Generator state
  const [genOpts, setGenOpts] = useState({ length: 16, upper: true, lower: true, numbers: true, symbols: true });
  const [genPwd, setGenPwd] = useState(() => generateStrongPassword({ length: 16, upper: true, lower: true, numbers: true, symbols: true }));

  // Modal state
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState(null);
  const [customCategory, setCustomCategory] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [forgotMode, setForgotMode] = useState(false);
  const [resetConfirmText, setResetConfirmText] = useState('');
  const [isResetting, setIsResetting] = useState(false);
  const [isChangeMasterOpen, setIsChangeMasterOpen] = useState(false);
  const [changeMasterForm, setChangeMasterForm] = useState({ current: '', next: '', confirm: '' });
  const [changeMasterErr, setChangeMasterErr] = useState('');
  const [isChangingMaster, setIsChangingMaster] = useState(false);
  const [formData, setFormData] = useState({
    title: '',
    username: '',
    password: '',
    url: '',
    category: 'Social',
    isPinned: false,
  });

  const showToast = (msg, type = 'success') => {
    setToastMsg({ msg, type });
    setTimeout(() => setToastMsg(null), 2500);
  };

  const switchView = (view) => {
    setActiveView(view);
    window.history.pushState({}, '', view === 'generator' ? '/password-generator' : '/password-vault');
  };

  useEffect(() => {
    const onPop = () => {
      setActiveView(window.location.pathname === '/password-generator' ? 'generator' : 'manager');
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const clearSavedSession = () => {
    if (!currentUser?.uid) return;
    sessionStorage.removeItem(`pv_sess_${currentUser.uid}`);
    localStorage.removeItem(`pv_rem_${currentUser.uid}`);
  };

  useEffect(() => {
    if (!currentUser?.uid) return;
    getDoc(doc(db, 'users', currentUser.uid))
      .then(async (snap) => {
        const v = snap.data()?.vaultVerifier || null;
        setVerifier(v);
        if (!v) return;
        let cached = sessionStorage.getItem(`pv_sess_${currentUser.uid}`);
        if (!cached) {
          try {
            const rem = JSON.parse(localStorage.getItem(`pv_rem_${currentUser.uid}`) || 'null');
            if (rem && rem.exp > Date.now()) cached = rem.p;
            else localStorage.removeItem(`pv_rem_${currentUser.uid}`);
          } catch {}
        }
        if (cached) {
          try {
            const ok = await decryptText(v.ct, v.iv, cached, currentUser.uid);
            if (ok === 'VAULT_OK') {
              setMasterPass(cached);
              setUnlocked(true);
            }
          } catch {}
        }
      })
      .catch(() => setVerifier(null))
      .finally(() => setCheckingSession(false));
  }, [currentUser?.uid]);

  // 5-minute inactivity auto-lock
  useEffect(() => {
    if (!unlocked) return;
    let timer = setTimeout(() => {
      clearSavedSession();
      setUnlocked(false);
      setMasterPass('');
    }, 5 * 60 * 1000);
    const reset = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        clearSavedSession();
        setUnlocked(false);
        setMasterPass('');
      }, 5 * 60 * 1000);
    };
    window.addEventListener('pointerdown', reset);
    window.addEventListener('keydown', reset);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('pointerdown', reset);
      window.removeEventListener('keydown', reset);
    };
  }, [unlocked]);

  const handleMasterSubmit = async (e) => {
    e.preventDefault();
    setAuthError('');
    if (!verifier) {
      if (masterPass.length < 8) return setAuthError('Minimum 8 characters required');
      if (masterPass !== confirmPass) return setAuthError('Passwords do not match');
      try {
        const v = await encryptText('VAULT_OK', masterPass, currentUser.uid);
        await updateDoc(doc(db, 'users', currentUser.uid), { vaultVerifier: v });
        setVerifier(v);
        sessionStorage.setItem(`pv_sess_${currentUser.uid}`, masterPass);
        if (remember24h) localStorage.setItem(`pv_rem_${currentUser.uid}`, JSON.stringify({ p: masterPass, exp: Date.now() + 86400000 }));
        setUnlocked(true);
      } catch {
        setAuthError('Failed to initialize vault');
      }
    } else {
      try {
        const res = await decryptText(verifier.ct, verifier.iv, masterPass, currentUser.uid);
        if (res !== 'VAULT_OK') throw new Error('bad');
        sessionStorage.setItem(`pv_sess_${currentUser.uid}`, masterPass);
        if (remember24h) localStorage.setItem(`pv_rem_${currentUser.uid}`, JSON.stringify({ p: masterPass, exp: Date.now() + 86400000 }));
        setUnlocked(true);
      } catch {
        setAuthError('❌ Wrong Master Password');
      }
    }
  };

  useEffect(() => {
    if (!currentUser?.uid || !unlocked) return;
    const q = query(collection(db, 'users', currentUser.uid, 'passwords'), orderBy('updatedAt', 'desc'));
    return onSnapshot(q, async (snap) => {
      const list = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      setItems(list);
      const map = {};
      for (const item of list) {
        try {
          map[item.id] = await decryptText(item.ct, item.iv, masterPass, currentUser.uid);
        } catch {
          map[item.id] = '🔒 Wrong Master Passphrase';
        }
      }
      setDecryptedMap(map);
    });
  }, [currentUser?.uid, unlocked, masterPass]);

  const filterCategories = useMemo(() => {
    const custom = new Set();
    items.forEach((p) => {
      if (!p.isDeleted && p.category && !PRESET_CATEGORIES.includes(p.category) && p.category !== 'Other') {
        custom.add(p.category);
      }
    });
    return ['All', ...PRESET_CATEGORIES, ...Array.from(custom)];
  }, [items]);

  const trashedItems = useMemo(() => items.filter((i) => i.isDeleted), [items]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items
      .filter((i) => {
        if (i.isDeleted) return false;
        const matchCat = selectedCat === 'All' || i.category === selectedCat;
        const matchSearch = !q || i.title?.toLowerCase().includes(q) || i.username?.toLowerCase().includes(q);
        return matchCat && matchSearch;
      })
      .sort((a, b) => (b.isPinned ? 1 : 0) - (a.isPinned ? 1 : 0));
  }, [items, selectedCat, search]);

  const handleSave = async (e) => {
    e.preventDefault();
    if (isSaving) return;
    if (!formData.title.trim() || !formData.password.trim()) return showToast('Title & Password required', 'error');
    if (formData.category === 'Other' && !customCategory.trim()) return showToast('Enter specific category', 'error');

    const finalCat = formData.category === 'Other' ? customCategory.trim() : formData.category;
    setIsSaving(true);
    try {
      const { ct, iv } = await encryptText(formData.password, masterPass, currentUser.uid);
      const payload = {
        title: formData.title.trim(),
        username: formData.username.trim(),
        url: formData.url.trim(),
        category: finalCat,
        isPinned: formData.isPinned,
        ct,
        iv,
        updatedAt: serverTimestamp(),
      };
      const colRef = collection(db, 'users', currentUser.uid, 'passwords');
      if (editingItem) {
        await updateDoc(doc(colRef, editingItem.id), payload);
        showToast('Password updated! 🔐');
      } else {
        await addDoc(colRef, { ...payload, createdAt: serverTimestamp() });
        showToast('Saved securely! 🔐');
      }
      setIsModalOpen(false);
    } catch {
      showToast('Failed to save', 'error');
    } finally {
      setIsSaving(false);
    }
  };

  const handleCopy = (text) => {
    navigator.clipboard.writeText(text);
    showToast('Copied to clipboard! 📋');
  };

  const strength = getStrength(genPwd);

  if (activeView === 'generator') {
    return (
      <div style={{ minHeight: '100vh', background: '#f8fafc', paddingBottom: '4rem' }}>
        <AnimatePresence>
          {toastMsg && (
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 20 }}
              style={{
                position: 'fixed', bottom: '1.25rem', right: '1.25rem', zIndex: 9999,
                padding: '0.65rem 1rem', borderRadius: '12px', fontSize: '0.82rem', fontWeight: 600,
                color: '#fff', background: toastMsg.type === 'error' ? '#e11d48' : '#059669',
              }}
            >
              {toastMsg.msg}
            </motion.div>
          )}
        </AnimatePresence>

        <div style={{ position: 'sticky', top: 0, zIndex: 30, background: 'rgba(255,255,255,0.92)', backdropFilter: 'blur(12px)', borderBottom: '1px solid #e2e8f0', padding: '0.85rem 1rem' }}>
          <div className="container-fluid d-flex align-items-center justify-content-between gap-2 flex-wrap" style={{ maxWidth: '800px' }}>
            <div className="d-flex align-items-center gap-2">
              <button onClick={onBack} className="btn btn-light btn-sm rounded-3 border fw-bold">←</button>
              <h1 className="mb-0 fw-bold" style={{ fontSize: '1.15rem', background: 'linear-gradient(135deg, #6366f1, #06b6d4)', WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent' }}>
                ⚡ Password Generator
              </h1>
            </div>
            <button
              onClick={() => switchView('manager')}
              className="btn btn-sm text-white fw-semibold rounded-3"
              style={{ background: 'linear-gradient(135deg, #6366f1, #06b6d4)', border: 'none' }}
            >
              🛡️ Password Manager
            </button>
          </div>
        </div>

        <div className="container-fluid mt-4" style={{ maxWidth: '640px' }}>
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            className="bg-white rounded-4 p-4 border shadow-sm"
          >
            <div className="d-flex justify-content-between align-items-center mb-3">
              <span className="fw-bold">Generated Password</span>
              <span className="badge rounded-pill px-3 py-1" style={{ background: strength.color, color: '#fff' }}>
                {strength.label}
              </span>
            </div>
            <div className="d-flex gap-2 mb-3">
              <input type="text" readOnly value={genPwd} className="form-control font-monospace fw-bold" />
              <button onClick={() => setGenPwd(generateStrongPassword(genOpts))} className="btn btn-light border px-3">🔄</button>
              <button onClick={() => handleCopy(genPwd)} className="btn btn-dark px-3">📋</button>
            </div>
            <div className="mb-3">
              <div className="d-flex justify-content-between small mb-1">
                <span>Length</span>
                <strong>{genOpts.length} chars</strong>
              </div>
              <input
                type="range"
                min="8"
                max="40"
                className="form-range"
                value={genOpts.length}
                onChange={(e) => {
                  const next = { ...genOpts, length: Number(e.target.value) };
                  setGenOpts(next);
                  setGenPwd(generateStrongPassword(next));
                }}
              />
            </div>
            <div className="row g-2">
              {['upper', 'lower', 'numbers', 'symbols'].map((k) => (
                <div key={k} className="col-6">
                  <label className="d-flex align-items-center gap-2 p-2 rounded-3 border bg-light text-capitalize cursor-pointer small fw-semibold">
                    <input
                      type="checkbox"
                      checked={genOpts[k]}
                      onChange={(e) => {
                        const next = { ...genOpts, [k]: e.target.checked };
                        setGenOpts(next);
                        setGenPwd(generateStrongPassword(next));
                      }}
                    />
                    {k}
                  </label>
                </div>
              ))}
            </div>
          </motion.div>
        </div>
      </div>
    );
  }

  if (checkingSession) {
    return (
      <div style={{ minHeight: '100vh', background: '#0f172a', color: '#fff', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '0.75rem' }}>
        <motion.div
          animate={{ scale: [1, 1.15, 1], opacity: [0.7, 1, 0.7] }}
          transition={{ repeat: Infinity, duration: 1.4 }}
          style={{ fontSize: '2.5rem' }}
        >
          🛡️
        </motion.div>
        <div className="small text-slate-300 fw-semibold">Unlocking Vault...</div>
      </div>
    );
  }

  if (!unlocked) {
    const mStrength = getStrength(masterPass);
    return (
      <div style={{ minHeight: '100vh', background: '#0f172a', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}>
        <motion.form
          initial={{ opacity: 0, scale: 0.94, y: 12 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          transition={{ type: 'spring', stiffness: 320, damping: 26 }}
          onSubmit={handleMasterSubmit}
          className="bg-white text-dark rounded-4 p-4 w-100 shadow-lg"
          style={{ maxWidth: '400px' }}
        >
          <div className="d-flex justify-content-between align-items-center mb-3">
            <h5 className="mb-0 fw-bold">
              {verifier === undefined ? '⏳ Loading...' : verifier ? '🛡️ Unlock Vault' : '🔐 Create Master Password'}
            </h5>
            <button type="button" onClick={onBack} className="btn btn-sm btn-light">✕</button>
          </div>
          <p className="small text-muted mb-3">
            {verifier
              ? 'Enter your Master Password to decrypt your vault.'
              : 'Set a strong Master Password (min 8 chars). It is never stored on the server.'}
          </p>
          <div className="input-group mb-2">
            <input
              type={showMaster ? 'text' : 'password'}
              required
              autoFocus
              placeholder="Master Password..."
              className="form-control"
              value={masterPass}
              onChange={(e) => setMasterPass(e.target.value)}
            />
            <button type="button" onClick={() => setShowMaster(!showMaster)} className="btn btn-outline-secondary">
              {showMaster ? '🙈' : '👁️'}
            </button>
          </div>
          {!verifier && verifier !== undefined && (
            <>
              <div className="d-flex align-items-center gap-2 mb-2">
                <div className="flex-fill rounded-pill bg-light" style={{ height: 6 }}>
                  <div style={{ width: `${mStrength.pct}%`, height: '100%', background: mStrength.color, borderRadius: 999, transition: 'all 0.2s' }} />
                </div>
                <small style={{ color: mStrength.color, fontWeight: 700, fontSize: '0.72rem' }}>{mStrength.label}</small>
              </div>
              <input
                type={showMaster ? 'text' : 'password'}
                required
                placeholder="Confirm Master Password..."
                className="form-control mb-2"
                value={confirmPass}
                onChange={(e) => setConfirmPass(e.target.value)}
              />
            </>
          )}
          {authError && <div className="text-danger small fw-semibold mb-2">{authError}</div>}
          <label className="d-flex align-items-center gap-2 small text-muted mb-2 cursor-pointer">
            <input type="checkbox" checked={remember24h} onChange={(e) => setRemember24h(e.target.checked)} />
            Remember on this device for 24h
          </label>
          <button
            type="submit"
            disabled={verifier === undefined}
            className="btn w-100 text-white fw-bold mt-1"
            style={{ background: 'linear-gradient(135deg, #6366f1, #06b6d4)', border: 'none' }}
          >
            {verifier ? '🔓 Unlock Vault' : '✅ Set Master Password & Unlock'}
          </button>
          {verifier && !forgotMode && (
            <div className="text-center mt-2">
              <button
                type="button"
                onClick={() => { setForgotMode(true); setAuthError(''); setResetConfirmText(''); }}
                className="btn btn-link btn-sm text-muted text-decoration-none p-0"
              >
                Forgot Master Password?
              </button>
            </div>
          )}
          {verifier && forgotMode && (
            <div className="mt-3 p-3 rounded-3 border border-danger-subtle bg-danger-subtle bg-opacity-10">
              <div className="fw-bold text-danger small mb-1">⚠️ Reset Vault (Zero-Knowledge)</div>
              <p className="text-muted mb-2" style={{ fontSize: '0.78rem' }}>
                Your Master Password cannot be recovered. Resetting will permanently delete all saved passwords so you can set a new Master Password.
              </p>
              <input
                type="text"
                className="form-control form-control-sm mb-2"
                placeholder='Type "RESET" to confirm'
                value={resetConfirmText}
                onChange={(e) => setResetConfirmText(e.target.value)}
              />
              <div className="d-flex gap-2">
                <button
                  type="button"
                  onClick={() => setForgotMode(false)}
                  className="btn btn-sm btn-light border flex-grow-1"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={resetConfirmText !== 'RESET' || isResetting}
                  onClick={async () => {
                    setIsResetting(true);
                    try {
                      const snap = await getDocs(collection(db, 'users', currentUser.uid, 'passwords'));
                      const batch = writeBatch(db);
                      snap.docs.forEach((d) => batch.delete(d.ref));
                      batch.update(doc(db, 'users', currentUser.uid), { vaultVerifier: null });
                      await batch.commit();
                      clearSavedSession();
                      setVerifier(null);
                      setItems([]);
                      setDecryptedMap({});
                      setMasterPass('');
                      setConfirmPass('');
                      setForgotMode(false);
                      setAuthError('');
                    } catch {
                      setAuthError('Failed to reset vault');
                    } finally {
                      setIsResetting(false);
                    }
                  }}
                  className="btn btn-sm btn-danger flex-grow-1 fw-semibold"
                >
                  {isResetting ? 'Resetting...' : 'Reset Vault'}
                </button>
              </div>
            </div>
          )}
        </motion.form>
      </div>
    );
  }

  return (
    <div style={{ minHeight: '100vh', background: '#f8fafc', paddingBottom: '5rem' }}>
      <AnimatePresence>
        {toastMsg && (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 20 }}
            style={{
              position: 'fixed', bottom: '1.25rem', right: '1.25rem', zIndex: 9999,
              padding: '0.65rem 1rem', borderRadius: '12px', fontSize: '0.82rem', fontWeight: 600,
              color: '#fff', background: toastMsg.type === 'error' ? '#e11d48' : '#059669',
            }}
          >
            {toastMsg.msg}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Header */}
      <div style={{ position: 'sticky', top: 0, zIndex: 30, background: 'rgba(255,255,255,0.92)', backdropFilter: 'blur(12px)', borderBottom: '1px solid #e2e8f0', padding: '0.85rem 1rem' }}>
        <div className="container-fluid" style={{ maxWidth: '1100px' }}>
          <div className="d-flex align-items-center justify-content-between gap-2 flex-wrap">
            <div className="d-flex align-items-center gap-2">
              <button onClick={onBack} className="btn btn-light btn-sm rounded-3 border fw-bold">←</button>
              <div>
                <h1 className="mb-0 fw-bold" style={{ fontSize: '1.15rem', background: 'linear-gradient(135deg, #6366f1, #06b6d4)', WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent' }}>
                  🛡️ Password Vault
                </h1>
                <small className="text-muted" style={{ fontSize: '0.72rem' }}>AES-256 Encrypted</small>
              </div>
            </div>
            <div className="d-flex gap-2 flex-wrap">
              <button onClick={() => switchView('generator')} className="btn btn-sm btn-light border">⚡ Generator</button>
              <button
                onClick={() => {
                  setChangeMasterForm({ current: '', next: '', confirm: '' });
                  setChangeMasterErr('');
                  setIsChangeMasterOpen(true);
                }}
                className="btn btn-sm btn-light border"
              >
                ⚙️ Settings
              </button>
              <button onClick={() => { clearSavedSession(); setUnlocked(false); setMasterPass(''); }} className="btn btn-sm btn-light border">🔒 Lock</button>
              <button onClick={() => setShowTrash(!showTrash)} className="btn btn-sm btn-light border">🗑️ ({trashedItems.length})</button>
              <button
                onClick={() => {
                  setEditingItem(null);
                  setCustomCategory('');
                  setFormData({ title: '', username: '', password: genPwd, url: '', category: 'Social', isPinned: false });
                  setIsModalOpen(true);
                }}
                className="btn btn-sm text-white fw-semibold"
                style={{ background: 'linear-gradient(135deg, #6366f1, #06b6d4)', border: 'none' }}
              >
                + Add Login
              </button>
            </div>
          </div>
        </div>
      </div>

      <div className="container-fluid mt-3" style={{ maxWidth: '1100px' }}>
        {/* Search & Filters */}
        {!showTrash && (
          <div className="d-flex flex-column flex-md-row gap-2 mb-3 justify-content-between">
            <input
              type="text"
              placeholder="Search logins..."
              className="form-control form-control-sm"
              style={{ maxWidth: '280px' }}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <div className="d-flex gap-1 overflow-auto">
              {filterCategories.map((c) => (
                <button
                  key={c}
                  onClick={() => setSelectedCat(c)}
                  className="btn btn-sm rounded-pill px-3"
                  style={{ fontSize: '0.75rem', fontWeight: 600, background: selectedCat === c ? '#0f172a' : '#e2e8f0', color: selectedCat === c ? '#fff' : '#334155', border: 'none' }}
                >
                  {c}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* List or Trash */}
        {showTrash ? (
          <div className="bg-white rounded-4 p-3 border">
            <div className="d-flex justify-content-between mb-3">
              <h6 className="fw-bold mb-0">🗑️ Trash ({trashedItems.length})</h6>
              <button onClick={() => setShowTrash(false)} className="btn btn-sm btn-light">← Back</button>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: '0.75rem' }}>
              {trashedItems.map((i) => (
                <div key={i.id} className="p-3 rounded-3 border bg-light">
                  <div className="fw-bold small">{i.title}</div>
                  <div className="text-muted small mb-2">{i.username}</div>
                  <div className="d-flex gap-2">
                    <button onClick={() => updateDoc(doc(db, 'users', currentUser.uid, 'passwords', i.id), { isDeleted: false })} className="btn btn-sm btn-success flex-fill">♻️ Restore</button>
                    <button onClick={() => setDeleteTarget({ ...i, permanent: true })} className="btn btn-sm btn-outline-danger">❌</button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: '0.85rem' }}>
            {filteredItems.map((item) => {
              const pwd = decryptedMap[item.id] || '';
              const revealed = !!revealedIds[item.id];
              return (
                <div key={item.id} className="bg-white rounded-4 p-3 border shadow-sm">
                  <div className="d-flex justify-content-between align-items-center mb-1">
                    <span className="badge rounded-pill bg-light text-dark">{item.category}</span>
                    <div className="d-flex gap-1">
                      <button onClick={() => updateDoc(doc(db, 'users', currentUser.uid, 'passwords', item.id), { isPinned: !item.isPinned })} className="btn btn-sm p-1">{item.isPinned ? '📌' : '📍'}</button>
                      <button
                        onClick={() => {
                          setEditingItem(item);
                          const isPreset = PRESET_CATEGORIES.includes(item.category);
                          setCustomCategory(isPreset ? '' : item.category);
                          setFormData({ title: item.title, username: item.username || '', password: pwd, url: item.url || '', category: isPreset ? item.category : 'Other', isPinned: !!item.isPinned });
                          setIsModalOpen(true);
                        }}
                        className="btn btn-sm p-1"
                      >
                        ✏️
                      </button>
                      <button onClick={() => setDeleteTarget(item)} className="btn btn-sm p-1">🗑️</button>
                    </div>
                  </div>
                  <div className="fw-bold">{item.title}</div>
                  {item.username && <div className="small text-muted mb-2">{item.username}</div>}
                  <div className="d-flex align-items-center gap-1 bg-light rounded-3 p-2 mb-2">
                    <span className="font-monospace small flex-fill text-truncate">{revealed ? pwd : '••••••••••••'}</span>
                    <button onClick={() => setRevealedIds((p) => ({ ...p, [item.id]: !p[item.id] }))} className="btn btn-sm p-0 px-1">👁️</button>
                    <button onClick={() => handleCopy(pwd)} className="btn btn-sm p-0 px-1">📋</button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Add/Edit Modal */}
      {isModalOpen && (
        <div onClick={() => setIsModalOpen(false)} style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.55)', zIndex: 60, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}>
          <form onClick={(e) => e.stopPropagation()} onSubmit={handleSave} className="bg-white rounded-4 p-4 w-100 shadow-lg" style={{ maxWidth: '420px' }}>
            <h6 className="fw-bold mb-3">{editingItem ? '✏️ Edit Login' : '🛡️ New Login'}</h6>
            <input type="text" required placeholder="Title (e.g. Gmail)" className="form-control form-control-sm mb-2" value={formData.title} onChange={(e) => setFormData({ ...formData, title: e.target.value })} />
            <input type="text" placeholder="Username / Email" className="form-control form-control-sm mb-2" value={formData.username} onChange={(e) => setFormData({ ...formData, username: e.target.value })} />
            <input type="text" required placeholder="Password" className="form-control form-control-sm mb-2 font-monospace" value={formData.password} onChange={(e) => setFormData({ ...formData, password: e.target.value })} />
            <select className="form-select form-select-sm mb-2" value={formData.category} onChange={(e) => setFormData({ ...formData, category: e.target.value })}>
              {[...PRESET_CATEGORIES, 'Other'].map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
            {formData.category === 'Other' && (
              <input type="text" required placeholder="Specific category..." className="form-control form-control-sm mb-2" value={customCategory} onChange={(e) => setCustomCategory(e.target.value)} />
            )}
            <div className="d-flex justify-content-end gap-2 mt-3">
              <button type="button" onClick={() => setIsModalOpen(false)} className="btn btn-sm btn-light">Cancel</button>
              <button type="submit" disabled={isSaving} className="btn btn-sm text-white fw-semibold" style={{ background: '#6366f1' }}>{isSaving ? 'Saving...' : 'Save'}</button>
            </div>
          </form>
        </div>
      )}

      {/* Delete Confirm Modal */}
      {deleteTarget && (
        <div onClick={() => setDeleteTarget(null)} style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.55)', zIndex: 65, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}>
          <div onClick={(e) => e.stopPropagation()} className="bg-white rounded-4 p-4 w-100 shadow-lg" style={{ maxWidth: '360px' }}>
            <h6 className="fw-bold mb-2">
              {deleteTarget.permanent ? '❌ Delete Permanently?' : '🗑️ Move to Trash?'}
            </h6>
            <p className="small text-muted mb-3">
              {deleteTarget.permanent
                ? `Permanently delete "${deleteTarget.title}"? This cannot be undone.`
                : `Move "${deleteTarget.title}" to Trash?`}
            </p>
            <div className="d-flex justify-content-end gap-2">
              <button onClick={() => setDeleteTarget(null)} className="btn btn-sm btn-light">Cancel</button>
              <button
                onClick={async () => {
                  if (deleteTarget.permanent) {
                    await deleteDoc(doc(db, 'users', currentUser.uid, 'passwords', deleteTarget.id));
                    showToast('Permanently deleted');
                  } else {
                    await updateDoc(doc(db, 'users', currentUser.uid, 'passwords', deleteTarget.id), { isDeleted: true });
                    showToast('Moved to Trash 🗑️');
                  }
                  setDeleteTarget(null);
                }}
                className="btn btn-sm btn-danger"
              >
                {deleteTarget.permanent ? 'Delete Forever' : 'Move to Trash'}
              </button>
            </div>
          </div>
        </div>
      )}

      {isChangeMasterOpen && (
        <div
          style={{ position: 'fixed', inset: 0, zIndex: 1050, background: 'rgba(15,23,42,0.5)', backdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}
          onClick={() => setIsChangeMasterOpen(false)}
        >
          <form
            className="bg-white rounded-4 p-4 shadow"
            style={{ maxWidth: '400px', width: '100%' }}
            onClick={(e) => e.stopPropagation()}
            onSubmit={async (e) => {
              e.preventDefault();
              setChangeMasterErr('');
              const { current, next, confirm } = changeMasterForm;
              if (current !== masterPass) return setChangeMasterErr('Current Master Password is incorrect');
              if (next.length < 8) return setChangeMasterErr('New password must be at least 8 characters');
              if (next !== confirm) return setChangeMasterErr('New passwords do not match');
              if (next === current) return setChangeMasterErr('New password must be different from current');

              setIsChangingMaster(true);
              try {
                const newVerifier = await encryptText('VAULT_OK', next, currentUser.uid);
                const batch = writeBatch(db);
                for (const item of items) {
                  const plain = decryptedMap[item.id] ?? (await decryptText(item.ct, item.iv, current, currentUser.uid));
                  const { ct, iv } = await encryptText(plain, next, currentUser.uid);
                  batch.update(doc(db, 'users', currentUser.uid, 'passwords', item.id), { ct, iv });
                }
                batch.update(doc(db, 'users', currentUser.uid), { vaultVerifier: newVerifier });
                await batch.commit();

                setVerifier(newVerifier);
                setMasterPass(next);
                sessionStorage.setItem(`pv_sess_${currentUser.uid}`, next);
                const remRaw = localStorage.getItem(`pv_rem_${currentUser.uid}`);
                if (remRaw) {
                  try {
                    const parsed = JSON.parse(remRaw);
                    localStorage.setItem(`pv_rem_${currentUser.uid}`, JSON.stringify({ p: next, exp: parsed.exp || Date.now() + 86400000 }));
                  } catch { /* ignore */ }
                }
                setIsChangeMasterOpen(false);
                showToast('Master Password updated 🔑');
              } catch {
                setChangeMasterErr('Failed to update Master Password');
              } finally {
                setIsChangingMaster(false);
              }
            }}
          >
            <h6 className="fw-bold mb-1">⚙️ Vault Settings</h6>
            <p className="text-muted small mb-3">Change your Master Password. All saved passwords will be re-encrypted.</p>
            <input
              type="password"
              className="form-control form-control-sm mb-2"
              placeholder="Current Master Password"
              value={changeMasterForm.current}
              onChange={(e) => setChangeMasterForm({ ...changeMasterForm, current: e.target.value })}
              required
            />
            <input
              type="password"
              className="form-control form-control-sm mb-2"
              placeholder="New Master Password (min 8 chars)"
              value={changeMasterForm.next}
              onChange={(e) => setChangeMasterForm({ ...changeMasterForm, next: e.target.value })}
              required
            />
            <input
              type="password"
              className="form-control form-control-sm mb-2"
              placeholder="Confirm New Master Password"
              value={changeMasterForm.confirm}
              onChange={(e) => setChangeMasterForm({ ...changeMasterForm, confirm: e.target.value })}
              required
            />
            {changeMasterErr && <div className="text-danger small fw-semibold mb-2">{changeMasterErr}</div>}
            <div className="d-flex justify-content-end gap-2 mt-3">
              <button type="button" onClick={() => setIsChangeMasterOpen(false)} className="btn btn-sm btn-light border">Cancel</button>
              <button
                type="submit"
                disabled={isChangingMaster}
                className="btn btn-sm text-white fw-semibold"
                style={{ background: 'linear-gradient(135deg, #6366f1, #06b6d4)', border: 'none' }}
              >
                {isChangingMaster ? 'Updating...' : 'Update Master Password'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
