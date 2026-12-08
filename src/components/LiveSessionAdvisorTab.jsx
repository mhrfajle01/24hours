import React, { useState, useEffect, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';

const SESSIONS = [
  {
    id: 'tahajjud',
    name: 'তাহাজ্জুদ ও সেহরি',
    enName: 'Tahajjud & Last Third',
    startHour: 2,
    endHour: 5,
    icon: '🌙',
    gradient: 'linear-gradient(135deg, #0F172A 0%, #1E1B4B 55%, #312E81 100%)',
    accent: '#818CF8',
    nasiyah: 'রাতের শেষ তৃতীয়াংশে আল্লাহ দুনিয়ার আসমানে নেমে আসেন এবং বান্দার দোয়া কবুল করেন। অন্তত ২ রাকাত তাহাজ্জুদ ও ইস্তিগফার করুন।',
    tasks: [
      { id: 't1', type: 'নফল', title: 'তাহাজ্জুদ সালাত (২ থেকে ৮ রাকাত)', detail: 'দুই রাকাত করে ধীরে-সুস্থে পড়ুন, লম্বা সিজদায় দোয়া করুন।' },
      { id: 't2', type: 'যিকির', title: 'ইস্তিগফার (আস্তাগফিরুল্লাহ)', target: 100, detail: 'সেহরির সময় বা তাহাজ্জুদের পর ১০০ বার ইস্তিগফার পড়া অত্যন্ত ফজিলতপূর্ণ।' },
      { id: 't3', type: 'দোয়া', title: 'মনের একান্ত দোয়া ও মুনাজাত', detail: 'দুনিয়া ও আখিরাতের কল্যাণ চেয়ে আল্লাহর কাছে কান্নাকাটি করুন।' }
    ],
    helpers: [
      { q: 'সময় খুব কম (৫ মিনিট)?', a: 'তাড়াতাড়ি ওযু করে অন্তত ২ রাকাত তাহাজ্জুদ পড়ুন এবং সিজদায় ১০ বার "ইয়া হাইয়্যু ইয়া কাইয়্যুম" বলে দোয়া করুন।' },
      { q: 'ফজরের আগে ঘুম ভেঙেছে?', a: 'বিসমিল্লাহ বলে উঠে পড়ুন, মিসওয়াক করুন এবং ফজরের সুন্নতের প্রস্তুতি নিন।' }
    ]
  },
  {
    id: 'fajr',
    name: 'ফজর ওয়াক্ত',
    enName: 'Fajr Session',
    startHour: 5,
    endHour: 6.5,
    icon: '🌅',
    gradient: 'linear-gradient(135deg, #064E3B 0%, #047857 50%, #0EA5E9 100%)',
    accent: '#34D399',
    nasiyah: 'ফজরের ২ রাকাত সুন্নত দুনিয়া ও তার মাঝে যা কিছু আছে তার চেয়েও উত্তম। সালাতের পর সূর্যোদয় পর্যন্ত যিকিরে মশগুল থাকুন।',
    tasks: [
      { id: 'f1', type: 'সুন্নত', title: '২ রাকাত সুন্নত (মুয়াক্কাদা)', detail: 'প্রথম রাকাতে সূরা কাফিরুন ও দ্বিতীয় রাকাতে সূরা ইখলাস পড়া সুন্নত।' },
      { id: 'f2', type: 'ফরজ', title: '২ রাকাত ফরজ সালাত', detail: 'সম্ভব হলে জামাতের সাথে আদায় করুন।' },
      { id: 'f3', type: 'যিকির', title: 'সকালের মাসনুন যিকির ও আয়াতুল কুরসি', target: 33, detail: 'সালাতের পর আয়াতুল কুরসি, ৩ কুল ও তাসবিহ ফাতিমি পড়ুন।' },
      { id: 'f4', type: 'আমল', title: 'সূরা ইয়াসিন বা কুরআন তিলাওয়াত', detail: 'ফজরের পর কুরআন তিলাওয়াত সারাদিনে বরকত নিয়ে আসে।' }
    ],
    helpers: [
      { q: 'কাজা হয়ে গেলে কী করবো?', a: 'ঘুম থেকে ওঠার সাথে সাথেই ওযু করে আগে ২ রাকাত সুন্নত ও ২ রাকাত ফরজ আদায় করে নিন।' },
      { q: 'ঘুম তাড়াতে করণীয়?', a: 'মুখ ধুয়ে মিসওয়াক করুন, জায়নামাজে বসে কুরআন তিলাওয়াত করুন।' }
    ]
  },
  {
    id: 'ishraq',
    name: 'ইশরাক ও চাশত (দুহা)',
    enName: 'Ishraq & Duha',
    startHour: 6.5,
    endHour: 12,
    icon: '☀️',
    gradient: 'linear-gradient(135deg, #B45309 0%, #D97706 50%, #F59E0B 100%)',
    accent: '#FCD34D',
    nasiyah: 'সকালের সময়টা সবচেয়ে বরকতময়। সূর্য ওঠার ১৫-২০ মিনিট পর ইশরাক ও দুহা সালাত আদায় করলে ৩৬০টি জোড়ার সদকা আদায় হয়।',
    tasks: [
      { id: 'i1', type: 'নফল', title: '২/৪ রাকাত ইশরাক ও দুহা (চাশত)', detail: 'বেলা বাড়ার সাথে সাথে ২ বা ৪ রাকাত নফল সালাত আদায় করুন।' },
      { id: 'i2', type: 'যিকির', title: 'সুবহানাল্লাহি ওয়া বিহামদিহি', target: 100, detail: 'সকালে ১০০ বার পড়লে সমুদ্রের ফেনা সমান গুনাহও মাফ হয়ে যায়।' },
      { id: 'i3', type: 'আমল', title: 'হালাল রিযিক ও কাজের নিয়ত', detail: 'দৈনন্দিন কাজ বা পড়াশোনা আল্লাহর সন্তুষ্টির নিয়তে শুরু করুন।' }
    ],
    helpers: [
      { q: 'অফিস/ক্লাসের ব্যস্ততায়?', a: 'কাজের ফাঁকে মাত্র ৩-৪ মিনিট সময় নিয়ে ২ রাকাত দুহা পড়ে নিতে পারেন অথবা চলতে ফিরতে ইস্তিগফার করুন।' },
      { q: 'মনোযোগ কম লাগছে?', a: 'দুই মিনিট চোখ বন্ধ করে আল্লাহর নেয়ামতের শুকরিয়া (আলহামদুলিল্লাহ) আদায় করুন।' }
    ]
  },
  {
    id: 'dhuhr',
    name: 'যোহর ওয়াক্ত',
    enName: 'Dhuhr Session',
    startHour: 12,
    endHour: 15.5,
    icon: '🌤️',
    gradient: 'linear-gradient(135deg, #0369A1 0%, #0284C7 55%, #38BDF8 100%)',
    accent: '#7DD3FC',
    nasiyah: 'দুপুরের ব্যস্ততার মাঝে যোহর সালাত আত্মাকে প্রশান্তি দেয়। যোহরের আগে ৪ রাকাত ও পরে ২ রাকাত সুন্নত নিয়মিত আদায়ের চেষ্টা করুন।',
    tasks: [
      { id: 'd1', type: 'সুন্নত', title: '৪ রাকাত পূর্বের সুন্নত (মুয়াক্কাদা)', detail: 'ফরজের আগে ৪ রাকাত সুন্নত আদায় করলে জাহান্নামের আগুন হারাম হওয়ার সুসংবাদ রয়েছে।' },
      { id: 'd2', type: 'ফরজ', title: '৪ রাকাত ফরজ সালাত', detail: 'যথাসময়ে জামাতে বা একাকী আদায় করুন।' },
      { id: 'd3', type: 'সুন্নত', title: '২ রাকাত পরের সুন্নত + ২ রাকাত নফল', detail: 'যোহরের পর ২ রাকাত সুন্নত ও চাইলে ২ রাকাত নফল পড়ুন।' },
      { id: 'd4', type: 'যিকির', title: 'আয়াতুল কুরসি ও তাসবিহ', target: 33, detail: 'প্রতি ফরজ সালাতের পর আয়াতুল কুরসি পড়া জান্নাতের মাধ্যম।' }
    ],
    helpers: [
      { q: '৫ মিনিটে সংক্ষিপ্ত আমল?', a: 'সময় কম থাকলে ৪ রাকাত ফরজ ও পরের ২ রাকাত সুন্নত অবশ্যই আদায় করুন।' },
      { q: 'দুপুরে ঘুম/আলস্য লাগলে?', a: 'ঠান্ডা পানিতে ওযু করুন এবং সালাতের পর ১০-১৫ মিনিট কাইলুলা (দুপুরের হালকা বিশ্রাম) নিতে পারেন।' }
    ]
  },
  {
    id: 'asr',
    name: 'আসর ওয়াক্ত',
    enName: 'Asr Session',
    startHour: 15.5,
    endHour: 17.5,
    icon: '🌇',
    gradient: 'linear-gradient(135deg, #9A3412 0%, #EA580C 55%, #FB923C 100%)',
    accent: '#FDBA74',
    nasiyah: 'আসরের সালাত হলো "সালাতুল উস্তা" বা মধ্যবর্তী শ্রেষ্ঠ সালাত। আসরের পর সূর্যাস্তের আগে সন্ধ্যার মাসনুন যিকিরগুলো শুরু করে দিন।',
    tasks: [
      { id: 'a1', type: 'সুন্নত', title: '৪ রাকাত গাইরে মুয়াক্কাদা সুন্নত (ঐচ্ছিক)', detail: 'আসরের ফরজের আগে ৪ রাকাত পড়লে আল্লাহর রহমত নাজিল হয়।' },
      { id: 'a2', type: 'ফরজ', title: '৪ রাকাত ফরজ সালাত', detail: 'আসরের ওয়াক্ত শেষ হওয়ার আগেই দ্রুত আদায় করুন (সূর্য হলুদ হওয়ার আগে)।' },
      { id: 'a3', type: 'যিকির', title: 'সন্ধ্যার যিকির ও দরুদ শরিফ', target: 100, detail: 'আসরের পর বসে বসে দরুদ শরিফ ও ইস্তিগফার পড়ুন।' }
    ],
    helpers: [
      { q: 'আসর মিস হওয়ার উপক্রম?', a: 'যত দ্রুত সম্ভব অন্য কাজ রেখে আগে ৪ রাকাত ফরজ আদায় করে নিন।' },
      { q: 'মন অস্থির লাগছে?', a: '"লা ইলাহা ইল্লা আনতা সুবহানাকা ইন্নি কুনতু মিনাজ জ্বালিমিন" ১০ বার পড়ুন।' }
    ]
  },
  {
    id: 'maghrib',
    name: 'মাগরিব ও আওয়াবিন',
    enName: 'Maghrib & Awwabin',
    startHour: 17.5,
    endHour: 19,
    icon: '🌆',
    gradient: 'linear-gradient(135deg, #4C1D95 0%, #7C3AED 50%, #EC4899 100%)',
    accent: '#F472B6',
    nasiyah: 'মাগরিবের ওয়াক্ত খুব সংক্ষিপ্ত। আযানের সাথে সাথেই সালাত আদায় করুন এবং পরের ২ রাকাত সুন্নত ও ৬ রাকাত আওয়াবিন পড়ার চেষ্টা করুন।',
    tasks: [
      { id: 'm1', type: 'ফরজ', title: '৩ রাকাত ফরজ সালাত', detail: 'সূর্যাস্তের পরপরই দ্রুত আদায় করুন।' },
      { id: 'm2', type: 'সুন্নত', title: '২ রাকাত সুন্নত (মুয়াক্কাদা)', detail: 'প্রথম রাকাতে সূরা কাফিরুন ও দ্বিতীয় রাকাতে সূরা ইখলাস পড়ুন।' },
      { id: 'm3', type: 'নফল', title: '৬ রাকাত আওয়াবিন সালাত', detail: 'মাগরিব ও ইশার মধ্যবর্তী সময়ে ৬ রাকাত নফল সালাত আদায় করা অত্যন্ত ফজিলতপূর্ণ।' },
      { id: 'm4', type: 'যিকির', title: 'সন্ধ্যার মাসনুন দোয়া (৩ কুল ৩ বার)', target: 3, detail: 'শয়তান ও জাদু-টোনা থেকে বাঁচার জন্য ৩ কুল ৩ বার করে পড়ুন।' }
    ],
    helpers: [
      { q: 'আওয়াবিন কীভাবে পড়বো?', a: 'মাগরিবের ২ রাকাত সুন্নতের পর ২+২+২ রাকাত করে মোট ৬ রাকাত নফল নিয়তে পড়ে নিন।' },
      { q: 'বাইরে থাকলে কী করবো?', a: 'যাত্রাপথে বা বাইরে থাকলে অন্তত ৩ রাকাত ফরজ ও ২ রাকাত সুন্নত পড়ে নিন, হাঁটতে হাঁটতে ৩ কুল পড়ুন।' }
    ]
  },
  {
    id: 'isha',
    name: 'ইশা ও রাতের আমল',
    enName: 'Isha & Night Amol',
    startHour: 19,
    endHour: 26, // wraps past midnight up to 2 AM
    icon: '🌌',
    gradient: 'linear-gradient(135deg, #0F172A 0%, #1E293B 50%, #0F766E 100%)',
    accent: '#2DD4BF',
    nasiyah: 'ইশা ওয়াক্ত শুরুর পর থেকে ফরজ, সুন্নত, নফল ও বিতর আদায় করে নিন। রাতে অপ্রয়োজনীয় মোবাইল স্ক্রলিং কমিয়ে ওযু অবস্থায় ঘুমান এবং তাহাজ্জুদের নিয়ত করুন।',
    tasks: [
      { id: 'e1', type: 'ফরজ', title: '৪ রাকাত ফরজ সালাত', detail: 'ইশার মূল ফরজ জামাতে বা ওয়াক্তমতো আদায় করুন।' },
      { id: 'e2', type: 'সুন্নত', title: '২ রাকাত সুন্নত (মুয়াক্কাদা)', detail: 'ফরজের পর ২ রাকাত সুন্নত নিয়মিত আদায় করুন।' },
      { id: 'e3', type: 'নফল', title: '২ রাকাত নফল + ৩ রাকাত বিতর', detail: 'বিতর সালাত ওয়াজিব/গুরুত্বপূর্ণ সুন্নত; ঘুমানোর আগে অবশ্যই আদায় করুন।' },
      { id: 'e4', type: 'যিকির', title: 'তাসবিহ ফাতিমি (৩৩-৩৩-৩৪)', target: 33, detail: 'সুবহানাল্লাহ ৩৩, আলহামদুলিল্লাহ ৩৩, আল্লাহু আকবার ৩৪ বার।' },
      { id: 'e5', type: 'আমল', title: 'সূরা মুলক, আয়াতুল কুরসি ও ৩ কুল', detail: 'ঘুমানোর আগে সূরা মুলক কবরের আজাব থেকে রক্ষা করে।' }
    ],
    helpers: [
      { q: 'রাত বেশি হয়ে গেছে (৫ মিনিট)?', a: 'তাড়াতাড়ি ৪ রাকাত ফরজ, ২ রাকাত সুন্নত এবং ৩ রাকাত বিতর পড়ে ওযু অবস্থায় শুয়ে পড়ুন।' },
      { q: 'তাহাজ্জুদ পড়তে চাইলে?', a: 'বিতর এখন না পড়ে শেষ রাতে তাহাজ্জুদের পর পড়তে পারেন, তবে ঘুম ভাঙার নিশ্চয়তা না থাকলে এখনই বিতর পড়ে নিন।' }
    ]
  }
];

const getCurrentSessionIndex = (date) => {
  const h = date.getHours() + date.getMinutes() / 60;
  const adjustedH = h < 2 ? h + 24 : h;
  const idx = SESSIONS.findIndex(s => adjustedH >= s.startHour && adjustedH < s.endHour);
  return idx >= 0 ? idx : 6; // default Isha
};

const formatRemaining = (date, session) => {
  const h = date.getHours() + date.getMinutes() / 60 + date.getSeconds() / 3600;
  const adjustedH = h < 2 ? h + 24 : h;
  const diffHrs = Math.max(0, session.endHour - adjustedH);
  const hrs = Math.floor(diffHrs);
  const mins = Math.floor((diffHrs - hrs) * 60);
  const secs = Math.floor(((diffHrs - hrs) * 60 - mins) * 60);
  return `${hrs}ঘ ${mins}মি ${secs}সে`;
};

const getSessionProgress = (date, session) => {
  const h = date.getHours() + date.getMinutes() / 60;
  const adjustedH = h < 2 ? h + 24 : h;
  const total = session.endHour - session.startHour;
  const elapsed = Math.max(0, Math.min(total, adjustedH - session.startHour));
  return Math.round((elapsed / total) * 100);
};

export default function LiveSessionAdvisorTab() {
  const [now, setNow] = useState(() => new Date());
  const liveIndex = useMemo(() => getCurrentSessionIndex(now), [now]);
  const [selectedIndex, setSelectedIndex] = useState(null);
  const activeIndex = selectedIndex !== null ? selectedIndex : liveIndex;
  const session = SESSIONS[activeIndex];
  const isLive = activeIndex === liveIndex;

  const todayKey = now.toISOString().slice(0, 10);
  const storageKey = `islamic_live_advisor_${todayKey}`;

  const [completed, setCompleted] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(storageKey) || '{}');
    } catch {
      return {};
    }
  });
  const [tasbihCounts, setTasbihCounts] = useState({});
  const [expandedTask, setExpandedTask] = useState(null);
  const [activeHelper, setActiveHelper] = useState(null);

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(completed));
    } catch {}
  }, [completed, storageKey]);

  const toggleTask = (taskId) => {
    setCompleted(prev => ({ ...prev, [taskId]: !prev[taskId] }));
  };

  const handleTasbihTap = (e, task) => {
    e.stopPropagation();
    const current = tasbihCounts[task.id] || 0;
    const nextCount = current + 1;
    setTasbihCounts(prev => ({ ...prev, [task.id]: nextCount }));
    if (nextCount >= (task.target || 33) && !completed[task.id]) {
      toggleTask(task.id);
    }
  };

  const completedCount = session.tasks.filter(t => completed[t.id]).length;
  const taskProgress = Math.round((completedCount / session.tasks.length) * 100);
  const timeProgress = isLive ? getSessionProgress(now, session) : 0;

  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, ease: 'easeOut' }}
      style={{ display: 'flex', flexDirection: 'column', gap: 16, paddingBottom: 24 }}
    >
      {/* 1. Session Switcher Pills */}
      <div style={{ display: 'flex', gap: 8, overflowX: 'auto', paddingBottom: 4 }}>
        {SESSIONS.map((s, idx) => {
          const active = idx === activeIndex;
          const live = idx === liveIndex;
          return (
            <motion.button
              key={s.id}
              type="button"
              whileHover={{ scale: 1.04 }}
              whileTap={{ scale: 0.94 }}
              onClick={() => {
                setSelectedIndex(idx === liveIndex ? null : idx);
                setActiveHelper(null);
              }}
              style={{
                position: 'relative',
                flex: '0 0 auto',
                padding: '8px 14px',
                borderRadius: 999,
                border: active ? `1.5px solid ${s.accent}` : '1px solid #E2E8F0',
                background: active ? '#0F172A' : '#FFFFFF',
                color: active ? '#FFFFFF' : '#334155',
                fontSize: 12,
                fontWeight: 700,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: 6
              }}
            >
              <span>{s.icon}</span>
              <span>{s.name}</span>
              {live && (
                <motion.span
                  animate={{ scale: [1, 1.35, 1], opacity: [1, 0.5, 1] }}
                  transition={{ repeat: Infinity, duration: 1.6 }}
                  style={{
                    width: 7,
                    height: 7,
                    borderRadius: '50%',
                    background: '#10B981',
                    display: 'inline-block'
                  }}
                />
              )}
            </motion.button>
          );
        })}
      </div>

      {/* 2. Live Celestial Hero Card */}
      <AnimatePresence mode="wait">
        <motion.div
          key={session.id}
          initial={{ opacity: 0, scale: 0.96, y: 12 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.96, y: -12 }}
          transition={{ type: 'spring', stiffness: 260, damping: 24 }}
          style={{
            background: session.gradient,
            borderRadius: 22,
            padding: '20px',
            color: '#FFFFFF',
            position: 'relative',
            overflow: 'hidden',
            boxShadow: '0 14px 30px rgba(15, 23, 42, 0.18)'
          }}
        >
          {/* Floating Animated Celestial Icon */}
          <motion.div
            animate={{ y: [0, -8, 0], rotate: [0, 4, -4, 0] }}
            transition={{ repeat: Infinity, duration: 5, ease: 'easeInOut' }}
            style={{
              position: 'absolute',
              right: 18,
              top: 14,
              fontSize: 52,
              opacity: 0.9,
              filter: 'drop-shadow(0 6px 14px rgba(0,0,0,0.3))'
            }}
          >
            {session.icon}
          </motion.div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
            <span
              style={{
                background: isLive ? 'rgba(16, 185, 129, 0.25)' : 'rgba(255,255,255,0.16)',
                border: `1px solid ${isLive ? '#34D399' : 'rgba(255,255,255,0.3)'}`,
                padding: '3px 10px',
                borderRadius: 999,
                fontSize: 11,
                fontWeight: 700
              }}
            >
              {isLive ? '● লাইভ সেশন চলছে' : 'প্রিভিউ মোড'}
            </span>
          </div>

          <h3 style={{ margin: '4px 0', fontSize: 22, fontWeight: 800 }}>{session.name}</h3>
          <p style={{ margin: 0, fontSize: 12, opacity: 0.85 }}>
            {isLive ? `পরবর্তী ওয়াক্ত বাকি: ${formatRemaining(now, session)}` : `${session.enName} — প্রস্তুতি ও আমল`}
          </p>

          {/* Animated Progress Bars */}
          <div style={{ marginTop: 16, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, marginBottom: 4 }}>
                <span>আমল সম্পন্ন</span>
                <span style={{ fontWeight: 700 }}>{completedCount}/{session.tasks.length} ({taskProgress}%)</span>
              </div>
              <div style={{ height: 7, borderRadius: 99, background: 'rgba(255,255,255,0.2)', overflow: 'hidden' }}>
                <motion.div
                  animate={{ width: `${taskProgress}%` }}
                  transition={{ type: 'spring', stiffness: 180, damping: 20 }}
                  style={{ height: '100%', background: session.accent, borderRadius: 99 }}
                />
              </div>
            </div>

            {isLive && (
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, marginBottom: 4 }}>
                  <span>ওয়াক্তের সময়</span>
                  <span style={{ fontWeight: 700 }}>{timeProgress}%</span>
                </div>
                <div style={{ height: 7, borderRadius: 99, background: 'rgba(255,255,255,0.2)', overflow: 'hidden' }}>
                  <motion.div
                    animate={{ width: `${timeProgress}%` }}
                    transition={{ duration: 0.6 }}
                    style={{ height: '100%', background: '#FFFFFF', borderRadius: 99 }}
                  />
                </div>
              </div>
            )}
          </div>
        </motion.div>
      </AnimatePresence>

      {/* 3. Smart Nasiyah & Real Helper Advisor */}
      <motion.div
        layout
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        style={{
          background: '#FFFBEB',
          border: '1px solid #FDE68A',
          borderRadius: 18,
          padding: 16
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
          <span style={{ fontSize: 18 }}>💡</span>
          <span style={{ fontWeight: 800, fontSize: 14, color: '#92400E' }}>এই মুহূর্তের নসিহত ও হেল্পার</span>
        </div>
        <p style={{ margin: '0 0 12px 0', fontSize: 13, lineHeight: 1.55, color: '#78350F' }}>
          {session.nasiyah}
        </p>

        {/* Quick Helper Chips */}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          {session.helpers.map((h, i) => {
            const open = activeHelper === i;
            return (
              <motion.button
                key={i}
                type="button"
                whileHover={{ scale: 1.03 }}
                whileTap={{ scale: 0.95 }}
                onClick={() => setActiveHelper(open ? null : i)}
                style={{
                  padding: '6px 12px',
                  borderRadius: 999,
                  border: open ? '1px solid #D97706' : '1px solid #FCD34D',
                  background: open ? '#D97706' : '#FFFFFF',
                  color: open ? '#FFFFFF' : '#92400E',
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: 'pointer'
                }}
              >
                {h.q}
              </motion.button>
            );
          })}
        </div>

        <AnimatePresence>
          {activeHelper !== null && session.helpers[activeHelper] && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              style={{ overflow: 'hidden' }}
            >
              <div
                style={{
                  marginTop: 10,
                  padding: '10px 12px',
                  borderRadius: 12,
                  background: '#FFFFFF',
                  border: '1px solid #FDE68A',
                  fontSize: 12.5,
                  color: '#451A03',
                  lineHeight: 1.5
                }}
              >
                <strong>পরামর্শ:</strong> {session.helpers[activeHelper].a}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>

      {/* 4. Interactive Amol & Ibadah Checklist */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ fontWeight: 800, fontSize: 15, color: '#0F172A', paddingLeft: 4 }}>
          📋 এখনকার করণীয় ও আমল ({session.name})
        </div>

        {session.tasks.map((task, idx) => {
          const isDone = !!completed[task.id];
          const isExpanded = expandedTask === task.id;
          const count = tasbihCounts[task.id] || 0;

          return (
            <motion.div
              key={task.id}
              layout
              initial={{ opacity: 0, x: -12 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: idx * 0.05, type: 'spring', stiffness: 260, damping: 22 }}
              whileHover={{ scale: 1.01 }}
              onClick={() => toggleTask(task.id)}
              style={{
                background: isDone ? '#ECFDF5' : '#FFFFFF',
                border: isDone ? '1.5px solid #10B981' : '1px solid #E2E8F0',
                borderRadius: 16,
                padding: '14px 16px',
                cursor: 'pointer',
                boxShadow: '0 4px 12px rgba(15, 23, 42, 0.04)'
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <motion.div
                  animate={{ scale: isDone ? [1, 1.25, 1] : 1 }}
                  style={{
                    width: 26,
                    height: 26,
                    borderRadius: 8,
                    border: isDone ? 'none' : '2px solid #CBD5E1',
                    background: isDone ? '#10B981' : '#F8FAFC',
                    color: '#FFFFFF',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontWeight: 800,
                    fontSize: 14,
                    flexShrink: 0
                  }}
                >
                  {isDone ? '✓' : ''}
                </motion.div>

                <div style={{ flex: 1 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 2 }}>
                    <span
                      style={{
                        fontSize: 10,
                        fontWeight: 700,
                        padding: '2px 7px',
                        borderRadius: 6,
                        background: '#F1F5F9',
                        color: '#475569'
                      }}
                    >
                      {task.type}
                    </span>
                  </div>
                  <div
                    style={{
                      fontWeight: 700,
                      fontSize: 14,
                      color: isDone ? '#065F46' : '#0F172A',
                      textDecoration: isDone ? 'line-through' : 'none'
                    }}
                  >
                    {task.title}
                  </div>
                </div>

                {/* Inline Interactive Tasbih Counter if task has target */}
                {task.target && (
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.85 }}
                    onClick={(e) => handleTasbihTap(e, task)}
                    style={{
                      padding: '6px 12px',
                      borderRadius: 12,
                      border: '1px solid #10B981',
                      background: isDone ? '#10B981' : '#ECFDF5',
                      color: isDone ? '#FFFFFF' : '#047857',
                      fontWeight: 800,
                      fontSize: 12,
                      cursor: 'pointer'
                    }}
                  >
                    {count}/{task.target} 👆
                  </motion.button>
                )}

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setExpandedTask(isExpanded ? null : task.id);
                  }}
                  style={{
                    background: 'transparent',
                    border: 'none',
                    color: '#64748B',
                    fontSize: 12,
                    fontWeight: 700,
                    cursor: 'pointer',
                    padding: '4px 6px'
                  }}
                >
                  {isExpanded ? '▲' : '▼'}
                </button>
              </div>

              <AnimatePresence>
                {isExpanded && (
                  <motion.div
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: 'auto' }}
                    exit={{ opacity: 0, height: 0 }}
                    style={{ overflow: 'hidden' }}
                  >
                    <div style={{ marginTop: 10, paddingTop: 10, borderTop: '1px dashed #CBD5E1', fontSize: 12.5, color: '#475569' }}>
                      {task.detail}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </motion.div>
          );
        })}
      </div>
    </motion.div>
  );
}
