import { doc, getDoc } from 'firebase/firestore';
import { db } from '../firebase/firebase';

let cachedConfig = null;
let lastFetch = 0;

const DEFAULT_CONFIG = {
  apiKey: import.meta.env.VITE_OPENROUTER_KEY || '',
  model: 'deepseek/deepseek-chat',
  enabled: true
};

export async function getOpenRouterConfig() {
  const now = Date.now();
  if (cachedConfig && now - lastFetch < 60000) return cachedConfig;
  try {
    const snap = await getDoc(doc(db, 'appConfig', 'openrouter'));
    if (snap.exists()) {
      const d = snap.data();
      cachedConfig = {
        apiKey: d.apiKey || DEFAULT_CONFIG.apiKey,
        model: d.model || DEFAULT_CONFIG.model,
        enabled: typeof d.enabled === 'boolean' ? d.enabled : DEFAULT_CONFIG.enabled
      };
      lastFetch = now;
      return cachedConfig;
    }
  } catch {}
  return DEFAULT_CONFIG;
}

export async function askOpenRouter(prompt, systemPrompt = 'You are a helpful, concise Islamic assistant. Reply in natural Bengali unless asked in English.') {
  const cfg = await getOpenRouterConfig();
  if (!cfg?.enabled || !cfg?.apiKey) {
    throw new Error('AI disabled or API key missing');
  }
  const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${cfg.apiKey}`,
      'HTTP-Referer': window.location.origin,
      'X-Title': '24Hours Islamic Assistant'
    },
    body: JSON.stringify({
      model: cfg.model || 'deepseek/deepseek-chat',
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: prompt }
      ],
      max_tokens: 350
    })
  });
  if (!res.ok) throw new Error(`OpenRouter error: ${res.status}`);
  const data = await res.json();
  return data?.choices?.[0]?.message?.content?.trim() || '';
}

export async function askOpenRouterIntent(userText) {
  const systemPrompt = `You are a smart Islamic Voice Assistant that understands standard and regional/ancholik Bengali.
Return ONLY valid JSON (no markdown) with this exact shape:
{"reply":"concise Bengali reply (or Arabic+Bengali if asked for a dua)","action":"mark_salat|switch_tab|read_dua|none","waqt":"fajr|dhuhr|asr|maghrib|isha","status":"jamat|alone|miss","target":"daily|advisor|qaza|tasbih|dua|report"}
Rules:
- If user says they prayed or missed a waqt (e.g. ফজর পইড়া ফেলছি জামাতে / আসর মিস হইছে), use action="mark_salat" with waqt & status.
- If user asks to open a section (তাসবিহ, দোয়া, কাযা, রিপোর্ট, লাইভ আমল), use action="switch_tab" with target.
- If user asks to recite/hear a dua (একটা দোয়া পইড়া শুনাও), use action="read_dua", target="dua", and put the short Arabic + Bengali meaning in reply.
- Otherwise use action="none" and answer concisely in Bengali.`;

  const raw = await askOpenRouter(userText, systemPrompt);
  const cleaned = raw.replace(/```json|```/g, '').trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    return { reply: raw, action: 'none' };
  }
}
