import React, { useState, useEffect } from 'react';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { db } from '../firebase/firebase';

export default function AdminOpenRouterCard() {
  const [apiKey, setApiKey] = useState(import.meta.env.VITE_OPENROUTER_KEY || '');
  const [model, setModel] = useState('deepseek/deepseek-chat');
  const [enabled, setEnabled] = useState(true);
  const [status, setStatus] = useState('');

  useEffect(() => {
    getDoc(doc(db, 'appConfig', 'openrouter')).then(snap => {
      if (snap.exists()) {
        const d = snap.data();
        if (d.apiKey) setApiKey(d.apiKey);
        if (d.model) setModel(d.model);
        if (typeof d.enabled === 'boolean') setEnabled(d.enabled);
      }
    }).catch(() => {});
  }, []);

  const saveConfig = async (e) => {
    e.preventDefault();
    setStatus('Saving...');
    try {
      await setDoc(doc(db, 'appConfig', 'openrouter'), {
        apiKey: apiKey.trim(),
        model: model.trim() || 'deepseek/deepseek-chat',
        enabled,
        updatedAt: Date.now()
      }, { merge: true });
      setStatus('Saved ✓');
      setTimeout(() => setStatus(''), 2500);
    } catch (err) {
      setStatus('Error: ' + err.message);
    }
  };

  return (
    <div style={{ background: '#fff', color: '#0f172a', border: '1px solid #e2e8f0', borderRadius: 16, padding: 16, marginBottom: 16 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10, flexWrap: 'wrap', gap: 8 }}>
        <h5 style={{ margin: 0, fontWeight: 800, color: '#0f172a' }}>🤖 OpenRouter AI & Voice Settings</h5>
        <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, fontWeight: 700, cursor: 'pointer', color: '#0f172a' }}>
          <input type="checkbox" checked={enabled} onChange={e => setEnabled(e.target.checked)} />
          Enable AI
        </label>
      </div>
      <form onSubmit={saveConfig} style={{ display: 'grid', gap: 10 }}>
        <input
          type="password"
          placeholder="OpenRouter API Key (sk-or-v1-...)"
          value={apiKey}
          onChange={e => setApiKey(e.target.value)}
          style={{ padding: '8px 12px', borderRadius: 10, border: '1px solid #cbd5e1', fontSize: 13, color: '#0f172a', background: '#f8fafc' }}
        />
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <input
            type="text"
            placeholder="Model (e.g. google/gemini-2.0-flash-001)"
            value={model}
            onChange={e => setModel(e.target.value)}
            style={{ flex: 1, minWidth: '180px', padding: '8px 12px', borderRadius: 10, border: '1px solid #cbd5e1', fontSize: 13, color: '#0f172a', background: '#f8fafc' }}
          />
          <button
            type="submit"
            style={{ padding: '8px 16px', borderRadius: 10, border: 'none', background: '#059669', color: '#fff', fontWeight: 700, fontSize: 13, cursor: 'pointer' }}
          >
            Save
          </button>
        </div>
        {status && <div style={{ fontSize: 12, fontWeight: 700, color: status.startsWith('Error') ? '#dc2626' : '#059669' }}>{status}</div>}
      </form>
    </div>
  );
}
