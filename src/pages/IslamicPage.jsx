import React, { useState, useEffect } from 'react';
import { db } from '../firebase/firebase';
import { doc, getDoc, onSnapshot, setDoc } from 'firebase/firestore';
import SalatPendingReviewModal from '../components/SalatPendingReviewModal';
import IslamicReportCharts from '../components/IslamicReportCharts';
import { sendLocalNotification, requestNotificationPermission } from '../utils/notifications';
import VoiceAssistant from '../components/VoiceAssistant';
import LiveSessionAdvisorTab from '../components/LiveSessionAdvisorTab';

// Smart Streak Calculator (Grand 5/5 Streak + Individual 5 Waqt Streaks)
const calculateSalatStreaks = (history, todayKey) => {
  const isPrayed = (val) => {
    if (!val) return false;
    const st = typeof val === 'object' ? val.status : val;
    // Jamat, Alone or Qaza Recovered counts as fulfilled prayer!
    return st === 'jamat' || st === 'alone' || val.isQazaRecovered === true;
  };

  const isDayFull = (dayLog) => {
    if (!dayLog) return false;
    return ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'].every(w => isPrayed(dayLog[w]));
  };

  const hasUnrecoveredMiss = (dayLog) => {
    if (!dayLog) return false;
    return ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'].some(w => {
      const st = typeof dayLog[w] === 'object' ? dayLog[w]?.status : dayLog[w];
      return st === 'missed' && !dayLog[w]?.isQazaRecovered;
    });
  };

  // Grand Streak Calculation (Consecutive days 5/5)
  let grandStreak = 0;
  const todayLog = history[todayKey];
  const todayDone = isDayFull(todayLog);
  const todayHasMiss = hasUnrecoveredMiss(todayLog);

  let cur = new Date(todayKey + 'T00:00:00');
  if (todayDone) {
    grandStreak++;
    cur.setDate(cur.getDate() - 1);
  } else {
    cur.setDate(cur.getDate() - 1);
  }

  while (true) {
    const y = cur.getFullYear();
    const m = String(cur.getMonth() + 1).padStart(2, '0');
    const d = String(cur.getDate()).padStart(2, '0');
    const dKey = `${y}-${m}-${d}`;
    if (isDayFull(history[dKey])) {
      grandStreak++;
      cur.setDate(cur.getDate() - 1);
    } else {
      break;
    }
  }

  // Individual Waqt Streaks (Continuous chain of that specific waqt)
  const waqtStreaks = {};
  const jamatStreaks = {};
  const isJamat = (val) => {
    if (!val) return false;
    const st = typeof val === 'object' ? val.status : val;
    return st === 'jamat';
  };

  ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'].forEach(w => {
    let count = 0;
    let d = new Date(todayKey + 'T00:00:00');
    if (isPrayed(todayLog?.[w])) {
      count++;
      d.setDate(d.getDate() - 1);
    } else {
      // If today's waqt is missed (explicitly marked), reset streak to 0
      const todayWaqtStatus = todayLog?.[w];
      const st = todayWaqtStatus && typeof todayWaqtStatus === 'object' ? todayWaqtStatus.status : todayWaqtStatus;
      if (st === 'missed' && !todayWaqtStatus?.isQazaRecovered) {
        waqtStreaks[w] = 0;
        jamatStreaks[w] = 0;
        return; // Skip counting — streak broken
      }
      // Not yet marked today: count from yesterday backwards
      d.setDate(d.getDate() - 1);
    }

    while (true) {
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      const dKey = `${y}-${m}-${day}`;
      if (isPrayed(history[dKey]?.[w])) {
        count++;
        d.setDate(d.getDate() - 1);
      } else {
        break;
      }
    }
    waqtStreaks[w] = count;

    // Jamat-only consecutive streak for this waqt
    let jCount = 0;
    let jd = new Date(todayKey + 'T00:00:00');
    if (isJamat(todayLog?.[w])) {
      jCount++;
      jd.setDate(jd.getDate() - 1);
    } else if (todayLog?.[w]) {
      // Marked today as alone/missed — Jamat streak is 0
      jamatStreaks[w] = 0;
      return;
    } else {
      jd.setDate(jd.getDate() - 1);
    }
    while (true) {
      const y = jd.getFullYear();
      const m = String(jd.getMonth() + 1).padStart(2, '0');
      const day = String(jd.getDate()).padStart(2, '0');
      const dKey = `${y}-${m}-${day}`;
      if (isJamat(history[dKey]?.[w])) {
        jCount++;
        jd.setDate(jd.getDate() - 1);
      } else {
        break;
      }
    }
    jamatStreaks[w] = jCount;
  });

  return { grandStreak, waqtStreaks, jamatStreaks, todayDone, todayHasMiss };
};

const PRAYERS_META = [
  { id: 'fajr', key: 'Fajr', name: 'Fajr', bn: 'ফজর', defaultTime: '05:05', icon: 'bi-sunrise' },
  { id: 'dhuhr', key: 'Dhuhr', name: 'Dhuhr', bn: 'যোহর', defaultTime: '11:55', icon: 'bi-sun' },
  { id: 'asr', key: 'Asr', name: 'Asr', bn: 'আসর', defaultTime: '15:35', icon: 'bi-cloud-sun' },
  { id: 'maghrib', key: 'Maghrib', name: 'Maghrib', bn: 'মাগরিব', defaultTime: '17:15', icon: 'bi-sunset' },
  { id: 'isha', key: 'Isha', name: 'Isha', bn: 'এশা', defaultTime: '18:35', icon: 'bi-moon-stars' }
];

const BD_CITIES = [
  { name: 'Dhaka', lat: 23.8103, lon: 90.4125 },
  { name: 'Chattogram', lat: 22.3569, lon: 91.7832 },
  { name: 'Sylhet', lat: 24.8949, lon: 91.8687 },
  { name: 'Rajshahi', lat: 24.3745, lon: 88.6042 },
  { name: 'Khulna', lat: 22.8456, lon: 89.5403 },
  { name: 'Barishal', lat: 22.7010, lon: 90.3535 },
  { name: 'Rangpur', lat: 25.7439, lon: 89.2752 },
  { name: 'Mymensingh', lat: 24.7471, lon: 90.4203 }
];

const DUAS = [
  { cat: 'hidayat', title: 'হিদায়াতের দোয়া', ar: 'رَبَّنَا لَا تُزِغْ قُلُوبَنَا بَعْدَ إِذْ هَدَيْتَنَا وَهَبْ لَنَا مِن لَّدُنكَ رَحْمَةً', bn: 'হে আমাদের রব! সরল পথ দেখানোর পর আমাদের অন্তরকে বক্র করবেন না এবং আপনার নিকট থেকে আমাদের অনুগ্রহ দান করুন।', ref: 'সূরা আলে ইমরান: ৮' },
  { cat: 'knowledge', title: 'জ্ঞান বৃদ্ধির দোয়া', ar: 'رَبِّ زِدْنِي عِلْمًا', bn: 'হে আমার রব! আমার জ্ঞান বৃদ্ধি করে দিন।', ref: 'সূরা ত্বহা: ১১৪' },
  { cat: 'relief', title: 'পেরেশানি ও ঋণ থেকে মুক্তি', ar: 'حَسْبُنَا اللَّهُ وَنِعْمَ الْوَكِيلُ', bn: 'আল্লাহই আমাদের জন্য যথেষ্ট এবং তিনি কতই না উত্তম কর্মবিধায়ক।', ref: 'সূরা আলে ইমরান: ১৭৩' },
  { cat: 'kalyan', title: 'দুনিয়া ও আখিরাতের কল্যাণ', ar: 'رَبَّنَا آتِنَا فِي الدُّنْيَا حَسَنَةً وَفِي الْآخِرَةِ حَسَنَةً وَقِنَا عَذَابَ النَّارِ', bn: 'হে আমাদের রব! আমাদেরকে দুনিয়া ও আখিরাতে কল্যাণ দান করুন এবং জাহান্নামের শাস্তি থেকে বাঁচান।', ref: 'সূরা বাকারা: ২০১' },
  { cat: 'forgive', title: 'ক্ষমা ও মাগফিরাত', ar: 'رَبِّ إِنِّي ظَلَمْتُ نَفْسِي فَاغْفِرْ لِي', bn: 'হে আমার রব! নিশ্চয় আমি আমার নিজের ওপর অবিচার করেছি, সুতরাং আমাকে ক্ষমা করে দিন।', ref: 'সূরা কাসাস: ১৬' },
  { cat: 'parents', title: 'বাবা-মায়ের জন্য দোয়া', ar: 'رَّبِّ ارْحَمْهُمَا كَمَا رَبَّيَانِي صَغِيرًا', bn: 'হে আমার রব! তাঁদের উভয়ের প্রতি দয়া করুন, যেমন তাঁরা শৈশবে আমাকে লালন-পালন করেছেন।', ref: 'সূরা বনি ইসরাইল: ২৪' },
  { cat: 'relief', title: 'বিপদ মুক্তির দোয়া (ইউনুস আ.)', ar: 'لَّا إِلَٰهَ إِلَّا أَنتَ سُبْحَانَكَ إِنِّي كُنتُ مِنَ الظَّالِمِينَ', bn: 'আপনি ছাড়া কোনো সত্য ইলাহ নেই, আপনি পবিত্র মহান! নিশ্চয় আমি জালিমদের অন্তর্ভুক্ত ছিলাম।', ref: 'সূরা আম্বিয়া: ৮৭' }
];

// Sound Generator using Web Audio API
const playTone = (type = 'click') => {
  try {
    const isMuted = localStorage.getItem('islamic_sound_muted') === 'true';
    if (isMuted) return;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);

    if (type === 'click') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(440, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(180, ctx.currentTime + 0.05);
      gain.gain.setValueAtTime(0.15, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.05);
      osc.start();
      osc.stop(ctx.currentTime + 0.05);
    } else if (type === 'success') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(523.25, ctx.currentTime); // C5
      osc.frequency.setValueAtTime(659.25, ctx.currentTime + 0.08); // E5
      gain.gain.setValueAtTime(0.2, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.25);
      osc.start();
      osc.stop(ctx.currentTime + 0.25);
    } else if (type === 'complete') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(523.25, ctx.currentTime);
      osc.frequency.setValueAtTime(659.25, ctx.currentTime + 0.1);
      osc.frequency.setValueAtTime(783.99, ctx.currentTime + 0.2); // G5
      gain.gain.setValueAtTime(0.25, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.45);
      osc.start();
      osc.stop(ctx.currentTime + 0.45);
    }
  } catch {}
};

// Accurate Bangla Academy Revised Bangabda Date
const getBanglaDate = (d) => {
  const bdParts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dhaka' }).format(d).split('-');
  const gy = parseInt(bdParts[0], 10);
  const gm = parseInt(bdParts[1], 10);
  const gd = parseInt(bdParts[2], 10);

  const isLeap = (gy % 4 === 0 && gy % 100 !== 0) || gy % 400 === 0;
  const bnMonths = ['বৈশাখ', 'জ্যৈষ্ঠ', 'আষাঢ়', 'শ্রাবণ', 'ভাদ্র', 'আশ্বিন', 'কার্তিক', 'অগ্রহায়ণ', 'পৌষ', 'মাঘ', 'ফাল্গুন', 'চৈত্র'];
  const bnDigits = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];
  const toBn = (n) => String(n).split('').map(c => bnDigits[c] || c).join('');

  // Month start dates in Gregorian calendar (Revised Bangla Academy)
  const starts = [
    [4, 14], [5, 15], [6, 15], [7, 16], [8, 16], [9, 16],
    [10, 17], [11, 16], [12, 16], [1, 15], [2, 14], [3, 15]
  ];
  const gDaysInMonth = [31, isLeap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

  let bnYear = gm > 4 || (gm === 4 && gd >= 14) ? gy - 593 : gy - 594;
  let mIdx = 0;
  for (let i = 0; i < 12; i++) {
    const [sm, sd] = starts[i];
    const [nm, nd] = starts[(i + 1) % 12];
    if ((gm === sm && gd >= sd) || (gm === nm && gd < nd) || (sm > nm && (gm > sm || gm < nm))) {
      mIdx = i;
      break;
    }
  }
  const [sm, sd] = starts[mIdx];
  let bnDay = gm === sm ? gd - sd + 1 : (gDaysInMonth[sm - 1] - sd + 1) + gd;
  return `${toBn(bnDay)} ${bnMonths[mIdx]} ${toBn(bnYear)} বঙ্গাব্দ`;
};

const fmt12h = (t24) => {
  if (!t24) return '';
  const [h, m] = t24.split(':');
  let hh = parseInt(h, 10);
  const ampm = hh >= 12 ? 'PM' : 'AM';
  hh = hh % 12 || 12;
  return `${String(hh).padStart(2, '0')}:${m} ${ampm}`;
};

const getBDNow = (hijriOffset = 0) => {
  const now = new Date();
  const timeStr = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Dhaka', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true }).format(now);
  const engDate = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Dhaka', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(now);

  let hijriDate = '';
  try {
    const hijriTarget = new Date(now.getTime() + hijriOffset * 86400000);
    const parts = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura', {
      timeZone: 'Asia/Dhaka',
      day: 'numeric',
      month: 'numeric',
      year: 'numeric'
    }).formatToParts(hijriTarget);
    const day = parts.find(p => p.type === 'day')?.value;
    const monthNum = parseInt(parts.find(p => p.type === 'month')?.value || '1', 10);
    const year = parts.find(p => p.type === 'year')?.value;
    const HIJRI_MONTHS_BN = [
      'মুহররম', 'সফর', 'রবিউল আউয়াল', 'রবিউস সানি',
      'জুমাদাল উলা', 'জুমাদাল আখিরাহ', 'রজব', 'শাবান',
      'রমজান', 'শাওয়াল', 'জিলকদ', 'জিলহজ'
    ];
    const bnDigits = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];
    const toBn = (s) => String(s).split('').map(c => bnDigits[c] || c).join('');
    const mName = HIJRI_MONTHS_BN[(monthNum - 1 + 12) % 12] || 'মুহররম';
    hijriDate = `${toBn(day)} ${mName} ${toBn(year)} হিজরি`;
  } catch {
    hijriDate = new Intl.DateTimeFormat('en-u-ca-islamic', { timeZone: 'Asia/Dhaka', day: 'numeric', month: 'long', year: 'numeric' }).format(now);
  }

  const banglaDate = getBanglaDate(now);
  const todayKey = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dhaka' }).format(now);
  return { timeStr, engDate, hijriDate, banglaDate, todayKey };
};

export default function IslamicPage({ currentUser, onBack }) {
  const lsKey = (k, uid = currentUser?.uid) => (uid ? `${k}_${uid}` : `${k}_guest`);
  const [hijriOffset, setHijriOffset] = useState(() => Number(localStorage.getItem(lsKey('islamic_hijri_offset'))) || 0);
  const [forbiddenConfig, setForbiddenConfig] = useState(() => {
    try { return { sunriseMins: 15, zawalMins: 10, sunsetMins: 15, ...(JSON.parse(localStorage.getItem(lsKey('islamic_forbidden_config')) || 'null') || {}) }; }
    catch { return { sunriseMins: 15, zawalMins: 10, sunsetMins: 15 }; }
  });
  const [bd, setBd] = useState(() => getBDNow(Number(localStorage.getItem(lsKey('islamic_hijri_offset'))) || 0));
  const [city, setCity] = useState(() => localStorage.getItem(lsKey('islamic_city')) || 'Dhaka');
  const [timings, setTimings] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(`islamic_timings_${getBDNow().todayKey}_${localStorage.getItem(lsKey('islamic_city')) || 'Dhaka'}`)) || null;
    } catch { return null; }
  });
  const [jamatTimes, setJamatTimes] = useState(() => {
    try { return JSON.parse(localStorage.getItem(lsKey('islamic_jamat_times'))) || {}; } catch { return {}; }
  });
  const [customWaqtTimes, setCustomWaqtTimes] = useState(() => {
    try { return JSON.parse(localStorage.getItem(lsKey('islamic_custom_waqt_times'))) || {}; } catch { return {}; }
  });
  const [editingJamat, setEditingJamat] = useState(null);
  const [jamatInput, setJamatInput] = useState('');

  // Salat Log: { [todayKey]: { fajr: 'jamat' | 'alone' | null, ... } }
  const [salatHistory, setSalatHistory] = useState(() => {
    try { return JSON.parse(localStorage.getItem(lsKey('islamic_salat_history'))) || {}; } catch { return {}; }
  });
  const [hpCoins, setHpCoins] = useState(() => {
    try { return Math.max(0, parseInt(localStorage.getItem(lsKey('islamic_hp_coins')) || '0', 10) || 0); } catch { return 0; }
  });
  const [hpTickerStatus, setHpTickerStatus] = useState('idle'); // 'bonus' | 'penalty' | 'idle'
  const [hpDeltaBadge, setHpDeltaBadge] = useState(null);
  const [hpModalOpen, setHpModalOpen] = useState(false);
  const [ranksGuideOpen, setRanksGuideOpen] = useState(false);
  const [celebration, setCelebration] = useState(null);
  const [lockedAchInfo, setLockedAchInfo] = useState(null);
  const curMonthKey = bd.todayKey.slice(0, 7);
  const [claimedAchs, setClaimedAchs] = useState(() => {
    try { return JSON.parse(localStorage.getItem(lsKey(`islamic_claimed_achs_${curMonthKey}`)) || '[]'); } catch { return []; }
  });
  useEffect(() => {
    try {
      const lastM = localStorage.getItem(lsKey('islamic_last_checked_month'));
      if (!lastM) {
        localStorage.setItem(lsKey('islamic_last_checked_month'), curMonthKey);
        syncToCloud({ lastCheckedMonth: curMonthKey });
        return;
      }
      if (lastM < curMonthKey) {
        const prevClaimed = JSON.parse(localStorage.getItem(lsKey(`islamic_claimed_achs_${lastM}`)) || '[]');
        localStorage.setItem(lsKey('islamic_last_checked_month'), curMonthKey);
        syncToCloud({ lastCheckedMonth: curMonthKey });
        if (prevClaimed.length < 26) {
          const ts = Date.now();
          hpUpdatedAtRef.current = ts;
          setHpCoins((prev) => {
            if (prev <= 0) return prev;
            const nextHp = Math.floor(prev * 0.5);
            try {
              localStorage.setItem(lsKey('islamic_hp_coins'), String(nextHp));
              localStorage.setItem(lsKey('islamic_hp_updated_at'), String(ts));
            } catch {}
            syncToCloud({ hpCoins: nextHp, hpUpdatedAt: ts });
            return nextHp;
          });
          setCelebration({
            icon: '⚠️',
            title: 'Monthly Penalty (-50% HP)',
            subtitle: `গত মাসে (${lastM}) ২৬টি Achievement পূর্ণ না হওয়ায় (${prevClaimed.length}/২৬) আপনার ৫০% HP পয়েন্ট কাটা হয়েছে!`,
          });
        } else {
          const ts = Date.now();
          hpUpdatedAtRef.current = ts;
          setHpCoins((prev) => {
            if (prev <= 0) return prev;
            const nextHp = Math.floor(prev * 1.5);
            try {
              localStorage.setItem(lsKey('islamic_hp_coins'), String(nextHp));
              localStorage.setItem(lsKey('islamic_hp_updated_at'), String(ts));
            } catch {}
            syncToCloud({ hpCoins: nextHp, hpUpdatedAt: ts });
            return nextHp;
          });
          try { playTone('success'); } catch {}
          setCelebration({
            icon: '🎉',
            title: 'Monthly Bonus (+50% HP!)',
            subtitle: `মাশাআল্লাহ! গত মাসে (${lastM}) ${prevClaimed.length}টি Achievement পূর্ণ করায় ৫০% বোনাস HP পেয়েছেন!`,
          });
        }
      }
    } catch {}
  }, [curMonthKey]);
  const HP_RANKS = [
    { lv: 1, min: 0, icon: '🌱', name: 'Seeker', bn: 'পথযাত্রী' },
    { lv: 2, min: 5000, icon: '🕊️', name: 'Awakened', bn: 'জাগ্রত' },
    { lv: 3, min: 15000, icon: '🌿', name: 'Steadfast', bn: 'দৃঢ়প্রতিজ্ঞ' },
    { lv: 4, min: 35000, icon: '🕌', name: 'Musalli', bn: 'মুসল্লি' },
    { lv: 5, min: 75000, icon: '📢', name: 'Muazzin', bn: 'মুয়াজ্জিন' },
    { lv: 6, min: 150000, icon: '⭐', name: 'Jamat Guardian', bn: 'জামাত প্রহরী' },
    { lv: 7, min: 300000, icon: '🌙', name: 'Hafiz-ul-Waqt', bn: 'সময়ের রক্ষক' },
    { lv: 8, min: 600000, icon: '🛡️', name: 'Salat Knight', bn: 'সালাত বীর' },
    { lv: 9, min: 1200000, icon: '👑', name: 'Imam-ul-Jamat', bn: 'জামাতের ইমাম' },
    { lv: 10, min: 2500000, icon: '✨', name: 'Qutb-ul-Waqt', bn: 'সময়ের ধ্রুবতারা' },
  ];
  const getRankInfo = (hp) => {
    let idx = 0;
    for (let i = 0; i < HP_RANKS.length; i++) {
      if (hp >= HP_RANKS[i].min) idx = i;
    }
    const cur = HP_RANKS[idx];
    const next = HP_RANKS[idx + 1] || null;
    const pct = next ? Math.min(100, Math.max(0, ((hp - cur.min) / (next.min - cur.min)) * 100)) : 100;
    return { cur, next, pct };
  };
  const rankInfo = getRankInfo(hpCoins);
  const prevRankLvRef = React.useRef(rankInfo.cur.lv);
  useEffect(() => {
    if (rankInfo.cur.lv > prevRankLvRef.current) {
      setCelebration({
        icon: rankInfo.cur.icon,
        title: `🎉 RANK UP! Lv.${rankInfo.cur.lv}`,
        subtitle: `${rankInfo.cur.name} (${rankInfo.cur.bn})`,
      });
      syncToCloud({ hpRank: rankInfo.cur.lv });
      try { playTone('success'); } catch {}
    }
    prevRankLvRef.current = rankInfo.cur.lv;
  }, [rankInfo.cur.lv]);
  const DEFAULT_HP_CONFIG = {
    enabled: true,
    jamatPoints: 1000,
    ekakiPoints: 500,
    onTimeBonus: 500,
    kazaPoints: 200,
    missedPenalty: -2000,
    liveBonusPer5s: 10,
    livePenaltyPer5s: 5,
  };
  const [hpConfig, setHpConfig] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('islamic_hp_config') || 'null');
      return saved ? { ...DEFAULT_HP_CONFIG, ...saved } : DEFAULT_HP_CONFIG;
    } catch { return DEFAULT_HP_CONFIG; }
  });
  useEffect(() => {
    const unsub = onSnapshot(doc(db, 'appConfig', 'hpCoins'), (snap) => {
      if (snap.exists()) {
        const nextCfg = { ...DEFAULT_HP_CONFIG, ...snap.data() };
        setHpConfig(nextCfg);
        try { localStorage.setItem('islamic_hp_config', JSON.stringify(nextCfg)); } catch {}
      }
      islamicHydratedRef.current = true;
    }, () => {
      islamicHydratedRef.current = true;
    });
    return () => unsub();
  }, []);

  const hpTickRef = React.useRef(0);
  const hpLastTickRef = React.useRef(
    (() => {
      try {
        const v = parseInt(localStorage.getItem(lsKey('islamic_hp_last_tick')) || '0', 10);
        return v > 0 ? v : Date.now();
      } catch { return Date.now(); }
    })()
  );
  const hpUpdatedAtRef = React.useRef(
    (() => { try { return parseInt(localStorage.getItem(lsKey('islamic_hp_updated_at')) || '0', 10) || 0; } catch { return 0; } })()
  );
  const islamicHydratedRef = React.useRef(false);

  // Daily Amol Tracker: { [todayKey]: { tahajjud, duha, quran, morningAzkar, eveningAzkar, muhasabaTongue, muhasabaEyes, sadaqah } }
  const [amolHistory, setAmolHistory] = useState(() => {
    try { return JSON.parse(localStorage.getItem(lsKey('islamic_amol_history'))) || {}; } catch { return {}; }
  });

  // Missed Log: [ { id, date, waqt, reason, timestamp, recovered: boolean, recoveredAt: timestamp } ]
  const [missedLog, setMissedLog] = useState(() => {
    try { return JSON.parse(localStorage.getItem(lsKey('islamic_missed_log'))) || []; } catch { return []; }
  });

  // Qaza Umri: { fajr, dhuhr, asr, maghrib, isha, witr }
  const [qazaUmri, setQazaUmri] = useState(() => {
    try { return JSON.parse(localStorage.getItem(lsKey('islamic_qaza_umri'))) || { fajr: 0, dhuhr: 0, asr: 0, maghrib: 0, isha: 0, witr: 0 }; } catch { return { fajr: 0, dhuhr: 0, asr: 0, maghrib: 0, isha: 0, witr: 0 }; }
  });

  const [customDuas, setCustomDuas] = useState(() => {
    try { return JSON.parse(localStorage.getItem(lsKey('islamic_custom_duas'))) || []; } catch { return []; }
  });
  const [showAddDua, setShowAddDua] = useState(false);
  const [editingDuaId, setEditingDuaId] = useState(null);
  const [duaToDelete, setDuaToDelete] = useState(null);
  const [newDua, setNewDua] = useState({ title: '', ar: '', bn: '', ref: '', cat: 'hidayat', catLabel: '' });

  const getInitialTab = () => {
    try {
      const params = new URLSearchParams(window.location.search);
      const tab = params.get('tab');
      return ['daily', 'amol', 'qaza', 'tasbih', 'dua', 'report'].includes(tab) ? tab : 'daily';
    } catch {
      return 'daily';
    }
  };
  const [activeTab, setActiveTabState] = useState(getInitialTab);
  const [voiceSpotlight, setVoiceSpotlight] = useState(null);

  const setActiveTab = (tabId, pushHistory = true) => {
    setActiveTabState(tabId);
    if (pushHistory && typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      if (tabId === 'daily') {
        url.searchParams.delete('tab');
      } else {
        url.searchParams.set('tab', tabId);
      }
      window.history.pushState({ tab: tabId }, '', url.toString());
    }
  };

  // Browser & Android back button listener
  useEffect(() => {
    const handlePopState = () => {
      const params = new URLSearchParams(window.location.search);
      const tab = params.get('tab') || 'daily';
      setActiveTabState(tab);
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []); // 'daily' | 'amol' | 'qaza' | 'tasbih' | 'report'
  const [reportRange, setReportRange] = useState('today'); // '7' | '30' | 'custom' | 'all'
  const [reportStartDate, setReportStartDate] = useState('');
  const [reportEndDate, setReportEndDate] = useState('');
  const [selectedDate, setSelectedDate] = useState(() => getBDNow().todayKey);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [salatPendingModalOpen, setSalatPendingModalOpen] = useState(false);
  const [activePendingWaqts, setActivePendingWaqts] = useState([]);

  useEffect(() => {
    setActivePendingWaqts((prev) => {
      if (!prev.length) return prev;
      const dKey = new Date().toLocaleDateString('en-CA');
      const todaySalat = salatHistory[dKey] || {};
      const next = prev.filter((w) => {
        const wId = typeof w === 'string' ? w : w.id || w.waqt;
        if (todaySalat[wId]) return false;
        const inMissed = missedLog.some(
          (m) => (m.date === dKey || m.dateKey === dKey) && (m.waqt === wId || m.waqtId === wId || m.id === wId)
        );
        return !inMissed;
      });
      if (next.length === 0) setSalatPendingModalOpen(false);
      return next.length === prev.length ? prev : next;
    });
  }, [salatHistory, missedLog]);
  const [selectedMissedWaqt, setSelectedMissedWaqt] = useState(null);
  const [manualMissedReason, setManualMissedReason] = useState('😴 ঘুম থেকে উঠতে পারিনি');
  const [manualCustomReason, setManualCustomReason] = useState('');

  const changeDateBy = (days) => {
    const cur = new Date(selectedDate);
    cur.setDate(cur.getDate() + days);
    const y = cur.getFullYear();
    const m = String(cur.getMonth() + 1).padStart(2, '0');
    const d = String(cur.getDate()).padStart(2, '0');
    const targetKey = `${y}-${m}-${d}`;
    if (targetKey > bd.todayKey) return;
    setSelectedDate(targetKey);
  };

  const [tasbihCount, setTasbihCount] = useState(0);
  const [tasbihTarget, setTasbihTarget] = useState(33);
  const [tasbihLabel, setTasbihLabel] = useState('SubhanAllah (সুবহানাল্লাহ)');
  const [duaIdx, setDuaIdx] = useState(0);
  const [duaCategory, setDuaCategory] = useState('all'); // 'all' | 'hidayat' | 'relief' | 'forgive' | 'parents'
  const [copiedDua, setCopiedDua] = useState(false);
  const [isMuted, setIsMuted] = useState(() => localStorage.getItem('islamic_sound_muted') === 'true');
  const [salatNotifEnabled, setSalatNotifEnabled] = useState(() => localStorage.getItem('islamic_notif_enabled') === 'true');

  // Salat Waqt Notification Tracker
  useEffect(() => {
    if (!salatNotifEnabled || !timings || typeof window === 'undefined') return;

    const checkAndNotify = () => {
      const now = new Date();
      const curH = String(now.getHours()).padStart(2, '0');
      const curM = String(now.getMinutes()).padStart(2, '0');
      const curTimeStr = `${curH}:${curM}`;

      PRAYERS_META.forEach(p => {
        const rawWaqt = timings?.[p.key] ? timings[p.key].split(' ')[0] : p.defaultTime;
        const notifKey = `notif_sent_${bd.todayKey}_${p.id}`;

        if (curTimeStr === rawWaqt && !localStorage.getItem(notifKey)) {
          const isFriday = now.getDay() === 5 && p.id === 'dhuhr';
          const title = isFriday ? "🕌 জুমু'আর ওয়াক্ত শুরু হয়েছে!" : `🕌 ${p.bn} সালাতের ওয়াক্ত হয়েছে`;
          const body = isFriday 
            ? "আজ পবিত্র জুমু'আ। মসজিদে যাওয়ার প্রস্তুতি নিন ও সুরা কাহাফ তিলাওয়াত করুন।" 
            : `${p.bn} সালাতের ওয়াক্ত শুরু হয়েছে (${fmt12h(rawWaqt)})। সময়মতো সালাত আদায় করুন।`;

          sendLocalNotification(title, body);
          localStorage.setItem(notifKey, 'true');
        }
      });
    };

    checkAndNotify();
    const interval = setInterval(checkAndNotify, 30000);
    return () => clearInterval(interval);
  }, [salatNotifEnabled, timings, bd.todayKey]);
  const [tasbihAnim, setTasbihAnim] = useState(false);
  const [showSettings, setShowSettings] = useState(false);

  useEffect(() => {
    const t = setInterval(() => setBd(getBDNow(hijriOffset)), 1000);
    return () => clearInterval(t);
  }, [hijriOffset]);

  // Fetch accurate location-wise prayer times from Aladhan API (Method 1 = Karachi / BD)
  useEffect(() => {
    const cObj = BD_CITIES.find(c => c.name === city) || BD_CITIES[0];
    const cacheKey = `islamic_timings_${bd.todayKey}_${city}`;
    try {
      const cached = JSON.parse(localStorage.getItem(cacheKey));
      if (cached) { setTimings(cached); return; }
    } catch {}

    if (!navigator.onLine) return;
    fetch(`https://api.aladhan.com/v1/timings?latitude=${cObj.lat}&longitude=${cObj.lon}&method=1`)
      .then(r => r.json())
      .then(res => {
        if (res?.data?.timings) {
          setTimings(res.data.timings);
          try { localStorage.setItem(cacheKey, JSON.stringify(res.data.timings)); } catch {}
        }
      })
      .catch(() => {});
  }, [city, bd.todayKey]);

  // Sync Jamat times, Salat history & City from localStorage + Firestore when user changes
  useEffect(() => {
    const uid = currentUser?.uid;
    try {
      setCity(localStorage.getItem(lsKey('islamic_city', uid)) || 'Dhaka');
      setHijriOffset(Number(localStorage.getItem(lsKey('islamic_hijri_offset', uid))) || 0);
      try {
        const fc = JSON.parse(localStorage.getItem(lsKey('islamic_forbidden_config', uid)) || 'null');
        if (fc) setForbiddenConfig({ sunriseMins: 15, zawalMins: 10, sunsetMins: 15, ...fc });
      } catch {}
      setJamatTimes(JSON.parse(localStorage.getItem(lsKey('islamic_jamat_times', uid))) || {});
      setCustomWaqtTimes(JSON.parse(localStorage.getItem(lsKey('islamic_custom_waqt_times', uid))) || {});
      setSalatHistory(JSON.parse(localStorage.getItem(lsKey('islamic_salat_history', uid))) || {});
      setAmolHistory(JSON.parse(localStorage.getItem(lsKey('islamic_amol_history', uid))) || {});
      setQazaUmri(JSON.parse(localStorage.getItem(lsKey('islamic_qaza_umri', uid))) || { fajr: 0, dhuhr: 0, asr: 0, maghrib: 0, isha: 0, witr: 0 });
      setMissedLog(JSON.parse(localStorage.getItem(lsKey('islamic_missed_log', uid))) || []);
      setCustomDuas(JSON.parse(localStorage.getItem(lsKey('islamic_custom_duas', uid))) || []);
      setIstighfarTap(Number(localStorage.getItem(lsKey(`islamic_istighfar_${bd.todayKey}`, uid))) || 0);
    } catch {}
    if (!uid || !navigator.onLine) {
      islamicHydratedRef.current = true;
      return;
    }
    islamicHydratedRef.current = false;
    const unsub = onSnapshot(doc(db, 'islamicHub', uid), (snap) => {
      if (!snap.exists()) {
        islamicHydratedRef.current = true;
        return;
      }
      const d = snap.data();
      if (d.city) { setCity(d.city); localStorage.setItem(lsKey('islamic_city'), d.city); }
      if (typeof d.hijriOffset === 'number') { setHijriOffset(d.hijriOffset); localStorage.setItem(lsKey('islamic_hijri_offset'), String(d.hijriOffset)); }
      if (d.forbiddenConfig && typeof d.forbiddenConfig === 'object') {
        const nextFc = { sunriseMins: 15, zawalMins: 10, sunsetMins: 15, ...d.forbiddenConfig };
        setForbiddenConfig(nextFc);
        try { localStorage.setItem(lsKey('islamic_forbidden_config'), JSON.stringify(nextFc)); } catch {}
      }
      if (d.jamatTimes) { setJamatTimes(d.jamatTimes); localStorage.setItem(lsKey('islamic_jamat_times'), JSON.stringify(d.jamatTimes)); }
      if (d.customWaqtTimes) { setCustomWaqtTimes(d.customWaqtTimes); localStorage.setItem(lsKey('islamic_custom_waqt_times'), JSON.stringify(d.customWaqtTimes)); }
      if (d.salatHistory) {
        setSalatHistory((prev) => {
          const merged = { ...prev };
          Object.entries(d.salatHistory).forEach(([dateKey, dayObj]) => {
            if (!dayObj || typeof dayObj !== 'object') return;
            const localDay = merged[dateKey] || {};
            const nextDay = { ...localDay };
            Object.entries(dayObj).forEach(([wId, cloudVal]) => {
              const localVal = localDay[wId];
              const cloudTs = cloudVal?.markedAt || 0;
              const localTs = localVal?.markedAt || 0;
              if (!localVal || cloudTs >= localTs) nextDay[wId] = cloudVal;
            });
            merged[dateKey] = nextDay;
          });
          try { localStorage.setItem(lsKey('islamic_salat_history'), JSON.stringify(merged)); } catch {}
          return merged;
        });
      }
      if (Array.isArray(d[`claimedAchs_${curMonthKey}`])) {
        const cloudAchs = d[`claimedAchs_${curMonthKey}`];
        setClaimedAchs((prev) => {
          const merged = Array.from(new Set([...prev, ...cloudAchs]));
          try { localStorage.setItem(lsKey(`islamic_claimed_achs_${curMonthKey}`), JSON.stringify(merged)); } catch {}
          return merged;
        });
      }
      if (typeof d.lastCheckedMonth === 'string') {
        try { localStorage.setItem(lsKey('islamic_last_checked_month'), d.lastCheckedMonth); } catch {}
      }
      if (typeof d.hpCoins === 'number' && (hpUpdatedAtRef.current === 0 || (d.hpUpdatedAt || 0) >= hpUpdatedAtRef.current)) {
        const safeHp = Math.max(0, d.hpCoins);
        setHpCoins(safeHp);
        hpUpdatedAtRef.current = d.hpUpdatedAt || Date.now();
        localStorage.setItem(lsKey('islamic_hp_coins'), String(safeHp));
        localStorage.setItem(lsKey('islamic_hp_updated_at'), String(hpUpdatedAtRef.current));
      }
      if (d.amolHistory) { setAmolHistory(d.amolHistory); localStorage.setItem(lsKey('islamic_amol_history'), JSON.stringify(d.amolHistory)); }
      if (d.qazaUmri) { setQazaUmri(d.qazaUmri); localStorage.setItem(lsKey('islamic_qaza_umri'), JSON.stringify(d.qazaUmri)); }
      if (d.missedLog) { setMissedLog(d.missedLog); localStorage.setItem(lsKey('islamic_missed_log'), JSON.stringify(d.missedLog)); }
      if (d.customDuas) { setCustomDuas(d.customDuas); localStorage.setItem(lsKey('islamic_custom_duas'), JSON.stringify(d.customDuas)); }
      const tKey = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Dhaka' });
      const lm = d.liveMizan?.[tKey];
      if (lm) {
        if (lm.completed) localStorage.setItem(`islamic_live_advisor_${tKey}`, JSON.stringify(lm.completed));
        if (Array.isArray(lm.gunahLog)) localStorage.setItem(`islamic_gunah_log_${tKey}`, JSON.stringify(lm.gunahLog));
        let liveNeki = 0;
        Object.keys(lm.completed || {}).forEach(k => {
          if (!lm.completed[k]) return;
          if (k.startsWith('da')) liveNeki += 5;
          else if (['f1', 'd1', 'd3', 'a1', 'm2', 'e2'].includes(k)) liveNeki += 8;
          else if (['t1', 'i1', 'm3', 'e3'].includes(k)) liveNeki += 6;
          else if (!['f2', 'd2', 'a2', 'm1', 'e1'].includes(k)) liveNeki += 5;
        });
        const liveGunah = Array.isArray(lm.gunahLog) ? lm.gunahLog.reduce((s, g) => s + (g.recovered ? 0 : (g.weight || 0)), 0) : 0;
        setLiveMizanBonus({ liveNeki, liveGunah });
      }
      islamicHydratedRef.current = true;
    }, () => {
      islamicHydratedRef.current = true;
    });
    return () => unsub();
  }, [currentUser?.uid]);

  const syncToCloud = (patch) => {
    if (!currentUser?.uid || !navigator.onLine) return;
    setDoc(doc(db, 'islamicHub', currentUser.uid), { ...patch, updatedAt: Date.now() }, { merge: true }).catch(() => {});
  };

  // Calculate live dynamic streaks
  const salatStreaks = React.useMemo(() => {
    return calculateSalatStreaks(salatHistory, bd.todayKey);
  }, [salatHistory, bd.todayKey]);

  const [showNekiModal, setShowNekiModal] = useState(false);
  const [liveMizanBonus, setLiveMizanBonus] = useState(() => {
    try {
      const tKey = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Dhaka' });
      const comp = JSON.parse(localStorage.getItem(`islamic_live_advisor_${tKey}`) || '{}');
      const gLog = JSON.parse(localStorage.getItem(`islamic_gunah_log_${tKey}`) || '[]');
      const liveGunah = Array.isArray(gLog) ? gLog.reduce((s, g) => s + (g.recovered ? 0 : (g.weight || 0)), 0) : 0;
      const wMap = { t: 6, f: 5, i: 5, d: 5, a: 5, m: 5, e: 5 }; // fallback weights
      let liveNeki = 0;
      Object.keys(comp).forEach(k => {
        if (!comp[k]) return;
        if (k.startsWith('da')) liveNeki += 5;
        else if (['f1', 'd1', 'd3', 'a1', 'm2', 'e2'].includes(k)) liveNeki += 8;
        else if (['t1', 'i1', 'm3', 'e3'].includes(k)) liveNeki += 6;
        else if (!['f2', 'd2', 'a2', 'm1', 'e1'].includes(k)) liveNeki += 5;
      });
      return { liveNeki, liveGunah };
    } catch {
      return { liveNeki: 0, liveGunah: 0 };
    }
  });
  const [istighfarTap, setIstighfarTap] = useState(() => {
    try { return Number(localStorage.getItem(lsKey(`islamic_istighfar_${getBDNow().todayKey}`))) || 0; } catch { return 0; }
  });

  const handleIstighfarTap = () => {
    if (navigator.vibrate) navigator.vibrate(15);
    const next = Math.min(7, istighfarTap + 1);
    setIstighfarTap(next);
    try { localStorage.setItem(lsKey(`islamic_istighfar_${bd.todayKey}`), String(next)); } catch {}
    playTone(next === 7 ? 'complete' : 'click');
  };

  // Dynamic Neki, Gunah & Mezan Calculator
  const nekiStats = React.useMemo(() => {
    const waqts = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'];
    let jamatCount = 0, aloneCount = 0, qazaCount = 0, amolCount = 0, missedCount = 0, overdueCount = 0;
    let todayNeki = 0, todayGunah = 0;
    const todayMs = new Date(bd.todayKey + 'T00:00:00').getTime();

    Object.entries(salatHistory || {}).forEach(([dKey, dayLog]) => {
      if (!dayLog || typeof dayLog !== 'object') return;
      const dayMs = new Date(dKey + 'T00:00:00').getTime();
      const daysOld = isNaN(dayMs) ? 0 : Math.floor((todayMs - dayMs) / 86400000);

      waqts.forEach(w => {
        const entry = dayLog[w];
        if (!entry) return;
        const st = typeof entry === 'object' ? entry.status : entry;
        const isKaza = typeof entry === 'object' && entry.isQazaRecovered === true;
        if (isKaza) {
          qazaCount++;
          if (dKey === bd.todayKey) todayNeki += 5;
        } else if (st === 'jamat') {
          jamatCount++;
          if (dKey === bd.todayKey) todayNeki += 27;
        } else if (st === 'alone') {
          aloneCount++;
          if (dKey === bd.todayKey) todayNeki += 10;
        } else if (st === 'missed') {
          missedCount++;
          if (daysOld >= 3) overdueCount++;
          if (dKey === bd.todayKey) todayGunah += 27;
        }
      });
    });

    Object.entries(amolHistory || {}).forEach(([dKey, dayAmol]) => {
      if (!dayAmol || typeof dayAmol !== 'object') return;
      const done = Object.values(dayAmol).filter(Boolean).length;
      amolCount += done;
      if (dKey === bd.todayKey) todayNeki += done * 15;
    });

    const istighfarBonus = istighfarTap >= 7 ? 10 : 0;
    todayNeki += istighfarBonus + (liveMizanBonus?.liveNeki || 0);
    todayGunah += (liveMizanBonus?.liveGunah || 0);

    const streakBonus = Math.floor((salatStreaks.grandStreak || 0) / 7) * 50;
    const total = jamatCount * 27 + aloneCount * 10 + qazaCount * 5 + amolCount * 15 + streakBonus + istighfarBonus + (liveMizanBonus?.liveNeki || 0);
    const totalGunah = missedCount * 27 + overdueCount * 5 + (liveMizanBonus?.liveGunah || 0);

    const todayNet = todayNeki - todayGunah;
    const netStatus = todayNet > 0 && todayGunah === 0
      ? { text: '✨ দারুণ দিন!', color: '#059669' }
      : todayNet >= 0
      ? { text: '⚖️ ভারসাম্যপূর্ণ', color: '#0284C7' }
      : { text: '⚠️ তওবা ও কাযা প্রয়োজন', color: '#DC2626' };

    const scaleSum = total + totalGunah;
    const nekiPct = scaleSum > 0 ? Math.round((total / scaleSum) * 100) : 100;
    const gunahPct = scaleSum > 0 ? 100 - nekiPct : 0;

    const levels = [
      { min: 0, max: 500, name: '🌱 মুহসিন (Lvl 1)', next: '⭐ মুস্তাকিম' },
      { min: 500, max: 2000, name: '⭐ মুস্তাকিম (Lvl 2)', next: '💎 মুহাফিজ' },
      { min: 2000, max: 5000, name: '💎 মুহাফিজ (Lvl 3)', next: '🏆 তাকবীরে উলা' },
      { min: 5000, max: 5000, name: '🏆 তাকবীরে উলা (Lvl 4)', next: null }
    ];
    const level = levels.find(l => total < l.max) || levels[levels.length - 1];
    const progress = level.next ? Math.min(100, Math.round(((total - level.min) / (level.max - level.min)) * 100)) : 100;

    return {
      total, todayNeki, totalGunah, todayGunah, todayNet, netStatus,
      nekiPct, gunahPct, jamatCount, aloneCount, qazaCount, amolCount,
      missedCount, overdueCount, streakBonus, istighfarBonus, level, progress
    };
  }, [salatHistory, amolHistory, salatStreaks.grandStreak, bd.todayKey, istighfarTap, liveMizanBonus]);

  const todayLog = salatHistory[selectedDate] || {};
  const todayAmol = amolHistory[selectedDate] || {};

  const toggleAmol = (key) => {
    const nextVal = !todayAmol[key];
    const nextDay = { ...todayAmol, [key]: nextVal };
    const nextHist = { ...amolHistory, [selectedDate]: nextDay };
    setAmolHistory(nextHist);
    playTone(nextVal ? 'success' : 'click');
    try { localStorage.setItem(lsKey('islamic_amol_history'), JSON.stringify(nextHist)); } catch {}
    syncToCloud({ amolHistory: nextHist });
  };

  const updateQaza = (key, delta) => {
    const nextVal = Math.max(0, (qazaUmri[key] || 0) + delta);
    const next = { ...qazaUmri, [key]: nextVal };
    setQazaUmri(next);
    playTone(delta < 0 ? 'success' : 'click');
    try { localStorage.setItem(lsKey('islamic_qaza_umri'), JSON.stringify(next)); } catch {}
    syncToCloud({ qazaUmri: next });
  };

  const recoverMissedLogItem = (item) => {
    const nextRecovered = !item.recovered;
    const nextList = missedLog.map(m => m.id === item.id ? { ...m, recovered: nextRecovered, recoveredAt: nextRecovered ? Date.now() : null } : m);
    setMissedLog(nextList);
    try { localStorage.setItem(lsKey('islamic_missed_log'), JSON.stringify(nextList)); } catch {}

    const delta = nextRecovered ? -1 : 1;
    const nextVal = Math.max(0, (qazaUmri[item.waqt] || 0) + delta);
    const nextQ = { ...qazaUmri, [item.waqt]: nextVal };
    setQazaUmri(nextQ);
    try { localStorage.setItem(lsKey('islamic_qaza_umri'), JSON.stringify(nextQ)); } catch {}

    // Also update salatHistory for that day so charts & logs immediately reflect prayer completed!
    let nextHist = { ...salatHistory };
    if (nextHist[item.date]) {
      const curEntry = nextHist[item.date][item.waqt];
      const curSt = getStatus(curEntry);
      if (nextRecovered && curSt === 'missed') {
        nextHist[item.date] = {
          ...nextHist[item.date],
          [item.waqt]: { status: 'alone', missedReason: '', markedAt: Date.now(), isQazaRecovered: true }
        };
        setSalatHistory(nextHist);
        try { localStorage.setItem(lsKey('islamic_salat_history'), JSON.stringify(nextHist)); } catch {}
      } else if (!nextRecovered && curEntry?.isQazaRecovered) {
        nextHist[item.date] = {
          ...nextHist[item.date],
          [item.waqt]: { status: 'missed', missedReason: item.reason, markedAt: item.timestamp }
        };
        setSalatHistory(nextHist);
        try { localStorage.setItem(lsKey('islamic_salat_history'), JSON.stringify(nextHist)); } catch {}
      }
    }

    playTone(nextRecovered ? 'success' : 'click');
    const calculatedStreaks = calculateSalatStreaks(nextHist, bd.todayKey);
    syncToCloud({ missedLog: nextList, qazaUmri: nextQ, salatHistory: nextHist, streaks: calculatedStreaks });
  };

  const getStatus = (val) => (val && typeof val === 'object' ? val.status : val);
  const getReason = (val) => (val && typeof val === 'object' ? val.missedReason : '');

  const setPrayerStatus = (id, status, reason = '') => {
    const curStatus = getStatus(todayLog[id]);
    const prevHpAwarded = (todayLog[id] && typeof todayLog[id] === 'object' ? todayLog[id].hpAwarded : 0) || 0;
    const nextStatus = curStatus === status ? null : status;

    let newDelta = 0;
    let isOnTime = false;
    if (nextStatus) {
      const bdNow = getBDNow(hijriOffset);
      const curMin = bdNow.hours * 60 + bdNow.minutes;
      const pMeta = PRAYERS_META.find((p) => p.id === id);
      if (pMeta && selectedDate === bd.todayKey) {
        const idx = PRAYERS_META.findIndex((p) => p.id === id);
        const nextP = PRAYERS_META[idx + 1];
        const rawStart = timings?.[pMeta.key] ? timings[pMeta.key].split(' ')[0] : pMeta.defaultTime;
        const [sh, sm] = rawStart.split(':').map(Number);
        const startMin = sh * 60 + sm;
        let endMin = 23 * 60 + 59;
        if (pMeta.id === 'fajr') {
          const sr = timings?.Sunrise ? timings.Sunrise.split(' ')[0] : '06:15';
          const [srh, srm] = sr.split(':').map(Number);
          endMin = srh * 60 + srm;
        } else if (nextP) {
          const rawNext = timings?.[nextP.key] ? timings[nextP.key].split(' ')[0] : nextP.defaultTime;
          const [nh, nm] = rawNext.split(':').map(Number);
          endMin = nh * 60 + nm;
        }
        isOnTime = curMin >= startMin && curMin < endMin;
      }
      if (nextStatus === 'jamat') newDelta = hpConfig.jamatPoints + (isOnTime ? hpConfig.onTimeBonus : 0);
      else if (nextStatus === 'alone') newDelta = hpConfig.ekakiPoints + (isOnTime ? hpConfig.onTimeBonus : 0);
      else if (nextStatus === 'qaza') newDelta = hpConfig.kazaPoints;
      else if (nextStatus === 'missed') newDelta = hpConfig.missedPenalty;
    }

    const netDelta = newDelta - prevHpAwarded;
    const nextVal = nextStatus ? { status: nextStatus, missedReason: nextStatus === 'missed' ? reason : '', markedAt: Date.now(), hpAwarded: newDelta } : null;
    const nextDay = { ...todayLog, [id]: nextVal };
    const nextHist = { ...salatHistory, [selectedDate]: nextDay };
    setSalatHistory(nextHist);
    playTone(nextVal ? (nextStatus === 'missed' ? 'click' : 'success') : 'click');
    try { localStorage.setItem(lsKey('islamic_salat_history'), JSON.stringify(nextHist)); } catch {}

    if (netDelta !== 0) {
      const ts = Date.now();
      hpUpdatedAtRef.current = ts;
      setHpCoins((prev) => {
        const nextHp = Math.max(0, prev + netDelta);
        try {
          localStorage.setItem(lsKey('islamic_hp_coins'), String(nextHp));
          localStorage.setItem(lsKey('islamic_hp_updated_at'), String(ts));
        } catch {}
        syncToCloud({ hpCoins: nextHp, hpUpdatedAt: ts });
        return nextHp;
      });
      setHpDeltaBadge({ val: netDelta, label: isOnTime && (nextStatus === 'jamat' || nextStatus === 'alone') ? 'On-Time Bonus!' : (nextStatus || 'Reverted') });
      setTimeout(() => setHpDeltaBadge(null), 3000);
    }

    let nextMissedLog = [...missedLog];
    let nextQaza = { ...qazaUmri };

    // Accidental Miss Auto-Revert Logic:
    // If it was previously 'missed', and user now changed to jamat, alone, or unselected it
    if (curStatus === 'missed' && nextStatus !== 'missed') {
      // 1. Decrement qaza count by 1
      nextQaza[id] = Math.max(0, (nextQaza[id] || 0) - 1);
      setQazaUmri(nextQaza);
      try { localStorage.setItem(lsKey('islamic_qaza_umri'), JSON.stringify(nextQaza)); } catch {}

      // 2. Remove the matching unrecovered missed log for this date and waqt
      const removeIdx = nextMissedLog.findIndex(m => m.date === selectedDate && m.waqt === id && !m.recovered);
      if (removeIdx !== -1) {
        nextMissedLog = nextMissedLog.filter((_, idx) => idx !== removeIdx);
        setMissedLog(nextMissedLog);
        try { localStorage.setItem(lsKey('islamic_missed_log'), JSON.stringify(nextMissedLog)); } catch {}
      }
    } else if (nextStatus === 'missed') {
      // Normal miss logging
      const logEntry = {
        id: 'miss_' + Date.now() + '_' + id,
        date: selectedDate,
        waqt: id,
        reason: reason || 'অন্যান্য',
        timestamp: Date.now(),
        recovered: false,
        recoveredAt: null
      };
      nextMissedLog = [logEntry, ...nextMissedLog];
      setMissedLog(nextMissedLog);
      try { localStorage.setItem(lsKey('islamic_missed_log'), JSON.stringify(nextMissedLog)); } catch {}

      nextQaza[id] = (nextQaza[id] || 0) + 1;
      setQazaUmri(nextQaza);
      try { localStorage.setItem(lsKey('islamic_qaza_umri'), JSON.stringify(nextQaza)); } catch {}
    }

    const calculatedStreaks = calculateSalatStreaks(nextHist, bd.todayKey);
    syncToCloud({ salatHistory: nextHist, missedLog: nextMissedLog, qazaUmri: nextQaza, streaks: calculatedStreaks });
  };

  // Auto-clean stale accidental missed logs on load if prayer is already prayed in salatHistory
  useEffect(() => {
    if (!missedLog || missedLog.length === 0) return;
    const cleaned = missedLog.filter(item => {
      const dayRecord = salatHistory[item.date];
      if (!dayRecord) return true;
      const currentSt = getStatus(dayRecord[item.waqt]);
      return currentSt !== 'jamat' && currentSt !== 'alone';
    });
    if (cleaned.length !== missedLog.length) {
      setMissedLog(cleaned);
      try { localStorage.setItem(lsKey('islamic_missed_log'), JSON.stringify(cleaned)); } catch {}
      syncToCloud({ missedLog: cleaned });
    }
  }, [salatHistory]);

  // Check pending waqts forcefully
  useEffect(() => {
    if (selectedDate !== bd.todayKey || !timings) return;
    const checkWaqts = () => {
      const now = new Date();
      const currentMin = now.getHours() * 60 + now.getMinutes();
      const pending = [];

      // Accurate Waqt end boundaries: Fajr ends at Sunrise; others end at next waqt start; Isha ends at Midnight/Fajr
      const sunriseTime = timings?.Sunrise ? timings.Sunrise.split(' ')[0] : '06:15';
      const [sh, sm] = sunriseTime.split(':');
      const sunriseMin = parseInt(sh, 10) * 60 + parseInt(sm, 10);

      for (let i = 0; i < PRAYERS_META.length; i++) {
        const p = PRAYERS_META[i];
        const nextP = PRAYERS_META[i + 1];
        const rawWaqt = timings?.[p.key] ? timings[p.key].split(' ')[0] : p.defaultTime;
        const [h, m] = rawWaqt.split(':');
        const waqtStartMin = parseInt(h, 10) * 60 + parseInt(m, 10);

        let waqtEndMin = 0;
        if (p.id === 'fajr') {
          waqtEndMin = sunriseMin; // Fajr waqt strictly ends at Sunrise
        } else if (nextP) {
          const rawNext = timings?.[nextP.key] ? timings[nextP.key].split(' ')[0] : nextP.defaultTime;
          const [nh, nm] = rawNext.split(':');
          waqtEndMin = parseInt(nh, 10) * 60 + parseInt(nm, 10);
        } else {
          // Isha ends strictly before midnight / 23:59
          waqtEndMin = 23 * 60 + 59;
        }

        const isInMissedLog = missedLog.some(
          (m) => (m.date === selectedDate || m.dateKey === selectedDate) && (m.waqt === p.id || m.waqtId === p.id || m.id === p.id)
        );
        const isMarked = !!getStatus(todayLog[p.id]) || isInMissedLog;
        const isFriday = new Date(selectedDate).getDay() === 5;
        const isJumuah = isFriday && p.id === 'dhuhr';

        if (!isMarked && currentMin >= waqtEndMin) {
          pending.push({
            id: p.id,
            name: isJumuah ? "Jumu'ah" : p.name,
            bn: isJumuah ? "জুমু'আ" : p.bn,
            isJumuah,
            waqtTime: fmt12h(rawWaqt),
            jamatTime: jamatTimes[p.id] ? fmt12h(jamatTimes[p.id]) : ''
          });
        }
      }

      if (pending.length > 0) {
        setActivePendingWaqts(pending);
        setSalatPendingModalOpen(true);
      } else {
        setActivePendingWaqts([]);
        setSalatPendingModalOpen(false);
      }
    };

    checkWaqts();
    const timer = setInterval(checkWaqts, 60000);
    return () => clearInterval(timer);
  }, [bd.todayKey, selectedDate, timings, todayLog, jamatTimes]);

  const handleResolvePendingWaqts = async (payload) => {
    let nextDay = { ...todayLog };
    let qazaDelta = {};
    let newMissedLogs = [];

    payload.forEach(item => {
      nextDay[item.id] = {
        status: item.status,
        missedReason: item.reason || '',
        markedAt: Date.now()
      };
      if (item.status === 'missed') {
        qazaDelta[item.id] = (qazaDelta[item.id] || 0) + 1;
        newMissedLogs.push({
          id: 'miss_' + Date.now() + '_' + item.id,
          date: selectedDate,
          waqt: item.id,
          reason: item.reason || 'অন্যান্য',
          timestamp: Date.now(),
          recovered: false,
          recoveredAt: null
        });
      }
    });

    const nextHist = { ...salatHistory, [selectedDate]: nextDay };
    setSalatHistory(nextHist);
    try { localStorage.setItem(lsKey('islamic_salat_history'), JSON.stringify(nextHist)); } catch {}

    let nextQaza = { ...qazaUmri };
    Object.keys(qazaDelta).forEach(k => {
      nextQaza[k] = (nextQaza[k] || 0) + qazaDelta[k];
    });
    setQazaUmri(nextQaza);
    try { localStorage.setItem(lsKey('islamic_qaza_umri'), JSON.stringify(nextQaza)); } catch {}

    const nextMissedList = [...newMissedLogs, ...missedLog];
    setMissedLog(nextMissedList);
    try { localStorage.setItem(lsKey('islamic_missed_log'), JSON.stringify(nextMissedList)); } catch {}

    playTone('complete');
    const calculatedStreaks = calculateSalatStreaks(nextHist, bd.todayKey);
    syncToCloud({ salatHistory: nextHist, qazaUmri: nextQaza, missedLog: nextMissedList, streaks: calculatedStreaks });
    setSalatPendingModalOpen(false);
  };

  const saveJamatTime = (e) => {
    e.preventDefault();
    if (!editingJamat) return;
    const next = { ...jamatTimes, [editingJamat]: jamatInput };
    setJamatTimes(next);
    try { localStorage.setItem(lsKey('islamic_jamat_times'), JSON.stringify(next)); } catch {}
    syncToCloud({ jamatTimes: next });
    setEditingJamat(null);
  };

  // Report Stats (Today & Last 7 Days)
  // Pure Time-Based HP Coins Ticker (Capped at BD Time 12:00 AM)
  useEffect(() => {
    if (!hpConfig.enabled) {
      setHpTickerStatus('idle');
      return;
    }
    const runHpTick = () => {
      if (currentUser?.uid && !islamicHydratedRef.current) return;
      const nowMs = Date.now();
      const bdOffset = 6 * 3600000;
      const lastBd = new Date(hpLastTickRef.current + bdOffset);
      lastBd.setUTCHours(23, 59, 59, 999);
      const midnightTs = lastBd.getTime() - bdOffset;

      const effectiveNow = Math.min(nowMs, midnightTs);
      const rawTicks = Math.floor((effectiveNow - hpLastTickRef.current) / 5000);
      const ticks = Math.min(rawTicks, 1);

      if (ticks < 1) {
        if (nowMs > midnightTs) {
          hpLastTickRef.current = nowMs;
          try { localStorage.setItem(lsKey('islamic_hp_last_tick'), String(nowMs)); } catch {}
        }
        return;
      }

      hpLastTickRef.current = nowMs;
      try { localStorage.setItem(lsKey('islamic_hp_last_tick'), String(nowMs)); } catch {}
      hpTickRef.current += 1;

      if (activePendingWaqts.length > 0) {
        const penalty = ticks * hpConfig.livePenaltyPer5s * activePendingWaqts.length;
        setHpTickerStatus('penalty');
        hpUpdatedAtRef.current = nowMs;
        setHpCoins((prev) => {
          const nextHp = Math.max(0, prev - penalty);
          try {
            localStorage.setItem(lsKey('islamic_hp_coins'), String(nextHp));
            localStorage.setItem(lsKey('islamic_hp_updated_at'), String(nowMs));
          } catch {}
          if (ticks > 1 || hpTickRef.current % 12 === 0) syncToCloud({ hpCoins: nextHp, hpUpdatedAt: nowMs });
          return nextHp;
        });
        return;
      }

      const bdNow = getBDNow(hijriOffset);
      const curMin = bdNow.hours * 60 + bdNow.minutes;
      const sr = timings?.Sunrise ? timings.Sunrise.split(' ')[0] : '06:15';
      const [srh, srm] = sr.split(':').map(Number);
      const sunriseMin = srh * 60 + srm;
      let activeId = null;
      for (let i = 0; i < PRAYERS_META.length; i++) {
        const p = PRAYERS_META[i];
        const nextP = PRAYERS_META[i + 1];
        const rawStart = customWaqtTimes?.[p.id] || (timings?.[p.key] ? timings[p.key].split(' ')[0] : p.defaultTime);
        const [sh, sm] = rawStart.split(':').map(Number);
        const startMin = sh * 60 + sm;
        let endMin = 23 * 60 + 59;
        if (p.id === 'fajr') endMin = sunriseMin;
        else if (nextP) {
          const rawNext = customWaqtTimes?.[nextP.id] || (timings?.[nextP.key] ? timings[nextP.key].split(' ')[0] : nextP.defaultTime);
          const [nh, nm] = rawNext.split(':').map(Number);
          endMin = nh * 60 + nm;
        }
        if (curMin >= startMin && curMin < endMin) {
          activeId = p.id;
          break;
        }
      }

      const activeSt = activeId ? getStatus((salatHistory[bd.todayKey] || {})[activeId]) : null;
      let jamatReady = true;
      if (activeSt === 'jamat' && activeId && jamatTimes?.[activeId]) {
        const [jh, jm] = jamatTimes[activeId].split(':').map(Number);
        if (!Number.isNaN(jh) && !Number.isNaN(jm)) {
          jamatReady = curMin >= (jh * 60 + jm);
        }
      }
      if ((activeSt === 'jamat' && jamatReady) || activeSt === 'alone') {
        const bonus = ticks * hpConfig.liveBonusPer5s;
        setHpTickerStatus('bonus');
        hpUpdatedAtRef.current = nowMs;
        setHpCoins((prev) => {
          const nextHp = prev + bonus;
          try {
            localStorage.setItem(lsKey('islamic_hp_coins'), String(nextHp));
            localStorage.setItem(lsKey('islamic_hp_updated_at'), String(nowMs));
          } catch {}
          if (ticks > 1 || hpTickRef.current % 12 === 0) syncToCloud({ hpCoins: nextHp, hpUpdatedAt: nowMs });
          return nextHp;
        });
      } else {
        setHpTickerStatus('idle');
      }
    };

    runHpTick();
    const hpTimer = setInterval(runHpTick, 5000);
    return () => clearInterval(hpTimer);
  }, [activePendingWaqts, timings, salatHistory, bd.todayKey, hpConfig, jamatTimes]);

  const jamatToday = PRAYERS_META.filter(p => getStatus(todayLog[p.id]) === 'jamat').length;
  const aloneToday = PRAYERS_META.filter(p => getStatus(todayLog[p.id]) === 'alone').length;
  const missedToday = PRAYERS_META.filter(p => getStatus(todayLog[p.id]) === 'missed').length;
  const pendingToday = 5 - jamatToday - aloneToday - missedToday;

  let weekJamat = 0, weekAlone = 0, weekMissed = 0;
  Object.values(salatHistory).slice(-7).forEach(day => {
    Object.values(day || {}).forEach(raw => {
      const st = getStatus(raw);
      if (st === 'jamat') weekJamat++;
      else if (st === 'alone') weekAlone++;
      else if (st === 'missed') weekMissed++;
    });
  });

  // Clean & Robust Date Filter: Generates accurate range for 'today', 'this_month', 7d, 30d, custom
  const getFilteredDates = () => {
    if (reportRange === 'today') {
      return [bd.todayKey];
    }

    const today = new Date(bd.todayKey + 'T00:00:00');
    let startDate = new Date(today);
    let endDate = new Date(today);

    if (reportRange === 'this_month') {
      // 1st of current month to today
      startDate = new Date(today.getFullYear(), today.getMonth(), 1);
    } else if (reportRange === '7') {
      startDate.setDate(today.getDate() - 6);
    } else if (reportRange === '30') {
      startDate.setDate(today.getDate() - 29);
    } else if (reportRange === 'custom') {
      if (!reportStartDate || !reportEndDate) return [bd.todayKey];
      startDate = new Date(reportStartDate + 'T00:00:00');
      endDate = new Date(reportEndDate + 'T00:00:00');
    }

    // Generate date keys
    const res = [];
    let cur = new Date(startDate);
    while (cur <= endDate) {
      const y = cur.getFullYear();
      const m = String(cur.getMonth() + 1).padStart(2, '0');
      const day = String(cur.getDate()).padStart(2, '0');
      res.push(`${y}-${m}-${day}`);
      cur.setDate(cur.getDate() + 1);
    }
    return res.length > 0 ? res : [bd.todayKey];
  };

  const filteredDates = getFilteredDates();
  let filterJamat = 0, filterAlone = 0, filterMissed = 0, filterTotalSalat = filteredDates.length * 5;
  let filterTahajjud = 0, filterQuran = 0, filterAzkar = 0, filterMuhasaba = 0;

  filteredDates.forEach(dKey => {
    const sDay = salatHistory[dKey] || {};
    Object.values(sDay).forEach(raw => {
      const st = getStatus(raw);
      if (st === 'jamat') filterJamat++;
      else if (st === 'alone') filterAlone++;
      else if (st === 'missed') filterMissed++;
    });
    const aDay = amolHistory[dKey] || {};
    if (aDay.tahajjud) filterTahajjud++;
    if (aDay.quran) filterQuran++;
    if (aDay.morningAzkar || aDay.eveningAzkar) filterAzkar++;
    if (aDay.muhasabaTongue && aDay.muhasabaEyes) filterMuhasaba++;
  });

  const totalPrayed = filterJamat + filterAlone;
  const salatRate = filterTotalSalat > 0 ? Math.round((totalPrayed / filterTotalSalat) * 100) : 0;
  const jamatRate = totalPrayed > 0 ? Math.round((filterJamat / totalPrayed) * 100) : 0;

  const handleTasbihTap = () => {
    if (navigator.vibrate) navigator.vibrate(18);
    setTasbihAnim(true);
    setTimeout(() => setTasbihAnim(false), 150);
    const nextCount = tasbihCount + 1 > tasbihTarget ? 1 : tasbihCount + 1;
    if (nextCount === tasbihTarget) {
      playTone('complete');
    } else {
      playTone('click');
    }
    setTasbihCount(nextCount);
  };

  const allDuas = [...DUAS, ...customDuas];
  const activeDuas = duaCategory === 'all' ? allDuas : allDuas.filter(d => d.cat === duaCategory);
  const dua = activeDuas[duaIdx % activeDuas.length] || allDuas[0];

  const handleCopyDua = () => {
    if (!navigator.clipboard || !dua) return;
    const text = `${dua.title}\n\n${dua.ar || ''}\n${dua.bn || ''}\n(${dua.ref || ''})`;
    navigator.clipboard.writeText(text).then(() => {
      setCopiedDua(true);
      playTone('success');
      setTimeout(() => setCopiedDua(false), 2000);
    }).catch(() => {});
  };

  const handleSaveCustomDua = (e) => {
    e.preventDefault();
    if (!newDua.title || !newDua.bn) return;
    const finalCat = newDua.cat === 'custom' ? (newDua.catLabel?.trim() ? newDua.catLabel.trim().toLowerCase().replace(/\s+/g, '_') : 'personal') : newDua.cat;

    if (editingDuaId) {
      const nextList = customDuas.map(d => d.id === editingDuaId ? {
        ...d,
        title: newDua.title.trim(),
        ar: newDua.ar?.trim() || '',
        bn: newDua.bn.trim(),
        ref: newDua.ref?.trim() || 'নিজস্ব দোয়া',
        cat: finalCat,
        catLabel: newDua.cat === 'custom' ? (newDua.catLabel?.trim() || 'বিশেষ দোয়া') : undefined
      } : d);
      setCustomDuas(nextList);
      try { localStorage.setItem(lsKey('islamic_custom_duas'), JSON.stringify(nextList)); } catch {}
      syncToCloud({ customDuas: nextList });
      setEditingDuaId(null);
    } else {
      const duaToAdd = {
        id: `dua_${Date.now()}`,
        title: newDua.title.trim(),
        ar: newDua.ar?.trim() || '',
        bn: newDua.bn.trim(),
        ref: newDua.ref?.trim() || 'নিজস্ব দোয়া',
        cat: finalCat,
        catLabel: newDua.cat === 'custom' ? (newDua.catLabel?.trim() || 'বিশেষ দোয়া') : undefined
      };
      const nextList = [duaToAdd, ...customDuas];
      setCustomDuas(nextList);
      try { localStorage.setItem(lsKey('islamic_custom_duas'), JSON.stringify(nextList)); } catch {}
      syncToCloud({ customDuas: nextList });
    }

    setNewDua({ title: '', ar: '', bn: '', ref: '', cat: 'hidayat', catLabel: '' });
    setShowAddDua(false);
    setDuaCategory(finalCat);
    setDuaIdx(0);
    playTone('success');
  };

  const startEditDua = (d) => {
    setEditingDuaId(d.id);
    setNewDua({
      title: d.title,
      ar: d.ar || '',
      bn: d.bn,
      ref: d.ref || '',
      cat: ['hidayat', 'relief', 'forgive', 'parents', 'kalyan'].includes(d.cat) ? d.cat : 'custom',
      catLabel: d.catLabel || ''
    });
    setShowAddDua(true);
  };

  const confirmDeleteDua = () => {
    if (!duaToDelete) return;
    const nextList = customDuas.filter(d => d.id !== duaToDelete.id);
    setCustomDuas(nextList);
    try { localStorage.setItem(lsKey('islamic_custom_duas'), JSON.stringify(nextList)); } catch {}
    syncToCloud({ customDuas: nextList });
    setDuaToDelete(null);
    setDuaIdx(0);
    playTone('click');
  };

  return (
    <div style={{ minHeight: '100dvh', background: 'linear-gradient(180deg, #F0FDF4 0%, #F8FAFC 100%)', color: '#0F172A', paddingBottom: 40 }}>
      {/* Light Theme Sticky Header */}
      <header style={{ position: 'sticky', top: 0, zIndex: 50, background: 'rgba(255,255,255,0.94)', backdropFilter: 'blur(12px)', borderBottom: '1px solid #D1FAE5', padding: '10px 14px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <button 
            onClick={() => {
              if (activeTab !== 'daily') {
                setActiveTab('daily');
              } else {
                onBack();
              }
            }} 
            type="button" 
            style={{ border: '1px solid #D1FAE5', background: '#ECFDF5', color: '#065F46', borderRadius: '50%', width: 36, height: 36, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
            title={activeTab !== 'daily' ? 'হোমে ফিরুন' : 'পেছনে যান'}
          >
            <i className="bi bi-chevron-left" />
          </button>
          <button
            type="button"
            onClick={() => setSidebarOpen(true)}
            className="d-lg-none"
            style={{
              border: '1px solid #D1FAE5',
              background: '#ECFDF5',
              color: '#065F46',
              borderRadius: 10,
              padding: '6px 10px',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: 5,
              fontSize: 12,
              fontWeight: 700
            }}
          >
            <i className="bi bi-list fs-6" />
            <span>ট্যাবস</span>
          </button>
          <div>
            <h5 style={{ margin: 0, fontWeight: 800, fontSize: 16, color: '#065F46' }}>🕌 Islamic Hub</h5>
            <select
              value={city}
              onChange={e => { setCity(e.target.value); localStorage.setItem(lsKey('islamic_city'), e.target.value); syncToCloud({ city: e.target.value }); }}
              style={{ border: 'none', background: 'transparent', color: '#059669', fontSize: 11, fontWeight: 700, padding: 0, outline: 'none', cursor: 'pointer' }}
            >
              {BD_CITIES.map(c => <option key={c.name} value={c.name}>📍 {c.name}, BD</option>)}
            </select>
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
          <style>{`
            @keyframes hpFloatUp {
              0%, 100% { transform: translateY(0px) scale(1); box-shadow: 0 2px 6px rgba(5,150,105,0.25); }
              50% { transform: translateY(-2.5px) scale(1.06); box-shadow: 0 4px 10px rgba(5,150,105,0.45); }
            }
            @keyframes hpPulseWarn {
              0%, 100% { transform: scale(1); box-shadow: 0 2px 6px rgba(220,38,38,0.25); }
              50% { transform: scale(1.08); box-shadow: 0 4px 10px rgba(220,38,38,0.5); }
            }
          `}</style>
          <button
            type="button"
            onClick={() => setHpModalOpen(true)}
            style={{
              position: 'relative',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 5,
              padding: '5px 10px',
              borderRadius: 999,
              background: hpTickerStatus === 'penalty' ? '#FEF2F2' : hpTickerStatus === 'bonus' ? '#ECFDF5' : '#F8FAFC',
              border: `1px solid ${hpTickerStatus === 'penalty' ? '#FECACA' : hpTickerStatus === 'bonus' ? '#A7F3D0' : '#E2E8F0'}`,
              fontSize: 12,
              fontWeight: 800,
              color: hpTickerStatus === 'penalty' ? '#DC2626' : '#065F46',
              cursor: 'pointer',
              whiteSpace: 'nowrap',
              flexShrink: 0,
              fontVariantNumeric: 'tabular-nums',
            }}
            title="Click for HP Coins Guide & Live Status"
          >
            <span>🪙 {hpCoins.toLocaleString()}</span>
            {hpTickerStatus === 'bonus' && <span style={{ fontSize: 10, color: '#059669' }}>▲</span>}
            {hpTickerStatus === 'penalty' && <span style={{ fontSize: 10, color: '#DC2626' }}>▼</span>}
            {(hpDeltaBadge || hpTickerStatus !== 'idle') && (
              <span
                style={{
                  position: 'absolute',
                  bottom: -10,
                  right: 6,
                  fontSize: 9.5,
                  fontWeight: 800,
                  padding: '0 5px',
                  borderRadius: 999,
                  background: (hpDeltaBadge ? hpDeltaBadge.val >= 0 : hpTickerStatus === 'bonus') ? '#059669' : '#DC2626',
                  color: '#fff',
                  lineHeight: '14px',
                  boxShadow: '0 2px 6px rgba(0,0,0,0.12)',
                  pointerEvents: 'none',
                  animation: (hpDeltaBadge ? hpDeltaBadge.val >= 0 : hpTickerStatus === 'bonus')
                    ? 'hpFloatUp 1.8s ease-in-out infinite'
                    : 'hpPulseWarn 1.4s ease-in-out infinite',
                }}
              >
                {hpDeltaBadge
                  ? (hpDeltaBadge.val >= 0 ? `+${hpDeltaBadge.val}` : hpDeltaBadge.val)
                  : hpTickerStatus === 'bonus'
                    ? '+10/5s'
                    : `-${hpConfig.livePenaltyPer5s * activePendingWaqts.length}/5s`}
              </span>
            )}
          </button>
          <div style={{ textAlign: 'right' }} className="d-none d-sm-block">
            <div style={{ fontWeight: 800, fontSize: 13, color: '#065F46', fontVariantNumeric: 'tabular-nums' }}>{bd.timeStr}</div>
            <div style={{ fontSize: 10, color: '#64748B', fontWeight: 600 }}>GMT+6</div>
          </div>
          <button
            type="button"
            onClick={() => setShowSettings(true)}
            title="ইসলামিক সেটিংস"
            style={{
              border: '1px solid #D1FAE5',
              background: '#ECFDF5',
              color: '#065F46',
              borderRadius: '50%',
              width: 36,
              height: 36,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: 16
            }}
          >
            <i className="bi bi-gear" />
          </button>
        </div>
      </header>

      {/* Live Wakto, Jamat & HP Dashboard Card */}
      {(() => {
        const now = new Date();
        const curMin = now.getHours() * 60 + now.getMinutes();
        const sr = timings?.Sunrise ? timings.Sunrise.split(' ')[0] : '06:15';
        const [srh, srm] = sr.split(':').map(Number);
        const sunriseMin = srh * 60 + srm;
        let curW = null;
        for (let i = 0; i < PRAYERS_META.length; i++) {
          const p = PRAYERS_META[i];
          const nextP = PRAYERS_META[i + 1];
          const rawStart = timings?.[p.key] ? timings[p.key].split(' ')[0] : p.defaultTime;
          const [sh, sm] = rawStart.split(':').map(Number);
          const startMin = sh * 60 + sm;
          let endMin = 23 * 60 + 59;
          if (p.id === 'fajr') endMin = sunriseMin;
          else if (nextP) {
            const rawNext = timings?.[nextP.key] ? timings[nextP.key].split(' ')[0] : nextP.defaultTime;
            const [nh, nm] = rawNext.split(':').map(Number);
            endMin = nh * 60 + nm;
          }
          if (curMin >= startMin && curMin < endMin) {
            curW = { p, startMin, endMin, rawStart, rawEnd: `${String(Math.floor(endMin / 60)).padStart(2, '0')}:${String(endMin % 60).padStart(2, '0')}` };
            break;
          }
        }
        const fmtRem = (m) => (m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m}m`);
        const fajrMeta = PRAYERS_META[0];
        const fajrRawStart = timings?.[fajrMeta.key] ? timings[fajrMeta.key].split(' ')[0] : fajrMeta.defaultTime;
        const [fsh, fsm] = fajrRawStart.split(':').map(Number);
        const fajrStartMin = fsh * 60 + fsm;
        const targetId = curW ? curW.p.id : (curMin < fajrStartMin ? 'fajr' : null);
        const jRaw = targetId && jamatTimes?.[targetId] ? jamatTimes[targetId] : '';
        let jMin = null;
        if (jRaw) {
          const [jh, jm] = jRaw.split(':').map(Number);
          if (!Number.isNaN(jh) && !Number.isNaN(jm)) jMin = jh * 60 + jm;
        }
        const parseMin = (raw, fb) => {
          const [h, m] = (raw || fb).split(' ')[0].split(':').map(Number);
          return (!Number.isNaN(h) && !Number.isNaN(m)) ? h * 60 + m : 0;
        };
        const srMin = parseMin(timings?.Sunrise, '06:15');
        const dhMin = parseMin(timings?.Dhuhr, '12:00');
        const mgMin = parseMin(timings?.Maghrib, '17:30');
        const srEnd = srMin + (Number(forbiddenConfig.sunriseMins) || 15);
        const zwStart = dhMin - (Number(forbiddenConfig.zawalMins) || 10);
        const ssStart = mgMin - (Number(forbiddenConfig.sunsetMins) || 15);
        let forbiddenLabel = null;
        let forbiddenRem = 0;
        if (curMin >= srMin && curMin < srEnd) {
          forbiddenLabel = 'সূর্যোদয় (ইশরাকের আগে)';
          forbiddenRem = srEnd - curMin;
        } else if (curMin >= zwStart && curMin < dhMin) {
          forbiddenLabel = 'দ্বিপ্রহর / যাওয়াল (যোহরের আগে)';
          forbiddenRem = dhMin - curMin;
        } else if (curMin >= ssStart && curMin < mgMin) {
          forbiddenLabel = 'সূর্যাস্ত (মাগরিবের আগে)';
          forbiddenRem = mgMin - curMin;
        }
        return (
          <div style={{ maxWidth: 1100, margin: '10px auto 0', padding: '0 14px' }}>
            <div style={{
              background: '#fff',
              borderRadius: 16,
              border: `1px solid ${hpTickerStatus === 'penalty' ? '#FECACA' : hpTickerStatus === 'bonus' ? '#A7F3D0' : '#D1FAE5'}`,
              padding: '10px 14px',
              boxShadow: '0 4px 14px rgba(6,95,70,0.06)',
              display: 'flex',
              flexDirection: 'column',
              gap: 6,
            }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 6, fontSize: 12 }}>
                <span style={{ fontWeight: 800, color: forbiddenLabel ? '#DC2626' : '#065F46' }}>
                  {forbiddenLabel
                    ? `⛔ সালাতের নিষিদ্ধ সময়: ${forbiddenLabel} • বাকি ${fmtRem(forbiddenRem)}`
                    : curW
                      ? `⏰ ${curW.p.name} (${curW.p.bn}): ${fmt12h(curW.rawStart)} – ${fmt12h(curW.rawEnd)} • বাকি ${fmtRem(curW.endMin - curMin)}`
                      : curMin >= srEnd && curMin < zwStart
                        ? `☀️ ইশরাক / চাশত (নফল) • পরবর্তী ওয়াক্ত: Dhuhr (${fmt12h(timings?.Dhuhr?.split(' ')[0] || '12:00')}) • বাকি ${fmtRem(dhMin - curMin)}`
                        : curMin < fajrStartMin
                          ? `🌙 তাহাজ্জুদ / ফজর অপেক্ষমান • পরবর্তী ওয়াক্ত: Fajr (${fmt12h(fajrRawStart)}) • বাকি ${fmtRem(fajrStartMin - curMin)}`
                          : '🌙 রাতের সময় • পরবর্তী ওয়াক্ত: Fajr'}
                </span>
                {(curW || curMin < fajrStartMin) && (
                  <span style={{ fontWeight: 700, fontSize: 11.5, color: jMin !== null ? '#0F766E' : '#64748B', background: '#F0FDF4', padding: '2px 8px', borderRadius: 999, border: '1px solid #CCFBF1' }}>
                    {jMin !== null
                      ? (curMin < jMin ? `🕌 ${curW ? 'Jamat' : 'Fajr Jamat'}: ${fmt12h(jRaw)} (বাকি ${fmtRem(jMin - curMin)})` : `🕌 ${curW ? 'Jamat' : 'Fajr Jamat'}: ${fmt12h(jRaw)} (সময় হয়েছে)`)
                      : `🕌 ${curW ? 'Jamat' : 'Fajr Jamat'} সময় সেট করা নেই`}
                  </span>
                )}
              </div>
              <div style={{
                fontSize: 11.5,
                fontWeight: 700,
                padding: '6px 10px',
                borderRadius: 10,
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 8,
                flexWrap: 'wrap',
                background: hpTickerStatus === 'penalty' ? '#FEF2F2' : hpTickerStatus === 'bonus' ? '#ECFDF5' : '#F8FAFC',
                color: hpTickerStatus === 'penalty' ? '#991B1B' : hpTickerStatus === 'bonus' ? '#065F46' : '#334155',
              }}>
                <span>
                  {hpTickerStatus === 'penalty'
                    ? `⚠️ ${activePendingWaqts.map(w => w.name).join(', ')} লগ করা হয়নি! প্রতি ৫ সেকেন্ডে -${hpConfig.livePenaltyPer5s * activePendingWaqts.length} HP কাটছে!`
                    : hpTickerStatus === 'bonus'
                      ? `🔥 মাশাআল্লাহ! সময়মতো সালাত লগ করায় প্রতি ৫ সেকেন্ডে +${hpConfig.liveBonusPer5s} HP বাড়ছে!`
                      : `✨ ${curW ? curW.p.name : 'চালু ওয়াক্ত'} সময়মতো লগ করলে +${hpConfig.onTimeBonus} HP বোনাস + প্রতি ৫ সেকেন্ডে +${hpConfig.liveBonusPer5s} HP পাবেন!`}
                </span>
                {hpTickerStatus === 'penalty' && (
                  <button
                    type="button"
                    onClick={() => setSalatPendingModalOpen(true)}
                    style={{ border: 'none', background: '#DC2626', color: '#fff', borderRadius: 8, padding: '3px 10px', fontSize: 11, fontWeight: 800, cursor: 'pointer' }}
                  >
                    Log Now
                  </button>
                )}
              </div>
            </div>
          </div>
        );
      })()}

      {ranksGuideOpen && (
        <div
          style={{ position: 'fixed', inset: 0, zIndex: 1080, background: 'rgba(15,23,42,0.55)', backdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 14 }}
          onClick={() => setRanksGuideOpen(false)}
        >
          <div
            style={{ background: '#fff', borderRadius: 18, maxWidth: 420, width: '100%', maxHeight: '85dvh', overflowY: 'auto', padding: 18, boxShadow: '0 20px 50px rgba(0,0,0,0.25)' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
              <div style={{ fontWeight: 800, fontSize: 16, color: '#065F46' }}>🏅 All 10 Ranks Guide</div>
              <button type="button" onClick={() => setRanksGuideOpen(false)} style={{ border: 'none', background: '#F1F5F9', borderRadius: 8, padding: '4px 10px', fontWeight: 700, cursor: 'pointer' }}>✕</button>
            </div>
            <p style={{ fontSize: 12, color: '#475569', marginBottom: 10 }}>
              প্রতিদিন জামাতে ও সময়মতো সালাত আদায় করে HP পয়েন্ট বাড়ান এবং উপরের Rank আনলক করুন!
            </p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {HP_RANKS.map((r) => {
                const unlocked = hpCoins >= r.min;
                const isCur = rankInfo.cur.lv === r.lv;
                return (
                  <div
                    key={r.lv}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      padding: '8px 10px',
                      borderRadius: 10,
                      fontSize: 12,
                      background: isCur ? '#ECFDF5' : unlocked ? '#F8FAFC' : '#F1F5F9',
                      border: isCur ? '1.5px solid #059669' : '1px solid #E2E8F0',
                      opacity: unlocked ? 1 : 0.65,
                    }}
                  >
                    <span style={{ fontWeight: 700, color: '#0F172A' }}>
                      {r.icon} Lv.{r.lv} {r.name} <span style={{ color: '#64748B', fontWeight: 500 }}>({r.bn})</span>
                    </span>
                    <span style={{ fontWeight: 800, fontSize: 11, color: isCur ? '#059669' : unlocked ? '#0F172A' : '#64748B' }}>
                      {isCur ? '⭐ Current' : unlocked ? '✔ Unlocked' : `${r.min.toLocaleString()}+ HP`}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {celebration && (
        <div
          style={{ position: 'fixed', inset: 0, zIndex: 1100, background: 'rgba(6,78,59,0.88)', backdropFilter: 'blur(6px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}
          onClick={() => setCelebration(null)}
        >
          <style>{`
            @keyframes duoPop {
              0% { transform: scale(0.35); opacity: 0; }
              65% { transform: scale(1.14); opacity: 1; }
              100% { transform: scale(1); opacity: 1; }
            }
          `}</style>
          <div
            style={{ background: '#fff', borderRadius: 24, maxWidth: 340, width: '100%', padding: '28px 20px', textAlign: 'center', boxShadow: '0 25px 60px rgba(0,0,0,0.35)', animation: 'duoPop 0.55s cubic-bezier(0.22, 1, 0.36, 1)' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ fontSize: 56, lineHeight: 1, marginBottom: 10 }}>{celebration.icon}</div>
            <div style={{ fontWeight: 900, fontSize: 20, color: '#059669', marginBottom: 4 }}>{celebration.title}</div>
            <div style={{ fontWeight: 700, fontSize: 15, color: '#0F172A', marginBottom: 16 }}>{celebration.subtitle}</div>
            <button
              type="button"
              onClick={() => setCelebration(null)}
              style={{ width: '100%', border: 'none', background: 'linear-gradient(135deg, #10B981, #059669)', color: '#fff', borderRadius: 12, padding: '10px 16px', fontSize: 14, fontWeight: 800, cursor: 'pointer' }}
            >
              Continue 🚀
            </button>
          </div>
        </div>
      )}

      {hpModalOpen && (
        <div
          style={{ position: 'fixed', inset: 0, zIndex: 1050, background: 'rgba(15,23,42,0.55)', backdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 14 }}
          onClick={() => setHpModalOpen(false)}
        >
          <div
            style={{ background: '#fff', borderRadius: 18, maxWidth: 440, width: '100%', maxHeight: '88dvh', overflowY: 'auto', padding: 18, boxShadow: '0 20px 50px rgba(0,0,0,0.2)' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
              <div style={{ fontWeight: 800, fontSize: 16, color: '#065F46' }}>🪙 HP Coins — {hpCoins.toLocaleString()} HP</div>
              <button type="button" onClick={() => setHpModalOpen(false)} style={{ border: 'none', background: '#F1F5F9', borderRadius: 8, padding: '4px 10px', fontWeight: 700, cursor: 'pointer' }}>✕</button>
            </div>

            {/* Live Status */}
            <div style={{
              padding: 12, borderRadius: 12, marginBottom: 12, fontSize: 12.5,
              background: hpTickerStatus === 'penalty' ? '#FEF2F2' : hpTickerStatus === 'bonus' ? '#ECFDF5' : '#F8FAFC',
              border: `1px solid ${hpTickerStatus === 'penalty' ? '#FECACA' : hpTickerStatus === 'bonus' ? '#A7F3D0' : '#E2E8F0'}`,
              color: hpTickerStatus === 'penalty' ? '#991B1B' : hpTickerStatus === 'bonus' ? '#065F46' : '#334155',
            }}>
              <div style={{ fontWeight: 800, marginBottom: 4 }}>
                {hpTickerStatus === 'penalty' ? `🔴 Decreasing (-${hpConfig.livePenaltyPer5s * activePendingWaqts.length} HP / 5s)` : hpTickerStatus === 'bonus' ? `🟢 Increasing (+${hpConfig.liveBonusPer5s} HP / 5s)` : '⚪ Idle (0 HP / 5s)'}
              </div>
              <div>
                {hpTickerStatus === 'penalty'
                  ? `আগের ওয়াক্ত লগ করা হয়নি: ${activePendingWaqts.map(w => w.name).join(', ')}। পয়েন্ট কাটা বন্ধ করতে এখনই লগ করুন!`
                  : hpTickerStatus === 'bonus'
                    ? 'আপনি চালু ওয়াক্ত সময়মতো লগ করেছেন! লাইভ HP পয়েন্ট বাড়ছে।'
                    : `চালু ওয়াক্ত সময়মতো (জামাত বা একাকী) লগ করলে প্রতি ৫ সেকেন্ডে +${hpConfig.liveBonusPer5s} HP বোনাস পাবেন।`}
              </div>
              {hpTickerStatus === 'penalty' && (
                <button
                  type="button"
                  onClick={() => { setHpModalOpen(false); setSalatPendingModalOpen(true); }}
                  style={{ marginTop: 8, border: 'none', background: '#DC2626', color: '#fff', borderRadius: 8, padding: '5px 12px', fontSize: 12, fontWeight: 700, cursor: 'pointer' }}
                >
                  Log Pending Salat Now
                </button>
              )}
            </div>

            {/* Rank & Progress (Clickable) */}
            <button
              type="button"
              onClick={() => setRanksGuideOpen(true)}
              style={{ width: '100%', textAlign: 'left', background: '#F8FAFC', border: '1px solid #E2E8F0', borderRadius: 12, padding: 12, marginBottom: 12, fontSize: 12, cursor: 'pointer' }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                <span style={{ fontWeight: 800, color: '#0F172A' }}>
                  {rankInfo.cur.icon} Lv.{rankInfo.cur.lv} {rankInfo.cur.name} <span style={{ color: '#64748B', fontWeight: 600 }}>({rankInfo.cur.bn})</span>
                </span>
                <span style={{ fontSize: 11, fontWeight: 700, color: '#059669' }}>
                  All Ranks →
                </span>
              </div>
              <div style={{ height: 8, background: '#E2E8F0', borderRadius: 999, overflow: 'hidden', marginBottom: 4 }}>
                <div style={{ width: `${rankInfo.pct}%`, height: '100%', background: 'linear-gradient(90deg, #10B981, #059669)', borderRadius: 999, transition: 'width 0.4s ease' }} />
              </div>
              <div style={{ fontSize: 11, color: '#64748B' }}>
                {rankInfo.next
                  ? `আর মাত্র ${(rankInfo.next.min - hpCoins).toLocaleString()} HP বাকি ${rankInfo.next.icon} ${rankInfo.next.name} হতে!`
                  : '✨ সর্বোচ্চ Rank অর্জিত হয়েছে!'}
              </div>
            </button>

            {/* Achievements (32 Monthly, Dynamic & Clickable) */}
            {(() => {
              const mStats = { jamat: 0, total: 0, perfectDays: 0, byWaqt: { fajr: 0, dhuhr: 0, asr: 0, maghrib: 0, isha: 0 } };
              Object.entries(salatHistory || {}).forEach(([dKey, dayObj]) => {
                if (!dKey.startsWith(curMonthKey) || !dayObj) return;
                let dayDone = 0;
                PRAYERS_META.forEach((p) => {
                  const st = getStatus(dayObj[p.id]);
                  if (st === 'jamat' || st === 'alone' || dayObj[p.id]?.isQazaRecovered) {
                    dayDone += 1;
                    mStats.total += 1;
                    if (mStats.byWaqt[p.id] !== undefined) mStats.byWaqt[p.id] += 1;
                  }
                  if (st === 'jamat') mStats.jamat += 1;
                });
                if (dayDone >= 5) mStats.perfectDays += 1;
              });

              const achs = [
                ...[1, 5, 10, 20, 35, 50, 75, 100].map((n) => ({
                  icon: '🕌', title: `Jamat ${n}`,
                  desc: `এই মাসে ${n} ওয়াক্ত জামাতে পড়ুন (${mStats.jamat}/${n})`,
                  ok: mStats.jamat >= n,
                })),
                ...[5, 15, 30, 50, 75, 100, 125, 150].map((n) => ({
                  icon: '📿', title: `Salat ${n}`,
                  desc: `এই মাসে মোট ${n} ওয়াক্ত সালাত পড়ুন (${mStats.total}/${n})`,
                  ok: mStats.total >= n,
                })),
                ...[1, 3, 7, 15, 25].map((n) => ({
                  icon: '🌟', title: `${n} Perfect Day${n > 1 ? 's' : ''}`,
                  desc: `এই মাসে ${n} দিন ৫ ওয়াক্ত পূর্ণ করুন (${mStats.perfectDays}/${n})`,
                  ok: mStats.perfectDays >= n,
                })),
                ...[
                  ['fajr', '🌅', 'Fajr Master'],
                  ['dhuhr', '☀️', 'Zuhr Regular'],
                  ['asr', '🌤️', 'Asr Guardian'],
                  ['maghrib', '🌇', 'Maghrib Devoted'],
                  ['isha', '🌙', 'Isha Watch'],
                ].map(([id, icon, title]) => ({
                  icon, title,
                  desc: `এই মাসে ১০+ ওয়াক্ত ${id.toUpperCase()} পড়ুন (${mStats.byWaqt[id]}/10)`,
                  ok: mStats.byWaqt[id] >= 10,
                })),
                ...[3, 7, 14].map((n) => ({
                  icon: '🔥', title: `${n}-Day Streak`,
                  desc: `টানা ${n} দিন ৫ ওয়াক্ত সালাত পড়ুন (${salatStreaks?.grandStreak || 0}/${n})`,
                  ok: (salatStreaks?.grandStreak || 0) >= n,
                })),
                ...[10000, 35000, 75000].map((n) => ({
                  icon: '💎', title: `${n / 1000}k HP`,
                  desc: `${n.toLocaleString()}+ HP পয়েন্ট অর্জন করুন (${hpCoins.toLocaleString()}/${n.toLocaleString()})`,
                  ok: hpCoins >= n,
                })),
              ];

              return (
                <>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                    <span style={{ fontWeight: 800, fontSize: 13, color: '#0F172A' }}>🏆 Monthly Achievements ({curMonthKey})</span>
                    <span style={{ fontSize: 11, fontWeight: 700, color: '#059669' }}>{claimedAchs.length}/{achs.length}</span>
                  </div>
                  <div style={{
                    padding: '6px 10px',
                    borderRadius: 10,
                    marginBottom: 8,
                    fontSize: 11,
                    fontWeight: 700,
                    background: claimedAchs.length >= 26 ? '#ECFDF5' : '#FEF2F2',
                    border: `1px solid ${claimedAchs.length >= 26 ? '#A7F3D0' : '#FECACA'}`,
                    color: claimedAchs.length >= 26 ? '#065F46' : '#991B1B',
                  }}>
                    {claimedAchs.length >= 26
                      ? '🎉 মাশাআল্লাহ! ২৬+ Achievement পূর্ণ হয়েছে — মাস শেষে +৫০% HP বোনাস পাবেন!'
                      : `⚠️ মাস শেষে ৫০% HP কাটা এড়াতে (এবং +৫০% বোনাস পেতে) কমপক্ষে ২৬টি Achievement পূর্ণ করুন! (আর বাকি: ${26 - claimedAchs.length}টি)`}
                  </div>
                  {lockedAchInfo && (
                    <div style={{ background: '#F1F5F9', border: '1px solid #CBD5E1', borderRadius: 10, padding: '7px 10px', marginBottom: 8, fontSize: 11.5, color: '#334155', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                      <span>🔒 <b>{lockedAchInfo.title}:</b> {lockedAchInfo.desc}</span>
                      <button type="button" onClick={() => setLockedAchInfo(null)} style={{ border: 'none', background: 'transparent', fontWeight: 800, cursor: 'pointer', color: '#64748B' }}>✕</button>
                    </div>
                  )}
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(125px, 1fr))', gap: 6, marginBottom: 12, maxHeight: 190, overflowY: 'auto', paddingRight: 2 }}>
                    {achs.map((a) => {
                      const isClaimed = claimedAchs.includes(a.title);
                      const canClaim = a.ok && !isClaimed;
                      return (
                        <button
                          key={a.title}
                          type="button"
                          onClick={() => {
                            if (canClaim) {
                              setLockedAchInfo(null);
                              const nextClaimed = [...claimedAchs, a.title];
                              setClaimedAchs(nextClaimed);
                              try { localStorage.setItem(lsKey(`islamic_claimed_achs_${curMonthKey}`), JSON.stringify(nextClaimed)); } catch {}
                              const ts = Date.now();
                              hpUpdatedAtRef.current = ts;
                              setHpCoins((prev) => {
                                const nextHp = prev + 250;
                                try {
                                  localStorage.setItem(lsKey('islamic_hp_coins'), String(nextHp));
                                  localStorage.setItem(lsKey('islamic_hp_updated_at'), String(ts));
                                } catch {}
                                syncToCloud({ hpCoins: nextHp, hpUpdatedAt: ts, [`claimedAchs_${curMonthKey}`]: nextClaimed });
                                return nextHp;
                              });
                              try { playTone('success'); } catch {}
                              setCelebration({
                                icon: a.icon,
                                title: `🎁 ${a.title} Claimed! (+250 HP)`,
                                subtitle: a.desc,
                              });
                            } else if (isClaimed) {
                              setLockedAchInfo(null);
                              try { playTone('click'); } catch {}
                              setCelebration({
                                icon: a.icon,
                                title: `✔ ${a.title} (Claimed)`,
                                subtitle: a.desc,
                              });
                            } else {
                              try { playTone('click'); } catch {}
                              setLockedAchInfo({ title: a.title, desc: a.desc });
                            }
                          }}
                          style={{
                            padding: '6px 8px',
                            borderRadius: 10,
                            fontSize: 11,
                            fontWeight: 700,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: 4,
                            background: canClaim ? '#FEF3C7' : isClaimed ? '#ECFDF5' : '#F1F5F9',
                            border: canClaim ? '1.5px solid #F59E0B' : `1px solid ${isClaimed ? '#A7F3D0' : '#E2E8F0'}`,
                            color: canClaim ? '#92400E' : isClaimed ? '#065F46' : '#94A3B8',
                            opacity: a.ok ? 1 : 0.72,
                            cursor: 'pointer',
                            textAlign: 'left',
                          }}
                        >
                          <span>{a.icon} {a.title}</span>
                          <span style={{ fontSize: 10 }}>{canClaim ? '🎁' : isClaimed ? '✔' : '🔒'}</span>
                        </button>
                      );
                    })}
                  </div>
                </>
              );
            })()}

            {/* Full Guide */}
            <div style={{ fontWeight: 800, fontSize: 13, marginBottom: 6, color: '#0F172A' }}>📘 HP Coins Guide</div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr auto', gap: '4px 12px', fontSize: 12, background: '#F8FAFC', padding: 10, borderRadius: 12, marginBottom: 12 }}>
              <span>🕌 জামাতে সালাত</span><strong style={{ color: '#059669' }}>+{hpConfig.jamatPoints.toLocaleString()} HP</strong>
              <span>🧎 একাকী সালাত</span><strong style={{ color: '#059669' }}>+{hpConfig.ekakiPoints.toLocaleString()} HP</strong>
              <span>⏰ On-Time ওয়াক্ত বোনাস</span><strong style={{ color: '#059669' }}>+{hpConfig.onTimeBonus.toLocaleString()} HP</strong>
              <span>🔄 কাজা সালাত</span><strong style={{ color: '#D97706' }}>+{hpConfig.kazaPoints.toLocaleString()} HP</strong>
              <span>❌ মিসড সালাত</span><strong style={{ color: '#DC2626' }}>{hpConfig.missedPenalty.toLocaleString()} HP</strong>
              <span>⚡ Active On-Time Ticker</span><strong style={{ color: '#059669' }}>+{hpConfig.liveBonusPer5s} / 5s</strong>
              <span>⚠️ আগের ওয়াক্ত লগ না করলে</span><strong style={{ color: '#DC2626' }}>-{hpConfig.livePenaltyPer5s} / 5s প্রতিটি</strong>
            </div>

            {/* Tips & Tricks */}
            <div style={{ fontWeight: 800, fontSize: 13, marginBottom: 6, color: '#0F172A' }}>💡 Tips & Tricks</div>
            <ul style={{ margin: '0 0 12px 18px', padding: 0, fontSize: 12, color: '#475569', lineHeight: 1.55 }}>
              <li><b>জামাতে</b> নামাজ পড়ে চালু ওয়াক্তে লগ করলে <b>+{(hpConfig.jamatPoints + hpConfig.onTimeBonus).toLocaleString()} HP</b> + <b>+{hpConfig.liveBonusPer5s}/5s</b> পাবেন।</li>
              <li>পেন্ডিং ওয়াক্ত দেখা দিলে সাথে সাথে লগ করুন, তাহলে <b>-{hpConfig.livePenaltyPer5s}/5s</b> কাটা বন্ধ হবে।</li>
              <li>অ্যাপ বন্ধ বা ব্যাকগ্রাউন্ডে থাকলেও সময়ের সাথে HP (রাত ১২:০০টা পর্যন্ত) হিসাব হবে।</li>
            </ul>

            {/* Motivation */}
            <div style={{ background: 'linear-gradient(135deg, #ECFDF5, #F0FDF4)', border: '1px solid #A7F3D0', borderRadius: 12, padding: 10, fontSize: 12, color: '#065F46', fontStyle: 'italic' }}>
              &ldquo;নিশ্চয়ই মুমিনদের ওপর নামাজ নির্ধারিত সময়ে ফরজ করা হয়েছে।&rdquo; — <b>Quran 4:103</b>
            </div>
          </div>
        </div>
      )}

      <div style={{ maxWidth: 1060, margin: '0 auto', padding: '14px' }}>
        <div className="row g-3">
          {/* Desktop Permanent Left Sidebar */}
          <div className="col-12 col-lg-3 d-none d-lg-block">
            <div style={{ position: 'sticky', top: 76, background: '#fff', border: '1px solid #D1FAE5', borderRadius: 16, padding: '12px', boxShadow: '0 4px 15px rgba(5,150,105,0.05)', display: 'flex', flexDirection: 'column', gap: 0 }}>
              <div style={{ fontSize: 11, fontWeight: 800, color: '#059669', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: 10, paddingLeft: 4 }}>
                🕌 নেভিগেশন মেনু
              </div>

              {/* Quick Salat Status Widget */}
              <div style={{ background: 'linear-gradient(135deg, #ECFDF5, #F0FDF4)', borderRadius: 12, padding: '10px 12px', marginBottom: 10, border: '1px solid #A7F3D0' }}>
                <div style={{ fontSize: 10, fontWeight: 800, color: '#059669', marginBottom: 7, textTransform: 'uppercase', letterSpacing: '0.4px' }}>
                  📊 আজকের সালাত
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-around' }}>
                  <div style={{ textAlign: 'center' }}>
                    <div style={{ fontSize: 20, fontWeight: 800, color: '#059669', lineHeight: 1.1 }}>{jamatToday}</div>
                    <div style={{ fontSize: 10, color: '#065F46', fontWeight: 700 }}>🕌 জামাত</div>
                  </div>
                  <div style={{ textAlign: 'center' }}>
                    <div style={{ fontSize: 20, fontWeight: 800, color: '#2563EB', lineHeight: 1.1 }}>{aloneToday}</div>
                    <div style={{ fontSize: 10, color: '#1E40AF', fontWeight: 700 }}>🧍 একাকী</div>
                  </div>
                  <div style={{ textAlign: 'center' }}>
                    <div style={{ fontSize: 20, fontWeight: 800, color: missedToday > 0 ? '#EF4444' : '#94A3B8', lineHeight: 1.1 }}>{missedToday}</div>
                    <div style={{ fontSize: 10, color: missedToday > 0 ? '#B91C1C' : '#94A3B8', fontWeight: 700 }}>❌ মিস</div>
                  </div>
                </div>
                <div style={{ height: 5, borderRadius: 5, background: '#E2E8F0', overflow: 'hidden', marginTop: 8, display: 'flex' }}>
                  <div style={{ width: `${(jamatToday / 5) * 100}%`, background: '#10B981', transition: 'width 0.4s' }} />
                  <div style={{ width: `${(aloneToday / 5) * 100}%`, background: '#3B82F6', transition: 'width 0.4s' }} />
                  <div style={{ width: `${(missedToday / 5) * 100}%`, background: '#EF4444', transition: 'width 0.4s' }} />
                </div>
                <div style={{ fontSize: 10, color: '#64748B', marginTop: 5, textAlign: 'center' }}>
                  {5 - jamatToday - aloneToday - missedToday > 0
                    ? `⏳ ${5 - jamatToday - aloneToday - missedToday}টি ওয়াক্ত বাকি`
                    : '✅ সব ওয়াক্ত রিভিউ সম্পন্ন'}
                </div>
              </div>

              {/* Pending Salat Review Alert */}
              {activePendingWaqts.length > 0 && (
                <button
                  type="button"
                  onClick={() => { setSalatPendingModalOpen(true); playTone('click'); }}
                  style={{
                    width: '100%',
                    padding: '9px 12px',
                    borderRadius: 12,
                    border: '1px solid #FCA5A5',
                    background: '#FEF2F2',
                    color: '#DC2626',
                    fontWeight: 700,
                    fontSize: 12,
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 7,
                    marginBottom: 10,
                    textAlign: 'left'
                  }}
                >
                  <i className="bi bi-exclamation-triangle-fill" style={{ fontSize: 14 }} />
                  <span style={{ flex: 1 }}>{activePendingWaqts.length}টি ওয়াক্ত রিভিউ বাকি</span>
                  <span className="badge bg-danger text-white" style={{ fontSize: 10 }}>{activePendingWaqts.length}</span>
                </button>
              )}

              {/* Nav Tabs */}
              <div className="d-flex flex-column gap-1">
                {[
                  { id: 'daily', label: 'সালাত ও ওয়াক্ত', icon: 'bi-clock-fill', badge: `${jamatToday}/৫` },
                  { id: 'qaza', label: 'কাযা ট্র্যাকার', icon: 'bi-arrow-counterclockwise', badge: missedLog.filter(m => !m.recovered).length || null, badgeDanger: true },
                  { id: 'tasbih', label: 'ডিজিটাল তাসবিহ', icon: 'bi-fingerprint' },
                  { id: 'dua', label: 'দোয়া ও মুনাজাত', icon: 'bi-journal-bookmark-fill', badge: customDuas.length || null },
                  { id: 'advisor', label: 'লাইভ আমল ও মিজান', icon: 'bi-stars' },
                  { id: 'report', label: 'ড্যাশবোর্ড রিপোর্ট', icon: 'bi-bar-chart-fill' }
                ].map(t => {
                  const isActive = activeTab === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => { setActiveTab(t.id); playTone('click'); }}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        padding: '10px 12px',
                        borderRadius: 12,
                        border: isActive ? '1px solid #10B981' : '1px solid transparent',
                        background: isActive ? '#ECFDF5' : '#F8FAFC',
                        color: isActive ? '#065F46' : '#475569',
                        fontSize: 13,
                        fontWeight: 700,
                        cursor: 'pointer',
                        textAlign: 'left'
                      }}
                    >
                      <div className="d-flex align-items-center gap-2">
                        <i className={`bi ${t.icon}`} style={{ fontSize: 16, color: isActive ? '#059669' : '#64748B' }} />
                        <span>{t.label}</span>
                      </div>
                      {t.badge && (
                        <span className={`badge rounded-pill ${t.badgeDanger ? 'bg-danger text-white' : 'bg-success-subtle text-success'}`} style={{ fontSize: 10 }}>
                          {t.badge}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              {/* Recent Activity Log */}
              {Object.keys(salatHistory).filter(k => Object.values(salatHistory[k] || {}).some(v => getStatus(v))).sort().reverse().slice(0, 3).length > 0 && (
                <div style={{ marginTop: 12, borderTop: '1px solid #E2E8F0', paddingTop: 10 }}>
                  <div style={{ fontSize: 10, fontWeight: 800, color: '#64748B', marginBottom: 7, textTransform: 'uppercase', letterSpacing: '0.4px' }}>
                    🕐 সাম্প্রতিক আমল
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                    {Object.keys(salatHistory)
                      .filter(k => Object.values(salatHistory[k] || {}).some(v => getStatus(v)))
                      .sort().reverse().slice(0, 3)
                      .map(dKey => {
                        const day = salatHistory[dKey] || {};
                        const jCount = Object.values(day).filter(v => getStatus(v) === 'jamat').length;
                        const aCount = Object.values(day).filter(v => getStatus(v) === 'alone').length;
                        const mCount = Object.values(day).filter(v => getStatus(v) === 'missed').length;
                        const isSelected = selectedDate === dKey;
                        return (
                          <div
                            key={dKey}
                            onClick={() => { setSelectedDate(dKey); setActiveTab('daily'); playTone('click'); }}
                            style={{
                              padding: '6px 9px',
                              borderRadius: 8,
                              background: isSelected ? '#ECFDF5' : '#F8FAFC',
                              border: isSelected ? '1px solid #A7F3D0' : '1px solid #E2E8F0',
                              cursor: 'pointer',
                              fontSize: 11,
                              display: 'flex',
                              justifyContent: 'space-between',
                              alignItems: 'center'
                            }}
                          >
                            <span style={{ color: '#475569', fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>
                              {dKey === bd.todayKey ? '📅 আজ' : dKey.slice(5).replace('-', '/')}
                            </span>
                            <div style={{ display: 'flex', gap: 5, alignItems: 'center' }}>
                              {jCount > 0 && <span style={{ color: '#059669', fontWeight: 700 }}>🕌{jCount}</span>}
                              {aCount > 0 && <span style={{ color: '#2563EB', fontWeight: 700 }}>🧍{aCount}</span>}
                              {mCount > 0 && <span style={{ color: '#EF4444', fontWeight: 700 }}>❌{mCount}</span>}
                            </div>
                          </div>
                        );
                      })
                    }
                  </div>
                </div>
              )}

              {/* Qaza Footer Badge */}
              {Object.values(qazaUmri).reduce((a, b) => a + (Number(b) || 0), 0) > 0 && (
                <button
                  type="button"
                  onClick={() => { setActiveTab('qaza'); playTone('click'); }}
                  style={{
                    marginTop: 10,
                    width: '100%',
                    padding: '8px 10px',
                    borderRadius: 10,
                    background: '#FEF2F2',
                    border: '1px solid #FECACA',
                    fontSize: 11,
                    color: '#DC2626',
                    fontWeight: 700,
                    textAlign: 'center',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 6
                  }}
                >
                  <i className="bi bi-arrow-counterclockwise" />
                  মোট কাযা: {Object.values(qazaUmri).reduce((a, b) => a + (Number(b) || 0), 0)} ওয়াক্ত বাকি
                </button>
              )}
            </div>
          </div>

          {/* Main Content Area */}
          <div className="col-12 col-lg-9">
            {/* Mobile Current Tab Bar */}
            <div className="d-lg-none d-flex align-items-center justify-content-between p-2.5 bg-white rounded-3 border mb-3" style={{ borderColor: '#D1FAE5' }}>
              <div className="d-flex align-items-center gap-2">
                <span className="badge bg-success-subtle text-success py-1 px-2 fw-bold" style={{ fontSize: 11 }}>
                  বর্তমান ট্যাব
                </span>
                <span className="fw-bold text-dark" style={{ fontSize: 13 }}>
                  {activeTab === 'daily' && 'সালাত ও ওয়াক্ত'}
                  {activeTab === 'qaza' && 'কাযা ট্র্যাকার'}
                  {activeTab === 'tasbih' && 'ডিজিটাল তাসবিহ'}
                  {activeTab === 'dua' && 'দোয়া ও মুনাজাত'}
                  {activeTab === 'advisor' && 'লাইভ আমল ও মিজান'}
                  {activeTab === 'report' && 'ড্যাশবোর্ড রিপোর্ট'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setSidebarOpen(true)}
                className="btn btn-sm btn-success fw-bold px-2.5 py-1 rounded-pill"
                style={{ fontSize: 11.5, background: '#059669', borderColor: '#059669' }}
              >
                <i className="bi bi-grid-fill me-1" />
                মেনু
              </button>
            </div>
        {/* Smart Salat Streak & Consistency Calendar (Full on 'daily', Compact Mini-Strip on other tabs) */}
        {activeTab === 'daily' ? (
        <div style={{
          background: '#FFFFFF',
          borderRadius: 16,
          padding: '14px 16px',
          marginBottom: 14,
          border: '1px solid #D1FAE5',
          boxShadow: '0 4px 15px rgba(5,150,105,0.06)'
        }}>
          {/* Top Bar: Grand Streak Header */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <div style={{
                width: 42,
                height: 42,
                borderRadius: '50%',
                background: 'linear-gradient(135deg, #FEF3C7 0%, #FDE68A 100%)',
                border: '1px solid #F59E0B',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: 20
              }}>
                🔥
              </div>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <span style={{ fontSize: 18, fontWeight: 900, color: '#B45309', letterSpacing: '-0.3px' }}>
                    {salatStreaks.grandStreak} দিন
                  </span>
                  <span style={{ fontSize: 10.5, background: '#ECFDF5', color: '#065F46', border: '1px solid #A7F3D0', padding: '2px 8px', borderRadius: 20, fontWeight: 700 }}>
                    ধারাবাহিক সালাত স্ট্রিক
                  </span>
                </div>
                <div style={{ fontSize: 11, color: '#64748B', marginTop: 1 }}>
                  {salatStreaks.todayDone 
                    ? '🎉 মাশাআল্লাহ! আজকের ৫/৫ ওয়াক্ত সম্পন্ন' 
                    : salatStreaks.todayHasMiss
                    ? '⚠️ কাযা বাকি আছে — কাযা আদায় করে স্ট্রিক রক্ষা করুন'
                    : 'আজকের ৫ ওয়াক্ত সম্পন্ন করে স্ট্রিক ধরে রাখুন'}
                </div>
              </div>
            </div>

            <div style={{ textAlign: 'right', display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={() => { setShowNekiModal(true); playTone('click'); }}
                style={{
                  border: '1px solid #A7F3D0',
                  background: 'linear-gradient(135deg, #ECFDF5, #D1FAE5)',
                  color: '#065F46',
                  borderRadius: 20,
                  padding: '3px 10px',
                  fontSize: 11,
                  fontWeight: 800,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 4
                }}
              >
                ✨ {nekiStats.total} নেকি
              </button>
              <button
                type="button"
                onClick={() => { setShowNekiModal(true); playTone('click'); }}
                style={{
                  border: `1px solid ${nekiStats.totalGunah > 0 ? '#FECACA' : '#A7F3D0'}`,
                  background: nekiStats.totalGunah > 0 ? '#FEF2F2' : '#ECFDF5',
                  color: nekiStats.totalGunah > 0 ? '#DC2626' : '#059669',
                  borderRadius: 20,
                  padding: '3px 10px',
                  fontSize: 11,
                  fontWeight: 800,
                  cursor: 'pointer'
                }}
              >
                {nekiStats.totalGunah > 0 ? `⚠️ ${nekiStats.totalGunah} গুনাহ` : '🛡️ ০ গুনাহ'}
              </button>
              <span className="badge rounded-pill" style={{ background: '#FEF3C7', color: '#B45309', fontSize: 10.5, border: '1px solid #FDE68A' }}>
                {nekiStats.level.name}
              </span>
            </div>
          </div>

          {/* 5 Individual Waqt Streak Pills (Light Theme) */}
          <div style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(5, 1fr)',
            gap: 6,
            marginBottom: 12
          }}>
            {[
              { id: 'fajr', name: 'ফজর', icon: '🌅' },
              { id: 'dhuhr', name: new Date(selectedDate).getDay() === 5 ? "জুমু'আ" : 'যোহর', icon: '☀️' },
              { id: 'asr', name: 'আসর', icon: '🌤️' },
              { id: 'maghrib', name: 'মাগরিব', icon: '🌇' },
              { id: 'isha', name: 'এশা', icon: '🌙' }
            ].map(w => {
              const count = salatStreaks.waqtStreaks[w.id] || 0;
              const jamatCount = salatStreaks.jamatStreaks?.[w.id] || 0;
              const entry = todayLog[w.id];
              const st = getStatus(entry);
              const isQaza = entry?.isQazaRecovered === true;
              const isDone = st === 'jamat' || st === 'alone' || isQaza;
              const isMissed = st === 'missed' && !isQaza;

              const badge = isQaza
                ? { text: '⏳ কাযা', color: '#D97706', bg: '#FFFBEB', border: '#FDE68A' }
                : st === 'jamat'
                ? { text: '🕌 জামাত', color: '#059669', bg: '#ECFDF5', border: '#A7F3D0' }
                : st === 'alone'
                ? { text: '🤲 একাকী', color: '#0284C7', bg: '#F0F9FF', border: '#BAE6FD' }
                : isMissed
                ? { text: '❌ মিসড', color: '#DC2626', bg: '#FEF2F2', border: '#FECACA' }
                : null;

              return (
                <div
                  key={w.id}
                  style={{
                    background: badge ? badge.bg : '#F8FAFC',
                    border: `1px solid ${badge ? badge.border : '#E2E8F0'}`,
                    borderRadius: 10,
                    padding: '6px 2px',
                    textAlign: 'center'
                  }}
                >
                  <div style={{ fontSize: 13, marginBottom: 2 }}>{w.icon}</div>
                  <div style={{ fontSize: 10, color: isDone ? '#065F46' : isMissed ? '#991B1B' : '#64748B', fontWeight: 700 }}>{w.name}</div>
                  <div style={{ fontSize: 14, fontWeight: 900, color: count > 0 ? '#059669' : '#94A3B8', lineHeight: 1.2 }}>
                    {count}d
                  </div>
                  {jamatCount > 0 && (
                    <div style={{ fontSize: 8.5, color: '#047857', fontWeight: 700, lineHeight: 1.1 }}>
                      🕌 {jamatCount}d
                    </div>
                  )}
                  {badge && (
                    <div style={{ fontSize: 8.5, color: badge.color, fontWeight: 800, marginTop: 2 }}>
                      {badge.text}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* 14-Day Consistency Heatmap / Calendar Strip (Light Theme) */}
          <div style={{ borderTop: '1px solid #F1F5F9', paddingTop: 10 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
              <span style={{ fontSize: 10.5, fontWeight: 800, color: '#475569', textTransform: 'uppercase', letterSpacing: '0.4px' }}>
                📅 বিগত ১৪ দিনের সালাত কন্সিস্টেন্সি
              </span>
              <span style={{ fontSize: 10, color: '#64748B' }}>৫ ওয়াক্ত সম্পন্ন = গাঢ় সবুজ</span>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(36px, 1fr))', gap: 5 }}>
              {(() => {
                const today = new Date(bd.todayKey + 'T00:00:00');
                const days = [];
                for (let i = 13; i >= 0; i--) {
                  const d = new Date(today);
                  d.setDate(d.getDate() - i);
                  const y = d.getFullYear();
                  const m = String(d.getMonth() + 1).padStart(2, '0');
                  const dayNum = String(d.getDate()).padStart(2, '0');
                  const dKey = `${y}-${m}-${dayNum}`;
                  const s = salatHistory[dKey] || {};
                  const waqts = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'];
                  const prayedCount = waqts.filter(w => {
                    const st = typeof s[w] === 'object' ? s[w]?.status : s[w];
                    return st === 'jamat' || st === 'alone' || s[w]?.isQazaRecovered;
                  }).length;
                  const missedCount = waqts.filter(w => {
                    const st = typeof s[w] === 'object' ? s[w]?.status : s[w];
                    return st === 'missed' && !s[w]?.isQazaRecovered;
                  }).length;
                  const isFull = prayedCount === 5;
                  const isToday = dKey === bd.todayKey;
                  const isSelected = dKey === selectedDate;
                  days.push({ dKey, dayNum, prayedCount, missedCount, isFull, isToday, isSelected });
                }
                return days.map(d => {
                  const bg = d.isFull
                    ? '#059669'
                    : d.prayedCount >= 3
                    ? '#34D399'
                    : d.prayedCount > 0
                    ? '#FDE68A'
                    : d.missedCount > 0
                    ? '#FECACA'
                    : '#F1F5F9';
                  const border = d.isSelected
                    ? '2px solid #047857'
                    : d.isToday
                    ? '1.5px dashed #059669'
                    : '1px solid #E2E8F0';
                  return (
                    <button
                      type="button"
                      key={d.dKey}
                      onClick={() => { setSelectedDate(d.dKey); playTone('click'); }}
                      title={`${d.dKey}: ${d.prayedCount}/5 ওয়াক্ত সম্পন্ন${d.missedCount > 0 ? ` (${d.missedCount} মিসড)` : ''}`}
                      style={{
                        minHeight: 36,
                        borderRadius: 8,
                        background: bg,
                        border: border,
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        justifyContent: 'center',
                        cursor: 'pointer',
                        padding: '2px 0',
                        color: d.isFull ? '#fff' : d.missedCount > 0 && d.prayedCount === 0 ? '#991B1B' : '#334155',
                        boxShadow: d.isSelected ? '0 2px 8px rgba(5,150,105,0.35)' : 'none',
                        transform: d.isSelected ? 'scale(1.05)' : 'none',
                        transition: 'transform 0.15s ease, box-shadow 0.15s ease'
                      }}
                    >
                      <span style={{ fontSize: 10, fontWeight: 800, lineHeight: 1.1 }}>
                        {parseInt(d.dayNum, 10)}{d.isToday ? '•' : ''}
                      </span>
                      <span style={{ fontSize: 8, fontWeight: 700, opacity: 0.85, lineHeight: 1.1 }}>
                        {d.prayedCount}/5
                      </span>
                    </button>
                  );
                });
              })()}
            </div>
          </div>

          {/* Lifetime Salat Summary & Visual Breakdown */}
          {(() => {
            const waqts = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'];
            let fullDays = 0, totalPrayed = 0, totalJamat = 0, totalAlone = 0, totalMissed = 0, totalKazaAday = 0;

            Object.values(salatHistory || {}).forEach(dayLog => {
              if (!dayLog || typeof dayLog !== 'object') return;
              let dayPrayed = 0;
              waqts.forEach(w => {
                const entry = dayLog[w];
                if (!entry) return;
                const st = typeof entry === 'object' ? entry.status : entry;
                const isKaza = typeof entry === 'object' && entry.isQazaRecovered === true;
                if (isKaza) {
                  totalKazaAday++;
                  totalPrayed++;
                  dayPrayed++;
                } else if (st === 'jamat') {
                  totalJamat++;
                  totalPrayed++;
                  dayPrayed++;
                } else if (st === 'alone') {
                  totalAlone++;
                  totalPrayed++;
                  dayPrayed++;
                } else if (st === 'missed') {
                  totalMissed++;
                }
              });
              if (dayPrayed === 5) fullDays++;
            });

            const totalLogged = totalPrayed + totalMissed;
            const jamatPct = totalPrayed > 0 ? Math.round((totalJamat / totalPrayed) * 100) : 0;
            const pJamat = totalLogged > 0 ? (totalJamat / totalLogged) * 100 : 0;
            const pAlone = totalLogged > 0 ? (totalAlone / totalLogged) * 100 : 0;
            const pKaza = totalLogged > 0 ? (totalKazaAday / totalLogged) * 100 : 0;
            const pMiss = totalLogged > 0 ? (totalMissed / totalLogged) * 100 : 0;

            return (
              <div style={{ borderTop: '1px solid #F1F5F9', paddingTop: 10, marginTop: 10 }}>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(110px, 1fr))', gap: 6, marginBottom: 8 }}>
                  <div style={{ background: '#ECFDF5', border: '1px solid #A7F3D0', borderRadius: 10, padding: '7px 8px', textAlign: 'center' }}>
                    <div style={{ fontSize: 10, fontWeight: 700, color: '#065F46' }}>🏆 ৫/৫ ওয়াক্ত দিন</div>
                    <div style={{ fontSize: 16, fontWeight: 900, color: '#059669' }}>{fullDays}</div>
                  </div>
                  <div style={{ background: '#F0F9FF', border: '1px solid #BAE6FD', borderRadius: 10, padding: '7px 8px', textAlign: 'center' }}>
                    <div style={{ fontSize: 10, fontWeight: 700, color: '#0369A1' }}>🕌 মোট আদায়</div>
                    <div style={{ fontSize: 16, fontWeight: 900, color: '#0284C7', lineHeight: 1.1 }}>{totalPrayed}</div>
                    <div style={{ fontSize: 9, fontWeight: 700, color: '#059669' }}>{jamatPct}% জামাতে</div>
                  </div>
                  <div style={{ background: '#FEF2F2', border: '1px solid #FECACA', borderRadius: 10, padding: '7px 8px', textAlign: 'center' }}>
                    <div style={{ fontSize: 10, fontWeight: 700, color: '#991B1B' }}>❌ মোট মিস</div>
                    <div style={{ fontSize: 16, fontWeight: 900, color: '#DC2626' }}>{totalMissed}</div>
                  </div>
                  <div style={{ background: '#FFFBEB', border: '1px solid #FDE68A', borderRadius: 10, padding: '7px 8px', textAlign: 'center' }}>
                    <div style={{ fontSize: 10, fontWeight: 700, color: '#B45309' }}>⏳ কাযা আদায়</div>
                    <div style={{ fontSize: 16, fontWeight: 900, color: '#D97706' }}>{totalKazaAday}</div>
                  </div>
                </div>

                {totalLogged > 0 && (
                  <div>
                    <div style={{ display: 'flex', height: 7, borderRadius: 6, overflow: 'hidden', background: '#F1F5F9' }}>
                      {pJamat > 0 && <div style={{ width: `${pJamat}%`, background: '#059669' }} title={`জামাত: ${totalJamat}`} />}
                      {pAlone > 0 && <div style={{ width: `${pAlone}%`, background: '#0284C7' }} title={`একাকী: ${totalAlone}`} />}
                      {pKaza > 0 && <div style={{ width: `${pKaza}%`, background: '#D97706' }} title={`কাযা আদায়: ${totalKazaAday}`} />}
                      {pMiss > 0 && <div style={{ width: `${pMiss}%`, background: '#DC2626' }} title={`মিসড: ${totalMissed}`} />}
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6, marginTop: 4, fontSize: 9.5, fontWeight: 700, color: '#64748B' }}>
                      <span>🟢 জামাত: {totalJamat}</span>
                      <span>🔵 একাকী: {totalAlone}</span>
                      <span>🟡 কাযা: {totalKazaAday}</span>
                      <span>🔴 মিস: {totalMissed}</span>
                    </div>
                  </div>
                )}
              </div>
            );
          })()}
        </div>
        ) : (
        <div style={{
          background: '#FFFFFF',
          borderRadius: 12,
          padding: '8px 12px',
          marginBottom: 12,
          border: '1px solid #D1FAE5',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 8,
          fontSize: 12,
          fontWeight: 700,
          boxShadow: '0 2px 8px rgba(5,150,105,0.05)'
        }}>
          <span style={{ color: '#B45309' }}>🔥 {salatStreaks.grandStreak} দিন স্ট্রিক</span>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <button
              type="button"
              onClick={() => { setShowNekiModal(true); playTone('click'); }}
              style={{ border: '1px solid #A7F3D0', background: '#ECFDF5', color: '#065F46', borderRadius: 14, padding: '2px 8px', fontSize: 11, fontWeight: 800, cursor: 'pointer' }}
            >
              ✨ {nekiStats.total}
            </button>
            <button
              type="button"
              onClick={() => { setShowNekiModal(true); playTone('click'); }}
              style={{
                border: `1px solid ${nekiStats.totalGunah > 0 ? '#FECACA' : '#A7F3D0'}`,
                background: nekiStats.totalGunah > 0 ? '#FEF2F2' : '#ECFDF5',
                color: nekiStats.totalGunah > 0 ? '#DC2626' : '#059669',
                borderRadius: 14, padding: '2px 8px', fontSize: 11, fontWeight: 800, cursor: 'pointer'
              }}
            >
              {nekiStats.totalGunah > 0 ? `⚠️ ${nekiStats.totalGunah}` : '🛡️ ০'}
            </button>
            <span style={{ color: '#059669' }}>🕌 আজ: {jamatToday + aloneToday}/৫</span>
            {missedLog.filter(m => !m.recovered).length > 0 && (
              <span style={{ color: '#DC2626' }}>⏳ কাযা: {missedLog.filter(m => !m.recovered).length}</span>
            )}
          </div>
        </div>
        )}

        {/* Triple Calendar Card: English + Arabic Hijri + Bangla */}
        <div style={{ background: '#fff', border: '1px solid #D1FAE5', borderRadius: 16, padding: '14px 16px', marginBottom: 14, boxShadow: '0 4px 15px rgba(5,150,105,0.06)' }}>
          <div style={{ fontSize: 11, fontWeight: 700, color: '#059669', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: 4 }}>আজকের তারিখ (বাংলাদেশ)</div>
          <div style={{ fontSize: 15, fontWeight: 800, color: '#0F172A' }}>📅 {bd.engDate}</div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px 14px', marginTop: 6, fontSize: 13.5, fontWeight: 700, alignItems: 'center', fontFamily: "'Hind Siliguri', 'Noto Sans Bengali', sans-serif" }}>
            <span style={{ color: '#D97706' }}>🌙 {bd.hijriDate}</span>
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4, background: '#FEF3C7', borderRadius: 8, padding: '2px 6px' }}>
              {[-1, 0, 1].map(off => (
                <button
                  key={off}
                  type="button"
                  onClick={() => {
                    setHijriOffset(off);
                    localStorage.setItem(lsKey('islamic_hijri_offset'), String(off));
                    syncToCloud({ hijriOffset: off });
                  }}
                  style={{
                    border: 'none',
                    borderRadius: 6,
                    padding: '2px 6px',
                    fontSize: 10,
                    fontWeight: 800,
                    cursor: 'pointer',
                    background: hijriOffset === off ? '#D97706' : 'transparent',
                    color: hijriOffset === off ? '#fff' : '#B45309'
                  }}
                >
                  {off === 0 ? 'Auto' : off > 0 ? '+1d' : '-1d'}
                </button>
              ))}
            </div>
            <span style={{ color: '#059669' }}>🌿 {bd.banglaDate}</span>
          </div>
        </div>

        {/* Friday Special Dua Hour Alert (Active on Friday from Asr to Maghrib) */}
        {(() => {
          const isFriday = new Date(selectedDate).getDay() === 5;
          if (!isFriday || !timings) return null;
          const asrRaw = timings?.Asr ? timings.Asr.split(' ')[0] : '15:35';
          const maghribRaw = timings?.Maghrib ? timings.Maghrib.split(' ')[0] : '17:15';
          const [ah, am] = asrRaw.split(':');
          const [mh, mm] = maghribRaw.split(':');
          const asrMin = parseInt(ah, 10) * 60 + parseInt(am, 10);
          const maghribMin = parseInt(mh, 10) * 60 + parseInt(mm, 10);
          const now = new Date();
          const currentMin = now.getHours() * 60 + now.getMinutes();
          const isDuaWindow = currentMin >= asrMin && currentMin < maghribMin && selectedDate === bd.todayKey;

          return isDuaWindow ? (
            <div style={{ background: 'linear-gradient(135deg, #FEF3C7 0%, #FDE68A 100%)', border: '2px solid #F59E0B', borderRadius: 16, padding: '12px 16px', marginBottom: 14, boxShadow: '0 4px 20px rgba(245,158,11,0.25)', animation: 'pulse 2s infinite' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
          <style>{`
            @keyframes hpFloatUp {
              0%, 100% { transform: translateY(0px) scale(1); box-shadow: 0 2px 6px rgba(5,150,105,0.25); }
              50% { transform: translateY(-2.5px) scale(1.06); box-shadow: 0 4px 10px rgba(5,150,105,0.45); }
            }
            @keyframes hpPulseWarn {
              0%, 100% { transform: scale(1); box-shadow: 0 2px 6px rgba(220,38,38,0.25); }
              50% { transform: scale(1.08); box-shadow: 0 4px 10px rgba(220,38,38,0.5); }
            }
          `}</style>
          <button
            type="button"
            onClick={() => setHpModalOpen(true)}
            style={{
              position: 'relative',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 5,
              padding: '5px 10px',
              borderRadius: 999,
              background: hpTickerStatus === 'penalty' ? '#FEF2F2' : hpTickerStatus === 'bonus' ? '#ECFDF5' : '#F8FAFC',
              border: `1px solid ${hpTickerStatus === 'penalty' ? '#FECACA' : hpTickerStatus === 'bonus' ? '#A7F3D0' : '#E2E8F0'}`,
              fontSize: 12,
              fontWeight: 800,
              color: hpTickerStatus === 'penalty' ? '#DC2626' : '#065F46',
              cursor: 'pointer',
              whiteSpace: 'nowrap',
              flexShrink: 0,
              fontVariantNumeric: 'tabular-nums',
            }}
            title="Click for HP Coins Guide & Live Status"
          >
            <span>🪙 {hpCoins.toLocaleString()}</span>
            {hpTickerStatus === 'bonus' && <span style={{ fontSize: 10, color: '#059669' }}>▲</span>}
            {hpTickerStatus === 'penalty' && <span style={{ fontSize: 10, color: '#DC2626' }}>▼</span>}
            {(hpDeltaBadge || hpTickerStatus !== 'idle') && (
              <span
                style={{
                  position: 'absolute',
                  bottom: -10,
                  right: 6,
                  fontSize: 9.5,
                  fontWeight: 800,
                  padding: '0 5px',
                  borderRadius: 999,
                  background: (hpDeltaBadge ? hpDeltaBadge.val >= 0 : hpTickerStatus === 'bonus') ? '#059669' : '#DC2626',
                  color: '#fff',
                  lineHeight: '14px',
                  boxShadow: '0 2px 6px rgba(0,0,0,0.12)',
                  pointerEvents: 'none',
                  animation: (hpDeltaBadge ? hpDeltaBadge.val >= 0 : hpTickerStatus === 'bonus')
                    ? 'hpFloatUp 1.8s ease-in-out infinite'
                    : 'hpPulseWarn 1.4s ease-in-out infinite',
                }}
              >
                {hpDeltaBadge
                  ? (hpDeltaBadge.val >= 0 ? `+${hpDeltaBadge.val}` : hpDeltaBadge.val)
                  : hpTickerStatus === 'bonus'
                    ? '+10/5s'
                    : `-${hpConfig.livePenaltyPer5s * activePendingWaqts.length}/5s`}
              </span>
            )}
          </button>
                  <span style={{ fontSize: 20 }}>🤲</span>
                  <div>
                    <span style={{ fontWeight: 800, fontSize: 13.5, color: '#92400E' }}>জুমু'আর বিশেষ দোয়া কবুলের মুহূর্ত (আসর - মাগরিব)</span>
                    <div style={{ fontSize: 11, color: '#78350F', fontWeight: 600 }}>রাসূলুল্লাহ ﷺ বলেছেন: জুমু'আর দিনে এমন একটি মুহূর্ত রয়েছে যাতে বান্দা যা চায় আল্লাহ তা দান করেন। বেশি বেশি দোয়া ও ইস্তিগফার করুন।</div>
                  </div>
                </div>
                <span className="badge rounded-pill bg-warning text-dark fw-bold px-2 py-1" style={{ fontSize: 11 }}>
                  চলমান ওয়াক্ত ⏳
                </span>
              </div>
            </div>
          ) : null;
        })()}

        {/* Top Prominent Dua Section (Dedicated Dua Tab) */}
        {activeTab === 'dua' && (
        <div style={{ background: 'linear-gradient(135deg, #FFFBEB 0%, #ECFDF5 100%)', border: '1px solid #FDE68A', borderRadius: 16, padding: '14px 16px', marginBottom: 14, boxShadow: '0 4px 15px rgba(217,119,6,0.06)' }}>
          {/* Row 1: Category badge + Counter + Action buttons */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 8 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <span style={{ fontSize: 11, fontWeight: 800, color: '#B45309', background: '#FEF3C7', padding: '3px 8px', borderRadius: 8 }}>
                🤲 {activeDuas.length > 0 ? (dua.catLabel || dua.cat.toUpperCase()) : 'দোয়া'}
              </span>
              <span style={{ fontSize: 11, color: '#059669', fontWeight: 700 }}>
                ({activeDuas.length > 0 ? (duaIdx % activeDuas.length) + 1 : 0}/{activeDuas.length})
              </span>
            </div>
            <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
              <button
                type="button"
                onClick={handleCopyDua}
                title="দোয়া কপি করুন"
                style={{ background: '#fff', border: '1px solid #CBD5E1', borderRadius: 8, padding: '4px 8px', fontSize: 11, fontWeight: 700, color: copiedDua ? '#059669' : '#475569', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 4 }}
              >
                <i className={`bi ${copiedDua ? 'bi-check-lg' : 'bi-clipboard'}`} />
                <span className="d-none d-sm-inline">{copiedDua ? 'কপি হয়েছে' : 'কপি'}</span>
              </button>
              <button
                type="button"
                onClick={() => { setDuaIdx(i => i + 1); playTone('click'); }}
                style={{ background: '#059669', border: 'none', color: '#fff', borderRadius: 8, padding: '4px 10px', fontSize: 11, fontWeight: 700, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 4 }}
              >
                <span>পরের দোয়া</span>
                <i className="bi bi-arrow-right" />
              </button>
            </div>
          </div>

          {/* Row 2: Full-width Unbreakable Title */}
          <div style={{ fontSize: 15, fontWeight: 800, color: '#B45309', marginBottom: 10, lineHeight: 1.4 }}>
            {dua.title}
          </div>

          {/* Row 3: Category Filter Pills + Add Dua button */}
          <div style={{ display: 'flex', gap: 4, overflowX: 'auto', paddingBottom: 6, marginBottom: 12, alignItems: 'center' }}>
            <button
              type="button"
              onClick={() => setShowAddDua(true)}
              style={{
                border: '1px dashed #059669',
                borderRadius: 12,
                padding: '3px 8px',
                fontSize: 10.5,
                fontWeight: 700,
                cursor: 'pointer',
                whiteSpace: 'nowrap',
                background: '#ECFDF5',
                color: '#065F46',
                display: 'flex',
                alignItems: 'center',
                gap: 4
              }}
            >
              <i className="bi bi-plus-lg" />
              <span>দোয়া যোগ</span>
            </button>
            {[
              { id: 'all', label: 'সব দোয়া' },
              { id: 'hidayat', label: '🌿 হিদায়াত' },
              { id: 'relief', label: '🛡️ পেরেশানি' },
              { id: 'forgive', label: '🤲 মাগফিরাত' },
              { id: 'parents', label: '👨‍👩‍👧 মা-বাবা' },
              { id: 'kalyan', label: '✨ কল্যাণ' },
              ...customDuas.filter(d => d.catLabel).map(d => ({ id: d.cat, label: `⭐ ${d.catLabel}` }))
            ].reduce((acc, curr) => (acc.some(x => x.id === curr.id) ? acc : [...acc, curr]), []).map(cat => (
              <button
                key={cat.id}
                type="button"
                onClick={() => { setDuaCategory(cat.id); setDuaIdx(0); playTone('click'); }}
                style={{
                  border: 'none',
                  borderRadius: 12,
                  padding: '3px 9px',
                  fontSize: 10.5,
                  fontWeight: 700,
                  cursor: 'pointer',
                  whiteSpace: 'nowrap',
                  background: duaCategory === cat.id ? '#D97706' : '#fff',
                  color: duaCategory === cat.id ? '#fff' : '#64748B',
                  boxShadow: '0 1px 3px rgba(0,0,0,0.05)'
                }}
              >
                {cat.label}
              </button>
            ))}
          </div>

          {/* Dua Content */}
          {dua.ar && (
            <div style={{ fontSize: 18, fontWeight: 700, textAlign: 'right', color: '#0F172A', marginBottom: 8, lineHeight: 1.7, direction: 'rtl', fontFamily: "'Amiri', 'Traditional Arabic', serif" }}>
              {dua.ar}
            </div>
          )}
          <div style={{ fontSize: 13, color: '#334155', lineHeight: 1.5, marginBottom: 4, fontWeight: 600 }}>
            {dua.bn}
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 8, paddingTop: 6, borderTop: '1px dashed #FDE68A' }}>
            <div style={{ fontSize: 11, color: '#059669', fontWeight: 700 }}>
              📖 {dua.ref}
            </div>
            {dua.id && (
              <div style={{ display: 'flex', gap: 6 }}>
                <button
                  type="button"
                  onClick={() => startEditDua(dua)}
                  style={{ border: 'none', background: '#FEF3C7', color: '#B45309', borderRadius: 6, padding: '2px 8px', fontSize: 11, fontWeight: 700, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 3 }}
                >
                  <i className="bi bi-pencil" />
                  <span>এডিট</span>
                </button>
                <button
                  type="button"
                  onClick={() => setDuaToDelete(dua)}
                  style={{ border: 'none', background: '#FEE2E2', color: '#DC2626', borderRadius: 6, padding: '2px 8px', fontSize: 11, fontWeight: 700, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 3 }}
                >
                  <i className="bi bi-trash" />
                  <span>মুছুন</span>
                </button>
              </div>
            )}
          </div>
        </div>
        )}

        {/* Date Selector & Past Navigation Bar */}
        {activeTab !== 'dua' && (
        <div style={{ background: '#fff', border: '1px solid #D1FAE5', borderRadius: 14, padding: '8px 12px', marginBottom: 14, display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, boxShadow: '0 2px 8px rgba(0,0,0,0.02)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <button
              type="button"
              onClick={() => changeDateBy(-1)}
              style={{ border: '1px solid #E2E8F0', background: '#F8FAFC', borderRadius: 8, width: 32, height: 32, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#065F46' }}
            >
              <i className="bi bi-chevron-left" />
            </button>
            <input
              type="date"
              value={selectedDate}
              max={bd.todayKey}
              onChange={e => {
                if (e.target.value && e.target.value <= bd.todayKey) {
                  setSelectedDate(e.target.value);
                }
              }}
              style={{ border: '1px solid #CBD5E1', borderRadius: 8, padding: '4px 8px', fontSize: 13, fontWeight: 700, color: '#1E293B', outline: 'none' }}
            />
            <button
              type="button"
              onClick={() => changeDateBy(1)}
              disabled={selectedDate >= bd.todayKey}
              style={{
                border: '1px solid #E2E8F0',
                background: selectedDate >= bd.todayKey ? '#F1F5F9' : '#F8FAFC',
                borderRadius: 8,
                width: 32,
                height: 32,
                cursor: selectedDate >= bd.todayKey ? 'not-allowed' : 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: selectedDate >= bd.todayKey ? '#94A3B8' : '#065F46',
                opacity: selectedDate >= bd.todayKey ? 0.4 : 1
              }}
            >
              <i className="bi bi-chevron-right" />
            </button>
          </div>
          {selectedDate !== bd.todayKey && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <span style={{ fontSize: 11, background: '#FEF3C7', color: '#B45309', padding: '3px 8px', borderRadius: 6, fontWeight: 700 }}>
                পূর্বের তারিখ এন্ট্রি
              </span>
              <button
                type="button"
                onClick={() => setSelectedDate(bd.todayKey)}
                style={{
                  border: 'none',
                  background: '#059669',
                  color: '#fff',
                  borderRadius: 8,
                  padding: '5px 12px',
                  fontSize: 11,
                  fontWeight: 700,
                  cursor: 'pointer'
                }}
              >
                আজকে ফিরে যান
              </button>
            </div>
          )}
        </div>
        )}

        {/* Navigation Tabs - Hidden in favor of Sidebar */}
        <div className="d-none">
          {[
            { id: 'daily', label: '🕌 সালাত ও ওয়াক্ত', icon: 'bi-clock' },
            { id: 'qaza', label: '⏳ কাযা ট্র্যাকার', icon: 'bi-arrow-counterclockwise' },
            { id: 'tasbih', label: '🤲 তাসবিহ', icon: 'bi-fingerprint' },
            { id: 'dua', label: '🤲 দোয়া', icon: 'bi-journal-bookmark' },
            { id: 'advisor', label: '✨ লাইভ আমল ও মিজান', icon: 'bi-stars' },
            { id: 'report', label: '📊 ড্যাশবোর্ড রিপোর্ট', icon: 'bi-graph-up' }
          ].map(t => (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              style={{
                flex: '1 0 auto',
                padding: '9px 10px',
                borderRadius: 12,
                border: activeTab === t.id ? '1px solid #10B981' : '1px solid #E2E8F0',
                background: activeTab === t.id ? '#059669' : '#fff',
                color: activeTab === t.id ? '#fff' : '#475569',
                fontSize: 12,
                fontWeight: 700,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 5,
                whiteSpace: 'nowrap',
                boxShadow: activeTab === t.id ? '0 2px 8px rgba(5,150,105,0.2)' : 'none'
              }}
            >
              <span>{t.label}</span>
            </button>
          ))}
        </div>

        {activeTab === 'daily' && (
          <>
            {/* Priority Qaza Alert Banner */}
            {missedLog.filter(m => !m.recovered).length > 0 && (
              <div style={{
                background: 'linear-gradient(135deg, #FEF2F2 0%, #FFFBEB 100%)',
                border: '1.5px solid #FCA5A5',
                borderRadius: 14,
                padding: '10px 14px',
                marginBottom: 12,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: 8,
                boxShadow: '0 3px 10px rgba(220,38,38,0.08)'
              }}>
                <div style={{ flex: '1 1 200px' }}>
                  <div style={{ fontSize: 12.5, fontWeight: 800, color: '#991B1B' }}>
                    ⏳ আপনার {missedLog.filter(m => !m.recovered).length}টি কাযা নামাজ বাকি আছে!
                  </div>
                  <div style={{ fontSize: 11, color: '#B45309', fontWeight: 600 }}>
                    আজকের নামাজের সাথে অন্তত ১টি কাযা আদায় করে ঋণমুক্ত ও স্ট্রিক শক্তিশালী করুন।
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => { setActiveTab('qaza'); playTone('click'); }}
                  style={{
                    border: 'none',
                    background: '#DC2626',
                    color: '#fff',
                    borderRadius: 10,
                    padding: '6px 12px',
                    fontSize: 11.5,
                    fontWeight: 800,
                    cursor: 'pointer',
                    whiteSpace: 'nowrap',
                    boxShadow: '0 2px 6px rgba(220,38,38,0.25)'
                  }}
                >
                  এখনই আদায় করুন →
                </button>
              </div>
            )}
            {/* Salat Report Dashboard (Interactive Mini Visualized Card -> Navigates to 'report') */}
            <div
              onClick={() => { setActiveTab('report'); playTone('click'); }}
              style={{
                background: 'linear-gradient(135deg, #FFFFFF 0%, #F8FAFC 100%)',
                border: '1px solid #D1FAE5',
                borderRadius: 16,
                padding: '14px 16px',
                marginBottom: 14,
                boxShadow: '0 4px 15px rgba(5,150,105,0.06)',
                cursor: 'pointer',
                transition: 'transform 0.15s ease, box-shadow 0.15s ease'
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <span style={{ fontSize: 16 }}>📊</span>
                  <span style={{ fontWeight: 800, fontSize: 14, color: '#065F46' }}>সালাত রিপোর্ট ড্যাশবোর্ড</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 4, background: '#ECFDF5', padding: '4px 10px', borderRadius: 20, border: '1px solid #A7F3D0', color: '#059669', fontSize: 11, fontWeight: 700 }}>
                  <span>পূর্ণাঙ্গ রিপোর্ট</span>
                  <i className="bi bi-arrow-right" style={{ fontSize: 12 }} />
                </div>
              </div>

              {/* 4 Summary Stats */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 6, marginBottom: 10 }}>
                <div style={{ background: '#ECFDF5', border: '1px solid #A7F3D0', borderRadius: 10, padding: '7px 4px', textAlign: 'center' }}>
                  <div style={{ fontSize: 17, fontWeight: 800, color: '#059669', lineHeight: 1.1 }}>{jamatToday}</div>
                  <div style={{ fontSize: 10, fontWeight: 700, color: '#065F46', marginTop: 2 }}>🕌 জামাত</div>
                </div>
                <div style={{ background: '#EFF6FF', border: '1px solid #BFDBFE', borderRadius: 10, padding: '7px 4px', textAlign: 'center' }}>
                  <div style={{ fontSize: 17, fontWeight: 800, color: '#2563EB', lineHeight: 1.1 }}>{aloneToday}</div>
                  <div style={{ fontSize: 10, fontWeight: 700, color: '#1E40AF', marginTop: 2 }}>🧍 একাকী</div>
                </div>
                <div style={{ background: '#FEF2F2', border: '1px solid #FECACA', borderRadius: 10, padding: '7px 4px', textAlign: 'center' }}>
                  <div style={{ fontSize: 17, fontWeight: 800, color: missedToday > 0 ? '#DC2626' : '#94A3B8', lineHeight: 1.1 }}>{missedToday}</div>
                  <div style={{ fontSize: 10, fontWeight: 700, color: missedToday > 0 ? '#991B1B' : '#94A3B8', marginTop: 2 }}>❌ মিস</div>
                </div>
                <div style={{ background: '#F8FAFC', border: '1px solid #E2E8F0', borderRadius: 10, padding: '7px 4px', textAlign: 'center' }}>
                  <div style={{ fontSize: 17, fontWeight: 800, color: '#64748B', lineHeight: 1.1 }}>{pendingToday}</div>
                  <div style={{ fontSize: 10, fontWeight: 700, color: '#475569', marginTop: 2 }}>⏳ বাকি</div>
                </div>
              </div>

              {/* Multi-segmented Progress Bar */}
              <div style={{ height: 6, borderRadius: 6, background: '#E2E8F0', overflow: 'hidden', display: 'flex', marginBottom: 10 }}>
                <div style={{ width: `${(jamatToday / 5) * 100}%`, background: '#10B981', transition: 'width 0.3s' }} />
                <div style={{ width: `${(aloneToday / 5) * 100}%`, background: '#3B82F6', transition: 'width 0.3s' }} />
                <div style={{ width: `${(missedToday / 5) * 100}%`, background: '#EF4444', transition: 'width 0.3s' }} />
              </div>

              {/* Waqt Mini Visual Badges (Fajr to Isha status) */}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 4, background: '#F8FAFC', padding: '6px 8px', borderRadius: 10, border: '1px solid #F1F5F9' }}>
                {PRAYERS_META.map(p => {
                  const rawVal = todayLog[p.id];
                  const st = getStatus(rawVal);
                  const isJumuah = new Date(selectedDate).getDay() === 5 && p.id === 'dhuhr';
                  const title = isJumuah ? "জুমু'আ" : p.bn;
                  const bg = st === 'jamat' ? '#ECFDF5' : st === 'alone' ? '#EFF6FF' : st === 'missed' ? '#FEF2F2' : '#FFFFFF';
                  const border = st === 'jamat' ? '#A7F3D0' : st === 'alone' ? '#BFDBFE' : st === 'missed' ? '#FECACA' : '#E2E8F0';
                  const color = st === 'jamat' ? '#059669' : st === 'alone' ? '#2563EB' : st === 'missed' ? '#DC2626' : '#94A3B8';
                  const icon = st === 'jamat' ? '🕌' : st === 'alone' ? '🧍' : st === 'missed' ? '❌' : '⏳';

                  return (
                    <div
                      key={p.id}
                      style={{
                        flex: 1,
                        background: bg,
                        border: `1px solid ${border}`,
                        borderRadius: 7,
                        padding: '3px 2px',
                        textAlign: 'center',
                        fontSize: 10.5,
                        fontWeight: 700,
                        color: color
                      }}
                    >
                      <div>{title}</div>
                      <div style={{ fontSize: 11, marginTop: 1 }}>{icon}</div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Location-wise Prayer Times + Custom Jamat Time + Jamat/Alone Tracker */}
            <div style={{ background: '#fff', border: '1px solid #E2E8F0', borderRadius: 16, padding: '14px 16px', marginBottom: 14, boxShadow: '0 2px 10px rgba(0,0,0,0.03)' }}>
              <div style={{ fontWeight: 800, fontSize: 14, color: '#065F46', marginBottom: 10 }}>
                🕰️ নামাজের সময়সূচী ও জামাত সেটআপ ({city})
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {PRAYERS_META.map(p => {
                  const waqtTime = timings?.[p.key] ? timings[p.key].split(' ')[0] : p.defaultTime;
                  const jTime = jamatTimes[p.id];
                  const entry = todayLog[p.id];
                  const st = getStatus(entry);
                  const isQaza = entry?.isQazaRecovered === true;
                  const markedAt = typeof entry === 'object' ? entry?.markedAt : null;
                  const markedTimeStr = markedAt
                    ? new Date(markedAt).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true })
                    : '';
                  const isFriday = new Date(selectedDate).getDay() === 5;
                  const isJumuah = isFriday && p.id === 'dhuhr';
                  const prayerTitle = isJumuah ? "জুমু'আ" : p.bn;

                  const rowTheme = isQaza
                    ? { bg: '#FFFBEB', border: '#FDE68A', accent: '#D97706', iconColor: '#D97706', badgeText: '⏳ কাযা আদায়', badgeBg: '#FEF3C7', badgeColor: '#B45309' }
                    : st === 'jamat'
                    ? { bg: '#ECFDF5', border: '#A7F3D0', accent: '#059669', iconColor: '#059669', badgeText: '✔ জামাত', badgeBg: '#D1FAE5', badgeColor: '#065F46' }
                    : st === 'alone'
                    ? { bg: '#F0F9FF', border: '#BAE6FD', accent: '#0284C7', iconColor: '#0284C7', badgeText: '✔ একাকী', badgeBg: '#E0F2FE', badgeColor: '#0369A1' }
                    : st === 'missed'
                    ? { bg: '#FEF2F2', border: '#FECACA', accent: '#DC2626', iconColor: '#DC2626', badgeText: '❌ মিসড', badgeBg: '#FEE2E2', badgeColor: '#991B1B' }
                    : isJumuah
                    ? { bg: '#FFFBEB', border: '#FDE68A', accent: '#F59E0B', iconColor: '#D97706', badgeText: null }
                    : { bg: '#F8FAFC', border: '#E2E8F0', accent: null, iconColor: '#64748B', badgeText: null };

                  return (
                    <div
                      key={p.id}
                      style={{
                        padding: '10px 12px',
                        borderRadius: 12,
                        border: `1px solid ${rowTheme.border}`,
                        borderLeft: rowTheme.accent ? `4px solid ${rowTheme.accent}` : `1px solid ${rowTheme.border}`,
                        background: rowTheme.bg,
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        flexWrap: 'wrap',
                        gap: 8,
                        transition: 'all 0.2s ease'
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <i className={`bi ${isJumuah ? 'bi-star-fill text-warning' : p.icon}`} style={{ fontSize: 17, color: rowTheme.iconColor }} />
                        <div>
                          <div style={{ fontWeight: 700, fontSize: 14, display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
                            <span>{prayerTitle}</span>
                            {isJumuah && <span className="badge bg-warning text-dark" style={{ fontSize: 10 }}>মুবারক</span>}
                            <span style={{ fontSize: 12, color: '#64748B', fontWeight: 600 }}>({fmt12h(waqtTime)})</span>
                            {rowTheme.badgeText && (
                              <span style={{ fontSize: 10, fontWeight: 800, padding: '2px 7px', borderRadius: 10, background: rowTheme.badgeBg, color: rowTheme.badgeColor }}>
                                {rowTheme.badgeText}
                              </span>
                            )}
                          </div>
                          <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginTop: 2 }}>
                            <button
                              type="button"
                              onClick={() => { setEditingJamat(p.id); setJamatInput(jTime || waqtTime); }}
                              style={{ background: 'transparent', border: 'none', padding: 0, fontSize: 11, color: '#D97706', fontWeight: 700, cursor: 'pointer' }}
                            >
                              {jTime ? `🕌 ${isJumuah ? "জুমু'আ" : "জামাত"}: ${fmt12h(jTime)} ✏️` : `+ ${isJumuah ? "জুমু'আর" : "জামাতের"} সময় সেট করুন`}
                            </button>
                            {markedTimeStr && (
                              <span style={{ fontSize: 10, color: '#64748B', fontWeight: 600 }}>
                                • লগ: {markedTimeStr}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                      <div style={{ display: 'flex', gap: 6 }}>
                        <button
                          type="button"
                          onClick={() => setPrayerStatus(p.id, 'jamat')}
                          style={{
                            padding: '5px 10px', borderRadius: 8, border: '1px solid #A7F3D0',
                            background: st === 'jamat' ? '#059669' : '#fff',
                            color: st === 'jamat' ? '#fff' : '#065F46',
                            fontSize: 11, fontWeight: 700, cursor: 'pointer',
                            boxShadow: st === 'jamat' ? '0 2px 6px rgba(5,150,105,0.25)' : 'none'
                          }}
                        >
                          {st === 'jamat' ? '✔ ' : ''}{isJumuah ? "🕌 জুমু'আ জামাত" : '🕌 জামাত'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setPrayerStatus(p.id, 'alone')}
                          style={{
                            padding: '5px 10px', borderRadius: 8, border: '1px solid #BFDBFE',
                            background: st === 'alone' && !isQaza ? '#0284C7' : '#fff',
                            color: st === 'alone' && !isQaza ? '#fff' : '#1E40AF',
                            fontSize: 11, fontWeight: 700, cursor: 'pointer',
                            boxShadow: st === 'alone' && !isQaza ? '0 2px 6px rgba(2,132,199,0.25)' : 'none'
                          }}
                        >
                          {st === 'alone' && !isQaza ? '✔ ' : ''}{isJumuah ? '🧍 একাকী যোহর' : '🧍 একাকী'}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (st === 'missed') {
                              setPrayerStatus(p.id, 'missed');
                            } else {
                              setSelectedMissedWaqt({ ...p, bn: isJumuah ? "জুমু'আ (যোহর কাযা)" : p.bn });
                              setManualMissedReason('😴 ঘুম থেকে উঠতে পারিনি');
                              setManualCustomReason('');
                            }
                          }}
                          style={{
                            padding: '5px 10px', borderRadius: 8, border: '1px solid #FECACA',
                            background: st === 'missed' ? '#DC2626' : '#fff',
                            color: st === 'missed' ? '#fff' : '#991B1B',
                            fontSize: 11, fontWeight: 700, cursor: 'pointer',
                            boxShadow: st === 'missed' ? '0 2px 6px rgba(220,38,38,0.25)' : 'none'
                          }}
                        >
                          {st === 'missed' ? '✔ ' : ''}{isJumuah ? "❌ জুমু'আ মিস" : '❌ মিস'}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </>
        )}

        {activeTab === 'amol' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14, marginBottom: 14 }}>
            {/* Friday Special Sunnah Checklist (Active on Fridays) */}
            {new Date(selectedDate).getDay() === 5 && (
              <div style={{ background: 'linear-gradient(135deg, #FFFBEB 0%, #FEF3C7 100%)', border: '1px solid #FCD34D', borderRadius: 16, padding: '16px', boxShadow: '0 4px 15px rgba(217,119,6,0.08)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <i className="bi bi-moon-stars-fill text-warning fs-5" />
                    <span style={{ fontWeight: 800, fontSize: 14, color: '#92400E' }}>🕌 জুমু'আর বিশেষ সুন্নাত ও আমল</span>
                  </div>
                  <span style={{ fontSize: 11, color: '#B45309', fontWeight: 700 }}>
                    {[todayAmol.jumuahGhusl, todayAmol.jumuahKahf, todayAmol.jumuahDurood, todayAmol.jumuahEarly].filter(Boolean).length} / 4 সম্পন্ন
                  </span>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {[
                    { key: 'jumuahGhusl', title: 'গোসল, মিসওয়াক ও উত্তম পোশাক', desc: 'সুগন্ধি (আতর) ব্যবহার ও পরিষ্কার-পরিচ্ছন্নতা' },
                    { key: 'jumuahKahf', title: 'সূরা আল-কাহাফ তিলাওয়াত', desc: "দুই জুমু'আর মধ্যবর্তী সময়ের নূর ও হেফাজত" },
                    { key: 'jumuahDurood', title: 'অধিক পরিমাণে দরুদ শরীফ পাঠ', desc: 'রাসূলুল্লাহ ﷺ-এর ওপর বেশি বেশি দরুদ প্রেরণ' },
                    { key: 'jumuahEarly', title: 'মসজিদে আগে যাওয়া ও খুতবা শোনা', desc: 'মনোযোগ দিয়ে খুতবা শ্রবণ ও প্রথম কাতারের চেষ্টা' }
                  ].map(item => {
                    const done = !!todayAmol[item.key];
                    return (
                      <div
                        key={item.key}
                        onClick={() => toggleAmol(item.key)}
                        style={{
                          padding: '10px 14px',
                          borderRadius: 12,
                          border: done ? '1px solid #F59E0B' : '1px solid #FDE68A',
                          background: done ? '#FEF3C7' : '#fff',
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 10
                        }}
                      >
                        <div>
                          <div style={{ fontSize: 13, fontWeight: 700, color: done ? '#92400E' : '#1E293B' }}>{item.title}</div>
                          <div style={{ fontSize: 11, color: '#78350F' }}>{item.desc}</div>
                        </div>
                        <div style={{ width: 22, height: 22, borderRadius: 6, border: done ? 'none' : '2px solid #FBBF24', background: done ? '#D97706' : 'transparent', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', fontSize: 12 }}>
                          {done && <i className="bi bi-check" />}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
            {/* Daily Nofol & Azkar */}
            <div style={{ background: '#fff', border: '1px solid #E2E8F0', borderRadius: 16, padding: '16px', boxShadow: '0 2px 10px rgba(0,0,0,0.03)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                <span style={{ fontWeight: 800, fontSize: 14, color: '#065F46' }}>🌟 নফল ইবাদত ও তিলাওয়াত</span>
                <span style={{ fontSize: 11, color: '#059669', fontWeight: 700 }}>
                  {[todayAmol.tahajjud, todayAmol.duha, todayAmol.quran, todayAmol.morningAzkar, todayAmol.eveningAzkar].filter(Boolean).length} / 5 সম্পন্ন
                </span>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {[
                  { key: 'tahajjud', title: 'তাহাজ্জুদ সালাত (Qiyam-ul-layl)', icon: 'bi-moon-stars', desc: 'রাতের শেষ তৃতীয়াংশের বিশেষ নৈকট্য' },
                  { key: 'duha', title: 'ইশরাক / চাশত সালাত (Duha)', icon: 'bi-brightness-high', desc: 'সূর্যোদয়ের পর শরীরের প্রতিটি জোড়ের সদকা' },
                  { key: 'quran', title: 'কুরআন মাজিদ তিলাওয়াত ও তাদাব্বুর', icon: 'bi-book', desc: 'কমপক্ষে ১ পৃষ্ঠা অর্থসহ অনুধাবন' },
                  { key: 'morningAzkar', title: 'সকালের মাসনুন আজকার', icon: 'bi-sunrise-fill', desc: 'হেফাজত ও বরকতের দোয়া' },
                  { key: 'eveningAzkar', title: 'সন্ধ্যার মাসনুন আজকার', icon: 'bi-sunset-fill', desc: 'সন্ধ্যা ও রাত্রিকালীন জিকির' }
                ].map(item => {
                  const done = !!todayAmol[item.key];
                  return (
                    <div
                      key={item.key}
                      onClick={() => toggleAmol(item.key)}
                      style={{
                        padding: '10px 14px',
                        borderRadius: 12,
                        border: done ? '1px solid #10B981' : '1px solid #E2E8F0',
                        background: done ? '#ECFDF5' : '#F8FAFC',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 10
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <i className={`bi ${item.icon}`} style={{ fontSize: 18, color: done ? '#059669' : '#94A3B8' }} />
                        <div>
                          <div style={{ fontSize: 13.5, fontWeight: 700, color: done ? '#065F46' : '#1E293B' }}>{item.title}</div>
                          <div style={{ fontSize: 11, color: '#64748B' }}>{item.desc}</div>
                        </div>
                      </div>
                      <div style={{ width: 22, height: 22, borderRadius: '50%', border: done ? 'none' : '2px solid #CBD5E1', background: done ? '#10B981' : 'transparent', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', fontSize: 12 }}>
                        {done && <i className="bi bi-check-lg" />}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Daily Muhasaba (Self-Check for Hidayat) */}
            <div style={{ background: '#fff', border: '1px solid #FDE68A', borderRadius: 16, padding: '16px', boxShadow: '0 2px 10px rgba(217,119,6,0.05)' }}>
              <div style={{ fontWeight: 800, fontSize: 14, color: '#B45309', marginBottom: 12 }}>
                ⚖️ আত্মশুদ্ধি ও মুহাসাবা (Self Reflection)
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {[
                  { key: 'muhasabaTongue', title: 'মুখ ও জিহ্বার হেফাজত', desc: 'গীবত, মিথ্যা ও অনর্থক কথা থেকে মুক্ত ছিলাম' },
                  { key: 'muhasabaEyes', title: 'চোখ ও মনের হেফাজত', desc: 'হারাম দৃষ্টি ও অশালীন ডিজিটাল কনটেন্ট থেকে দূরে ছিলাম' },
                  { key: 'sadaqah', title: 'সদকা ও ভালো ব্যবহার', desc: 'কাউকে সাহায্য করা বা মুখে স্মিত হাসি উপহার দেওয়া' },
                  { key: 'tawbah', title: 'দিনের শেষে ইস্তিগফার ও তওবা', desc: 'খাঁটি অন্তরে আল্লাহর কাছে ক্ষমা প্রার্থনা করেছি' }
                ].map(item => {
                  const done = !!todayAmol[item.key];
                  return (
                    <div
                      key={item.key}
                      onClick={() => toggleAmol(item.key)}
                      style={{
                        padding: '10px 14px',
                        borderRadius: 12,
                        border: done ? '1px solid #F59E0B' : '1px solid #E2E8F0',
                        background: done ? '#FFFBEB' : '#F8FAFC',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 10
                      }}
                    >
                      <div>
                        <div style={{ fontSize: 13.5, fontWeight: 700, color: done ? '#B45309' : '#1E293B' }}>{item.title}</div>
                        <div style={{ fontSize: 11, color: '#64748B' }}>{item.desc}</div>
                      </div>
                      <div style={{ width: 22, height: 22, borderRadius: 6, border: done ? 'none' : '2px solid #CBD5E1', background: done ? '#F59E0B' : 'transparent', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', fontSize: 12 }}>
                        {done && <i className="bi bi-check" />}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {activeTab === 'qaza' && (
          <div style={{ background: '#fff', border: '1px solid #E2E8F0', borderRadius: 16, padding: '16px', marginBottom: 14, boxShadow: '0 2px 10px rgba(0,0,0,0.03)' }}>
            {(() => {
              const pendingList = missedLog.filter(m => !m.recovered);
              const recoveredCount = missedLog.filter(m => m.recovered).length;
              return (
                <>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 6, marginBottom: 10 }}>
                    <span style={{ fontWeight: 800, fontSize: 14, color: '#065F46' }}>⏳ লাইভ কাযা ট্র্যাকার</span>
                    <div style={{ display: 'flex', gap: 8, fontSize: 11, fontWeight: 700 }}>
                      <span style={{ color: '#DC2626', background: '#FEF2F2', padding: '2px 8px', borderRadius: 10, border: '1px solid #FECACA' }}>
                        বাকি: {pendingList.length} ওয়াক্ত
                      </span>
                      <span style={{ color: '#059669', background: '#ECFDF5', padding: '2px 8px', borderRadius: 10, border: '1px solid #A7F3D0' }}>
                        আদায়: {recoveredCount} ওয়াক্ত
                      </span>
                    </div>
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 6, marginBottom: 14 }}>
                    {[
                      { key: 'fajr', bn: 'ফজর' },
                      { key: 'dhuhr', bn: 'যোহর' },
                      { key: 'asr', bn: 'আসর' },
                      { key: 'maghrib', bn: 'মাগরিব' },
                      { key: 'isha', bn: 'এশা' }
                    ].map(q => {
                      const count = pendingList.filter(m => m.waqt === q.key).length;
                      return (
                        <div key={q.key} style={{ padding: '8px 4px', borderRadius: 10, border: `1px solid ${count > 0 ? '#FECACA' : '#E2E8F0'}`, background: count > 0 ? '#FEF2F2' : '#F8FAFC', textAlign: 'center' }}>
                          <div style={{ fontSize: 11, fontWeight: 700, color: '#475569' }}>{q.bn}</div>
                          <div style={{ fontSize: 16, fontWeight: 900, color: count > 0 ? '#DC2626' : '#059669' }}>{count}</div>
                        </div>
                      );
                    })}
                  </div>
                  {/* Qaza Debt-Cleared Progress Bar & Motivation */}
                  {missedLog.length > 0 && (() => {
                    const totalM = missedLog.length;
                    const pct = Math.round((recoveredCount / totalM) * 100);
                    return (
                      <div style={{ background: '#F8FAFC', border: '1px solid #E2E8F0', borderRadius: 12, padding: '10px 12px', marginBottom: 14 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 11, fontWeight: 800, marginBottom: 5 }}>
                          <span style={{ color: '#065F46' }}>🎯 কাযা ঋণমুক্তি অগ্রগতি</span>
                          <span style={{ color: pct === 100 ? '#059669' : '#D97706' }}>{pct}% সম্পন্ন ({recoveredCount}/{totalM})</span>
                        </div>
                        <div style={{ height: 8, borderRadius: 6, background: '#E2E8F0', overflow: 'hidden', marginBottom: 6 }}>
                          <div style={{ width: `${pct}%`, height: '100%', background: pct === 100 ? '#059669' : 'linear-gradient(90deg, #F59E0B, #10B981)', transition: 'width 0.3s ease' }} />
                        </div>
                        <div style={{ fontSize: 10.5, color: '#64748B', fontWeight: 600 }}>
                          {pendingList.length === 0
                            ? '🎉 আলহামদুলিল্লাহ! আপনার সব রেকর্ডকৃত কাযা পরিশোধ সম্পন্ন!'
                            : '💡 হাদিস: "আল্লাহর ঋণ পরিশোধ করা সবচেয়ে অগ্রাধিকারযোগ্য।" — প্রতি ওয়াক্তের সাথে ১টি কাযা আদায় করুন।'}
                        </div>
                      </div>
                    );
                  })()}
                </>
              );
            })()}

            {/* Dynamic Missed Salat Log & 1-Click Recovery */}
            <div style={{ borderTop: '1px solid #F1F5F9', paddingTop: 14 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                <span style={{ fontWeight: 800, fontSize: 13, color: '#334155' }}>
                  📋 মিস হওয়া ওয়াক্তের কারণ ও কাযা তালিকা ({missedLog.filter(m => !m.recovered).length}টি অনিষ্পন্ন)
                </span>
              </div>
              {(() => {
                // Filter out any stale/accidental missed logs where the user subsequently prayed (jamat/alone)
                const activeMissedLogs = missedLog.filter(item => {
                  const dayRecord = salatHistory[item.date];
                  if (!dayRecord) return true;
                  const currentSt = getStatus(dayRecord[item.waqt]);
                  // If current status is jamat or alone, this was a mistake and should NOT show in Qaza
                  if (currentSt === 'jamat' || currentSt === 'alone') return false;
                  return true;
                });

                if (activeMissedLogs.length === 0) {
                  return (
                    <div style={{ textAlign: 'center', padding: '16px', background: '#F8FAFC', borderRadius: 10, color: '#64748B', fontSize: 12 }}>
                      আলহামদুলিল্লাহ, কোনো সালাত মিস হওয়ার রেকর্ড নেই।
                    </div>
                  );
                }

                return (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 280, overflowY: 'auto' }}>
                    {activeMissedLogs.map(item => {
                    const waqtNames = { fajr: 'ফজর', dhuhr: 'যোহর', asr: 'আসর', maghrib: 'মাগরিব', isha: 'এশা', witr: 'বিতর' };
                    return (
                      <div
                        key={item.id}
                        style={{
                          padding: '10px 12px',
                          borderRadius: 10,
                          border: item.recovered ? '1px solid #E2E8F0' : '1px solid #FECACA',
                          background: item.recovered ? '#F8FAFC' : '#FEF2F2',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 10
                        }}
                      >
                        <div>
                          <div style={{ fontSize: 13, fontWeight: 700, color: item.recovered ? '#64748B' : '#991B1B' }}>
                            {waqtNames[item.waqt] || item.waqt} ({item.date})
                            {item.recovered && <span className="badge bg-success ms-2" style={{ fontSize: 9 }}>কাযা আদায়কৃত ✅</span>}
                          </div>
                          <div style={{ fontSize: 11, color: '#64748B', marginTop: 2 }}>
                            কারণ: <span style={{ fontWeight: 600 }}>{item.reason}</span>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => recoverMissedLogItem(item)}
                          style={{
                            padding: '6px 12px',
                            borderRadius: 8,
                            border: 'none',
                            background: item.recovered ? '#E2E8F0' : '#059669',
                            color: item.recovered ? '#475569' : '#fff',
                            fontSize: 11,
                            fontWeight: 700,
                            cursor: 'pointer',
                            whiteSpace: 'nowrap'
                          }}
                        >
                          {item.recovered ? 'পুনরায় কাযা করুন' : 'কাযা আদায় সম্পন্ন'}
                        </button>
                      </div>
                    );
                  })}
                  </div>
                );
              })()}
            </div>
          </div>
        )}

        {activeTab === 'advisor' && <LiveSessionAdvisorTab uid={currentUser?.uid} todayKey={bd.todayKey} mainTodayNeki={nekiStats.todayNeki} mainTodayGunah={nekiStats.todayGunah} salatHistory={salatHistory} onMizanChange={setLiveMizanBonus} />}

        {activeTab === 'report' && (
          <div style={{ background: '#fff', border: '1px solid #E2E8F0', borderRadius: 16, padding: '16px', marginBottom: 14, boxShadow: '0 2px 10px rgba(0,0,0,0.03)' }}>
            {/* Range Filters */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginBottom: 14 }}>
              <span style={{ fontWeight: 800, fontSize: 15, color: '#065F46' }}>📈 আমল ও সালাত অ্যানালিটিক্স</span>
              <div style={{ display: 'flex', gap: 4, background: '#F1F5F9', borderRadius: 8, padding: 3, overflowX: 'auto', maxWidth: '100%' }}>
                {[
                  { id: 'today', label: 'আজ' },
                  { id: '7', label: '৭ দিন' },
                  { id: 'this_month', label: 'চলতি মাস' },
                  { id: '30', label: '৩০ দিন' },
                  { id: 'custom', label: 'কাস্টম' }
                ].map(r => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => setReportRange(r.id)}
                    style={{
                      border: 'none',
                      borderRadius: 6,
                      padding: '4px 8px',
                      fontSize: 11,
                      fontWeight: 700,
                      cursor: 'pointer',
                      whiteSpace: 'nowrap',
                      background: reportRange === r.id ? '#059669' : 'transparent',
                      color: reportRange === r.id ? '#fff' : '#64748B'
                    }}
                  >
                    {r.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Custom Date Range Selector (Mobile Optimized Card) */}
            {reportRange === 'custom' && (
              <div style={{ marginBottom: 14, padding: '10px 12px', background: '#F8FAFC', borderRadius: 12, border: '1px solid #E2E8F0' }}>
                <div style={{ fontSize: 11.5, fontWeight: 700, color: '#475569', marginBottom: 6, display: 'flex', alignItems: 'center', gap: 4 }}>
                  <i className="bi bi-calendar-range" />
                  <span>তারিখ পরিসীমা নির্ধারণ করুন</span>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: 8, alignItems: 'center' }}>
                  <div>
                    <label style={{ fontSize: 10, color: '#64748B', display: 'block', marginBottom: 2 }}>শুরুর তারিখ (From)</label>
                    <input
                      type="date"
                      value={reportStartDate}
                      max={reportEndDate || bd.todayKey}
                      onChange={e => setReportStartDate(e.target.value)}
                      style={{ width: '100%', border: '1px solid #CBD5E1', borderRadius: 8, padding: '5px 8px', fontSize: 12, fontWeight: 600, color: '#1E293B', background: '#fff', boxSizing: 'border-box' }}
                    />
                  </div>
                  <div>
                    <label style={{ fontSize: 10, color: '#64748B', display: 'block', marginBottom: 2 }}>শেষ তারিখ (To)</label>
                    <input
                      type="date"
                      value={reportEndDate}
                      min={reportStartDate}
                      max={bd.todayKey}
                      onChange={e => setReportEndDate(e.target.value)}
                      style={{ width: '100%', border: '1px solid #CBD5E1', borderRadius: 8, padding: '5px 8px', fontSize: 12, fontWeight: 600, color: '#1E293B', background: '#fff', boxSizing: 'border-box' }}
                    />
                  </div>
                </div>
                {(!reportStartDate || !reportEndDate) && (
                  <div style={{ marginTop: 6, fontSize: 11, color: '#D97706', fontWeight: 600 }}>
                    💡 শুরুর এবং শেষ তারিখ নির্বাচন করুন
                  </div>
                )}
              </div>
            )}

            {/* Performance Summary Cards */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: 8, marginBottom: 14 }}>
              <div style={{ background: '#ECFDF5', border: '1px solid #A7F3D0', borderRadius: 10, padding: 10, textAlign: 'center' }}>
                <div style={{ fontSize: 18, fontWeight: 800, color: '#059669' }}>{salatRate}%</div>
                <div style={{ fontSize: 11, fontWeight: 700, color: '#065F46' }}>সালাত পালনের হার</div>
                <div style={{ fontSize: 10, color: '#64748B', marginTop: 2 }}>{totalPrayed}/{filterTotalSalat} ওয়াক্ত</div>
              </div>
              <div style={{ background: '#EFF6FF', border: '1px solid #BFDBFE', borderRadius: 10, padding: 10, textAlign: 'center' }}>
                <div style={{ fontSize: 18, fontWeight: 800, color: '#2563EB' }}>{jamatRate}%</div>
                <div style={{ fontSize: 11, fontWeight: 700, color: '#1E40AF' }}>তাকবীরে উলা/জামাত</div>
                <div style={{ fontSize: 10, color: '#64748B', marginTop: 2 }}>{filterJamat} ওয়াক্ত জামাত</div>
              </div>
              <div style={{ background: '#FEF3C7', border: '1px solid #FDE68A', borderRadius: 10, padding: 10, textAlign: 'center' }}>
                <div style={{ fontSize: 18, fontWeight: 800, color: '#D97706' }}>{filterQuran} দিন</div>
                <div style={{ fontSize: 11, fontWeight: 700, color: '#B45309' }}>কুরআন তিলাওয়াত</div>
                <div style={{ fontSize: 10, color: '#64748B', marginTop: 2 }}>ধারাবাহিকতা</div>
              </div>
              <div style={{ background: '#F5F3FF', border: '1px solid #DDD6FE', borderRadius: 10, padding: 10, textAlign: 'center' }}>
                <div style={{ fontSize: 18, fontWeight: 800, color: '#7C3AED' }}>{filterTahajjud} দিন</div>
                <div style={{ fontSize: 11, fontWeight: 700, color: '#5B21B6' }}>তাহাজ্জুদ সালাত</div>
                <div style={{ fontSize: 10, color: '#64748B', marginTop: 2 }}>আল্লাহর নৈকট্য</div>
              </div>
            </div>

            {/* Interactive Pie & Trend Visual Charts */}
            <div style={{ marginBottom: 16 }}>
              <IslamicReportCharts
                filteredDates={filteredDates}
                salatHistory={salatHistory}
                filterJamat={filterJamat}
                filterAlone={filterAlone}
                filterMissed={filterMissed}
                filterTotalSalat={filterTotalSalat}
                missedLog={missedLog.filter(m => filteredDates.includes(m.date))}
              />
            </div>

            {/* Daily History Heatmap / Log Table */}
            <div style={{ borderTop: '1px solid #F1F5F9', paddingTop: 12 }}>
              <div style={{ fontSize: 12, fontWeight: 800, color: '#334155', marginBottom: 8 }}>
                🗓️ বিগত দিনের আমল লগ ({filteredDates.length} দিন)
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 260, overflowY: 'auto' }}>
                {filteredDates.length === 0 ? (
                  <div style={{ textAlign: 'center', padding: '16px 8px', color: '#94A3B8', fontSize: 12 }}>
                    <i className="bi bi-info-circle" style={{ fontSize: 16, display: 'block', marginBottom: 4 }} />
                    নির্বাচিত কাস্টম তারিখে কোনো আমল রেকর্ড পাওয়া যায়নি
                  </div>
                ) : (
                  filteredDates.slice().reverse().map(dKey => {
                    const s = salatHistory[dKey] || {};
                    const a = amolHistory[dKey] || {};
                    const jCount = Object.values(s).filter(v => getStatus(v) === 'jamat').length;
                    const aCount = Object.values(s).filter(v => getStatus(v) === 'alone').length;
                    const mCount = Object.values(s).filter(v => getStatus(v) === 'missed').length;
                    const amolDone = [a.tahajjud, a.duha, a.quran, a.morningAzkar, a.eveningAzkar].filter(Boolean).length;
                    const isSelected = selectedDate === dKey;
                    return (
                      <div
                        key={dKey}
                        onClick={() => { setSelectedDate(dKey); setActiveTab('daily'); playTone('click'); }}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          padding: '8px 12px',
                          borderRadius: 10,
                          background: isSelected ? '#ECFDF5' : '#F8FAFC',
                          border: isSelected ? '1px solid #10B981' : '1px solid #E2E8F0',
                          fontSize: 12,
                          cursor: 'pointer'
                        }}
                      >
                        <span style={{ fontWeight: 700, color: '#1E293B', fontVariantNumeric: 'tabular-nums' }}>
                          {dKey === bd.todayKey ? '📅 আজ' : dKey}
                        </span>
                        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                          <span style={{ color: '#059669', fontWeight: 700 }}>🕌 {jCount}</span>
                          <span style={{ color: '#2563EB', fontWeight: 700 }}>🧍 {aCount}</span>
                          {mCount > 0 && <span style={{ color: '#EF4444', fontWeight: 700 }}>❌ {mCount}</span>}
                          <span style={{ color: '#D97706', fontWeight: 700 }}>📖 {amolDone}/৫ আমল</span>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        )}

        {activeTab === 'tasbih' && (
          <div style={{ background: '#fff', border: '1px solid #E2E8F0', borderRadius: 16, padding: '16px', marginBottom: 14, textAlign: 'center', boxShadow: '0 2px 10px rgba(0,0,0,0.03)' }}>
            <div style={{ fontWeight: 800, fontSize: 15, color: '#065F46', marginBottom: 8 }}>📿 ডিজিটাল তাসবিহ কাউন্টার</div>
            <div style={{ display: 'flex', gap: 6, justifyContent: 'center', flexWrap: 'wrap', marginBottom: 14 }}>
              {[
                { label: 'SubhanAllah (সুবহানাল্লাহ)', target: 33 },
                { label: 'Alhamdulillah (আলহামদুলিল্লাহ)', target: 33 },
                { label: 'AllahuAkbar (আল্লাহু আকবার)', target: 34 },
                { label: 'Astaghfirullah (আস্তাগফিরুল্লাহ)', target: 100 }
              ].map(z => (
                <button
                  key={z.label}
                  type="button"
                  onClick={() => { setTasbihLabel(z.label); setTasbihTarget(z.target); setTasbihCount(0); }}
                  style={{ padding: '6px 12px', borderRadius: 16, border: '1px solid #D1FAE5', background: tasbihLabel === z.label ? '#059669' : '#ECFDF5', color: tasbihLabel === z.label ? '#fff' : '#065F46', fontSize: 11.5, fontWeight: 700, cursor: 'pointer' }}
                >
                  {z.label.split(' ')[0]} ({z.target})
                </button>
              ))}
            </div>
            <div style={{ fontSize: 13, color: '#475569', fontWeight: 600, marginBottom: 12 }}>{tasbihLabel}</div>
            <button
              type="button"
              onClick={handleTasbihTap}
              style={{
                width: 124,
                height: 124,
                borderRadius: '50%',
                border: '4px solid #10B981',
                background: 'linear-gradient(135deg, #ECFDF5, #D1FAE5)',
                color: '#065F46',
                fontSize: 32,
                fontWeight: 800,
                cursor: 'pointer',
                boxShadow: tasbihAnim ? '0 0 35px rgba(16,185,129,0.5)' : '0 8px 25px rgba(16,185,129,0.25)',
                transform: tasbihAnim ? 'scale(0.92)' : 'scale(1)',
                transition: 'transform 0.12s cubic-bezier(0.34, 1.56, 0.64, 1), box-shadow 0.15s ease',
                margin: '0 auto',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center'
              }}
            >
              {tasbihCount}
              <div style={{ fontSize: 12, fontWeight: 700, color: '#059669' }}>/ {tasbihTarget}</div>
            </button>
            <div style={{ marginTop: 14 }}>
              <button type="button" onClick={() => setTasbihCount(0)} style={{ background: '#F1F5F9', border: '1px solid #CBD5E1', borderRadius: 8, color: '#475569', fontSize: 12, fontWeight: 700, cursor: 'pointer', padding: '5px 12px' }}>
                ↺ রিসেট করুন
              </button>
            </div>
          </div>
        )}
          </div>
        </div>
      </div>

      {/* Mobile Offcanvas Sidebar Drawer */}
      {sidebarOpen && (
        <div
          onClick={() => setSidebarOpen(false)}
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15, 23, 42, 0.55)',
            backdropFilter: 'blur(4px)',
            zIndex: 1050,
            display: 'flex'
          }}
        >
          <div
            onClick={e => e.stopPropagation()}
            style={{
              width: 280,
              maxWidth: '82%',
              height: '100%',
              background: '#fff',
              boxShadow: '4px 0 25px rgba(0,0,0,0.15)',
              display: 'flex',
              flexDirection: 'column',
              padding: 16
            }}
          >
            <div className="d-flex justify-content-between align-items-center pb-3 mb-3 border-bottom border-light-subtle">
              <div className="d-flex align-items-center gap-2">
                <i className="bi bi-moon-stars-fill text-success fs-5" />
                <h6 className="fw-bold m-0 text-success">Islamic Hub মেনু</h6>
              </div>
              <button
                type="button"
                className="btn btn-sm btn-light rounded-circle"
                onClick={() => setSidebarOpen(false)}
              >
                <i className="bi bi-x-lg" />
              </button>
            </div>

            <div className="d-flex flex-column gap-2 flex-grow-1" style={{ overflowY: "auto" }}>

              {/* Quick Salat Status Widget */}
              <div style={{ background: 'linear-gradient(135deg, #ECFDF5, #F0FDF4)', borderRadius: 12, padding: '10px 12px', border: '1px solid #A7F3D0' }}>
                <div style={{ fontSize: 10, fontWeight: 800, color: '#059669', marginBottom: 7, textTransform: 'uppercase' }}>📊 আজকের সালাত</div>
                <div style={{ display: 'flex', justifyContent: 'space-around' }}>
                  <div style={{ textAlign: 'center' }}><div style={{ fontSize: 20, fontWeight: 800, color: '#059669' }}>{jamatToday}</div><div style={{ fontSize: 10, color: '#065F46', fontWeight: 700 }}>🕌 জামাত</div></div>
                  <div style={{ textAlign: 'center' }}><div style={{ fontSize: 20, fontWeight: 800, color: '#2563EB' }}>{aloneToday}</div><div style={{ fontSize: 10, color: '#1E40AF', fontWeight: 700 }}>🧍 একাকী</div></div>
                  <div style={{ textAlign: 'center' }}><div style={{ fontSize: 20, fontWeight: 800, color: missedToday > 0 ? '#EF4444' : '#94A3B8' }}>{missedToday}</div><div style={{ fontSize: 10, color: missedToday > 0 ? '#B91C1C' : '#94A3B8', fontWeight: 700 }}>❌ মিস</div></div>
                </div>
                <div style={{ height: 5, borderRadius: 5, background: '#E2E8F0', overflow: 'hidden', marginTop: 8, display: 'flex' }}>
                  <div style={{ width: `${(jamatToday / 5) * 100}%`, background: '#10B981' }} />
                  <div style={{ width: `${(aloneToday / 5) * 100}%`, background: '#3B82F6' }} />
                  <div style={{ width: `${(missedToday / 5) * 100}%`, background: '#EF4444' }} />
                </div>
                <div style={{ fontSize: 10, color: '#64748B', marginTop: 4, textAlign: 'center' }}>
                  {5 - jamatToday - aloneToday - missedToday > 0
                    ? `⏳ ${5 - jamatToday - aloneToday - missedToday}টি ওয়াক্ত বাকি`
                    : '✅ সব ওয়াক্ত রিভিউ সম্পন্ন'}
                </div>
              </div>

              {/* Pending Salat Review Alert */}
              {activePendingWaqts.length > 0 && (
                <button
                  type="button"
                  onClick={() => { setSalatPendingModalOpen(true); setSidebarOpen(false); playTone('click'); }}
                  style={{
                    padding: '9px 12px', borderRadius: 12, border: '1px solid #FCA5A5',
                    background: '#FEF2F2', color: '#DC2626', fontWeight: 700, fontSize: 12,
                    cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 7, textAlign: 'left'
                  }}
                >
                  <i className="bi bi-exclamation-triangle-fill" style={{ fontSize: 14 }} />
                  <span style={{ flex: 1 }}>{activePendingWaqts.length}টি ওয়াক্ত রিভিউ বাকি</span>
                  <span className="badge bg-danger text-white" style={{ fontSize: 10 }}>{activePendingWaqts.length}</span>
                </button>
              )}

              {/* Nav Tabs */}
              {[
                { id: 'daily', label: 'সালাত ও ওয়াক্ত', icon: 'bi-clock-fill', badge: `${jamatToday}/৫` },
                { id: 'qaza', label: 'কাযা ট্র্যাকার', icon: 'bi-arrow-counterclockwise', badge: missedLog.filter(m => !m.recovered).length || null, badgeDanger: true },
                { id: 'tasbih', label: 'ডিজিটাল তাসবিহ', icon: 'bi-fingerprint' },
                { id: 'dua', label: 'দোয়া ও মুনাজাত', icon: 'bi-journal-bookmark-fill', badge: customDuas.length || null },
                { id: 'advisor', label: 'লাইভ আমল ও মিজান', icon: 'bi-stars' },
                { id: 'report', label: 'ড্যাশবোর্ড রিপোর্ট', icon: 'bi-bar-chart-fill' }
              ].map(t => {
                const isActive = activeTab === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(t.id);
                      setSidebarOpen(false);
                      playTone('click');
                    }}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '12px 14px',
                      borderRadius: 12,
                      border: isActive ? '1px solid #10B981' : '1px solid transparent',
                      background: isActive ? '#ECFDF5' : '#F8FAFC',
                      color: isActive ? '#065F46' : '#334155',
                      fontSize: 13.5,
                      fontWeight: 700,
                      cursor: 'pointer',
                      textAlign: 'left'
                    }}
                  >
                    <div className="d-flex align-items-center gap-2">
                      <i className={`bi ${t.icon}`} style={{ fontSize: 18, color: isActive ? '#059669' : '#64748B' }} />
                      <span>{t.label}</span>
                    </div>
                    {t.badge && (
                      <span className={`badge rounded-pill ${t.badgeDanger ? 'bg-danger text-white' : 'bg-success-subtle text-success'}`} style={{ fontSize: 10 }}>
                        {t.badge}
                      </span>
                    )}
                  </button>
                );
              })}

              {/* Recent Activity Log */}
              {Object.keys(salatHistory).filter(k => Object.values(salatHistory[k] || {}).some(v => getStatus(v))).sort().reverse().slice(0, 3).length > 0 && (
                <div style={{ borderTop: '1px solid #E2E8F0', paddingTop: 10, marginTop: 4 }}>
                  <div style={{ fontSize: 10, fontWeight: 800, color: '#64748B', marginBottom: 7, textTransform: 'uppercase' }}>🕐 সাম্প্রতিক আমল</div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                    {Object.keys(salatHistory)
                      .filter(k => Object.values(salatHistory[k] || {}).some(v => getStatus(v)))
                      .sort().reverse().slice(0, 3)
                      .map(dKey => {
                        const day = salatHistory[dKey] || {};
                        const jCount = Object.values(day).filter(v => getStatus(v) === 'jamat').length;
                        const aCount = Object.values(day).filter(v => getStatus(v) === 'alone').length;
                        const mCount = Object.values(day).filter(v => getStatus(v) === 'missed').length;
                        const isSelected = selectedDate === dKey;
                        return (
                          <div key={dKey}
                            onClick={() => { setSelectedDate(dKey); setActiveTab('daily'); setSidebarOpen(false); playTone('click'); }}
                            style={{
                              padding: '6px 9px', borderRadius: 8, cursor: 'pointer', fontSize: 11,
                              background: isSelected ? '#ECFDF5' : '#F8FAFC',
                              border: isSelected ? '1px solid #A7F3D0' : '1px solid #E2E8F0',
                              display: 'flex', justifyContent: 'space-between', alignItems: 'center'
                            }}
                          >
                            <span style={{ color: '#475569', fontWeight: 700 }}>
                              {dKey === bd.todayKey ? '📅 আজ' : dKey.slice(5).replace('-', '/')}
                            </span>
                            <div style={{ display: 'flex', gap: 5 }}>
                              {jCount > 0 && <span style={{ color: '#059669', fontWeight: 700 }}>🕌{jCount}</span>}
                              {aCount > 0 && <span style={{ color: '#2563EB', fontWeight: 700 }}>🧍{aCount}</span>}
                              {mCount > 0 && <span style={{ color: '#EF4444', fontWeight: 700 }}>❌{mCount}</span>}
                            </div>
                          </div>
                        );
                      })
                    }
                  </div>
                </div>
              )}

              {/* Qaza Footer Badge */}
              {Object.values(qazaUmri).reduce((a, b) => a + (Number(b) || 0), 0) > 0 && (
                <button
                  type="button"
                  onClick={() => { setActiveTab('qaza'); setSidebarOpen(false); playTone('click'); }}
                  style={{
                    padding: '8px 10px', borderRadius: 10, background: '#FEF2F2',
                    border: '1px solid #FECACA', fontSize: 11, color: '#DC2626',
                    fontWeight: 700, textAlign: 'center', cursor: 'pointer',
                    display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6
                  }}
                >
                  <i className="bi bi-arrow-counterclockwise" />
                  মোট কাযা: {Object.values(qazaUmri).reduce((a, b) => a + (Number(b) || 0), 0)} ওয়াক্ত বাকি
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Islamic Settings Modal */}
      {showSettings && (
        <div onClick={() => setShowSettings(false)} style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.5)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <div onClick={e => e.stopPropagation()} style={{ width: '100%', maxWidth: 420, maxHeight: '90dvh', overflowY: 'auto', background: '#fff', borderRadius: 20, padding: 20, boxShadow: '0 20px 40px rgba(0,0,0,0.2)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16, borderBottom: '1px solid #E2E8F0', paddingBottom: 10 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
          <style>{`
            @keyframes hpFloatUp {
              0%, 100% { transform: translateY(0px) scale(1); box-shadow: 0 2px 6px rgba(5,150,105,0.25); }
              50% { transform: translateY(-2.5px) scale(1.06); box-shadow: 0 4px 10px rgba(5,150,105,0.45); }
            }
            @keyframes hpPulseWarn {
              0%, 100% { transform: scale(1); box-shadow: 0 2px 6px rgba(220,38,38,0.25); }
              50% { transform: scale(1.08); box-shadow: 0 4px 10px rgba(220,38,38,0.5); }
            }
          `}</style>
          <button
            type="button"
            onClick={() => setHpModalOpen(true)}
            style={{
              position: 'relative',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 5,
              padding: '5px 10px',
              borderRadius: 999,
              background: hpTickerStatus === 'penalty' ? '#FEF2F2' : hpTickerStatus === 'bonus' ? '#ECFDF5' : '#F8FAFC',
              border: `1px solid ${hpTickerStatus === 'penalty' ? '#FECACA' : hpTickerStatus === 'bonus' ? '#A7F3D0' : '#E2E8F0'}`,
              fontSize: 12,
              fontWeight: 800,
              color: hpTickerStatus === 'penalty' ? '#DC2626' : '#065F46',
              cursor: 'pointer',
              whiteSpace: 'nowrap',
              flexShrink: 0,
              fontVariantNumeric: 'tabular-nums',
            }}
            title="Click for HP Coins Guide & Live Status"
          >
            <span>🪙 {hpCoins.toLocaleString()}</span>
            {hpTickerStatus === 'bonus' && <span style={{ fontSize: 10, color: '#059669' }}>▲</span>}
            {hpTickerStatus === 'penalty' && <span style={{ fontSize: 10, color: '#DC2626' }}>▼</span>}
            {(hpDeltaBadge || hpTickerStatus !== 'idle') && (
              <span
                style={{
                  position: 'absolute',
                  bottom: -10,
                  right: 6,
                  fontSize: 9.5,
                  fontWeight: 800,
                  padding: '0 5px',
                  borderRadius: 999,
                  background: (hpDeltaBadge ? hpDeltaBadge.val >= 0 : hpTickerStatus === 'bonus') ? '#059669' : '#DC2626',
                  color: '#fff',
                  lineHeight: '14px',
                  boxShadow: '0 2px 6px rgba(0,0,0,0.12)',
                  pointerEvents: 'none',
                  animation: (hpDeltaBadge ? hpDeltaBadge.val >= 0 : hpTickerStatus === 'bonus')
                    ? 'hpFloatUp 1.8s ease-in-out infinite'
                    : 'hpPulseWarn 1.4s ease-in-out infinite',
                }}
              >
                {hpDeltaBadge
                  ? (hpDeltaBadge.val >= 0 ? `+${hpDeltaBadge.val}` : hpDeltaBadge.val)
                  : hpTickerStatus === 'bonus'
                    ? '+10/5s'
                    : `-${hpConfig.livePenaltyPer5s * activePendingWaqts.length}/5s`}
              </span>
            )}
          </button>
                <i className="bi bi-gear-fill" style={{ fontSize: 18, color: '#059669' }} />
                <h6 style={{ margin: 0, fontWeight: 800, fontSize: 16, color: '#065F46' }}>ইসলামিক পেজ সেটিংস</h6>
              </div>
              <button type="button" onClick={() => setShowSettings(false)} style={{ border: 'none', background: '#F1F5F9', borderRadius: '50%', width: 30, height: 30, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#64748B' }}>
                <i className="bi bi-x-lg" />
              </button>
            </div>

            {/* City Selection */}
            <div style={{ marginBottom: 14 }}>
              <label style={{ fontSize: 12, fontWeight: 700, color: '#334155', display: 'block', marginBottom: 6 }}>📍 বর্তমান জেলা / শহর</label>
              <select
                value={city}
                onChange={e => { setCity(e.target.value); localStorage.setItem(lsKey('islamic_city'), e.target.value); syncToCloud({ city: e.target.value }); }}
                style={{ width: '100%', padding: '9px 12px', borderRadius: 10, border: '1px solid #CBD5E1', fontSize: 13, fontWeight: 600, background: '#F8FAFC' }}
              >
                {BD_CITIES.map(c => <option key={c.name} value={c.name}>{c.name}, Bangladesh</option>)}
              </select>
            </div>

            {/* Hijri Date Offset */}
            <div style={{ marginBottom: 14 }}>
              <label style={{ fontSize: 12, fontWeight: 700, color: '#334155', display: 'block', marginBottom: 6 }}>🌙 হিজরি তারিখ অ্যাডজাস্টমেন্ট</label>
              <div style={{ display: 'flex', gap: 6 }}>
                {[-2, -1, 0, 1, 2].map(off => (
                  <button
                    key={off}
                    type="button"
                    onClick={() => {
                      setHijriOffset(off);
                      localStorage.setItem(lsKey('islamic_hijri_offset'), String(off));
                      syncToCloud({ hijriOffset: off });
                    }}
                    style={{
                      flex: 1,
                      padding: '7px 4px',
                      borderRadius: 8,
                      border: hijriOffset === off ? '1px solid #D97706' : '1px solid #CBD5E1',
                      background: hijriOffset === off ? '#D97706' : '#fff',
                      color: hijriOffset === off ? '#fff' : '#64748B',
                      fontSize: 11,
                      fontWeight: 700,
                      cursor: 'pointer'
                    }}
                  >
                    {off === 0 ? 'Auto' : off > 0 ? `+${off}d` : `${off}d`}
                  </button>
                ))}
              </div>
              <div style={{ marginTop: 14, paddingTop: 12, borderTop: '1px solid #E2E8F0' }}>
                <div style={{ fontSize: 12, fontWeight: 800, color: '#0F172A', marginBottom: 6 }}>⛔ সালাতের নিষিদ্ধ সময় (মিনিট)</div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
                  {[
                    { key: 'sunriseMins', label: 'সূর্যোদয় (+)' },
                    { key: 'zawalMins', label: 'যাওয়াল (-)' },
                    { key: 'sunsetMins', label: 'সূর্যাস্ত (-)' },
                  ].map((item) => (
                    <div key={item.key}>
                      <div style={{ fontSize: 10.5, color: '#64748B', marginBottom: 3, fontWeight: 700 }}>{item.label}</div>
                      <input
                        type="number"
                        min={1}
                        max={60}
                        value={forbiddenConfig[item.key] ?? 15}
                        onChange={(e) => {
                          const val = Math.max(1, Math.min(60, Number(e.target.value) || 1));
                          const nextFc = { ...forbiddenConfig, [item.key]: val };
                          setForbiddenConfig(nextFc);
                          try { localStorage.setItem(lsKey('islamic_forbidden_config'), JSON.stringify(nextFc)); } catch {}
                          syncToCloud({ forbiddenConfig: nextFc });
                        }}
                        style={{ width: '100%', padding: '6px 8px', borderRadius: 8, border: '1px solid #CBD5E1', fontSize: 12, fontWeight: 700 }}
                      />
                    </div>
                  ))}
                </div>
              </div>
              <div style={{ marginTop: 14, paddingTop: 12, borderTop: '1px solid #E2E8F0' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                  <span style={{ fontSize: 12, fontWeight: 800, color: '#0F172A' }}>⏰ কাস্টম ওয়াক্ত সময় (ঐচ্ছিক)</span>
                  <button
                    type="button"
                    onClick={() => {
                      setCustomWaqtTimes({});
                      try { localStorage.removeItem(lsKey('islamic_custom_waqt_times')); } catch {}
                      syncToCloud({ customWaqtTimes: {} });
                    }}
                    style={{ fontSize: 10.5, fontWeight: 700, color: '#DC2626', background: 'none', border: 'none', cursor: 'pointer' }}
                  >
                    Reset Auto
                  </button>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 8 }}>
                  {PRAYERS_META.map((p) => (
                    <div key={p.id}>
                      <div style={{ fontSize: 10.5, color: '#64748B', marginBottom: 2, fontWeight: 700 }}>{p.name} ({p.bn})</div>
                      <input
                        type="time"
                        value={customWaqtTimes[p.id] || ''}
                        onChange={(e) => {
                          const next = { ...customWaqtTimes, [p.id]: e.target.value };
                          setCustomWaqtTimes(next);
                          try { localStorage.setItem(lsKey('islamic_custom_waqt_times'), JSON.stringify(next)); } catch {}
                          syncToCloud({ customWaqtTimes: next });
                        }}
                        style={{ width: '100%', padding: '5px 8px', borderRadius: 8, border: '1px solid #CBD5E1', fontSize: 12, fontWeight: 700 }}
                      />
                    </div>
                  ))}
                </div>
              </div>
            </div>

                        {/* Salat Notification Toggle */}
            <div style={{ marginBottom: 16 }}>
              <label style={{ fontSize: 12, fontWeight: 700, color: '#334155', display: 'block', marginBottom: 6 }}>🔔 ওয়াক্তের পুশ নোটিফিকেশন</label>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 12px', borderRadius: 10, background: '#F8FAFC', border: '1px solid #E2E8F0' }}>
                <div>
                  <span style={{ fontSize: 13, color: '#1E293B', fontWeight: 600, display: 'block' }}>ওয়াক্ত শুরু ও আযান এলার্ট</span>
                  <span style={{ fontSize: 10.5, color: '#64748B' }}>ওয়াক্তের সময় অটোমেটিক নোটিফিকেশন আসবে</span>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    const next = !salatNotifEnabled;
                    if (next) {
                      await requestNotificationPermission(currentUser?.uid);
                    }
                    setSalatNotifEnabled(next);
                    localStorage.setItem('islamic_notif_enabled', String(next));
                    playTone('click');
                  }}
                  style={{
                    border: 'none',
                    borderRadius: 20,
                    padding: '4px 12px',
                    fontSize: 11,
                    fontWeight: 700,
                    cursor: 'pointer',
                    background: salatNotifEnabled ? '#10B981' : '#CBD5E1',
                    color: '#fff'
                  }}
                >
                  {salatNotifEnabled ? 'ON' : 'OFF'}
                </button>
              </div>
            </div>

            {/* Sound & Feedback */}
            <div style={{ marginBottom: 16 }}>
              <label style={{ fontSize: 12, fontWeight: 700, color: '#334155', display: 'block', marginBottom: 6 }}>🔊 অডিও ও প্রতিক্রিয়া</label>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 12px', borderRadius: 10, background: '#F8FAFC', border: '1px solid #E2E8F0' }}>
                <span style={{ fontSize: 13, color: '#1E293B', fontWeight: 600 }}>ইন্টারঅ্যাক্টিভ সাউন্ড</span>
                <button
                  type="button"
                  onClick={() => {
                    const next = !isMuted;
                    setIsMuted(next);
                    localStorage.setItem('islamic_sound_muted', String(next));
                    if (!next) playTone('click');
                  }}
                  style={{
                    border: 'none',
                    borderRadius: 20,
                    padding: '4px 12px',
                    fontSize: 11,
                    fontWeight: 700,
                    cursor: 'pointer',
                    background: isMuted ? '#CBD5E1' : '#10B981',
                    color: '#fff'
                  }}
                >
                  {isMuted ? 'OFF' : 'ON'}
                </button>
              </div>
            </div>

            {/* Cloud Status Info */}
            <div style={{ padding: '10px 12px', borderRadius: 10, background: '#ECFDF5', border: '1px solid #A7F3D0', fontSize: 11.5, color: '#065F46', display: 'flex', alignItems: 'center', gap: 8, marginBottom: 16 }}>
              <i className="bi bi-cloud-check-fill" style={{ fontSize: 16, color: '#059669' }} />
              <span>{currentUser?.uid ? 'আপনার আমল ও সালাত ডেটা ক্লাউডে সুরক্ষিত আছে।' : 'অফলাইন মোড চালু। লগইন করলে ক্লাউডে ব্যাকআপ হবে।'}</span>
            </div>

            <button
              type="button"
              onClick={() => setShowSettings(false)}
              style={{ width: '100%', padding: '10px', borderRadius: 10, border: 'none', background: '#059669', color: '#fff', fontSize: 13, fontWeight: 700, cursor: 'pointer' }}
            >
              সম্পন্ন
            </button>
          </div>
        </div>
      )}

      {/* Add Custom Dua Modal */}
      {showAddDua && (
        <div onClick={() => setShowAddDua(false)} style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.5)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <form onClick={e => e.stopPropagation()} onSubmit={handleSaveCustomDua} style={{ width: '100%', maxWidth: 420, background: '#fff', borderRadius: 20, padding: 20, boxShadow: '0 20px 40px rgba(0,0,0,0.2)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14, borderBottom: '1px solid #E2E8F0', paddingBottom: 10 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
          <style>{`
            @keyframes hpFloatUp {
              0%, 100% { transform: translateY(0px) scale(1); box-shadow: 0 2px 6px rgba(5,150,105,0.25); }
              50% { transform: translateY(-2.5px) scale(1.06); box-shadow: 0 4px 10px rgba(5,150,105,0.45); }
            }
            @keyframes hpPulseWarn {
              0%, 100% { transform: scale(1); box-shadow: 0 2px 6px rgba(220,38,38,0.25); }
              50% { transform: scale(1.08); box-shadow: 0 4px 10px rgba(220,38,38,0.5); }
            }
          `}</style>
          <button
            type="button"
            onClick={() => setHpModalOpen(true)}
            style={{
              position: 'relative',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 5,
              padding: '5px 10px',
              borderRadius: 999,
              background: hpTickerStatus === 'penalty' ? '#FEF2F2' : hpTickerStatus === 'bonus' ? '#ECFDF5' : '#F8FAFC',
              border: `1px solid ${hpTickerStatus === 'penalty' ? '#FECACA' : hpTickerStatus === 'bonus' ? '#A7F3D0' : '#E2E8F0'}`,
              fontSize: 12,
              fontWeight: 800,
              color: hpTickerStatus === 'penalty' ? '#DC2626' : '#065F46',
              cursor: 'pointer',
              whiteSpace: 'nowrap',
              flexShrink: 0,
              fontVariantNumeric: 'tabular-nums',
            }}
            title="Click for HP Coins Guide & Live Status"
          >
            <span>🪙 {hpCoins.toLocaleString()}</span>
            {hpTickerStatus === 'bonus' && <span style={{ fontSize: 10, color: '#059669' }}>▲</span>}
            {hpTickerStatus === 'penalty' && <span style={{ fontSize: 10, color: '#DC2626' }}>▼</span>}
            {(hpDeltaBadge || hpTickerStatus !== 'idle') && (
              <span
                style={{
                  position: 'absolute',
                  bottom: -10,
                  right: 6,
                  fontSize: 9.5,
                  fontWeight: 800,
                  padding: '0 5px',
                  borderRadius: 999,
                  background: (hpDeltaBadge ? hpDeltaBadge.val >= 0 : hpTickerStatus === 'bonus') ? '#059669' : '#DC2626',
                  color: '#fff',
                  lineHeight: '14px',
                  boxShadow: '0 2px 6px rgba(0,0,0,0.12)',
                  pointerEvents: 'none',
                  animation: (hpDeltaBadge ? hpDeltaBadge.val >= 0 : hpTickerStatus === 'bonus')
                    ? 'hpFloatUp 1.8s ease-in-out infinite'
                    : 'hpPulseWarn 1.4s ease-in-out infinite',
                }}
              >
                {hpDeltaBadge
                  ? (hpDeltaBadge.val >= 0 ? `+${hpDeltaBadge.val}` : hpDeltaBadge.val)
                  : hpTickerStatus === 'bonus'
                    ? '+10/5s'
                    : `-${hpConfig.livePenaltyPer5s * activePendingWaqts.length}/5s`}
              </span>
            )}
          </button>
                <i className="bi bi-plus-circle-fill" style={{ fontSize: 18, color: '#059669' }} />
                <h6 style={{ margin: 0, fontWeight: 800, fontSize: 16, color: '#065F46' }}>নতুন দোয়া যোগ করুন</h6>
              </div>
              <button type="button" onClick={() => setShowAddDua(false)} style={{ border: 'none', background: '#F1F5F9', borderRadius: '50%', width: 28, height: 28, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#64748B' }}>
                <i className="bi bi-x-lg" />
              </button>
            </div>

            <div style={{ marginBottom: 10 }}>
              <label style={{ fontSize: 12, fontWeight: 700, color: '#334155', display: 'block', marginBottom: 4 }}>দোয়ার শিরোনাম *</label>
              <input
                type="text"
                placeholder="যেমন: রিজিক বৃদ্ধির দোয়া"
                value={newDua.title}
                onChange={e => setNewDua({ ...newDua, title: e.target.value })}
                required
                style={{ width: '100%', padding: '8px 12px', borderRadius: 8, border: '1px solid #CBD5E1', fontSize: 13, boxSizing: 'border-box' }}
              />
            </div>

            <div style={{ marginBottom: 10 }}>
              <label style={{ fontSize: 12, fontWeight: 700, color: '#334155', display: 'block', marginBottom: 4 }}>ক্যাটাগরি নির্বাচন করুন</label>
              <select
                value={newDua.cat}
                onChange={e => setNewDua({ ...newDua, cat: e.target.value })}
                style={{ width: '100%', padding: '8px 12px', borderRadius: 8, border: '1px solid #CBD5E1', fontSize: 13, background: '#F8FAFC', boxSizing: 'border-box' }}
              >
                <option value="hidayat">🌿 হিদায়াত ও ঈমান</option>
                <option value="relief">🛡️ পেরেশানি ও ঋণমুক্তি</option>
                <option value="forgive">🤲 মাগফিরাত ও তওবা</option>
                <option value="parents">👨‍👩‍👧 পিতা-মাতার জন্য</option>
                <option value="kalyan">✨ দুনিয়া ও আখিরাত</option>
                <option value="custom">➕ নতুন ক্যাটাগরি তৈরি করুন...</option>
              </select>
            </div>

            {newDua.cat === 'custom' && (
              <div style={{ marginBottom: 10 }}>
                <label style={{ fontSize: 12, fontWeight: 700, color: '#D97706', display: 'block', marginBottom: 4 }}>নতুন ক্যাটাগরির নাম *</label>
                <input
                  type="text"
                  placeholder="যেমন: পরীক্ষা ও ইন্টারভিউ"
                  value={newDua.catLabel}
                  onChange={e => setNewDua({ ...newDua, catLabel: e.target.value })}
                  required
                  style={{ width: '100%', padding: '8px 12px', borderRadius: 8, border: '1px solid #F59E0B', background: '#FFFBEB', fontSize: 13, boxSizing: 'border-box' }}
                />
              </div>
            )}

            <div style={{ marginBottom: 10 }}>
              <label style={{ fontSize: 12, fontWeight: 700, color: '#334155', display: 'block', marginBottom: 4 }}>আরবি টেক্সট (ঐচ্ছিক)</label>
              <textarea
                rows={2}
                placeholder="رَبِّ زِدْنِي عِلْمًا"
                value={newDua.ar}
                onChange={e => setNewDua({ ...newDua, ar: e.target.value })}
                style={{ width: '100%', padding: '8px 12px', borderRadius: 8, border: '1px solid #CBD5E1', fontSize: 14, direction: 'rtl', boxSizing: 'border-box' }}
              />
            </div>

            <div style={{ marginBottom: 10 }}>
              <label style={{ fontSize: 12, fontWeight: 700, color: '#334155', display: 'block', marginBottom: 4 }}>বাংলা অর্থ ও উচ্চারণ *</label>
              <textarea
                rows={2}
                placeholder="হে আমার রব! আমার জ্ঞান বৃদ্ধি করে দিন..."
                value={newDua.bn}
                onChange={e => setNewDua({ ...newDua, bn: e.target.value })}
                required
                style={{ width: '100%', padding: '8px 12px', borderRadius: 8, border: '1px solid #CBD5E1', fontSize: 13, boxSizing: 'border-box' }}
              />
            </div>

            <div style={{ marginBottom: 16 }}>
              <label style={{ fontSize: 12, fontWeight: 700, color: '#334155', display: 'block', marginBottom: 4 }}>রেফারেন্স / সূত্র (ঐচ্ছিক)</label>
              <input
                type="text"
                placeholder="যেমন: সূরা ত্বহা: ১১৪"
                value={newDua.ref}
                onChange={e => setNewDua({ ...newDua, ref: e.target.value })}
                style={{ width: '100%', padding: '8px 12px', borderRadius: 8, border: '1px solid #CBD5E1', fontSize: 13, boxSizing: 'border-box' }}
              />
            </div>

            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
              <button type="button" onClick={() => setShowAddDua(false)} style={{ padding: '8px 14px', borderRadius: 8, border: '1px solid #CBD5E1', background: '#F8FAFC', fontWeight: 700, fontSize: 13, cursor: 'pointer' }}>Cancel</button>
              <button type="submit" style={{ padding: '8px 16px', borderRadius: 8, border: 'none', background: '#059669', color: '#fff', fontWeight: 700, fontSize: 13, cursor: 'pointer' }}>Save Dua</button>
            </div>
          </form>
        </div>
      )}

      {/* Custom Delete Confirmation Modal */}
      {duaToDelete && (
        <div onClick={() => setDuaToDelete(null)} style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.5)', zIndex: 1100, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <div onClick={e => e.stopPropagation()} style={{ width: '100%', maxWidth: 360, background: '#fff', borderRadius: 20, padding: 20, boxShadow: '0 20px 40px rgba(0,0,0,0.2)', textAlign: 'center' }}>
            <div style={{ width: 48, height: 48, borderRadius: '50%', background: '#FEE2E2', color: '#DC2626', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 12px', fontSize: 22 }}>
              <i className="bi bi-trash3" />
            </div>
            <h6 style={{ margin: '0 0 8px', fontWeight: 800, fontSize: 16, color: '#1E293B' }}>দোয়া মুছে ফেলতে চান?</h6>
            <p style={{ fontSize: 13, color: '#64748B', margin: '0 0 16px', lineHeight: 1.4 }}>
              <b>"{duaToDelete.title}"</b> দোয়াটি চিরতরে মুছে যাবে।
            </p>
            <div style={{ display: 'flex', gap: 8, justifyContent: 'center' }}>
              <button
                type="button"
                onClick={() => setDuaToDelete(null)}
                style={{ flex: 1, padding: '9px 14px', borderRadius: 10, border: '1px solid #CBD5E1', background: '#F8FAFC', fontWeight: 700, fontSize: 13, cursor: 'pointer', color: '#475569' }}
              >
                বাতিল
              </button>
              <button
                type="button"
                onClick={confirmDeleteDua}
                style={{ flex: 1, padding: '9px 14px', borderRadius: 10, border: 'none', background: '#DC2626', color: '#fff', fontWeight: 700, fontSize: 13, cursor: 'pointer' }}
              >
                মুছে ফেলুন
              </button>
            </div>
          </div>
        </div>
      )}

            {/* Mandatory Missed Reason Popup Modal */}
      {selectedMissedWaqt && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.7)', zIndex: 1100, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              let finalReason = manualMissedReason;
              if (manualMissedReason === '✍️ অন্যান্য...') {
                const trimmed = manualCustomReason.trim();
                if (!trimmed || trimmed.length < 2) {
                  return alert('অনুগ্রহ করে সালাত মিস হওয়ার সুনির্দিষ্ট কারণটি লিখুন (বাধ্যতামূলক)!');
                }
                finalReason = trimmed;
              }
              setPrayerStatus(selectedMissedWaqt.id, 'missed', finalReason);
              setSelectedMissedWaqt(null);
            }}
            onClick={e => e.stopPropagation()}
            style={{ width: '100%', maxWidth: 380, background: '#fff', borderRadius: 18, padding: 20, boxShadow: '0 20px 40px rgba(0,0,0,0.25)' }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12, color: '#DC2626' }}>
              <i className="bi bi-exclamation-octagon-fill fs-5" />
              <h6 style={{ margin: 0, fontWeight: 800, fontSize: 15 }}>{selectedMissedWaqt.bn} সালাত মিস হওয়ার কারণ *</h6>
            </div>
            <p style={{ fontSize: 11.5, color: '#64748B', margin: '0 0 12px' }}>
              সালাত মিস চিহ্নিত করতে সুনির্দিষ্ট কারণ নির্বাচন করা বাধ্যতামূলক। এটি স্বয়ংক্রিয়ভাবে কাযা উমরিতে যুক্ত হবে।
            </p>
            <select
              value={manualMissedReason}
              onChange={e => setManualMissedReason(e.target.value)}
              style={{ width: '100%', padding: '9px 12px', borderRadius: 10, border: '1px solid #CBD5E1', fontSize: 13, marginBottom: 10, background: '#F8FAFC' }}
            >
              <option value="😴 ঘুম থেকে উঠতে পারিনি">😴 ঘুম থেকে উঠতে পারিনি</option>
              <option value="🏢 কাজে/অফিসে ব্যস্ত ছিলাম">🏢 কাজে/অফিসে ব্যস্ত ছিলাম</option>
              <option value="🚗 ভ্রমণে/রাস্তায় ছিলাম">🚗 ভ্রমণে/রাস্তায় ছিলাম</option>
              <option value="🤒 অসুস্থ ছিলাম">🤒 অসুস্থ ছিলাম</option>
              <option value="😔 অলসতা/গাফলতি">😔 অলসতা/গাফলতি</option>
              <option value="✍️ অন্যান্য...">✍️ অন্যান্য...</option>
            </select>
            {manualMissedReason === '✍️ অন্যান্য...' && (
              <input
                type="text"
                placeholder="মিস হওয়ার কারণ লিখুন (বাধ্যতামূলক)..."
                value={manualCustomReason}
                onChange={e => setManualCustomReason(e.target.value)}
                autoFocus
                required
                minLength={2}
                style={{ width: '100%', padding: '9px 12px', borderRadius: 8, border: '1.5px solid #DC2626', fontSize: 13, marginBottom: 12, boxSizing: 'border-box', background: '#FEF2F2' }}
              />
            )}
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 10 }}>
              <button
                type="button"
                onClick={() => setSelectedMissedWaqt(null)}
                style={{ padding: '8px 14px', borderRadius: 8, border: '1px solid #CBD5E1', background: '#F8FAFC', fontWeight: 700, fontSize: 12, cursor: 'pointer' }}
              >
                বাতিল
              </button>
              <button
                type="submit"
                style={{ padding: '8px 16px', borderRadius: 8, border: 'none', background: '#DC2626', color: '#fff', fontWeight: 700, fontSize: 12, cursor: 'pointer' }}
              >
                কনফার্ম ও কাযায় যোগ
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Custom Jamat Time Modal */}
      {editingJamat && (
        <div onClick={() => setEditingJamat(null)} style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.5)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <form onClick={e => e.stopPropagation()} onSubmit={saveJamatTime} style={{ width: '100%', maxWidth: 340, background: '#fff', borderRadius: 16, padding: 18, boxShadow: '0 15px 30px rgba(0,0,0,0.2)' }}>
            <h6 style={{ margin: '0 0 12px', fontWeight: 800, color: '#065F46' }}>🕌 জামাতের সময় সেট করুন</h6>
            <input type="time" value={jamatInput} onChange={e => setJamatInput(e.target.value)} required style={{ width: '100%', padding: 10, borderRadius: 8, border: '1px solid #CBD5E1', fontSize: 15, marginBottom: 14, boxSizing: 'border-box' }} />
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
              <button type="button" onClick={() => setEditingJamat(null)} style={{ padding: '8px 14px', borderRadius: 8, border: '1px solid #CBD5E1', background: '#F8FAFC', fontWeight: 700, fontSize: 13, cursor: 'pointer' }}>Cancel</button>
              <button type="submit" style={{ padding: '8px 16px', borderRadius: 8, border: 'none', background: '#059669', color: '#fff', fontWeight: 700, fontSize: 13, cursor: 'pointer' }}>Save</button>
            </div>
          </form>
        </div>
      )}
      {/* Neki, Gunah & Mezan Modal */}
      {showNekiModal && (
        <div onClick={() => setShowNekiModal(false)} style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.55)', zIndex: 1050, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <div onClick={e => e.stopPropagation()} style={{ width: '100%', maxWidth: 400, maxHeight: '90dvh', overflowY: 'auto', background: '#fff', borderRadius: 20, padding: 18, boxShadow: '0 20px 40px rgba(0,0,0,0.2)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <h6 style={{ margin: 0, fontWeight: 800, fontSize: 16, color: '#065F46' }}>⚖️ মীযান (নেকি ও গুনাহ)</h6>
              <button type="button" onClick={() => setShowNekiModal(false)} style={{ border: 'none', background: '#F1F5F9', borderRadius: 8, width: 28, height: 28, fontWeight: 800, cursor: 'pointer' }}>✕</button>
            </div>

            {/* Neki vs Gunah Side-by-Side */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 10 }}>
              <div style={{ background: 'linear-gradient(135deg, #ECFDF5, #D1FAE5)', border: '1px solid #A7F3D0', borderRadius: 14, padding: 10, textAlign: 'center' }}>
                <div style={{ fontSize: 22, fontWeight: 900, color: '#059669' }}>{nekiStats.total}</div>
                <div style={{ fontSize: 11, fontWeight: 800, color: '#065F46' }}>✨ মোট নেকি (+{nekiStats.todayNeki} আজ)</div>
              </div>
              <div style={{ background: nekiStats.totalGunah > 0 ? '#FEF2F2' : '#F8FAFC', border: `1px solid ${nekiStats.totalGunah > 0 ? '#FECACA' : '#E2E8F0'}`, borderRadius: 14, padding: 10, textAlign: 'center' }}>
                <div style={{ fontSize: 22, fontWeight: 900, color: nekiStats.totalGunah > 0 ? '#DC2626' : '#059669' }}>{nekiStats.totalGunah}</div>
                <div style={{ fontSize: 11, fontWeight: 800, color: nekiStats.totalGunah > 0 ? '#991B1B' : '#475569' }}>
                  {nekiStats.totalGunah > 0 ? `⚠️ গুনাহ (+${nekiStats.todayGunah} আজ)` : '🛡️ ০ গুনাহ'}
                </div>
              </div>
            </div>

            {/* Live Mezan Scale Bar */}
            <div style={{ background: '#F8FAFC', border: '1px solid #E2E8F0', borderRadius: 12, padding: 10, marginBottom: 12 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, fontWeight: 800, marginBottom: 5 }}>
                <span style={{ color: '#059669' }}>নেকি {nekiStats.nekiPct}%</span>
                <span style={{ color: nekiStats.netStatus.color }}>{nekiStats.netStatus.text}</span>
                <span style={{ color: '#DC2626' }}>গুনাহ {nekiStats.gunahPct}%</span>
              </div>
              <div style={{ display: 'flex', height: 8, borderRadius: 6, overflow: 'hidden', background: '#E2E8F0' }}>
                <div style={{ width: `${nekiStats.nekiPct}%`, background: '#059669', transition: 'width 0.3s ease' }} />
                <div style={{ width: `${nekiStats.gunahPct}%`, background: '#DC2626', transition: 'width 0.3s ease' }} />
              </div>
              <div style={{ fontSize: 10, color: '#64748B', fontWeight: 700, marginTop: 4, textAlign: 'center' }}>
                {nekiStats.level.name} {nekiStats.level.next ? `• পরবর্তী: ${nekiStats.level.next} (${nekiStats.progress}%)` : ''}
              </div>
            </div>

            {/* Interactive 7-Tap Istighfar */}
            <div style={{ background: '#FFFBEB', border: '1px solid #FDE68A', borderRadius: 12, padding: 10, marginBottom: 12, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <div>
                <div style={{ fontSize: 12, fontWeight: 800, color: '#92400E' }}>🤲 দৈনিক তওবা ও ইস্তিগফার</div>
                <div style={{ fontSize: 10.5, color: '#B45309', fontWeight: 600 }}>
                  {istighfarTap >= 7 ? '✔ আজকের ইস্তিগফার সম্পন্ন (+১০ নেকি)' : `৭ বার "আস্তাগফিরুল্লাহ" পড়ুন (${istighfarTap}/৭)`}
                </div>
              </div>
              <button
                type="button"
                onClick={handleIstighfarTap}
                disabled={istighfarTap >= 7}
                style={{
                  border: 'none',
                  background: istighfarTap >= 7 ? '#059669' : '#D97706',
                  color: '#fff',
                  borderRadius: 10,
                  padding: '6px 12px',
                  fontSize: 11.5,
                  fontWeight: 800,
                  cursor: istighfarTap >= 7 ? 'default' : 'pointer',
                  whiteSpace: 'nowrap'
                }}
              >
                {istighfarTap >= 7 ? '✔ সম্পন্ন' : `আস্তাগফিরুল্লাহ (${istighfarTap}/৭)`}
              </button>
            </div>

            {/* Qaza Recovery CTA when Gunah > 0 */}
            {nekiStats.totalGunah > 0 && (
              <div style={{ background: '#FEF2F2', border: '1px solid #FECACA', borderRadius: 12, padding: 10, marginBottom: 12, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                <div style={{ fontSize: 10.5, color: '#991B1B', fontWeight: 700 }}>
                  💡 কাযা আদায় করলে গুনাহ মাফ হয়ে +৫ নেকি যোগ হবে!
                </div>
                <button
                  type="button"
                  onClick={() => { setShowNekiModal(false); setActiveTab('qaza'); playTone('click'); }}
                  style={{ border: 'none', background: '#DC2626', color: '#fff', borderRadius: 8, padding: '5px 10px', fontSize: 11, fontWeight: 800, cursor: 'pointer', whiteSpace: 'nowrap' }}
                >
                  কাযা আদায় →
                </button>
              </div>
            )}

            <div style={{ display: 'flex', flexDirection: 'column', gap: 5, fontSize: 11.5, fontWeight: 700 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', padding: '5px 10px', background: '#F8FAFC', borderRadius: 8 }}>
                <span>🕌 জামাতে সালাত ({nekiStats.jamatCount} × ২৭)</span>
                <span style={{ color: '#059669' }}>+{nekiStats.jamatCount * 27}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', padding: '5px 10px', background: '#F8FAFC', borderRadius: 8 }}>
                <span>🤲 একাকী সালাত ({nekiStats.aloneCount} × ১০)</span>
                <span style={{ color: '#0284C7' }}>+{nekiStats.aloneCount * 10}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', padding: '5px 10px', background: '#F8FAFC', borderRadius: 8 }}>
                <span>⏳ কাযা আদায় ({nekiStats.qazaCount} × ৫)</span>
                <span style={{ color: '#D97706' }}>+{nekiStats.qazaCount * 5}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', padding: '5px 10px', background: '#F8FAFC', borderRadius: 8 }}>
                <span>📿 দৈনিক আমল ({nekiStats.amolCount} × ১৫)</span>
                <span style={{ color: '#7C3AED' }}>+{nekiStats.amolCount * 15}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', padding: '5px 10px', background: '#FFFBEB', borderRadius: 8 }}>
                <span>🔥 ৭-দিন স্ট্রিক + ইস্তিগফার</span>
                <span style={{ color: '#B45309' }}>+{nekiStats.streakBonus + nekiStats.istighfarBonus}</span>
              </div>
              {nekiStats.missedCount > 0 && (
                <div style={{ display: 'flex', justifyContent: 'space-between', padding: '5px 10px', background: '#FEF2F2', borderRadius: 8 }}>
                  <span>❌ মিসড ({nekiStats.missedCount} × ২৭{nekiStats.overdueCount > 0 ? `, পুরনো ${nekiStats.overdueCount} × ৫` : ''})</span>
                  <span style={{ color: '#DC2626' }}>-{nekiStats.totalGunah}</span>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
      {voiceSpotlight && (
        <>
          <style>{`
            @keyframes voiceSpotlightPulse {
              0% { outline: 3px solid #10B981; outline-offset: -3px; box-shadow: 0 0 0 0 rgba(16, 185, 129, 0.7); }
              50% { outline: 3px solid #0EA5E9; outline-offset: -3px; box-shadow: 0 0 24px 6px rgba(14, 165, 233, 0.45); }
              100% { outline: 3px solid #10B981; outline-offset: -3px; box-shadow: 0 0 0 0 rgba(16, 185, 129, 0); }
            }
            .voice-spotlight-active {
              animation: voiceSpotlightPulse 1.1s ease-in-out 2;
              border-radius: 16px;
            }
          `}</style>
          <div
            className="voice-spotlight-active"
            style={{
              position: 'fixed',
              top: '16px',
              left: '50%',
              transform: 'translateX(-50%)',
              zIndex: 1070,
              background: 'linear-gradient(135deg, #059669, #0EA5E9)',
              color: '#fff',
              padding: '8px 16px',
              borderRadius: '999px',
              fontSize: '13px',
              fontWeight: 700,
              boxShadow: '0 8px 24px rgba(5, 150, 105, 0.35)',
              pointerEvents: 'none',
            }}
          >
            ✨ {({
              report: 'ড্যাশবোর্ড ও রিপোর্ট',
              daily: 'সালাত ও ওয়াক্ত',
              amol: 'আমল ও মুহাসাবা',
              qaza: 'কাযা ট্র্যাকার',
              tasbih: 'ডিজিটাল তাসবিহ',
              dua: 'দোয়া ও মুনাজাত',
            })[voiceSpotlight] || 'অ্যাকশন সম্পন্ন হয়েছে'}
          </div>
        </>
      )}
      <VoiceAssistant
        mode="islamic"
        onAction={(actionType, target, spokenText = '') => {
          if (actionType === 'switch_tab' && target) {
            setActiveTab(target);
            setVoiceSpotlight(target);
            setTimeout(() => setVoiceSpotlight(null), 2600);
            window.scrollTo({ top: 0, behavior: 'smooth' });
            const tabNames = {
              report: 'ড্যাশবোর্ড ও রিপোর্ট',
              daily: 'সালাত ও ওয়াক্ত',
              amol: 'আমল ও মুহাসাবা',
              qaza: 'কাযা ট্র্যাকার',
              tasbih: 'ডিজিটাল তাসবিহ',
              dua: 'দোয়া ও মুনাজাত',
            };
            return `জি, এখনই ${tabNames[target] || target} দেখাচ্ছি!`;
          }
          if (actionType === 'read_neki') {
            return `আপনার আজকের নেকি স্কোর ${nekiStats.total}। মাশাআল্লাহ, চালিয়ে যান!`;
          }
          if (actionType === 'mark_salat' && target) {
            const isReset = spokenText.includes('reset') || spokenText.includes('রিসেট');
            const isJamat = spokenText.includes('jamat') || spokenText.includes('জামাত');
            const modeVal = isReset ? null : isJamat ? 'jamat' : 'alone';
            setSalatLog((prev) => ({
              ...prev,
              [todayKey]: { ...(prev[todayKey] || {}), [target]: modeVal },
            }));
            setVoiceSpotlight(target);
            setTimeout(() => setVoiceSpotlight(null), 2600);
            const bnNames = { fajr: 'ফজর', dhuhr: 'যোহর', asr: 'আসর', maghrib: 'মাগরিব', isha: 'এশা' };
            const label = bnNames[target] || target;
            return isReset
              ? `আজকের ${label} নামাজ রিসেট করা হয়েছে।`
              : `মাশাআল্লাহ! আজকের ${label} নামাজ ${isJamat ? 'জামাতে' : 'একা'} মার্ক করা হয়েছে।`;
          }
          return null;
        }}
      />
    </div>
  );
}
