import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { collection, query, where, onSnapshot } from 'firebase/firestore';
import { db } from '../firebase/firebase';
import { askOpenRouterIntent } from '../utils/openrouter';

const DEFAULT_ISLAMIC_COMMANDS = [
  {
    id: 'default-greeting',
    triggers: ['assalamu alaikum', 'salam', 'hello', 'hi', 'সালাম', 'আসসালামু আলাইকুম', 'কেমন আছো', 'kemon acho'],
    actionType: 'speak_only',
    responseText: 'ওয়ালাইকুমুস সালাম! কেমন আছেন? বলুন, ইসলামিক পেজে আজ কীভাবে সাহায্য করতে পারি?',
    isActive: true,
  },
  {
    id: 'default-prayer',
    triggers: ['prayer time', 'namaz', 'salah', 'waqt', 'নামাজ', 'নামাজের সময়', 'সালাত'],
    actionType: 'switch_tab',
    actionTarget: 'daily',
    responseText: 'জি অবশ্যই! আজকের নামাজের সময়সূচী ও ট্র্যাকার দেখাচ্ছি।',
    isActive: true,
  },
  {
    id: 'default-tasbih',
    triggers: ['tasbih', 'dhikr', 'zikir', 'subhanallah', 'তাসবিহ', 'জিকির'],
    actionType: 'switch_tab',
    actionTarget: 'tasbih',
    responseText: 'জি, ডিজিটাল তাসবিহ ট্যাব ওপেন করছি!',
    isActive: true,
  },
  {
    id: 'default-amol',
    triggers: ['amol', 'muhasaba', 'আমল', 'মুহাসাবা'],
    actionType: 'switch_tab',
    actionTarget: 'amol',
    responseText: 'জি, আমল ও মুহাসাবা ট্যাব দেখাচ্ছি!',
    isActive: true,
  },
  {
    id: 'default-qaza',
    triggers: ['qaza', 'kaza', 'কাযা', 'কাজা'],
    actionType: 'switch_tab',
    actionTarget: 'qaza',
    responseText: 'জি, কাযা ট্র্যাকার ওপেন করছি!',
    isActive: true,
  },
  {
    id: 'default-dua',
    triggers: ['dua', 'munajat', 'দোয়া', 'দোয়া', 'মুনাজাত'],
    actionType: 'switch_tab',
    actionTarget: 'dua',
    responseText: 'জি, দোয়া ও মুনাজাত ট্যাব দেখাচ্ছি!',
    isActive: true,
  },
  {
    id: 'default-neki',
    triggers: ['neki', 'score', 'streak', 'নেকি', 'স্কোর', 'স্ট্রিক'],
    actionType: 'read_neki',
    responseText: 'আপনার নেকি স্কোর দেখাচ্ছি।',
    isActive: true,
  },
  {
    id: 'default-fajr',
    triggers: ['fajr', 'ফজর'],
    actionType: 'mark_salat',
    actionTarget: 'fajr',
    responseText: 'মাশাআল্লাহ! ফজর নামাজ মার্ক করা হয়েছে।',
    isActive: true,
  },
  {
    id: 'default-dhuhr',
    triggers: ['dhuhr', 'zuhr', 'যোহর', 'জোহর'],
    actionType: 'mark_salat',
    actionTarget: 'dhuhr',
    responseText: 'মাশাআল্লাহ! যোহর নামাজ মার্ক করা হয়েছে।',
    isActive: true,
  },
  {
    id: 'default-asr',
    triggers: ['asr', 'আসর'],
    actionType: 'mark_salat',
    actionTarget: 'asr',
    responseText: 'মাশাআল্লাহ! আসর নামাজ মার্ক করা হয়েছে।',
    isActive: true,
  },
  {
    id: 'default-maghrib',
    triggers: ['maghrib', 'মাগরিব'],
    actionType: 'mark_salat',
    actionTarget: 'maghrib',
    responseText: 'মাশাআল্লাহ! মাগরিব নামাজ মার্ক করা হয়েছে।',
    isActive: true,
  },
  {
    id: 'default-isha',
    triggers: ['isha', 'এশা'],
    actionType: 'mark_salat',
    actionTarget: 'isha',
    responseText: 'মাশাআল্লাহ! এশা নামাজ মার্ক করা হয়েছে।',
    isActive: true,
  },
  {
    id: 'default-dashboard',
    triggers: ['dashboard', 'report', 'analytics', 'ড্যাশবোর্ড', 'রিপোর্ট'],
    actionType: 'switch_tab',
    actionTarget: 'report',
    responseText: 'জি, এখনই ড্যাশবোর্ড ও রিপোর্ট দেখাচ্ছি!',
    isActive: true,
  },
  {
    id: 'default-daily',
    triggers: ['daily', 'tracker', 'today', 'ডেইলি', 'ট্র্যাকার'],
    actionType: 'switch_tab',
    actionTarget: 'daily',
    responseText: 'আজকের নামাজ ট্র্যাকারে ফিরে যাচ্ছি।',
    isActive: true,
  },
  {
    id: 'default-home',
    triggers: ['go home', 'home page', 'back home', 'হোম', 'হোম পেজ'],
    actionType: 'navigate',
    actionTarget: '/',
    responseText: 'জি, আপনাকে ২৪আওয়ার্স হোম পেজে নিয়ে যাচ্ছি।',
    isActive: true,
  },
];

const DEFAULT_GLOBAL_COMMANDS = [
  {
    id: 'global-greeting',
    triggers: ['assalamu alaikum', 'hello', 'hi', 'hey', 'সালাম', 'আসসালামু আলাইকুম', 'কেমন আছো', 'kemon acho'],
    actionType: 'speak_only',
    responseText: 'আসসালামু আলাইকুম! কেমন আছেন? ২৪আওয়ার্স অ্যাপে আপনাকে স্বাগতম, কোথায় যেতে চান বলুন?',
    isActive: true,
  },
  {
    id: 'global-islamic',
    triggers: ['islamic', 'islamic page', 'namaz', 'prayer', 'ইসলামিক', 'নামাজ'],
    actionType: 'navigate',
    actionTarget: '/islamic',
    responseText: 'জি, এখনই ইসলামিক পেজে নিয়ে যাচ্ছি!',
    isActive: true,
  },
  {
    id: 'global-wallet',
    triggers: ['wallet', 'money', 'finance', 'ওয়ালেট', 'টাকা'],
    actionType: 'navigate',
    actionTarget: '/wallet',
    responseText: 'আপনার ওয়ালেট পেজ ওপেন করছি।',
    isActive: true,
  },
  {
    id: 'global-streaks',
    triggers: ['streak', 'streaks', 'habit', 'স্ট্রিক'],
    actionType: 'navigate',
    actionTarget: '/streaks',
    responseText: 'আপনার স্ট্রিকস পেজ দেখাচ্ছি!',
    isActive: true,
  },
];

export default function VoiceAssistant({ mode = 'islamic', onAction }) {
  const [isOpen, setIsOpen] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [speechLang, setSpeechLang] = useState('bn-BD');
  const [transcript, setTranscript] = useState('');
  const [reply, setReply] = useState('আসসালামু আলাইকুম! কেমন আছেন? মাইকে ট্যাপ করে বলুন কীভাবে সাহায্য করতে পারি।');
  const [micError, setMicError] = useState('');
  const [textInput, setTextInput] = useState('');
  const [commands, setCommands] = useState(
    mode === 'global' ? DEFAULT_GLOBAL_COMMANDS : DEFAULT_ISLAMIC_COMMANDS
  );

  const recognitionRef = useRef(null);
  const SpeechRecognition =
    typeof window !== 'undefined' &&
    (window.SpeechRecognition || window.webkitSpeechRecognition);

  useEffect(() => {
    if (mode === 'coming_soon') return;
    const defaults = mode === 'global' ? DEFAULT_GLOBAL_COMMANDS : DEFAULT_ISLAMIC_COMMANDS;
    const q = query(
      collection(db, 'voice_commands'),
      where('isActive', '==', true)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const remote = snap.docs
          .map((d) => ({ id: d.id, ...d.data() }))
          .filter((c) =>
            mode === 'global'
              ? !c.pageScope || c.pageScope === 'global' || c.pageScope === 'islamic'
              : !c.pageScope || c.pageScope === 'islamic'
          );
        setCommands([...remote, ...defaults]);
      },
      () => {
        setCommands(defaults);
      }
    );
    return () => unsub();
  }, [mode]);

  const speak = (text) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = 'bn-BD';
    utter.rate = 1;
    utter.pitch = 1.05;
    utter.onstart = () => setIsSpeaking(true);
    utter.onend = () => setIsSpeaking(false);
    utter.onerror = () => setIsSpeaking(false);
    window.speechSynthesis.speak(utter);
  };

  const handleCommand = (rawText) => {
    const clean = rawText.trim().toLowerCase();
    if (!clean) return;
    setTranscript(rawText);

    const matched = commands.find((cmd) =>
      Array.isArray(cmd.triggers) &&
      cmd.triggers.some((t) => clean.includes(String(t).toLowerCase()))
    );

    if (!matched) {
      setReply('🤖 চিন্তা করছি...');
      askOpenRouterIntent(rawText)
        .then((res) => {
          const finalReply = res?.reply || 'দুঃখিত, উত্তর পাওয়া যায়নি।';
          setReply(finalReply);
          speak(finalReply);
          if (onAction) {
            if (res?.action === 'switch_tab' && res?.target) {
              onAction('switch_tab', res.target, rawText);
              setTimeout(() => setIsOpen(false), 600);
            } else if (res?.action === 'read_dua') {
              onAction('switch_tab', 'dua', rawText);
            } else if (res?.action === 'mark_salat' && res?.waqt && res?.status) {
              onAction('mark_salat', `${res.waqt}:${res.status}`, rawText);
            }
          }
        })
        .catch(() => {
          const fallback = 'দুঃখিত, কথাটা ঠিক বুঝতে পারিনি। আবার একটু বলবেন? যেমন: নামাজের সময় বা তাসবিহ।';
          setReply(fallback);
          speak(fallback);
        });
      return;
    }

    let response = matched.responseText || 'Done!';
    if (onAction && (matched.actionType === 'mark_salat' || matched.actionType === 'read_neki' || matched.actionType === 'switch_tab')) {
      const dynamicReply = onAction(matched.actionType, matched.actionTarget, clean);
      if (typeof dynamicReply === 'string' && dynamicReply) {
        response = dynamicReply;
      }
    }
    setReply(response);
    speak(response);

    if (matched.actionType === 'switch_tab') {
      setTimeout(() => setIsOpen(false), 500);
    } else if (matched.actionType === 'navigate' && matched.actionTarget) {
      setTimeout(() => {
        setIsOpen(false);
        window.location.assign(matched.actionTarget);
      }, 900);
    } else if (matched.actionType === 'scroll_top') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else if (matched.actionType === 'scroll_section' && matched.actionTarget) {
      const el = document.getElementById(matched.actionTarget);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        setTimeout(() => setIsOpen(false), 700);
      }
    }
  };

  const startListening = async () => {
    setMicError('');
    if (!SpeechRecognition) {
      setMicError('Voice recognition is not supported in this browser. Use the text box below!');
      return;
    }

    try {
      if (navigator.mediaDevices?.getUserMedia) {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        stream.getTracks().forEach((t) => t.stop());
      }
    } catch {
      setMicError('Microphone access denied. Please allow mic permission or type below.');
      return;
    }

    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {}
    }

    const recognition = new SpeechRecognition();
    recognition.lang = speechLang;
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;

    recognition.onstart = () => setIsListening(true);
    recognition.onresult = (event) => {
      const current = Array.from(event.results)
        .map((r) => r[0].transcript)
        .join('');
      setTranscript(current);
      if (event.results[0].isFinal) {
        handleCommand(current);
      }
    };
    recognition.onerror = (e) => {
      setIsListening(false);
      if (e.error === 'not-allowed') {
        setMicError('Microphone permission blocked. You can still type your command below.');
      }
    };
    recognition.onend = () => setIsListening(false);

    recognitionRef.current = recognition;
    recognition.start();
  };

  const stopListening = () => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {}
    }
    setIsListening(false);
  };

  const handleTextSubmit = (e) => {
    e.preventDefault();
    if (!textInput.trim()) return;
    handleCommand(textInput);
    setTextInput('');
  };

  return (
    <>
      {/* Floating Action Button */}
      <motion.button
        type="button"
        onClick={() => setIsOpen((v) => !v)}
        whileHover={{ scale: 1.06 }}
        whileTap={{ scale: 0.94 }}
        aria-label="Open Voice Assistant"
        style={{
          position: 'fixed',
          bottom: 'calc(20px + env(safe-area-inset-bottom))',
          left: '20px',
          right: 'auto',
          zIndex: 1060,
          width: '56px',
          height: '56px',
          borderRadius: '50%',
          border: 'none',
          background: mode === 'coming_soon'
            ? 'linear-gradient(135deg, #475569, #334155)'
            : 'linear-gradient(135deg, #059669, #0D9488)',
          color: '#fff',
          boxShadow: '0 8px 24px rgba(5, 150, 105, 0.35)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          cursor: 'pointer',
          fontSize: '22px',
        }}
      >
        <span>{isOpen ? '✕' : '🎙️'}</span>
        {mode === 'coming_soon' && !isOpen && (
          <span
            style={{
              position: 'absolute',
              top: '-6px',
              right: '-6px',
              background: '#F59E0B',
              color: '#111827',
              fontSize: '9px',
              fontWeight: 700,
              padding: '2px 5px',
              borderRadius: '999px',
              whiteSpace: 'nowrap',
            }}
          >
            SOON
          </span>
        )}
      </motion.button>

      {/* Assistant Panel */}
      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0, y: 24, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 24, scale: 0.96 }}
            transition={{ duration: 0.2 }}
            style={{
              position: 'fixed',
              bottom: 'calc(86px + env(safe-area-inset-bottom))',
              left: '16px',
              right: 'auto',
              width: 'min(360px, calc(100vw - 32px))',
              zIndex: 1060,
              background: '#FFFFFF',
              borderRadius: '20px',
              boxShadow: '0 16px 40px rgba(15, 23, 42, 0.2)',
              border: '1px solid #E2E8F0',
              overflow: 'hidden',
              fontFamily: 'inherit',
            }}
          >
            {/* Header */}
            <div
              style={{
                background: 'linear-gradient(135deg, #059669, #0D9488)',
                color: '#fff',
                padding: '14px 16px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <span style={{ fontSize: '20px' }}>🕌</span>
                <div>
                  <div style={{ fontWeight: 700, fontSize: '15px' }}>
                    24hours Voice Assistant
                  </div>
                  <div style={{ fontSize: '11px', opacity: 0.9 }}>
                    {mode === 'coming_soon'
                      ? 'Home Preview • Coming Soon'
                      : mode === 'global'
                      ? '24hours • Ready'
                      : 'Islamic Page • Ready'}
                  </div>
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <button
                  type="button"
                  onClick={() => setSpeechLang((l) => (l === 'bn-BD' ? 'en-US' : 'bn-BD'))}
                  style={{
                    fontSize: '11px',
                    fontWeight: 700,
                    background: 'rgba(255,255,255,0.2)',
                    color: '#fff',
                    border: 'none',
                    padding: '3px 8px',
                    borderRadius: '999px',
                    cursor: 'pointer',
                  }}
                  title="Switch Voice Language"
                >
                  {speechLang === 'bn-BD' ? 'BN' : 'EN'}
                </button>
                {isSpeaking && (
                  <span style={{ fontSize: '11px', background: 'rgba(255,255,255,0.2)', padding: '3px 8px', borderRadius: '999px' }}>
                    Speaking…
                  </span>
                )}
              </div>
            </div>

            {mode === 'coming_soon' ? (
              <div style={{ padding: '18px', textAlign: 'center' }}>
                <div style={{ fontSize: '32px', marginBottom: '8px' }}>✨</div>
                <div style={{ fontWeight: 700, fontSize: '15px', color: '#0F172A', marginBottom: '6px' }}>
                  Full-App Voice Control Coming Soon!
                </div>
                <p style={{ fontSize: '13px', color: '#475569', marginBottom: '14px', lineHeight: 1.5 }}>
                  Our friendly voice assistant is currently live on the <strong>Islamic Page</strong>. Try it there now!
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setIsOpen(false);
                    window.location.assign('/islamic');
                  }}
                  style={{
                    width: '100%',
                    padding: '10px 14px',
                    borderRadius: '12px',
                    border: 'none',
                    background: '#059669',
                    color: '#fff',
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  Open Islamic Page 🎙️
                </button>
              </div>
            ) : (
              <div style={{ padding: '16px' }}>
                {/* Friendly Reply Bubble */}
                <div
                  style={{
                    background: '#F0FDF4',
                    border: '1px solid #BBF7D0',
                    borderRadius: '12px',
                    padding: '10px 12px',
                    fontSize: '13px',
                    color: '#14532D',
                    marginBottom: '10px',
                    lineHeight: 1.45,
                  }}
                >
                  {reply}
                </div>

                {transcript && (
                  <div style={{ fontSize: '12px', color: '#64748B', marginBottom: '10px' }}>
                    <strong>You:</strong> “{transcript}”
                  </div>
                )}

                {micError && (
                  <div style={{ fontSize: '12px', color: '#DC2626', background: '#FEF2F2', padding: '8px 10px', borderRadius: '8px', marginBottom: '10px' }}>
                    {micError}
                  </div>
                )}

                {/* Mic Button */}
                <div style={{ display: 'flex', justifyContent: 'center', margin: '10px 0' }}>
                  <motion.button
                    type="button"
                    onClick={isListening ? stopListening : startListening}
                    animate={isListening ? { scale: [1, 1.08, 1] } : { scale: 1 }}
                    transition={isListening ? { repeat: Infinity, duration: 1.2 } : {}}
                    style={{
                      width: '64px',
                      height: '64px',
                      borderRadius: '50%',
                      border: 'none',
                      background: isListening ? '#DC2626' : '#059669',
                      color: '#fff',
                      fontSize: '24px',
                      cursor: 'pointer',
                      boxShadow: isListening
                        ? '0 0 0 8px rgba(220, 38, 38, 0.2)'
                        : '0 6px 16px rgba(5, 150, 105, 0.25)',
                    }}
                  >
                    {isListening ? '⏹' : '🎙️'}
                  </motion.button>
                </div>
                <div style={{ textAlign: 'center', fontSize: '11px', color: '#64748B', marginBottom: '10px' }}>
                  {isListening ? 'Listening… Tap to stop' : 'Tap mic to speak'}
                </div>

                {/* Quick Suggestion Chips */}
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginBottom: '10px' }}>
                  {(mode === 'global'
                    ? ['Assalamu Alaikum', 'Islamic Page', 'Wallet', 'Streaks']
                    : ['Assalamu Alaikum', 'Prayer time', 'Tasbih']
                  ).map((chip) => (
                    <button
                      key={chip}
                      type="button"
                      onClick={() => handleCommand(chip)}
                      style={{
                        fontSize: '11px',
                        padding: '4px 9px',
                        borderRadius: '999px',
                        border: '1px solid #CBD5E1',
                        background: '#F8FAFC',
                        color: '#334155',
                        cursor: 'pointer',
                      }}
                    >
                      {chip}
                    </button>
                  ))}
                </div>

                {/* Text Fallback */}
                <form onSubmit={handleTextSubmit} style={{ display: 'flex', gap: '6px' }}>
                  <input
                    type="text"
                    value={textInput}
                    onChange={(e) => setTextInput(e.target.value)}
                    placeholder="Or type a command..."
                    style={{
                      flex: 1,
                      padding: '8px 10px',
                      borderRadius: '10px',
                      border: '1px solid #CBD5E1',
                      fontSize: '13px',
                      outline: 'none',
                    }}
                  />
                  <button
                    type="submit"
                    style={{
                      padding: '8px 12px',
                      borderRadius: '10px',
                      border: 'none',
                      background: '#0F172A',
                      color: '#fff',
                      fontSize: '12px',
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    Send
                  </button>
                </form>
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
