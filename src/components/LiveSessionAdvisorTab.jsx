import React, { useState, useEffect, useMemo, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { db } from '../firebase/firebase';
import { doc, onSnapshot, setDoc } from 'firebase/firestore';

const TYPE_NEKI = {
  'ফরজ': 0, // Counted once via salatHistory to prevent double counting
  'সুন্নত': 8,
  'নফল': 6,
  'যিকির': 5,
  'আমল': 5,
  'দোয়া': 5
};

const GUNAH_ITEMS = [
  { id: 'g1', label: 'অহেতুক সময় নষ্ট / স্ক্রলিং', weight: 5 },
  { id: 'g2', label: 'রাগ, গীবত বা মিথ্যা', weight: 10 },
  { id: 'g3', label: 'ওয়াক্ত মিস / কাজা', weight: 27 }
];

const DAILY_AMOL_ITEMS = [
  { id: 'da1', label: 'কুরআন তিলাওয়াত (অন্তত ১ পৃষ্ঠা)', neko: 5, icon: '📖' },
  { id: 'da2', label: 'সাদাকা বা দান (অল্প হলেও)', neko: 5, icon: '🤲' },
  { id: 'da3', label: 'পিতা-মাতা / পরিবারের খেদমত ও সালাম', neko: 5, icon: '❤️' },
  { id: 'da4', label: 'সকাল-সন্ধ্যার মাসনুন যিকির', neko: 5, icon: '📿' },
  { id: 'da5', label: 'মিসওয়াক ও ওযু অবস্থায় থাকা', neko: 5, icon: '💧' }
];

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

export default function LiveSessionAdvisorTab({ uid, todayKey: propTodayKey, mainTodayNeki = 0, mainTodayGunah = 0, salatHistory = {}, onMizanChange }) {
  const [now, setNow] = useState(() => new Date());
  const liveIndex = useMemo(() => getCurrentSessionIndex(now), [now]);
  const [selectedIndex, setSelectedIndex] = useState(null);
  const activeIndex = selectedIndex !== null ? selectedIndex : liveIndex;
  const session = SESSIONS[activeIndex];
  const isLive = activeIndex === liveIndex;

  const todayKey = propTodayKey || now.toISOString().slice(0, 10);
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
  const [viewMode, setViewMode] = useState('live'); // 'live' | 'mizan'
  const [mizanHistory, setMizanHistory] = useState({});
  const [expandedHistoryDay, setExpandedHistoryDay] = useState(todayKey);
  const activityKey = `islamic_activity_log_${todayKey}`;
  const [activityLog, setActivityLog] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(activityKey) || '[]');
    } catch {
      return [];
    }
  });
  const gunahKey = `islamic_gunah_log_${todayKey}`;
  const [gunahLog, setGunahLog] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(gunahKey) || '[]');
    } catch {
      return [];
    }
  });

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(completed));
    } catch {}
  }, [completed, storageKey]);

  useEffect(() => {
    try {
      localStorage.setItem(gunahKey, JSON.stringify(gunahLog));
    } catch {}
  }, [gunahLog, gunahKey]);

  useEffect(() => {
    try {
      localStorage.setItem(activityKey, JSON.stringify(activityLog));
    } catch {}
  }, [activityLog, activityKey]);

  const logActivity = (title, type, points, note) => {
    const time = new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
    setActivityLog(prev => [{ uid: Date.now() + Math.random(), time, date: todayKey, title, type, points, note }, ...prev].slice(0, 50));
  };

  const hydratedRef = useRef(false);

  // Hydrate & live-sync from Firestore on mount / uid change
  useEffect(() => {
    if (!uid) {
      hydratedRef.current = true;
      return;
    }
    const mergeByUid = (localArr, cloudArr, isGunah = false) => {
      const map = new Map();
      [...cloudArr, ...localArr].forEach((item) => {
        if (!item || !item.uid) return;
        const existing = map.get(item.uid);
        if (!existing) map.set(item.uid, item);
        else if (isGunah) map.set(item.uid, { ...existing, ...item, recovered: Boolean(existing.recovered || item.recovered) });
      });
      return Array.from(map.values()).sort((a, b) => (b.uid || 0) - (a.uid || 0));
    };
    const unsub = onSnapshot(doc(db, 'islamicHub', uid), (snap) => {
      if (snap.exists()) {
        const allMizan = snap.data()?.liveMizan || {};
        setMizanHistory(allMizan);
        const data = allMizan[todayKey];
        if (data) {
          if (data.completed) setCompleted(prev => ({ ...data.completed, ...prev }));
          if (data.tasbihCounts) setTasbihCounts(prev => ({ ...data.tasbihCounts, ...prev }));
          if (Array.isArray(data.gunahLog)) {
            setGunahLog(prev => mergeByUid(prev, data.gunahLog, true));
          }
          if (Array.isArray(data.activityLog)) {
            setActivityLog(prev => mergeByUid(prev, data.activityLog, false));
          }
        }
      }
      hydratedRef.current = true;
    }, () => {
      hydratedRef.current = true;
    });
    return () => unsub();
  }, [uid, todayKey]);

  const { liveBonus, liveGunah, nekiScore, gunahScore, netBalance } = useMemo(() => {
    let bonus = 0;
    SESSIONS.forEach(s => {
      s.tasks.forEach(t => {
        if (completed[t.id]) bonus += TYPE_NEKI[t.type] || 15;
      });
    });
    DAILY_AMOL_ITEMS.forEach(d => {
      if (completed[d.id]) bonus += d.neko;
    });
    const gBonus = gunahLog.reduce((sum, g) => sum + (g.recovered ? 0 : g.weight), 0);
    const neki = mainTodayNeki;
    const gunah = mainTodayGunah;
    return { liveBonus: bonus, liveGunah: gBonus, nekiScore: neki, gunahScore: gunah, netBalance: neki - gunah };
  }, [completed, gunahLog, mainTodayNeki, mainTodayGunah]);

  useEffect(() => {
    onMizanChange?.({ liveNeki: liveBonus, liveGunah });
  }, [liveBonus, liveGunah, onMizanChange]);

  // Debounced sync to Firestore
  useEffect(() => {
    if (!uid || !hydratedRef.current) return;
    const t = setTimeout(() => {
      setDoc(
        doc(db, 'islamicHub', uid),
        {
          liveMizan: {
            [todayKey]: {
              completed,
              tasbihCounts,
              gunahLog,
              activityLog,
              nekiScore,
              gunahScore,
              netBalance,
              updatedAt: Date.now()
            }
          }
        },
        { merge: true }
      ).catch(() => {});
    }, 300);
    return () => clearTimeout(t);
  }, [uid, todayKey, completed, tasbihCounts, gunahLog, activityLog, nekiScore, gunahScore, netBalance]);

  const addGunah = (item) => {
    setGunahLog(prev => [{ uid: Date.now(), ...item, recovered: false }, ...prev]);
    logActivity(item.label, 'gunah', -item.weight, 'গুনাহ মুহাসাবা লগ');
  };

  const recoverGunah = (uid) => {
    const target = gunahLog.find(g => g.uid === uid);
    setGunahLog(prev => prev.map(g => (g.uid === uid ? { ...g, recovered: true } : g)));
    if (target) {
      logActivity(`তাওবাহ: ${target.label}`, 'tawbah', target.weight, 'ইস্তিগফার ও তাওবাহ রিকভারি');
    }
  };

  const toggleTask = (taskId, meta) => {
    setCompleted(prev => {
      const nextVal = !prev[taskId];
      if (nextVal && meta) {
        logActivity(meta.title, 'neki', meta.points, meta.note);
      }
      return { ...prev, [taskId]: nextVal };
    });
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

  const todaySalat = salatHistory?.[todayKey] || {};
  const currentSalatVal = todaySalat[session.id];
  const currentSalatStatus = currentSalatVal
    ? (typeof currentSalatVal === 'object' ? currentSalatVal.status : currentSalatVal)
    : null;

  const completedCount = session.tasks.filter(t => {
    if (t.type === 'ফরজ' && (currentSalatStatus === 'jamat' || currentSalatStatus === 'alone')) return true;
    return completed[t.id];
  }).length;
  const taskProgress = Math.round((completedCount / session.tasks.length) * 100);
  const timeProgress = isLive ? getSessionProgress(now, session) : 0;

  const noorPercent = Math.max(0, Math.min(100, Math.round(((netBalance + 50) / 250) * 100)));

  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, ease: 'easeOut' }}
      style={{ display: 'flex', flexDirection: 'column', gap: 16, paddingBottom: 24 }}
    >
      {/* 0. 2-Mode Dynamic Switch */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: '1fr 1fr',
          gap: 6,
          padding: 4,
          background: '#F1F5F9',
          borderRadius: 14
        }}
      >
        {[
          { id: 'live', label: '🕒 এখনকার ওয়াক্ত' },
          { id: 'mizan', label: `📊 সারাদিনের মিজান (${noorPercent}%)` }
        ].map(m => {
          const active = viewMode === m.id;
          return (
            <button
              key={m.id}
              type="button"
              onClick={() => setViewMode(m.id)}
              style={{
                padding: '9px 10px',
                borderRadius: 10,
                border: 'none',
                background: active ? '#0F172A' : 'transparent',
                color: active ? '#FFFFFF' : '#475569',
                fontSize: 12.5,
                fontWeight: 800,
                cursor: 'pointer',
                transition: 'all 0.2s'
              }}
            >
              {m.label}
            </button>
          );
        })}
      </div>

      {viewMode === 'live' && (
        <>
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
        </>
      )}

      {viewMode === 'mizan' && (
        <>
          {/* Noor Meter + Mizan (Neki vs Gunah) Balance Bar */}
      <motion.div
        layout
        style={{
          background: '#FFFFFF',
          border: '1px solid #E2E8F0',
          borderRadius: 18,
          padding: '14px 16px',
          boxShadow: '0 4px 12px rgba(15, 23, 42, 0.04)'
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
          <span style={{ fontWeight: 800, fontSize: 13.5, color: '#0F172A' }}>⚖️ আজকের মিজান (নেকী বনাম গুনাহ)</span>
          <span
            style={{
              fontWeight: 800,
              fontSize: 12,
              padding: '3px 10px',
              borderRadius: 999,
              background: netBalance >= 0 ? '#ECFDF5' : '#FEF2F2',
              color: netBalance >= 0 ? '#059669' : '#DC2626'
            }}
          >
            {netBalance >= 0 ? `+${netBalance} নেকী এগিয়ে` : `${netBalance} সতর্কতা`}
          </span>
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 6, fontWeight: 700 }}>
          <span style={{ color: '#059669' }}>✨ নেকী: +{nekiScore}</span>
          <span style={{ color: '#DC2626' }}>⚠️ গুনাহ: -{gunahScore}</span>
        </div>
        <div style={{ height: 8, borderRadius: 99, background: '#FEE2E2', overflow: 'hidden' }}>
          <motion.div
            animate={{
              width: `${nekiScore + gunahScore === 0 ? 50 : Math.round((nekiScore / (nekiScore + gunahScore)) * 100)}%`
            }}
            transition={{ type: 'spring', stiffness: 180, damping: 20 }}
            style={{ height: '100%', background: '#10B981', borderRadius: 99 }}
          />
        </div>
      </motion.div>

      {/* 3. Smart Nasiyah & Real Helper Advisor */}
      <motion.div
        layout
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        style={{
          background: gunahScore > nekiScore ? '#FEF2F2' : '#FFFBEB',
          border: gunahScore > nekiScore ? '1px solid #FECACA' : '1px solid #FDE68A',
          borderRadius: 18,
          padding: 16
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
          <span style={{ fontSize: 18 }}>{currentSalatStatus === 'miss' || gunahScore > nekiScore ? '🤲' : '💡'}</span>
          <span style={{ fontWeight: 800, fontSize: 14, color: currentSalatStatus === 'miss' || gunahScore > nekiScore ? '#991B1B' : '#92400E' }}>
            {currentSalatStatus === 'miss'
              ? 'কাজা রিকভারি মোড'
              : gunahScore > nekiScore
                ? 'তাওবাহ ও রিকভারি মোড'
                : 'এই মুহূর্তের নসিহত ও হেল্পার'}
          </span>
        </div>
        <p style={{ margin: '0 0 12px 0', fontSize: 13, lineHeight: 1.55, color: currentSalatStatus === 'miss' || gunahScore > nekiScore ? '#7F1D1D' : '#78350F' }}>
          {currentSalatStatus === 'miss'
            ? `${session.name}-এর ফরজ মিস হয়েছে—হতাশ না হয়ে এখনই ওযু করে কাজা আদায় করুন এবং ১০০ বার আস্তাগফিরুল্লাহ পড়ুন।`
            : currentSalatStatus === 'jamat' || currentSalatStatus === 'alone'
              ? `মাশাআল্লাহ! ${session.name}-এর ফরজ আদায় হয়েছে। এখন সুন্নত, নফল ও সালাত-পরবর্তী যিকিরগুলো সম্পন্ন করুন।`
              : gunahScore > nekiScore
                ? 'আজ গুনাহের পাল্লা ভারী হয়েছে। হতাশ হবেন না—এখনই ওযু করে ২ রাকাত তাওবার নামাজ ও ১০০ বার আস্তাগফিরুল্লাহ পড়ে নিচের বাটনে রিকভার করুন।'
                : session.nasiyah}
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
          const isFarzSynced = task.type === 'ফরজ' && (currentSalatStatus === 'jamat' || currentSalatStatus === 'alone');
          const isFarzMissed = task.type === 'ফরজ' && currentSalatStatus === 'miss';
          const isDone = isFarzSynced || !!completed[task.id];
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
              onClick={() => !isFarzSynced && toggleTask(task.id, { title: task.title, points: TYPE_NEKI[task.type] || 5, note: `${session.name} (${task.type})` })}
              style={{
                background: isFarzMissed ? '#FEF2F2' : isDone ? '#ECFDF5' : '#FFFFFF',
                border: isFarzMissed ? '1.5px solid #EF4444' : isDone ? '1.5px solid #10B981' : '1px solid #E2E8F0',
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
                    {isFarzSynced && (
                      <span style={{ fontSize: 10, fontWeight: 700, padding: '2px 7px', borderRadius: 6, background: '#D1FAE5', color: '#065F46' }}>
                        {currentSalatStatus === 'jamat' ? '🕌 জামাতে আদায়কৃত' : '👤 একাকী আদায়কৃত'}
                      </span>
                    )}
                    {isFarzMissed && (
                      <span style={{ fontSize: 10, fontWeight: 700, padding: '2px 7px', borderRadius: 6, background: '#FEE2E2', color: '#B91C1C' }}>
                        ⚠️ কাজা বাকি
                      </span>
                    )}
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

      {/* 4.5 Daily General Amol (Combined from Amol Tracker) */}
      <div
        style={{
          background: '#FFFFFF',
          border: '1px solid #E2E8F0',
          borderRadius: 18,
          padding: 16
        }}
      >
        <div style={{ fontWeight: 800, fontSize: 14, color: '#0F172A', marginBottom: 10 }}>
          📿 দৈনিক সাধারণ আমল (+২০ নেকী)
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {DAILY_AMOL_ITEMS.map(item => {
            const done = !!completed[item.id];
            return (
              <motion.div
                key={item.id}
                whileTap={{ scale: 0.98 }}
                onClick={() => toggleTask(item.id, { title: item.label, points: item.neko, note: 'দৈনিক সাধারণ আমল' })}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '10px 12px',
                  borderRadius: 12,
                  border: done ? '1.5px solid #10B981' : '1px solid #E2E8F0',
                  background: done ? '#ECFDF5' : '#F8FAFC',
                  cursor: 'pointer'
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <span>{item.icon}</span>
                  <span style={{ fontSize: 13, fontWeight: 700, color: done ? '#065F46' : '#1E293B', textDecoration: done ? 'line-through' : 'none' }}>
                    {item.label}
                  </span>
                </div>
                <span style={{ fontSize: 11, fontWeight: 800, color: done ? '#059669' : '#64748B' }}>
                  {done ? '✓ সম্পন্ন' : `+${item.neko}`}
                </span>
              </motion.div>
            );
          })}
        </div>
      </div>

      {/* 5. Gunah Muhasabah & Tawbah Recovery */}
      <div
        style={{
          background: '#FFFFFF',
          border: '1px solid #E2E8F0',
          borderRadius: 18,
          padding: 16
        }}
      >
        <div style={{ fontWeight: 800, fontSize: 14, color: '#0F172A', marginBottom: 10 }}>
          🛡️ গুনাহ মুহাসাবা ও তাওবাহ রিকভারি
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: gunahLog.length ? 12 : 0 }}>
          {GUNAH_ITEMS.map(item => (
            <motion.button
              key={item.id}
              type="button"
              whileTap={{ scale: 0.94 }}
              onClick={() => addGunah(item)}
              style={{
                padding: '6px 12px',
                borderRadius: 999,
                border: '1px solid #FCA5A5',
                background: '#FEF2F2',
                color: '#B91C1C',
                fontSize: 12,
                fontWeight: 700,
                cursor: 'pointer'
              }}
            >
              + {item.label} (-{item.weight})
            </motion.button>
          ))}
        </div>

        {gunahLog.map(g => (
          <div
            key={g.uid}
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              padding: '8px 10px',
              marginTop: 6,
              borderRadius: 10,
              background: g.recovered ? '#ECFDF5' : '#FFF1F2',
              fontSize: 12
            }}
          >
            <span style={{ color: g.recovered ? '#065F46' : '#991B1B', fontWeight: 600, textDecoration: g.recovered ? 'line-through' : 'none' }}>
              {g.label} (-{g.weight})
            </span>
            {!g.recovered ? (
              <button
                type="button"
                onClick={() => recoverGunah(g.uid)}
                style={{
                  padding: '4px 10px',
                  borderRadius: 8,
                  border: 'none',
                  background: '#059669',
                  color: '#FFFFFF',
                  fontSize: 11,
                  fontWeight: 700,
                  cursor: 'pointer'
                }}
              >
                তাওবাহ করেছি ✓
              </button>
            ) : (
              <span style={{ color: '#059669', fontWeight: 700, fontSize: 11 }}>মাফ/রিকভার্ড ✓</span>
            )}
          </div>
        ))}
      </div>

      {/* 6. Past Days Neki & Gunah History */}
      {Object.keys(mizanHistory).length > 0 && (
        <div
          style={{
            background: '#FFFFFF',
            border: '1px solid #E2E8F0',
            borderRadius: 18,
            padding: 16
          }}
        >
          <div style={{ fontWeight: 800, fontSize: 14, color: '#0F172A', marginBottom: 10 }}>
            📅 বিগত দিনের মিজান হিস্ট্রি
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {Object.keys(mizanHistory)
              .sort((a, b) => b.localeCompare(a))
              .slice(0, 14)
              .map(dKey => {
                const item = mizanHistory[dKey] || {};
                const isToday = dKey === todayKey;
                const n = isToday ? nekiScore : (item.nekiScore || 0);
                const g = isToday ? gunahScore : (item.gunahScore || 0);
                const net = n - g;
                const logs = isToday ? activityLog : (item.activityLog || []);
                const isOpen = expandedHistoryDay === dKey;
                return (
                  <div
                    key={dKey}
                    style={{
                      borderRadius: 12,
                      background: '#F8FAFC',
                      border: '1px solid #E2E8F0',
                      overflow: 'hidden'
                    }}
                  >
                    <div
                      onClick={() => setExpandedHistoryDay(isOpen ? null : dKey)}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        padding: '8px 12px',
                        fontSize: 12,
                        cursor: 'pointer'
                      }}
                    >
                      <span style={{ fontWeight: 700, color: '#334155' }}>
                        {isOpen ? '▼' : '▶'} {isToday ? `${dKey} (আজ)` : dKey}
                      </span>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10, fontWeight: 700 }}>
                        <span style={{ color: '#059669' }}>+{n}</span>
                        <span style={{ color: '#DC2626' }}>-{g}</span>
                        <span
                          style={{
                            padding: '2px 8px',
                            borderRadius: 999,
                            background: net >= 0 ? '#ECFDF5' : '#FEF2F2',
                            color: net >= 0 ? '#059669' : '#DC2626'
                          }}
                        >
                          {net >= 0 ? `+${net}` : net}
                        </span>
                      </div>
                    </div>
                    {isOpen && (
                      <div style={{ borderTop: '1px dashed #CBD5E1', padding: '8px 12px', background: '#FFFFFF', display: 'flex', flexDirection: 'column', gap: 6 }}>
                        {logs.length === 0 ? (
                          <div style={{ fontSize: 11.5, color: '#94A3B8' }}>কোনো বিস্তারিত লগ নেই</div>
                        ) : (
                          logs.map(l => (
                            <div key={l.uid} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 11.5 }}>
                              <div>
                                <span style={{ color: '#64748B', marginRight: 6 }}>{l.time}</span>
                                <span style={{ fontWeight: 700, color: '#1E293B' }}>{l.title}</span>
                                <span style={{ color: '#64748B', marginLeft: 6 }}>({l.note})</span>
                              </div>
                              <span style={{ fontWeight: 800, color: l.type === 'gunah' ? '#DC2626' : '#059669' }}>
                                {l.points > 0 ? `+${l.points}` : l.points}
                              </span>
                            </div>
                          ))
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
          </div>
        </div>
      )}
        </>
      )}
    </motion.div>
  );
}
