import React, { useState, useEffect } from 'react';
import {
  collection,
  addDoc,
  deleteDoc,
  doc,
  updateDoc,
  onSnapshot,
  serverTimestamp,
} from 'firebase/firestore';
import { db } from '../firebase/firebase';

const TAB_TARGETS = [
  { value: 'daily', label: 'সালাত ও ওয়াক্ত (daily)' },
  { value: 'amol', label: 'আমল ও মুহাসাবা (amol)' },
  { value: 'qaza', label: 'কাযা ট্র্যাকার (qaza)' },
  { value: 'tasbih', label: 'ডিজিটাল তাসবিহ (tasbih)' },
  { value: 'dua', label: 'দোয়া ও মুনাজাত (dua)' },
  { value: 'report', label: 'ড্যাশবোর্ড রিপোর্ট (report)' },
];

const WAQT_TARGETS = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'];

export default function AdminVoiceCommands() {
  const [commands, setCommands] = useState([]);
  const [triggersText, setTriggersText] = useState('');
  const [responseText, setResponseText] = useState('');
  const [actionType, setActionType] = useState('speak_only');
  const [actionTarget, setActionTarget] = useState('');
  const [pageScope, setPageScope] = useState('islamic');
  const [editingId, setEditingId] = useState(null);
  const [filterScope, setFilterScope] = useState('all');
  const [search, setSearch] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const unsub = onSnapshot(collection(db, 'voice_commands'), (snap) => {
      setCommands(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
    });
    return () => unsub();
  }, []);

  const resetForm = () => {
    setTriggersText('');
    setResponseText('');
    setActionType('speak_only');
    setActionTarget('');
    setPageScope('islamic');
    setEditingId(null);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const triggers = triggersText
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
    if (!triggers.length || !responseText.trim()) return;

    setSaving(true);
    try {
      const payload = {
        triggers,
        responseText: responseText.trim(),
        actionType,
        actionTarget: actionTarget.trim(),
        pageScope,
      };
      if (editingId) {
        await updateDoc(doc(db, 'voice_commands', editingId), payload);
      } else {
        await addDoc(collection(db, 'voice_commands'), {
          ...payload,
          isActive: true,
          createdAt: serverTimestamp(),
        });
      }
      resetForm();
    } finally {
      setSaving(false);
    }
  };

  const startEdit = (cmd) => {
    setEditingId(cmd.id);
    setTriggersText((cmd.triggers || []).join(', '));
    setResponseText(cmd.responseText || '');
    setActionType(cmd.actionType || 'speak_only');
    setActionTarget(cmd.actionTarget || '');
    setPageScope(cmd.pageScope || 'islamic');
  };

  const toggleActive = (cmd) =>
    updateDoc(doc(db, 'voice_commands', cmd.id), { isActive: !cmd.isActive });

  const removeCmd = (id) => deleteDoc(doc(db, 'voice_commands', id));

  const filtered = commands.filter((c) => {
    const scopeOk = filterScope === 'all' || (c.pageScope || 'islamic') === filterScope;
    const q = search.trim().toLowerCase();
    const searchOk =
      !q ||
      (c.triggers || []).some((t) => t.toLowerCase().includes(q)) ||
      (c.responseText || '').toLowerCase().includes(q);
    return scopeOk && searchOk;
  });

  const inputStyle = {
    width: '100%',
    boxSizing: 'border-box',
    padding: '10px 12px',
    borderRadius: '10px',
    border: '1px solid #CBD5E1',
    fontSize: '13px',
    background: '#fff',
  };

  return (
    <div
      style={{
        margin: '20px auto',
        maxWidth: '920px',
        padding: '18px',
        background: '#FFFFFF',
        borderRadius: '16px',
        border: '1px solid #E2E8F0',
        boxShadow: '0 4px 16px rgba(15, 23, 42, 0.05)',
      }}
    >
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: '10px',
          marginBottom: '14px',
        }}
      >
        <div>
          <h3 style={{ margin: 0, fontSize: '18px', fontWeight: 700, color: '#0F172A' }}>
            🎙️ Voice Assistant Commands
          </h3>
          <div style={{ fontSize: '12px', color: '#64748B' }}>
            {commands.length} total • {commands.filter((c) => c.isActive).length} active
          </div>
        </div>
        {editingId && (
          <button
            type="button"
            onClick={resetForm}
            style={{
              padding: '6px 12px',
              borderRadius: '8px',
              border: '1px solid #CBD5E1',
              background: '#F8FAFC',
              fontSize: '12px',
              cursor: 'pointer',
            }}
          >
            Cancel Edit
          </button>
        )}
      </div>

      {/* Add / Edit Form */}
      <form
        onSubmit={handleSubmit}
        style={{
          display: 'grid',
          gap: '10px',
          padding: '14px',
          background: '#F8FAFC',
          borderRadius: '12px',
          border: '1px solid #E2E8F0',
          marginBottom: '16px',
        }}
      >
        <input
          type="text"
          value={triggersText}
          onChange={(e) => setTriggersText(e.target.value)}
          placeholder="Triggers (comma-separated, e.g. dua, দোয়া, morning dua)"
          style={inputStyle}
          required
        />
        <input
          type="text"
          value={responseText}
          onChange={(e) => setResponseText(e.target.value)}
          placeholder="Friendly Bangla/English spoken reply..."
          style={inputStyle}
          required
        />

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))',
            gap: '8px',
          }}
        >
          <select
            value={pageScope}
            onChange={(e) => setPageScope(e.target.value)}
            style={inputStyle}
          >
            <option value="islamic">Islamic Page</option>
            <option value="global">Global (Home + All)</option>
          </select>

          <select
            value={actionType}
            onChange={(e) => {
              setActionType(e.target.value);
              setActionTarget('');
            }}
            style={inputStyle}
          >
            <option value="speak_only">Speak Only</option>
            <option value="switch_tab">Switch Tab</option>
            <option value="mark_salat">Mark Salat</option>
            <option value="read_neki">Read Neki Score</option>
            <option value="scroll_section">Scroll to Section</option>
            <option value="navigate">Navigate to Route</option>
            <option value="scroll_top">Scroll to Top</option>
          </select>

          {actionType === 'switch_tab' && (
            <select
              value={actionTarget}
              onChange={(e) => setActionTarget(e.target.value)}
              style={inputStyle}
              required
            >
              <option value="">Select Tab...</option>
              {TAB_TARGETS.map((t) => (
                <option key={t.value} value={t.value}>
                  {t.label}
                </option>
              ))}
            </select>
          )}

          {actionType === 'mark_salat' && (
            <select
              value={actionTarget}
              onChange={(e) => setActionTarget(e.target.value)}
              style={inputStyle}
              required
            >
              <option value="">Select Waqt...</option>
              {WAQT_TARGETS.map((w) => (
                <option key={w} value={w}>
                  {w.toUpperCase()}
                </option>
              ))}
            </select>
          )}

          {(actionType === 'navigate' || actionType === 'scroll_section') && (
            <input
              type="text"
              value={actionTarget}
              onChange={(e) => setActionTarget(e.target.value)}
              placeholder={actionType === 'scroll_section' ? 'Element ID' : 'Route (e.g. /wallet)'}
              style={inputStyle}
              required
            />
          )}
        </div>

        <button
          type="submit"
          disabled={saving}
          style={{
            padding: '10px 16px',
            borderRadius: '10px',
            border: 'none',
            background: editingId ? '#0284C7' : '#059669',
            color: '#fff',
            fontWeight: 700,
            fontSize: '13px',
            cursor: 'pointer',
          }}
        >
          {saving ? 'Saving…' : editingId ? 'Update Command' : '+ Add Voice Command'}
        </button>
      </form>

      {/* Search & Filter Bar */}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: '8px',
          marginBottom: '12px',
          alignItems: 'center',
        }}
      >
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search triggers or reply..."
          style={{ ...inputStyle, flex: '1 1 200px' }}
        />
        <div style={{ display: 'flex', gap: '6px' }}>
          {['all', 'islamic', 'global'].map((sc) => (
            <button
              key={sc}
              type="button"
              onClick={() => setFilterScope(sc)}
              style={{
                padding: '7px 12px',
                borderRadius: '8px',
                border: '1px solid #CBD5E1',
                background: filterScope === sc ? '#0F172A' : '#fff',
                color: filterScope === sc ? '#fff' : '#334155',
                fontSize: '12px',
                fontWeight: 600,
                cursor: 'pointer',
                textTransform: 'capitalize',
              }}
            >
              {sc}
            </button>
          ))}
        </div>
      </div>

      {/* Command List */}
      <div style={{ display: 'grid', gap: '8px' }}>
        {filtered.length === 0 && (
          <div style={{ fontSize: '13px', color: '#64748B', textAlign: 'center', padding: '16px' }}>
            No matching commands found.
          </div>
        )}
        {filtered.map((cmd) => (
          <div
            key={cmd.id}
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: '10px',
              padding: '12px',
              borderRadius: '12px',
              background: '#F8FAFC',
              border: '1px solid #E2E8F0',
              fontSize: '13px',
            }}
          >
            <div style={{ flex: '1 1 240px', minWidth: 0 }}>
              <div style={{ fontWeight: 700, color: '#0F172A', wordBreak: 'break-word' }}>
                {(cmd.triggers || []).join(', ')}
              </div>
              <div style={{ color: '#475569', fontSize: '12px', marginTop: '2px' }}>
                “{cmd.responseText}”
              </div>
              <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginTop: '6px' }}>
                <span style={{ fontSize: '11px', padding: '2px 8px', borderRadius: '999px', background: '#E0F2FE', color: '#0369A1', fontWeight: 600 }}>
                  {cmd.actionType}{cmd.actionTarget ? `: ${cmd.actionTarget}` : ''}
                </span>
                <span style={{ fontSize: '11px', padding: '2px 8px', borderRadius: '999px', background: '#F1F5F9', color: '#475569', fontWeight: 600 }}>
                  {cmd.pageScope || 'islamic'}
                </span>
              </div>
            </div>
            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={() => startEdit(cmd)}
                style={{ padding: '6px 10px', borderRadius: '8px', border: '1px solid #CBD5E1', background: '#fff', color: '#0F172A', fontSize: '12px', cursor: 'pointer' }}
              >
                Edit
              </button>
              <button
                type="button"
                onClick={() => toggleActive(cmd)}
                style={{
                  padding: '6px 10px',
                  borderRadius: '8px',
                  border: 'none',
                  background: cmd.isActive ? '#DCFCE7' : '#E2E8F0',
                  color: cmd.isActive ? '#166534' : '#475569',
                  fontSize: '12px',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                {cmd.isActive ? 'Active' : 'Paused'}
              </button>
              <button
                type="button"
                onClick={() => removeCmd(cmd.id)}
                style={{ padding: '6px 10px', borderRadius: '8px', border: 'none', background: '#FEE2E2', color: '#DC2626', fontSize: '12px', fontWeight: 600, cursor: 'pointer' }}
              >
                Delete
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
