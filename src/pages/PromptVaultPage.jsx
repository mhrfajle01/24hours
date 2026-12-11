import React, { useState, useEffect, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  collection,
  addDoc,
  updateDoc,
  deleteDoc,
  doc,
  onSnapshot,
  query,
  orderBy,
  serverTimestamp,
} from 'firebase/firestore';
import { db } from '../firebase/firebase';

const COLUMNS = [
  { id: 'pending', title: 'Drafts / Ideas', emoji: '💡', color: '#f59e0b', bg: 'rgba(245,158,11,0.12)' },
  { id: 'progress', title: 'Testing / Tuning', emoji: '🧪', color: '#06b6d4', bg: 'rgba(6,182,212,0.12)' },
  { id: 'done', title: 'Ready / Verified', emoji: '🚀', color: '#10b981', bg: 'rgba(16,185,129,0.12)' },
];

const CATEGORIES = ['All', 'Coding', 'Writing', 'Image', 'Marketing', 'Other'];
const PRESET_CATEGORIES = ['Coding', 'Writing', 'Image', 'Marketing'];
const AI_MODELS = ['Any', 'Gemini', 'ChatGPT', 'Claude', 'Midjourney'];

const autoGenerateMeta = (text) => {
  const lower = text.toLowerCase();
  const firstLine = text.split('\n').find((l) => l.trim()) || '';
  const words = firstLine.trim().split(/\s+/).slice(0, 6).join(' ');
  const title = words.length > 42 ? words.slice(0, 42) + '...' : words || 'Untitled Prompt';

  let category = 'Other';
  if (/code|react|js|python|api|bug|function|sql|html|css/.test(lower)) category = 'Coding';
  else if (/image|photo|4k|8k|render|midjourney|illustration|logo|portrait/.test(lower)) category = 'Image';
  else if (/seo|ad|sales|marketing|campaign|landing|brand|product/.test(lower)) category = 'Marketing';
  else if (/write|blog|essay|story|email|article|summary|translate/.test(lower)) category = 'Writing';

  let aiModel = 'Any';
  if (/midjourney|--ar|--v /.test(lower)) aiModel = 'Midjourney';
  else if (/gemini/.test(lower)) aiModel = 'Gemini';
  else if (/claude/.test(lower)) aiModel = 'Claude';
  else if (/chatgpt|gpt-4|gpt/.test(lower)) aiModel = 'ChatGPT';

  return { title, category, aiModel };
};

const renderHighlightedContent = (text) => {
  if (!text) return null;
  return text.split(/(\{\{[^}]+\}\})/g).map((part, idx) =>
    part.startsWith('{{') && part.endsWith('}}') ? (
      <span
        key={idx}
        style={{
          background: 'rgba(217, 70, 239, 0.16)',
          color: '#d946ef',
          padding: '1px 5px',
          borderRadius: '6px',
          fontFamily: 'monospace',
          fontSize: '0.78rem',
          fontWeight: 600,
        }}
      >
        {part}
      </span>
    ) : (
      <span key={idx}>{part}</span>
    )
  );
};

export default function PromptVaultPage({ currentUser, onBack }) {
  const [prompts, setPrompts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [mobileTab, setMobileTab] = useState('pending');
  const [isMobile, setIsMobile] = useState(() => window.innerWidth < 768);
  const [draggedId, setDraggedId] = useState(null);
  const [dragOverCol, setDragOverCol] = useState(null);
  const [toastMsg, setToastMsg] = useState(null);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingPrompt, setEditingPrompt] = useState(null);
  const [quickPasteMode, setQuickPasteMode] = useState(false);
  const [customCategory, setCustomCategory] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [showTrash, setShowTrash] = useState(false);
  const [readingPromptId, setReadingPromptId] = useState(() => {
    const m = window.location.pathname.match(/^\/prompt-vault\/([^/]+)$/);
    return m ? m[1] : null;
  });
  const [fillModal, setFillModal] = useState(null); // { prompt, vars: { key: '' } }
  const [formData, setFormData] = useState({
    title: '',
    content: '',
    category: 'Coding',
    aiModel: 'Any',
    status: 'pending',
    isPinned: false,
  });

  const showToast = (msg, type = 'success') => {
    setToastMsg({ msg, type });
    setTimeout(() => setToastMsg(null), 2500);
  };

  useEffect(() => {
    const onPopState = () => {
      const m = window.location.pathname.match(/^\/prompt-vault\/([^/]+)$/);
      setReadingPromptId(m ? m[1] : null);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    const onResize = () => setIsMobile(window.innerWidth < 768);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    const onPopState = () => {
      const m = window.location.pathname.match(/^\/prompt-vault\/([^/]+)$/);
      setReadingPromptId(m ? m[1] : null);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    if (!currentUser?.uid) return;
    const q = query(
      collection(db, 'users', currentUser.uid, 'prompts'),
      orderBy('updatedAt', 'desc')
    );
    return onSnapshot(
      q,
      (snap) => {
        setPrompts(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
        setLoading(false);
      },
      () => {
        showToast('Failed to load prompts', 'error');
        setLoading(false);
      }
    );
  }, [currentUser?.uid]);

  const filterCategories = useMemo(() => {
    const custom = new Set();
    prompts.forEach((p) => {
      if (!p.isDeleted && p.category && !PRESET_CATEGORIES.includes(p.category) && p.category !== 'Other') {
        custom.add(p.category);
      }
    });
    return ['All', ...PRESET_CATEGORIES, ...Array.from(custom)];
  }, [prompts]);

  const trashedPrompts = useMemo(() => prompts.filter((p) => p.isDeleted), [prompts]);

  const filteredPrompts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return prompts
      .filter((p) => {
        if (p.isDeleted) return false;
        const matchCat = selectedCategory === 'All' || p.category === selectedCategory;
        const matchSearch =
          !q || p.title?.toLowerCase().includes(q) || p.content?.toLowerCase().includes(q);
        return matchCat && matchSearch;
      })
      .sort((a, b) => (b.isPinned ? 1 : 0) - (a.isPinned ? 1 : 0));
  }, [prompts, selectedCategory, searchQuery]);

  const readingPrompt = useMemo(
    () => prompts.find((p) => p.id === readingPromptId) || null,
    [prompts, readingPromptId]
  );

  const openReader = (id) => {
    setReadingPromptId(id);
    window.history.pushState({}, '', `/prompt-vault/${id}`);
  };

  const closeReader = () => {
    setReadingPromptId(null);
    window.history.pushState({}, '', '/prompt-vault');
  };

  const openCreateModal = (status = 'pending', isQuickPaste = false) => {
    setEditingPrompt(null);
    setQuickPasteMode(isQuickPaste);
    setCustomCategory('');
    setFormData({ title: '', content: '', category: 'Coding', aiModel: 'Any', status, isPinned: false });
    setIsModalOpen(true);
  };

  const openEditModal = (p) => {
    setEditingPrompt(p);
    setQuickPasteMode(false);
    const isPreset = PRESET_CATEGORIES.includes(p.category);
    setCustomCategory(isPreset ? '' : p.category || '');
    setFormData({
      title: p.title || '',
      content: p.content || '',
      category: isPreset ? p.category : 'Other',
      aiModel: p.aiModel || 'Any',
      status: p.status || 'pending',
      isPinned: !!p.isPinned,
    });
    setIsModalOpen(true);
  };

  const applyQuickPasteText = (text) => {
    const meta = autoGenerateMeta(text);
    setFormData((prev) => ({ ...prev, content: text, ...meta }));
    if (meta.category === 'Other') setCustomCategory('General');
  };

  const handleClipboardPaste = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (!text?.trim()) return showToast('Clipboard is empty', 'error');
      applyQuickPasteText(text);
      showToast('Pasted & auto-filled! ⚡');
    } catch {
      showToast('Clipboard access denied — paste manually below', 'error');
    }
  };

  const handleSavePrompt = async (e) => {
    e.preventDefault();
    if (isSaving) return;
    if (!formData.title.trim() || !formData.content.trim()) {
      return showToast('Title and content are required', 'error');
    }
    if (formData.category === 'Other' && !customCategory.trim()) {
      return showToast('Please enter a specific category', 'error');
    }
    const finalCategory = formData.category === 'Other' ? customCategory.trim() : formData.category;
    const payload = { ...formData, category: finalCategory };
    setIsSaving(true);
    try {
      const colRef = collection(db, 'users', currentUser.uid, 'prompts');
      if (editingPrompt) {
        await updateDoc(doc(colRef, editingPrompt.id), { ...payload, updatedAt: serverTimestamp() });
        showToast('Prompt updated!');
      } else {
        await addDoc(colRef, { ...payload, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
        showToast('Prompt added to Vault!');
      }
      setIsModalOpen(false);
    } catch {
      showToast('Could not save prompt', 'error');
    } finally {
      setIsSaving(false);
    }
  };

  const handleMoveStatus = async (promptId, newStatus) => {
    const target = prompts.find((p) => p.id === promptId);
    if (!target || target.status === newStatus) return;
    try {
      await updateDoc(doc(db, 'users', currentUser.uid, 'prompts', promptId), {
        status: newStatus,
        updatedAt: serverTimestamp(),
      });
      showToast(newStatus === 'done' ? 'Prompt Completed! 🎉✨' : `Moved to ${newStatus}`);
    } catch {
      showToast('Failed to move prompt', 'error');
    }
  };

  const handleTogglePin = async (p) => {
    try {
      await updateDoc(doc(db, 'users', currentUser.uid, 'prompts', p.id), {
        isPinned: !p.isPinned,
        updatedAt: serverTimestamp(),
      });
    } catch {
      showToast('Failed to update pin', 'error');
    }
  };

  const handleMoveToTrash = async (id) => {
    try {
      await updateDoc(doc(db, 'users', currentUser.uid, 'prompts', id), {
        isDeleted: true,
        deletedAt: serverTimestamp(),
      });
      setDeleteTarget(null);
      if (readingPromptId === id) closeReader();
      showToast('Moved to Trash 🗑️');
    } catch {
      showToast('Failed to move to trash', 'error');
    }
  };

  const handleRestore = async (id) => {
    try {
      await updateDoc(doc(db, 'users', currentUser.uid, 'prompts', id), {
        isDeleted: false,
        deletedAt: null,
      });
      showToast('Prompt restored! ♻️');
    } catch {
      showToast('Failed to restore prompt', 'error');
    }
  };

  const handlePermanentDelete = async (id) => {
    try {
      await deleteDoc(doc(db, 'users', currentUser.uid, 'prompts', id));
      setDeleteTarget(null);
      showToast('Permanently deleted');
    } catch {
      showToast('Failed to delete prompt', 'error');
    }
  };

  const incrementUsage = async (prompt) => {
    try {
      await updateDoc(doc(db, 'users', currentUser.uid, 'prompts', prompt.id), {
        usageCount: (prompt.usageCount || 0) + 1,
      });
    } catch {
      // ignore
    }
  };

  const handleCopy = (prompt) => {
    const matches = [...new Set((prompt.content.match(/\{\{([^}]+)\}\}/g) || []).map((m) => m.slice(2, -2).trim()))];
    if (matches.length > 0) {
      const vars = {};
      matches.forEach((k) => (vars[k] = ''));
      setFillModal({ prompt, vars });
      return;
    }
    navigator.clipboard.writeText(prompt.content);
    incrementUsage(prompt);
    showToast('Copied to clipboard! 📋');
  };

  const handleConfirmFillCopy = (e) => {
    e.preventDefault();
    if (!fillModal) return;
    let final = fillModal.prompt.content;
    Object.entries(fillModal.vars).forEach(([k, v]) => {
      final = final.replaceAll(`{{${k}}}`, v || `{{${k}}}`);
    });
    navigator.clipboard.writeText(final);
    incrementUsage(fillModal.prompt);
    setFillModal(null);
    showToast('Filled prompt copied! 📋✨');
  };

  const visibleColumns = isMobile ? COLUMNS.filter((c) => c.id === mobileTab) : COLUMNS;

  return (
    <div style={{ minHeight: '100vh', background: '#f8fafc', paddingBottom: '5rem' }}>
      {/* Toast */}
      <AnimatePresence>
        {toastMsg && (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 20 }}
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
          </motion.div>
        )}
      </AnimatePresence>

      {/* Sticky Header */}
      <div
        style={{
          position: 'sticky',
          top: 0,
          zIndex: 30,
          background: 'rgba(255,255,255,0.92)',
          backdropFilter: 'blur(12px)',
          borderBottom: '1px solid #e2e8f0',
          padding: '0.85rem 1rem',
        }}
      >
        <div className="container-fluid" style={{ maxWidth: '1280px' }}>
          <div className="d-flex align-items-center justify-content-between gap-2 flex-wrap">
            <div className="d-flex align-items-center gap-2">
              <button
                onClick={onBack}
                className="btn btn-light btn-sm rounded-3 border"
                style={{ width: 38, height: 38, fontWeight: 700 }}
              >
                ←
              </button>
              <div>
                <h1
                  className="mb-0 fw-bold"
                  style={{
                    fontSize: '1.15rem',
                    background: 'linear-gradient(135deg, #d946ef, #06b6d4)',
                    WebkitBackgroundClip: 'text',
                    WebkitTextFillColor: 'transparent',
                  }}
                >
                  🔐 Prompt Manager Vault
                </h1>
                <small className="text-muted" style={{ fontSize: '0.75rem' }}>
                  {isMobile ? 'Tap tabs to switch columns' : 'Drag & drop prompts across stages'}
                </small>
              </div>
            </div>

            <div className="d-flex align-items-center gap-2">
              <button
                onClick={() => setShowTrash(!showTrash)}
                className="btn btn-sm rounded-3 fw-semibold"
                style={{
                  background: showTrash ? '#0f172a' : '#f1f5f9',
                  color: showTrash ? '#fff' : '#334155',
                  border: 'none',
                }}
              >
                🗑️ Trash ({trashedPrompts.length})
              </button>
              {!isMobile && !showTrash && (
                <button
                  onClick={() => openCreateModal('pending')}
                  className="btn btn-sm text-white fw-semibold rounded-3 px-3 py-2"
                  style={{ background: 'linear-gradient(135deg, #d946ef, #06b6d4)', border: 'none' }}
                >
                  + New Prompt
                </button>
              )}
            </div>
          </div>

          {/* Search & Categories */}
          <div className="d-flex flex-column flex-md-row gap-2 mt-3 align-items-stretch align-items-md-center justify-content-between">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search prompts or {{variables}}..."
              className="form-control form-control-sm rounded-3"
              style={{ maxWidth: isMobile ? '100%' : '280px', padding: '0.45rem 0.75rem' }}
            />
            <div className="d-flex gap-1 overflow-auto pb-1">
              {filterCategories.map((cat) => (
                <button
                  key={cat}
                  onClick={() => setSelectedCategory(cat)}
                  className="btn btn-sm rounded-pill px-3"
                  style={{
                    fontSize: '0.75rem',
                    fontWeight: 600,
                    whiteSpace: 'nowrap',
                    background: selectedCategory === cat ? '#0f172a' : '#f1f5f9',
                    color: selectedCategory === cat ? '#fff' : '#475569',
                    border: 'none',
                  }}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>

          {/* Mobile Segmented Tabs */}
          {isMobile && (
            <div className="d-flex gap-1 mt-2 p-1 rounded-3" style={{ background: '#f1f5f9' }}>
              {COLUMNS.map((col) => {
                const count = filteredPrompts.filter((p) => (p.status || 'pending') === col.id).length;
                const active = mobileTab === col.id;
                return (
                  <button
                    key={col.id}
                    onClick={() => setMobileTab(col.id)}
                    className="btn btn-sm flex-fill rounded-3 fw-semibold"
                    style={{
                      fontSize: '0.75rem',
                      background: active ? '#fff' : 'transparent',
                      color: active ? '#0f172a' : '#64748b',
                      boxShadow: active ? '0 2px 6px rgba(0,0,0,0.08)' : 'none',
                      border: 'none',
                    }}
                  >
                    {col.emoji} {col.title} ({count})
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Board or Trash View */}
      <div className="container-fluid mt-3" style={{ maxWidth: '1280px' }}>
        {showTrash ? (
          <div className="bg-white rounded-4 p-4 border">
            <div className="d-flex justify-content-between align-items-center mb-3">
              <h5 className="mb-0 fw-bold">🗑️ Trash ({trashedPrompts.length})</h5>
              <button onClick={() => setShowTrash(false)} className="btn btn-sm btn-light">
                ← Back to Board
              </button>
            </div>
            {trashedPrompts.length === 0 ? (
              <div className="text-center py-5 text-muted small">Trash is empty</div>
            ) : (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: '0.75rem' }}>
                {trashedPrompts.map((p) => (
                  <div key={p.id} className="p-3 rounded-3 border bg-light">
                    <div className="fw-bold small mb-1">{p.title}</div>
                    <div className="text-muted mb-2" style={{ fontSize: '0.75rem', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {p.content}
                    </div>
                    <div className="d-flex gap-2">
                      <button onClick={() => handleRestore(p.id)} className="btn btn-sm btn-success flex-fill" style={{ fontSize: '0.72rem' }}>
                        ♻️ Restore
                      </button>
                      <button onClick={() => setDeleteTarget({ ...p, permanent: true })} className="btn btn-sm btn-outline-danger" style={{ fontSize: '0.72rem' }}>
                        ❌ Forever
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : loading ? (
          <div className="text-center py-5 text-muted">Loading your Prompt Vault...</div>
        ) : (
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: isMobile ? '1fr' : 'repeat(3, 1fr)',
              gap: '1rem',
              alignItems: 'start',
            }}
          >
            {visibleColumns.map((col) => {
              const colPrompts = filteredPrompts.filter((p) => (p.status || 'pending') === col.id);
              const isOver = dragOverCol === col.id;
              return (
                <div
                  key={col.id}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragOverCol(col.id);
                  }}
                  onDragLeave={() => setDragOverCol(null)}
                  onDrop={(e) => {
                    e.preventDefault();
                    const id = e.dataTransfer.getData('text/plain') || draggedId;
                    setDragOverCol(null);
                    setDraggedId(null);
                    if (id) handleMoveStatus(id, col.id);
                  }}
                  style={{
                    background: '#fff',
                    borderRadius: '16px',
                    padding: '0.9rem',
                    minHeight: isMobile ? '280px' : '420px',
                    border: isOver ? `2px solid ${col.color}` : '1px solid #e2e8f0',
                    boxShadow: isOver ? `0 8px 24px ${col.bg}` : '0 2px 10px rgba(15,23,42,0.04)',
                    transition: 'all 0.2s ease',
                  }}
                >
                  <div className="d-flex align-items-center justify-content-between mb-3">
                    <div className="d-flex align-items-center gap-2">
                      <span
                        style={{
                          width: 10,
                          height: 10,
                          borderRadius: '50%',
                          background: col.color,
                          display: 'inline-block',
                        }}
                      />
                      <span className="fw-bold" style={{ fontSize: '0.9rem', color: '#0f172a' }}>
                        {col.emoji} {col.title}
                      </span>
                    </div>
                    <span
                      className="badge rounded-pill"
                      style={{ background: col.bg, color: col.color, fontWeight: 700 }}
                    >
                      {colPrompts.length}
                    </span>
                  </div>

                  <div className="d-flex flex-column gap-2.5" style={{ gap: '0.75rem' }}>
                    <AnimatePresence mode="popLayout">
                      {colPrompts.map((prompt) => (
                        <motion.div
                          key={prompt.id}
                          layout
                          initial={{ opacity: 0, y: 10 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, scale: 0.95 }}
                          transition={{ type: 'spring', stiffness: 350, damping: 26 }}
                          draggable={!isMobile}
                          onDragStart={(e) => {
                            setDraggedId(prompt.id);
                            e.dataTransfer.setData('text/plain', prompt.id);
                          }}
                          onDragEnd={() => {
                            setDraggedId(null);
                            setDragOverCol(null);
                          }}
                          style={{
                            background: '#fff',
                            borderRadius: '12px',
                            padding: '0.85rem',
                            border: '1px solid #e2e8f0',
                            borderLeft: `4px solid ${col.color}`,
                            boxShadow: '0 2px 6px rgba(15,23,42,0.04)',
                            cursor: isMobile ? 'default' : 'grab',
                          }}
                        >
                          <div className="d-flex align-items-center justify-content-between gap-2 mb-1">
                            <div className="d-flex align-items-center gap-1 flex-wrap">
                              <span
                                className="badge rounded-pill"
                                style={{ background: '#f1f5f9', color: '#334155', fontSize: '0.68rem' }}
                              >
                                {prompt.category || 'Other'}
                              </span>
                              {prompt.aiModel && prompt.aiModel !== 'Any' && (
                                <span
                                  className="badge rounded-pill"
                                  style={{ background: 'rgba(99,102,241,0.12)', color: '#4f46e5', fontSize: '0.68rem' }}
                                >
                                  🤖 {prompt.aiModel}
                                </span>
                              )}
                            </div>
                            <div className="d-flex gap-1">
                              <button
                                onClick={() => handleTogglePin(prompt)}
                                className="btn btn-sm p-1"
                                title="Pin"
                              >
                                {prompt.isPinned ? '📌' : '📍'}
                              </button>
                              <button
                                onClick={() => openEditModal(prompt)}
                                className="btn btn-sm p-1"
                                title="Edit"
                              >
                                ✏️
                              </button>
                              <button
                                onClick={() => setDeleteTarget(prompt)}
                                className="btn btn-sm p-1"
                                title="Delete"
                              >
                                🗑️
                              </button>
                            </div>
                          </div>

                          <div
                            onClick={() => openReader(prompt.id)}
                            style={{ cursor: 'pointer' }}
                            title="Click to read full prompt"
                          >
                            <div className="fw-bold mb-1" style={{ fontSize: '0.9rem', color: '#0f172a' }}>
                              {prompt.title}
                            </div>
                            <div
                              className="mb-2"
                              style={{
                                fontSize: '0.78rem',
                                color: '#475569',
                                whiteSpace: 'pre-wrap',
                                display: '-webkit-box',
                                WebkitLineClamp: 3,
                                WebkitBoxOrient: 'vertical',
                                overflow: 'hidden',
                              }}
                            >
                              {renderHighlightedContent(prompt.content)}
                            </div>
                          </div>

                          <div
                            className="d-flex align-items-center justify-content-between pt-2"
                            style={{ borderTop: '1px solid #f1f5f9' }}
                          >
                            <button
                              onClick={() => handleCopy(prompt)}
                              className="btn btn-sm rounded-3 px-2 py-1"
                              style={{ background: '#f1f5f9', color: '#0f172a', fontSize: '0.72rem', fontWeight: 600 }}
                            >
                              📋 Copy {prompt.usageCount > 0 ? `(${prompt.usageCount})` : ''}
                            </button>
                            <div className="d-flex gap-1">
                              {col.id !== 'pending' && (
                                <button
                                  onClick={() =>
                                    handleMoveStatus(prompt.id, col.id === 'done' ? 'progress' : 'pending')
                                  }
                                  className="btn btn-sm rounded-3 px-2 py-1"
                                  style={{ background: '#f1f5f9', fontSize: '0.72rem' }}
                                >
                                  ←
                                </button>
                              )}
                              {col.id !== 'done' && (
                                <button
                                  onClick={() =>
                                    handleMoveStatus(prompt.id, col.id === 'pending' ? 'progress' : 'done')
                                  }
                                  className="btn btn-sm rounded-3 px-2 py-1 fw-semibold"
                                  style={{ background: col.bg, color: col.color, fontSize: '0.72rem' }}
                                >
                                  {col.id === 'pending' ? 'Progress →' : 'Done ✓'}
                                </button>
                              )}
                            </div>
                          </div>
                        </motion.div>
                      ))}
                    </AnimatePresence>

                    {colPrompts.length === 0 && (
                      <div
                        className="text-center py-4 text-muted rounded-3"
                        style={{ border: '1px dashed #cbd5e1', fontSize: '0.78rem' }}
                      >
                        No prompts here yet
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Mobile Floating Action Button */}
      {isMobile && (
        <button
          onClick={() => openCreateModal(mobileTab)}
          style={{
            position: 'fixed',
            bottom: '1.25rem',
            right: '1.25rem',
            width: '54px',
            height: '54px',
            borderRadius: '50%',
            background: 'linear-gradient(135deg, #d946ef, #06b6d4)',
            color: '#fff',
            fontSize: '1.5rem',
            border: 'none',
            boxShadow: '0 8px 20px rgba(217,70,239,0.35)',
            zIndex: 40,
          }}
        >
          +
        </button>
      )}

      {/* Modal */}
      {isModalOpen && (
        <div
          onClick={() => setIsModalOpen(false)}
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15,23,42,0.55)',
            backdropFilter: 'blur(4px)',
            zIndex: 60,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '1rem',
          }}
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleSavePrompt}
            className="bg-white rounded-4 p-4 w-100 shadow-lg"
            style={{ maxWidth: '480px' }}
          >
            <div className="d-flex justify-content-between align-items-center mb-3">
              <h5 className="mb-0 fw-bold">{editingPrompt ? '✏️ Edit Prompt' : '✨ New Prompt'}</h5>
              <div className="d-flex align-items-center gap-2">
                {!editingPrompt && (
                  <button
                    type="button"
                    onClick={() => setQuickPasteMode(!quickPasteMode)}
                    className="btn btn-sm rounded-pill px-2.5"
                    style={{
                      fontSize: '0.72rem',
                      fontWeight: 600,
                      background: quickPasteMode ? '#0f172a' : '#f1f5f9',
                      color: quickPasteMode ? '#fff' : '#334155',
                    }}
                  >
                    ⚡ {quickPasteMode ? 'Manual' : 'Quick Paste'}
                  </button>
                )}
                <button type="button" onClick={() => setIsModalOpen(false)} className="btn btn-sm btn-light">
                  ✕
                </button>
              </div>
            </div>

            {quickPasteMode && !editingPrompt && (
              <div className="mb-3 p-2.5 rounded-3" style={{ background: '#f8fafc', border: '1px dashed #cbd5e1' }}>
                <div className="d-flex justify-content-between align-items-center mb-1">
                  <label className="form-label small fw-semibold mb-0">⚡ Paste Raw Prompt</label>
                  <button
                    type="button"
                    onClick={handleClipboardPaste}
                    className="btn btn-sm rounded-pill px-2.5"
                    style={{ background: '#0f172a', color: '#fff', fontSize: '0.7rem', fontWeight: 600 }}
                  >
                    📋 Paste from Clipboard
                  </button>
                </div>
                <textarea
                  rows={3}
                  placeholder="Click 'Paste from Clipboard' or paste here..."
                  className="form-control form-control-sm"
                  value={formData.content}
                  onPaste={(e) => {
                    const pasted = e.clipboardData?.getData('text');
                    if (pasted) {
                      e.preventDefault();
                      applyQuickPasteText(pasted);
                    }
                  }}
                  onChange={(e) => applyQuickPasteText(e.target.value)}
                />
              </div>
            )}

            <div className="mb-2">
              <label className="form-label small fw-semibold">Title</label>
              <input
                type="text"
                required
                className="form-control form-control-sm"
                value={formData.title}
                onChange={(e) => setFormData({ ...formData, title: e.target.value })}
              />
            </div>
            <div className="row g-2 mb-2">
              <div className="col-4">
                <label className="form-label small fw-semibold">Category</label>
                <select
                  className="form-select form-select-sm"
                  value={formData.category}
                  onChange={(e) => setFormData({ ...formData, category: e.target.value })}
                >
                  {CATEGORIES.filter((c) => c !== 'All').map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>
              <div className="col-4">
                <label className="form-label small fw-semibold">AI Model</label>
                <select
                  className="form-select form-select-sm"
                  value={formData.aiModel}
                  onChange={(e) => setFormData({ ...formData, aiModel: e.target.value })}
                >
                  {AI_MODELS.map((m) => (
                    <option key={m} value={m}>{m}</option>
                  ))}
                </select>
              </div>
              <div className="col-4">
                <label className="form-label small fw-semibold">Status</label>
                <select
                  className="form-select form-select-sm"
                  value={formData.status}
                  onChange={(e) => setFormData({ ...formData, status: e.target.value })}
                >
                  {COLUMNS.map((c) => (
                    <option key={c.id} value={c.id}>{c.title}</option>
                  ))}
                </select>
              </div>
            </div>
            {formData.category === 'Other' && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                className="mb-2"
              >
                <label className="form-label small fw-semibold text-danger">Specific Category *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. SEO, Email, Study..."
                  className="form-control form-control-sm"
                  value={customCategory}
                  onChange={(e) => setCustomCategory(e.target.value)}
                />
              </motion.div>
            )}
            <div className="mb-2">
              <label className="form-label small fw-semibold">
                Content <span className="text-muted">(use {'{{variable}}'})</span>
              </label>
              <textarea
                required
                rows={4}
                className="form-control form-control-sm"
                value={formData.content}
                onChange={(e) => setFormData({ ...formData, content: e.target.value })}
              />
            </div>
            <div className="form-check mb-3">
              <input
                type="checkbox"
                id="pinPrompt"
                className="form-check-input"
                checked={formData.isPinned}
                onChange={(e) => setFormData({ ...formData, isPinned: e.target.checked })}
              />
              <label htmlFor="pinPrompt" className="form-check-label small">
                Pin to top
              </label>
            </div>
            <div className="d-flex justify-content-end gap-2">
              <button type="button" onClick={() => setIsModalOpen(false)} className="btn btn-sm btn-light">
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSaving}
                className="btn btn-sm text-white fw-semibold"
                style={{ background: 'linear-gradient(135deg, #d946ef, #06b6d4)', border: 'none', opacity: isSaving ? 0.6 : 1 }}
              >
                {isSaving ? 'Saving...' : editingPrompt ? 'Save' : 'Create'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <div
          onClick={() => setDeleteTarget(null)}
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15,23,42,0.55)',
            backdropFilter: 'blur(4px)',
            zIndex: 65,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '1rem',
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-4 p-4 w-100 shadow-lg"
            style={{ maxWidth: '380px' }}
          >
            <h6 className="fw-bold mb-2">
              {deleteTarget.permanent ? '❌ Delete Permanently?' : '🗑️ Move to Trash?'}
            </h6>
            <p className="small text-muted mb-3">
              {deleteTarget.permanent
                ? `Permanently delete "${deleteTarget.title}"? This cannot be undone.`
                : `Move "${deleteTarget.title}" to Trash? You can restore it anytime.`}
            </p>
            <div className="d-flex justify-content-end gap-2">
              <button onClick={() => setDeleteTarget(null)} className="btn btn-sm btn-light">
                Cancel
              </button>
              <button
                onClick={() =>
                  deleteTarget.permanent
                    ? handlePermanentDelete(deleteTarget.id)
                    : handleMoveToTrash(deleteTarget.id)
                }
                className="btn btn-sm btn-danger fw-semibold"
              >
                {deleteTarget.permanent ? 'Delete Forever' : 'Move to Trash'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Full-Page Prompt Reader */}
      <AnimatePresence>
        {readingPrompt && (
          <motion.div
            initial={{ opacity: 0, x: 40 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 40 }}
            transition={{ type: 'spring', stiffness: 320, damping: 28 }}
            style={{
              position: 'fixed',
              inset: 0,
              zIndex: 55,
              background: '#f8fafc',
              overflowY: 'auto',
              paddingBottom: '4rem',
            }}
          >
            <div
              style={{
                background: 'linear-gradient(135deg, #d946ef, #06b6d4)',
                color: '#fff',
                padding: '1rem',
              }}
            >
              <div className="container-fluid" style={{ maxWidth: '900px' }}>
                <div className="d-flex align-items-center justify-content-between gap-2 mb-2">
                  <button
                    onClick={closeReader}
                    className="btn btn-sm rounded-3 fw-semibold"
                    style={{ background: 'rgba(255,255,255,0.2)', color: '#fff', border: 'none' }}
                  >
                    ← Back to Vault
                  </button>
                  <div className="d-flex gap-2">
                    <button
                      onClick={() => openEditModal(readingPrompt)}
                      className="btn btn-sm rounded-3"
                      style={{ background: 'rgba(255,255,255,0.2)', color: '#fff', border: 'none' }}
                    >
                      ✏️ Edit
                    </button>
                    <button
                      onClick={() => setDeleteTarget(readingPrompt)}
                      className="btn btn-sm rounded-3"
                      style={{ background: 'rgba(225,29,72,0.85)', color: '#fff', border: 'none' }}
                    >
                      🗑️ Trash
                    </button>
                  </div>
                </div>
                <h3 className="fw-bold mb-2">{readingPrompt.title}</h3>
                <div className="d-flex flex-wrap gap-2">
                  <span className="badge rounded-pill bg-light text-dark">{readingPrompt.category || 'Other'}</span>
                  {readingPrompt.aiModel && readingPrompt.aiModel !== 'Any' && (
                    <span className="badge rounded-pill bg-dark text-white">🤖 {readingPrompt.aiModel}</span>
                  )}
                  <span className="badge rounded-pill" style={{ background: 'rgba(255,255,255,0.25)' }}>
                    {COLUMNS.find((c) => c.id === (readingPrompt.status || 'pending'))?.emoji}{' '}
                    {COLUMNS.find((c) => c.id === (readingPrompt.status || 'pending'))?.title}
                  </span>
                </div>
              </div>
            </div>

            <div className="container-fluid mt-4" style={{ maxWidth: '900px' }}>
              <div className="bg-white rounded-4 p-4 border shadow-sm">
                <div style={{ fontSize: '0.95rem', lineHeight: 1.7, color: '#1e293b', whiteSpace: 'pre-wrap' }}>
                  {renderHighlightedContent(readingPrompt.content)}
                </div>
                <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mt-4 pt-3 border-top">
                  <button
                    onClick={() => handleCopy(readingPrompt)}
                    className="btn btn-sm text-white fw-semibold px-3 py-2 rounded-3"
                    style={{ background: 'linear-gradient(135deg, #d946ef, #06b6d4)', border: 'none' }}
                  >
                    📋 Copy Prompt {readingPrompt.usageCount > 0 ? `(${readingPrompt.usageCount})` : ''}
                  </button>
                  <div className="d-flex gap-1">
                    {COLUMNS.map((c) => (
                      <button
                        key={c.id}
                        onClick={() => handleMoveStatus(readingPrompt.id, c.id)}
                        className="btn btn-sm rounded-pill px-3"
                        style={{
                          fontSize: '0.75rem',
                          fontWeight: 600,
                          background: readingPrompt.status === c.id ? c.color : '#f1f5f9',
                          color: readingPrompt.status === c.id ? '#fff' : '#475569',
                          border: 'none',
                        }}
                      >
                        {c.emoji} {c.title}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Quick-Fill Variables Modal */}
      {fillModal && (
        <div
          onClick={() => setFillModal(null)}
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15,23,42,0.55)',
            backdropFilter: 'blur(4px)',
            zIndex: 60,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '1rem',
          }}
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleConfirmFillCopy}
            className="bg-white rounded-4 p-4 w-100 shadow-lg"
            style={{ maxWidth: '420px' }}
          >
            <h6 className="fw-bold mb-3">✨ Fill Variables & Copy</h6>
            {Object.keys(fillModal.vars).map((key) => (
              <div key={key} className="mb-2">
                <label className="form-label small fw-semibold text-capitalize">{key}</label>
                <input
                  type="text"
                  className="form-control form-control-sm"
                  placeholder={`Enter ${key}...`}
                  value={fillModal.vars[key]}
                  onChange={(e) =>
                    setFillModal({
                      ...fillModal,
                      vars: { ...fillModal.vars, [key]: e.target.value },
                    })
                  }
                />
              </div>
            ))}
            <div className="d-flex justify-content-end gap-2 mt-3">
              <button type="button" onClick={() => setFillModal(null)} className="btn btn-sm btn-light">
                Cancel
              </button>
              <button
                type="submit"
                className="btn btn-sm text-white fw-semibold"
                style={{ background: 'linear-gradient(135deg, #d946ef, #06b6d4)', border: 'none' }}
              >
                📋 Copy Prompt
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
