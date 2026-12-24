import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Bell,
  Calendar,
  Check,
  CloudSun,
  GitCompare,
  Landmark,
  LocateFixed,
  LogOut,
  MapPin,
  MessageSquare,
  Mic,
  Plus,
  Search,
  Tractor,
  Trash2,
  User,
  X,
} from 'lucide-react';
import { onAuthStateChanged, sendEmailVerification, signOut, type User as FirebaseUser } from 'firebase/auth';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import { AdminDashboard } from './components/AdminDashboard.tsx';
import { AuthModal } from './components/AuthModal.tsx';
import { ChatbotAssistant } from './components/ChatbotAssistant.tsx';
import { AiLeafLogo, GrowingPlantSuccess } from './components/GrowingAnimations.tsx';
import { auth } from './firebase.ts';
import { testConnection } from './firebase.ts';
import {
  deleteEquipmentFromFirestore,
  deleteReminderFromFirestore,
  ensureFirebaseUserProfile,
  isFirebaseAdminUser,
  loadAlertsFromFirestore,
  markNotificationReadInFirestore,
  saveBookingToFirestore,
  saveEquipmentToFirestore,
  saveReminderToFirestore,
  subscribeToAllUsers,
  subscribeToBookings,
  subscribeToCurrentUserProfile,
  subscribeToEquipment,
  subscribeToNotifications,
  subscribeToReminders,
  updateBookingStatusInFirestore,
} from './services/firestoreService.ts';
import {
  formatBookingStatusLabel,
  isActiveBookingStatus,
  isCancelledBookingStatus,
  isConfirmedBookingStatus,
  isPendingBookingStatus,
  isRejectedBookingStatus,
  type AvailabilityAlert,
  type BookingRecord,
  type EquipmentItem,
  type FarmerLoanRecord,
  type KnowledgeBase,
  type LanguageCode,
  type LoanProgram,
  type ManagedUserProfile,
  type NotificationRecord,
  type RepaymentReminder,
  type UserPublic,
  type WeatherResponse,
} from './types.ts';
import { api, setAuthToken } from './utils/api.ts';
import {
  detectRealLocation,
  loadPersistedLocation,
  savePersistedLocation,
  tryNetworkLocation,
  type PersistedLocationState,
} from './utils/location.ts';
import { downloadCalendarReminderIcs } from './utils/speech.ts';

type ActiveSection = 'equipment' | 'bookings' | 'loans' | 'admin';

const HERO_IMAGE_PATH = '/src/assets/images/hero_krishiconnect_farm_1795858549410.jpg';

const CATEGORIES = [
  'All',
  'Tractor',
  'Rotavator',
  'Cultivator',
  'Harvester',
  'Sprayer',
  'Seed Drill',
  'Plough',
] as const;

function formatUserFacingError(err: unknown, fallback: string): string {
  const raw = err instanceof Error ? err.message : fallback;
  try {
    const parsed = JSON.parse(raw) as { error?: string };
    if (parsed && typeof parsed.error === 'string') {
      if (parsed.error.toLowerCase().includes('permission')) {
        return 'Permission denied while saving to Firebase Firestore. Please make sure you are signed in with a verified farmer account.';
      }
      if (parsed.error.toLowerCase().includes('offline') || parsed.error.toLowerCase().includes('network')) {
        return 'Unable to reach Firebase Firestore right now. Please check your internet connection and try again.';
      }
      return parsed.error;
    }
  } catch {
    // Plain error message
  }
  return raw || fallback;
}

function ImplementFallbackIllustration({ category }: { category: EquipmentItem['category'] }) {
  return (
    <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-emerald-50 via-white to-slate-100 p-6 text-emerald-800">
      <svg
        viewBox="0 0 120 80"
        className="h-20 w-28 text-emerald-700"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.2"
        aria-hidden="true"
      >
        <rect x="14" y="24" width="92" height="10" rx="2" />
        <path d="M24 34v18l-8 10M44 34v18l-8 10M64 34v18l-8 10M84 34v18l-8 10M100 34v18l-8 10" />
        <path d="M46 24L60 10l14 14" />
        <circle cx="60" cy="14" r="3" fill="currentColor" />
      </svg>
      <span className="mt-2 text-xs font-medium text-slate-600">{category} Implement</span>
    </div>
  );
}

function BookingStatusBadge({ status }: { status: BookingRecord['status'] }) {
  const prevStatusRef = useRef<BookingRecord['status']>(status);
  const [pulseApproved, setPulseApproved] = useState(false);
  const isConfirmed = isConfirmedBookingStatus(status);
  const isPending = isPendingBookingStatus(status);
  const isCancelledOrRejected = isCancelledBookingStatus(status) || isRejectedBookingStatus(status);
  const label = formatBookingStatusLabel(status);

  useEffect(() => {
    const prev = prevStatusRef.current;
    prevStatusRef.current = status;

    if (!isConfirmedBookingStatus(prev) && isConfirmed) {
      setPulseApproved(true);
      const timer = window.setTimeout(() => setPulseApproved(false), 1400);
      return () => window.clearTimeout(timer);
    }

    if (!isConfirmed) {
      setPulseApproved(false);
    }
    return undefined;
  }, [status, isConfirmed]);

  const badgeTone = isConfirmed
    ? 'bg-emerald-50 text-emerald-700 ring-emerald-200'
    : isPending
      ? 'bg-amber-50 text-amber-700 ring-amber-200'
      : isCancelledOrRejected
        ? 'bg-red-50 text-red-700 ring-red-200'
        : 'bg-slate-100 text-slate-700 ring-slate-200';

  return (
    <div className="relative inline-flex min-h-[28px] items-center py-0.5">
      <AnimatePresence mode="wait">
        <motion.span
          key={status}
          initial={{ opacity: 0, y: 6, scale: 0.98 }}
          animate={
            pulseApproved && isConfirmed
              ? {
                  opacity: 1,
                  y: 0,
                  scale: [1, 1.045, 1, 1.025, 1],
                  boxShadow: [
                    '0 0 0 0 rgba(16, 185, 129, 0.4)',
                    '0 0 0 6px rgba(16, 185, 129, 0)',
                    '0 0 0 0 rgba(16, 185, 129, 0.25)',
                    '0 0 0 5px rgba(16, 185, 129, 0)',
                    '0 0 0 0 rgba(16, 185, 129, 0)',
                  ],
                }
              : {
                  opacity: 1,
                  y: 0,
                  scale: 1,
                  boxShadow: '0 0 0 0 rgba(16, 185, 129, 0)',
                }
          }
          exit={{ opacity: 0, y: -6, scale: 0.98 }}
          transition={
            pulseApproved && isConfirmed
              ? {
                  opacity: { duration: 0.24, ease: [0.22, 1, 0.36, 1] },
                  y: { duration: 0.24, ease: [0.22, 1, 0.36, 1] },
                  scale: { duration: 1.05, times: [0, 0.28, 0.52, 0.78, 1], ease: 'easeInOut' },
                  boxShadow: { duration: 1.05, times: [0, 0.42, 0.52, 0.9, 1], ease: 'easeOut' },
                }
              : { duration: 0.24, ease: [0.22, 1, 0.36, 1] }
          }
          className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-md px-2.5 py-1 text-xs font-semibold ring-1 ring-inset transition-colors duration-200 ${badgeTone}`}
        >
          {isConfirmed && <GrowingPlantSuccess className="h-4 w-4 shrink-0" />}
          {label}
        </motion.span>
      </AnimatePresence>
    </div>
  );
}

export default function App() {
  const [activeSection, setActiveSection] = useState<ActiveSection>('equipment');
  const [user, setUser] = useState<UserPublic | null>(null);
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [language, setLanguage] = useState<LanguageCode>('en');

  // Core data
  const [expressEquipment, setExpressEquipment] = useState<EquipmentItem[]>([]);
  const [firestoreEquipment, setFirestoreEquipment] = useState<EquipmentItem[]>([]);
  const [bookings, setBookings] = useState<BookingRecord[]>([]);
  const [managedUsers, setManagedUsers] = useState<ManagedUserProfile[]>([]);
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const [loanPrograms, setLoanPrograms] = useState<LoanProgram[]>([]);
  const [userLoans, setUserLoans] = useState<FarmerLoanRecord[]>([]);
  const [reminders, setReminders] = useState<RepaymentReminder[]>([]);
  const [alerts, setAlerts] = useState<AvailabilityAlert[]>([]);
  const [knowledge, setKnowledge] = useState<KnowledgeBase>({ bookingRules: [], faqs: [] });
  const [weather, setWeather] = useState<WeatherResponse | null>(null);

  // Merge seeded Express equipment catalog with live Firestore equipment listings
  const equipment = useMemo<EquipmentItem[]>(() => {
    if (firestoreEquipment.length === 0) return expressEquipment;
    const byId = new Map<string, EquipmentItem>();
    for (const item of expressEquipment) {
      byId.set(item.id, item);
    }
    for (const fsItem of firestoreEquipment) {
      const existing = byId.get(fsItem.id);
      if (existing) {
        byId.set(fsItem.id, {
          ...existing,
          ...fsItem,
          suitableCrops: existing.suitableCrops,
          suitableActivities: existing.suitableActivities,
          specs: existing.specs,
          imageUrl: existing.imageUrl,
        });
      } else {
        byId.set(fsItem.id, fsItem);
      }
    }
    return Array.from(byId.values());
  }, [expressEquipment, firestoreEquipment]);

  // Equipment owner modal & form state
  const [ownerModalOpen, setOwnerModalOpen] = useState(false);
  const [ownerEqBusy, setOwnerEqBusy] = useState(false);
  const [ownerEqError, setOwnerEqError] = useState<string | null>(null);
  const [ownerNewEq, setOwnerNewEq] = useState<{
    name: string;
    category: EquipmentItem['category'];
    purpose: string;
    horsepowerOrCapacity: string;
    hourlyRate: number;
    dailyRate: number;
    available: boolean;
    availabilityNote: string;
    hubsText: string;
  }>({
    name: '',
    category: 'Tractor',
    purpose: '',
    horsepowerOrCapacity: '',
    hourlyRate: 500,
    dailyRate: 3500,
    available: true,
    availabilityNote: 'Available for booking',
    hubsText: 'Mandya',
  });
  const [persistedLocation, setPersistedLocation] = useState<PersistedLocationState | null>(() =>
    loadPersistedLocation(),
  );
  const [locationQuery, setLocationQuery] = useState(
    () => loadPersistedLocation()?.label || 'Mandya,IN',
  );
  const [manualLocationInput, setManualLocationInput] = useState('');
  const [geoCoords, setGeoCoords] = useState<{ lat: number; lon: number } | null>(() => {
    const saved = loadPersistedLocation();
    return saved ? { lat: saved.lat, lon: saved.lon } : null;
  });
  const [locatingGps, setLocatingGps] = useState(false);
  const [locationNotice, setLocationNotice] = useState<string | null>(null);
  const [locationNoticeTone, setLocationNoticeTone] = useState<'info' | 'warn'>('info');
  const [loadingData, setLoadingData] = useState(true);

  // Filters & comparisons
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<(typeof CATEGORIES)[number]>('All');
  const [selectedHub, setSelectedHub] = useState('All');
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [compareOpen, setCompareOpen] = useState(false);
  const [expandedEquipId, setExpandedEquipId] = useState<string | null>(null);

  // Modals & Chatbot
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authModalTab, setAuthModalTab] = useState<'farmer' | 'admin'>('farmer');
  const [chatOpen, setChatOpen] = useState(false);
  const [chatInitialPrompt, setChatInitialPrompt] = useState<string | null>(null);

  // Direct booking modal
  const [bookingEquipment, setBookingEquipment] = useState<EquipmentItem | null>(null);
  const [pendingBookingEquipment, setPendingBookingEquipment] = useState<EquipmentItem | null>(null);
  const [bookVillage, setBookVillage] = useState('Mandya');
  const [bookDate, setBookDate] = useState(() => {
    const d = new Date(Date.now() + 86400000);
    return d.toISOString().slice(0, 10);
  });
  const [bookHours, setBookHours] = useState(4);
  const [bookNotes, setBookNotes] = useState('');
  const [bookBusy, setBookBusy] = useState(false);
  const [bookError, setBookError] = useState<string | null>(null);
  const [pageBanner, setPageBanner] = useState<string | null>(null);
  const [pageBannerTone, setPageBannerTone] = useState<'success' | 'error' | 'info'>('success');

  const showPageBanner = useCallback(
    (message: string, tone: 'success' | 'error' | 'info' = 'success', scrollTop = false) => {
      setPageBanner(message);
      setPageBannerTone(tone);
      if (scrollTop && typeof window !== 'undefined') {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    },
    [],
  );

  const loadPublicData = useCallback(async () => {
    try {
      const [eqRes, knowRes, loanRes] = await Promise.all([
        api.getEquipment(),
        api.getKnowledge(),
        api.getLoans(),
      ]);
      setExpressEquipment(eqRes.equipment);
      setKnowledge(knowRes.knowledge);
      setLoanPrograms(loanRes.loanPrograms);
    } finally {
      setLoadingData(false);
    }
  }, []);

  const loadUserData = useCallback(async (currentUser: UserPublic | null) => {
    if (!currentUser) {
      setBookings([]);
      setManagedUsers([]);
      setNotifications([]);
      setUserLoans([]);
      setReminders([]);
      setAlerts([]);
      return;
    }
    if (currentUser.authProvider === 'firebase') {
      // Bookings & reminders are live-synced via onSnapshot when signed in with Firebase
      const currentFb = auth.currentUser;
      if (currentFb) {
        loadAlertsFromFirestore(currentFb)
          .then(setAlerts)
          .catch(() => undefined);
      }
      return;
    }
    try {
      const [bkRes, loanRes, remRes, altRes] = await Promise.all([
        api.getBookings(),
        api.getLoans(),
        api.getReminders(),
        api.getAlerts(),
      ]);
      setBookings(bkRes.bookings);
      setUserLoans(loanRes.userLoans);
      setReminders(remRes.reminders);
      setAlerts(altRes.alerts);
    } catch {
      // ignore if session expired
    }
  }, []);

  const persistCoordinates = useCallback(
    (
      lat: number,
      lon: number,
      source: PersistedLocationState['source'],
      label?: string,
    ) => {
      const next: PersistedLocationState = {
        lat,
        lon,
        source,
        label,
        updatedAt: new Date().toISOString(),
      };
      setGeoCoords({ lat, lon });
      setPersistedLocation(next);
      savePersistedLocation(next);
      if (label) {
        setLocationQuery(label);
      }
    },
    [],
  );

  const fetchWeatherForCoords = useCallback(
    async (
      lat: number,
      lon: number,
      hint?: string,
      source: PersistedLocationState['source'] = 'gps',
    ): Promise<WeatherResponse | null> => {
      persistCoordinates(lat, lon, source, hint);
      setLocationNotice(null);
      try {
        const wx = await api.getWeather({ lat, lon, hint });
        setWeather(wx);
        if (wx.connected && wx.location) {
          persistCoordinates(lat, lon, source, wx.location);
        }
        return wx;
      } catch {
        return null;
      }
    },
    [persistCoordinates],
  );

  const handleDetectGpsLocation = useCallback(async (): Promise<WeatherResponse | null> => {
    setLocatingGps(true);
    setLocationNotice(null);

    // Prioritize browser's native navigator.geolocation.getCurrentPosition API first
    if (typeof navigator !== 'undefined' && navigator.geolocation) {
      const directPos = await new Promise<{
        ok: boolean;
        lat?: number;
        lon?: number;
      }>((resolve) => {
        navigator.geolocation.getCurrentPosition(
          (pos) => {
            resolve({ ok: true, lat: pos.coords.latitude, lon: pos.coords.longitude });
          },
          () => {
            resolve({ ok: false });
          },
          { enableHighAccuracy: true, timeout: 9000, maximumAge: 60000 },
        );
      });

      if (directPos.ok && typeof directPos.lat === 'number' && typeof directPos.lon === 'number') {
        const wx = await fetchWeatherForCoords(directPos.lat, directPos.lon, undefined, 'gps');
        if (wx?.connected && wx.location) {
          setBookVillage(wx.location.split(',')[0].trim());
          setLocationNoticeTone('info');
          setLocationNotice(`Live GPS location detected: ${wx.location}`);
        }
        setLocatingGps(false);
        return wx;
      }
    }

    try {
      const detected = await detectRealLocation();
      const wx = await fetchWeatherForCoords(
        detected.lat,
        detected.lon,
        detected.placeHint,
        detected.source,
      );
      if (wx?.connected && wx.location) {
        setBookVillage(wx.location.split(',')[0].trim());
        setLocationNoticeTone('info');
        setLocationNotice(
          detected.source === 'gps'
            ? `Live GPS location detected: ${wx.location}`
            : `Device GPS unavailable here — detected your approximate location (${wx.location}) from your network. Enter your village below for exact local readings.`,
        );
      }
      return wx;
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      setLocationNoticeTone('warn');
      if (msg === 'PERMISSION_DENIED') {
        setLocationNotice('Location permission was denied. Enter your village or district name below.');
      } else {
        setLocationNotice('Could not detect location automatically right now. Enter your village or district name below.');
      }
      return null;
    } finally {
      setLocatingGps(false);
    }
  }, [fetchWeatherForCoords]);

  const handleSetManualLocation = useCallback(
    async (place: string): Promise<WeatherResponse | null> => {
      const clean = place.trim();
      if (!clean) return null;
      setLocatingGps(true);
      setLocationNotice(null);
      setLocationQuery(clean);
      try {
        const wx = await api.getWeather({ location: clean });
        setWeather(wx);
        if (wx.connected && wx.location) {
          setLocationQuery(wx.location);
          setBookVillage(wx.location.split(',')[0].trim());
          if (typeof wx.latitude === 'number' && typeof wx.longitude === 'number') {
            persistCoordinates(wx.latitude, wx.longitude, 'manual', wx.location);
          } else {
            setGeoCoords(null);
            setPersistedLocation(null);
            savePersistedLocation(null);
          }
        } else if (!wx.connected) {
          setLocationNoticeTone('warn');
          setLocationNotice(wx.message);
        }
        return wx;
      } catch {
        setLocationNoticeTone('warn');
        setLocationNotice('Could not update weather for that location right now.');
        return null;
      } finally {
        setLocatingGps(false);
      }
    },
    [persistCoordinates],
  );

  useEffect(() => {
    void loadPublicData();

    let cancelled = false;
    const initWeather = async () => {
      // 1. Hydrate weather immediately if persistent coordinates were saved previously
      const saved = loadPersistedLocation();
      if (saved && !cancelled) {
        void fetchWeatherForCoords(saved.lat, saved.lon, saved.label, saved.source);
      }

      // 2. Prioritize navigator.geolocation.getCurrentPosition for real-time GPS coordinates
      if (typeof navigator !== 'undefined' && navigator.geolocation) {
        const gpsResult = await new Promise<{
          ok: boolean;
          lat?: number;
          lon?: number;
        }>((resolve) => {
          navigator.geolocation.getCurrentPosition(
            (pos) => resolve({ ok: true, lat: pos.coords.latitude, lon: pos.coords.longitude }),
            () => resolve({ ok: false }),
            { enableHighAccuracy: true, timeout: 8000, maximumAge: 60000 },
          );
        });

        if (gpsResult.ok && typeof gpsResult.lat === 'number' && typeof gpsResult.lon === 'number' && !cancelled) {
          const wx = await fetchWeatherForCoords(gpsResult.lat, gpsResult.lon, undefined, 'gps');
          if (wx?.connected) return;
        }
      }

      if (saved && !cancelled) {
        return;
      }

      // 3. Fallback to real network location if GPS was unavailable and no saved location exists
      const netLoc = await tryNetworkLocation();
      if (netLoc && !cancelled) {
        const wx = await fetchWeatherForCoords(netLoc.lat, netLoc.lon, netLoc.placeHint, 'network');
        if (wx?.connected) return;
      }

      if (!cancelled) {
        api
          .getWeather({ location: 'Mandya,IN' })
          .then((wx) => {
            if (!cancelled) setWeather(wx);
          })
          .catch(() => {
            if (!cancelled) setWeather(null);
          });
      }
    };
    void initWeather();

    return () => {
      cancelled = true;
    };
  }, [loadPublicData, fetchWeatherForCoords]);

  // Record deduplicated anonymous visitor count for Hub Admin overview
  useEffect(() => {
    try {
      const storageKey = 'krishiconnect_visitor_id';
      let visitorId = localStorage.getItem(storageKey);
      if (!visitorId || !/^[a-zA-Z0-9_-]{8,80}$/.test(visitorId)) {
        visitorId =
          typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
            ? crypto.randomUUID()
            : `kc_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
        localStorage.setItem(storageKey, visitorId);
      }
      void api.recordVisit(visitorId).catch(() => undefined);
    } catch {
      // Ignore storage access errors in private iframes
    }
  }, []);

  // Test Firestore connection once on mount and subscribe to public equipment catalog
  useEffect(() => {
    void testConnection();
    const unsubEq = subscribeToEquipment(setFirestoreEquipment);
    return () => unsubEq();
  }, []);

  // Subscribe to Firebase Auth state changes
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (fbUser) => {
      setFirebaseUser(fbUser);
      setAuthReady(true);
      if (fbUser) {
        try {
          const profile = await ensureFirebaseUserProfile(fbUser);
          setAuthToken(null);
          setUser(profile);
        } catch (err) {
          console.error('Failed to sync Firebase user profile:', err);
        }
      }
    });
    return unsubscribe;
  }, []);

  // Real-time Firestore subscriptions (strictly gated on authReady + firebaseUser + emailVerified)
  useEffect(() => {
    if (!authReady || !firebaseUser || user?.authProvider !== 'firebase') return;
    if (!firebaseUser.emailVerified) return;

    const isAdmin = isFirebaseAdminUser(firebaseUser) || user.role === 'admin';
    const unsubProfile = subscribeToCurrentUserProfile(firebaseUser, setUser);
    const unsubBookings = subscribeToBookings(firebaseUser, isAdmin, setBookings);
    const unsubReminders = subscribeToReminders(firebaseUser, setReminders);
    const unsubNotifications = subscribeToNotifications(firebaseUser, isAdmin, setNotifications);
    const unsubUsers = isAdmin ? subscribeToAllUsers(setManagedUsers) : () => undefined;
    loadAlertsFromFirestore(firebaseUser)
      .then(setAlerts)
      .catch(() => undefined);

    return () => {
      unsubProfile();
      unsubBookings();
      unsubReminders();
      unsubNotifications();
      unsubUsers();
    };
  }, [authReady, firebaseUser, user?.authProvider, user?.role, firebaseUser?.emailVerified]);

  useEffect(() => {
    void loadUserData(user);
    if (user?.village && !geoCoords && !persistedLocation) {
      setBookVillage(user.village);
      setLocationQuery(user.village);
      api
        .getWeather({ location: user.village })
        .then(setWeather)
        .catch(() => undefined);
    }
  }, [user, geoCoords, persistedLocation, loadUserData]);

  const refreshAll = useCallback(async () => {
    await loadPublicData();
    await loadUserData(user);
  }, [loadPublicData, loadUserData, user]);

  const allHubs = useMemo(() => {
    const set = new Set<string>();
    equipment.forEach((e) => e.hubs.forEach((h) => set.add(h)));
    return ['All', ...Array.from(set).sort()];
  }, [equipment]);

  const filteredEquipment = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return equipment.filter((item) => {
      if (selectedCategory !== 'All' && item.category !== selectedCategory) return false;
      if (selectedHub !== 'All' && !item.hubs.includes(selectedHub)) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.purpose.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        item.suitableCrops.some((c) => c.toLowerCase().includes(q)) ||
        item.suitableActivities.some((a) => a.toLowerCase().includes(q))
      );
    });
  }, [equipment, searchQuery, selectedCategory, selectedHub]);

  const comparedItems = useMemo(
    () => equipment.filter((e) => compareIds.includes(e.id)),
    [equipment, compareIds],
  );

  const toggleCompare = (item: EquipmentItem) => {
    setCompareIds((prev) => {
      if (prev.includes(item.id)) return prev.filter((id) => id !== item.id);
      if (prev.length >= 3) return [...prev.slice(1), item.id];
      return [...prev, item.id];
    });
  };

  const availableEquipment = useMemo(
    () => equipment.filter((item) => item.available),
    [equipment],
  );

  const handleOpenBookingModal = (item?: EquipmentItem) => {
    const target = item ?? availableEquipment[0] ?? null;
    if (!target) {
      showPageBanner('No equipment is currently available for booking.', 'error', true);
      return;
    }
    if (!target.available) {
      showPageBanner(
        `${target.name} is currently unavailable (${target.availabilityNote || 'check back later'}).`,
        'info',
        true,
      );
      return;
    }
    if (!user) {
      setPendingBookingEquipment(target);
      setBookError(null);
      setAuthModalTab('farmer');
      setAuthModalOpen(true);
      showPageBanner(`Please sign in as a farmer to book ${target.name}.`, 'info', false);
      return;
    }
    if (user.role === 'admin') {
      showPageBanner('Please sign in with a farmer account to book equipment.', 'info', true);
      return;
    }
    if (user.authProvider === 'firebase') {
      const fb = firebaseUser ?? auth.currentUser;
      if (!fb?.emailVerified) {
        showPageBanner(
          'Please verify your email address before booking equipment.',
          'info',
          true,
        );
        return;
      }
      if (user.accountStatus === 'pending') {
        showPageBanner(
          'Your account is pending Admin approval. You will be able to book equipment once approved.',
          'info',
          true,
        );
        return;
      }
      if (user.accountStatus === 'rejected') {
        showPageBanner(
          user.reviewNote
            ? `Your registration was not approved: ${user.reviewNote}`
            : 'Your registration was not approved by the Hub Admin. Please contact support.',
          'error',
          true,
        );
        return;
      }
    }
    if (!bookVillage.trim() && user.village) {
      setBookVillage(user.village);
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(bookDate)) {
      setBookDate(new Date(Date.now() + 86400000).toISOString().slice(0, 10));
    }
    setBookError(null);
    setBookingEquipment(target);
  };

  const handleSubmitBooking = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bookingEquipment) {
      setBookError('Please select an available piece of equipment.');
      return;
    }
    if (!bookingEquipment.available) {
      setBookError(`${bookingEquipment.name} is currently unavailable. Please choose another machine.`);
      return;
    }
    const cleanVillage = bookVillage.trim();
    if (!cleanVillage) {
      setBookError('Please enter your village or field location.');
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(bookDate)) {
      setBookError('Please choose a valid booking date.');
      return;
    }
    const hours = Math.round(Number(bookHours));
    if (!Number.isFinite(hours) || hours < 1 || hours > 72) {
      setBookError('Duration must be between 1 and 72 hours.');
      return;
    }

    setBookError(null);
    setBookBusy(true);
    try {
      let booking: BookingRecord;
      if (user?.authProvider === 'firebase') {
        const activeFbUser = firebaseUser ?? auth.currentUser;
        if (!activeFbUser) {
          setBookError('Your cloud sign-in session expired. Please sign in again to submit your booking.');
          setBookBusy(false);
          return;
        }
        if (!activeFbUser.emailVerified) {
          setBookError('Please verify your email address before submitting a booking.');
          setBookBusy(false);
          return;
        }
        if (user.accountStatus !== 'approved') {
          setBookError('Your account must be approved by the Hub Admin before submitting a booking.');
          setBookBusy(false);
          return;
        }
        if (!firebaseUser) {
          setFirebaseUser(activeFbUser);
        }
        const bkId = `KC-BK-${Date.now().toString(36).slice(-4).toUpperCase()}${Math.floor(100 + Math.random() * 900)}`;
        const fullDays = Math.floor(hours / 8);
        const remHours = hours % 8;
        const estimatedTotal = fullDays * bookingEquipment.dailyRate + remHours * bookingEquipment.hourlyRate;
        booking = await saveBookingToFirestore(activeFbUser, {
          id: bkId,
          farmerName: user.name,
          equipmentId: bookingEquipment.id,
          equipmentName: bookingEquipment.name,
          village: cleanVillage,
          date: bookDate,
          durationHours: hours,
          estimatedTotal,
          notes: bookNotes.trim(),
        });
      } else {
        const res = await api.createBooking({
          equipmentId: bookingEquipment.id,
          village: cleanVillage,
          date: bookDate,
          durationHours: hours,
          notes: bookNotes.trim(),
        });
        booking = res.booking;
        await refreshAll();
      }
      setBookingEquipment(null);
      setBookNotes('');
      setBookError(null);
      setActiveSection('bookings');
      showPageBanner(
        `Booking ${booking.id} submitted for ${booking.equipmentName}. Current status: ${booking.status}.`,
        'success',
        true,
      );
    } catch (err) {
      setBookError(formatUserFacingError(err, 'Booking request failed. Please try again.'));
    } finally {
      setBookBusy(false);
    }
  };

  const handleCancelBooking = async (id: string) => {
    try {
      if (user?.authProvider === 'firebase' && (firebaseUser ?? auth.currentUser)) {
        await updateBookingStatusInFirestore(id, 'cancelled');
        showPageBanner(`Booking ${id} has been cancelled.`, 'info', false);
      } else {
        const { booking } = await api.cancelBooking(id);
        await refreshAll();
        showPageBanner(`Booking ${booking.id} has been cancelled.`, 'info', false);
      }
    } catch (err) {
      showPageBanner(formatUserFacingError(err, 'Could not cancel booking.'), 'error', true);
    }
  };

  const handleMarkNotificationRead = async (notificationId: string) => {
    try {
      await markNotificationReadInFirestore(notificationId);
    } catch (err) {
      showPageBanner(formatUserFacingError(err, 'Could not mark notification as read.'), 'error', false);
    }
  };

  const handleVerifyEmailRefresh = async () => {
    const fb = firebaseUser ?? auth.currentUser;
    if (!fb) return;
    try {
      await fb.reload();
      await fb.getIdToken(true);
      const refreshed = auth.currentUser ?? fb;
      if (!refreshed.emailVerified) {
        showPageBanner(
          'Your email is still unverified. Click the link in your inbox (check spam) and try again.',
          'info',
          true,
        );
        return;
      }
      setFirebaseUser(refreshed);
      const profile = await ensureFirebaseUserProfile(refreshed);
      setUser(profile);
      showPageBanner(
        profile.accountStatus === 'approved'
          ? 'Email verified! Your account is active.'
          : 'Email verified! Your registration has been submitted for Admin approval.',
        'success',
        true,
      );
    } catch (err) {
      showPageBanner(formatUserFacingError(err, 'Could not check email verification status.'), 'error', true);
    }
  };

  const handleResendVerificationBanner = async () => {
    const fb = firebaseUser ?? auth.currentUser;
    if (!fb) return;
    try {
      await sendEmailVerification(fb);
      showPageBanner(`Verification email resent to ${fb.email}.`, 'success', true);
    } catch (err) {
      showPageBanner(formatUserFacingError(err, 'Could not resend verification email.'), 'error', true);
    }
  };

  const handleOwnerCreateEquipment = async (e: React.FormEvent) => {
    e.preventDefault();
    const fb = firebaseUser ?? auth.currentUser;
    if (!fb || !user || user.role !== 'equipment_owner' || user.accountStatus !== 'approved') {
      setOwnerEqError('Only approved Equipment Owner accounts can list machinery.');
      return;
    }
    setOwnerEqError(null);
    setOwnerEqBusy(true);
    try {
      const hubs = ownerNewEq.hubsText
        .split(',')
        .map((h) => h.trim())
        .filter(Boolean);
      await saveEquipmentToFirestore(
        fb,
        {
          name: ownerNewEq.name,
          category: ownerNewEq.category,
          purpose: ownerNewEq.purpose,
          horsepowerOrCapacity: ownerNewEq.horsepowerOrCapacity,
          hourlyRate: ownerNewEq.hourlyRate,
          dailyRate: ownerNewEq.dailyRate,
          available: ownerNewEq.available,
          availabilityNote: ownerNewEq.availabilityNote,
          hubs: hubs.length > 0 ? hubs : [user.village || 'Mandya'],
          ownerName: user.name,
        },
        true,
        false,
      );
      setOwnerNewEq({
        name: '',
        category: 'Tractor',
        purpose: '',
        horsepowerOrCapacity: '',
        hourlyRate: 500,
        dailyRate: 3500,
        available: true,
        availabilityNote: 'Available for booking',
        hubsText: user.village || 'Mandya',
      });
      showPageBanner('Your equipment listing has been published to Cloud Firestore.', 'success', true);
    } catch (err) {
      setOwnerEqError(formatUserFacingError(err, 'Could not save equipment listing.'));
    } finally {
      setOwnerEqBusy(false);
    }
  };

  const handleOwnerDeleteEquipment = async (item: EquipmentItem) => {
    try {
      await deleteEquipmentFromFirestore(item.id);
      showPageBanner(`Removed ${item.name} from listings.`, 'info', false);
    } catch (err) {
      setOwnerEqError(formatUserFacingError(err, 'Could not remove equipment listing.'));
    }
  };

  const ownerEquipment = useMemo(
    () => (user?.role === 'equipment_owner' ? firestoreEquipment.filter((eq) => eq.ownerId === user.id) : []),
    [user, firestoreEquipment],
  );

  const handleSaveLoanReminder = async (loan: FarmerLoanRecord) => {
    if (!user) {
      setAuthModalTab('farmer');
      setAuthModalOpen(true);
      return;
    }
    if (!loan.nextDueDate) return;
    try {
      if (user.authProvider === 'firebase' && firebaseUser) {
        await saveReminderToFirestore(firebaseUser, {
          id: `rem-${Date.now()}`,
          loanId: loan.id,
          title: `${loan.programTitle} Next Repayment`,
          dueDate: loan.nextDueDate,
          amount: loan.nextDueAmount,
        });
      } else {
        await api.createReminder({
          loanId: loan.id,
          title: `${loan.programTitle} Next Repayment`,
          dueDate: loan.nextDueDate,
          amount: loan.nextDueAmount,
        });
        await refreshAll();
      }
      if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
        await Notification.requestPermission().catch(() => undefined);
      }
      setPageBanner(
        `Repayment reminder saved for ${loan.nextDueDate}. You can also download the .ics calendar file for phone alerts.`,
      );
    } catch (err) {
      setPageBanner(err instanceof Error ? err.message : 'Could not save reminder.');
    }
  };

  const handleDeleteReminder = async (id: string) => {
    try {
      if (user?.authProvider === 'firebase' && firebaseUser) {
        await deleteReminderFromFirestore(id);
      } else {
        await api.deleteReminder(id);
        await refreshAll();
      }
    } catch (err) {
      setPageBanner(err instanceof Error ? err.message : 'Failed to delete reminder.');
    }
  };

  const handleLogout = async () => {
    if (firebaseUser) {
      await signOut(auth).catch(() => undefined);
    }
    setAuthToken(null);
    setUser(null);
    setFirebaseUser(null);
    setPageBanner('Signed out successfully.');
  };

  const estimateBookingPrice = useMemo(() => {
    if (!bookingEquipment) return 0;
    const days = Math.floor(bookHours / 8);
    const rem = bookHours % 8;
    return days * bookingEquipment.dailyRate + rem * bookingEquipment.hourlyRate;
  }, [bookingEquipment, bookHours]);

  const launcherNotificationCount = useMemo(() => {
    const approvedCount = bookings.filter((b) => isConfirmedBookingStatus(b.status)).length;
    const unreadNotifs = notifications.filter((n) => !n.read).length;
    return reminders.length + approvedCount + unreadNotifs;
  }, [bookings, reminders.length, notifications]);

  return (
    <MotionConfig reducedMotion="user">
    <div className="min-h-screen bg-white text-slate-900">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-8 px-4 py-3.5 sm:px-6">
          {/* Zone 1: Single text element wordmark */}
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              setActiveSection('equipment');
            }}
            className="font-display text-xl font-bold tracking-tight text-emerald-800 whitespace-nowrap shrink-0"
          >
            KrishiConnect
          </a>

          {/* Zone 2: 4 concise single-line text nav links */}
          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
            <button
              type="button"
              onClick={() => setActiveSection('equipment')}
              className={`whitespace-nowrap shrink-0 transition-colors hover:text-slate-900 ${
                activeSection === 'equipment' ? 'text-emerald-800 underline underline-offset-4' : ''
              }`}
            >
              Equipment
            </button>
            <button
              type="button"
              onClick={() => setActiveSection('bookings')}
              className={`whitespace-nowrap shrink-0 transition-colors hover:text-slate-900 ${
                activeSection === 'bookings' ? 'text-emerald-800 underline underline-offset-4' : ''
              }`}
            >
              My Bookings
            </button>
            <button
              type="button"
              onClick={() => setActiveSection('loans')}
              className={`whitespace-nowrap shrink-0 transition-colors hover:text-slate-900 ${
                activeSection === 'loans' ? 'text-emerald-800 underline underline-offset-4' : ''
              }`}
            >
              Loans &amp; Reminders
            </button>
            <button
              type="button"
              onClick={() => setActiveSection('admin')}
              className={`whitespace-nowrap shrink-0 transition-colors hover:text-slate-900 ${
                activeSection === 'admin' ? 'text-emerald-800 underline underline-offset-4' : ''
              }`}
            >
              Admin
            </button>
          </nav>

          {/* Zone 3: 1 primary action */}
          <div className="shrink-0">
            {user ? (
              <button
                type="button"
                onClick={handleLogout}
                className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap shrink-0"
              >
                <User className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                <span className="max-w-[140px] truncate">{user.name}</span>
                <LogOut className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setAuthModalTab('farmer');
                  setAuthModalOpen(true);
                }}
                className="rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-emerald-800 whitespace-nowrap shrink-0"
              >
                Sign In
              </button>
            )}
          </div>
        </div>

        {/* Mobile compact nav row */}
        <div className="flex items-center justify-around border-t border-slate-100 px-2 py-2 text-xs font-medium text-slate-600 md:hidden">
          {(
            [
              ['equipment', 'Equipment'],
              ['bookings', 'Bookings'],
              ['loans', 'Loans'],
              ['admin', 'Admin'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setActiveSection(id)}
              className={`px-2 py-1 whitespace-nowrap ${
                activeSection === id ? 'font-semibold text-emerald-800' : ''
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </header>

      {/* Main Content */}
      <main id="top" className="mx-auto max-w-7xl px-4 py-8 sm:px-6 space-y-10">
        {pageBanner && (
          <div
            role={pageBannerTone === 'error' ? 'alert' : 'status'}
            className={`flex items-center justify-between gap-4 rounded-xl border px-4 py-3 text-sm ${
              pageBannerTone === 'error'
                ? 'border-red-200 bg-red-50 text-red-900'
                : pageBannerTone === 'info'
                  ? 'border-amber-200 bg-amber-50 text-amber-950'
                  : 'border-emerald-200 bg-emerald-50 text-emerald-950'
            }`}
          >
            <span>{pageBanner}</span>
            <button
              type="button"
              onClick={() => setPageBanner(null)}
              className={`rounded p-1 ${
                pageBannerTone === 'error'
                  ? 'text-red-700 hover:bg-red-100'
                  : pageBannerTone === 'info'
                    ? 'text-amber-800 hover:bg-amber-100'
                    : 'text-emerald-800 hover:bg-emerald-100'
              }`}
              aria-label="Dismiss banner"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* Firebase Account Verification / Approval Status Banner */}
        {user?.authProvider === 'firebase' && user.role !== 'admin' && (
          <>
            {!user.emailVerified ? (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950">
                <div>
                  <span className="font-semibold">Verify your email address:</span> Click the link
                  sent to <span className="font-medium">{user.email}</span> to submit your profile
                  for Admin approval and unlock bookings.
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => void handleVerifyEmailRefresh()}
                    className="rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800"
                  >
                    I&apos;ve Verified My Email
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleResendVerificationBanner()}
                    className="rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100"
                  >
                    Resend Email
                  </button>
                </div>
              </div>
            ) : user.accountStatus === 'pending' ? (
              <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950">
                <span className="font-semibold">Account Pending Admin Approval:</span> Welcome,{' '}
                {user.name}. Your{' '}
                {user.role === 'equipment_owner' ? 'Equipment Owner' : 'Farmer'} registration is
                under review. Booking and listing features will unlock automatically once approved.
              </div>
            ) : user.accountStatus === 'rejected' ? (
              <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900">
                <span className="font-semibold">Registration Not Approved:</span>{' '}
                {user.reviewNote || 'Your registration was declined by the Hub Admin.'}
              </div>
            ) : null}
          </>
        )}

        {/* Equipment Owner quick action bar for approved owners */}
        {user?.role === 'equipment_owner' && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50/60 px-4 py-3 text-sm text-emerald-950">
            <div>
              <span className="font-semibold">Equipment Owner Portal:</span>{' '}
              {user.accountStatus === 'approved'
                ? `Manage your ${ownerEquipment.length} listed machine(s) directly in Cloud Firestore.`
                : 'Listing tools unlock once your account is approved by the Hub Admin.'}
            </div>
            {user.accountStatus === 'approved' && (
              <button
                type="button"
                onClick={() => {
                  setOwnerEqError(null);
                  setOwnerModalOpen(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
              >
                <Plus className="h-3.5 w-3.5" /> Manage My Equipment ({ownerEquipment.length})
              </button>
            )}
          </div>
        )}

        {/* SECTION: EQUIPMENT & HERO */}
        {activeSection === 'equipment' && (
          <>
            {/* Editorial Split Hero */}
            <section className="grid grid-cols-1 items-stretch gap-8 rounded-2xl border border-slate-200 bg-slate-50/70 p-6 sm:p-8 lg:grid-cols-12">
              <div className="flex flex-col justify-center space-y-5 lg:col-span-6">
                <p className="text-xs font-semibold tracking-wide text-emerald-800">
                  Karnataka &amp; Regional Farm Machinery Network · Multilingual Voice Support
                </p>
                <h1 className="font-display text-3xl font-bold leading-tight tracking-tight text-slate-900 sm:text-4xl [text-wrap:balance]">
                  Rent Verified Farm Equipment &amp; Ask Your AI Farming Assistant
                </h1>
                <p className="max-w-xl text-base leading-relaxed text-slate-600">
                  Book tractors, rotavators, harvesters, and sprayers at transparent hourly or daily rates. Speak or type in Kannada, English, Hindi, or Telugu to find machines, check loans, or inspect crop photos.
                </p>

                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() => setChatOpen(true)}
                    className="inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-emerald-800 whitespace-nowrap"
                  >
                    <MessageSquare className="h-4 w-4" aria-hidden="true" />
                    Open AI Farming Assistant
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setChatOpen(true);
                      setChatInitialPrompt('I have 3 acres and need to prepare my field for sowing.');
                    }}
                    className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-3 text-sm font-semibold text-slate-800 transition-colors hover:bg-slate-100 whitespace-nowrap"
                  >
                    <Mic className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                    Smart Equipment Finder
                  </button>
                </div>

                {/* Language Quick Launchers */}
                <div className="flex flex-wrap items-center gap-3 pt-2 text-xs text-slate-600">
                  <span className="font-medium text-slate-500">Assistant Languages:</span>
                  {(
                    [
                      ['kn', 'ಕನ್ನಡ'],
                      ['en', 'English'],
                      ['hi', 'हिन्दी'],
                      ['te', 'తెలుగు'],
                    ] as const
                  ).map(([code, label]) => (
                    <button
                      key={code}
                      type="button"
                      onClick={() => {
                        setLanguage(code);
                        setChatOpen(true);
                      }}
                      className="font-semibold text-emerald-800 hover:underline"
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="relative overflow-hidden rounded-xl border border-slate-200 bg-emerald-950 lg:col-span-6">
                <img
                  src={HERO_IMAGE_PATH}
                  alt="Agricultural tractor tilling farmland at golden hour"
                  referrerPolicy="no-referrer"
                  className="h-64 w-full object-cover lg:h-full"
                />
                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/35 to-transparent p-5 text-white">
                  <p className="text-xs font-medium text-emerald-200">
                    Verified Fleet · Transparent Rates · Admin-Confirmed Dispatch
                  </p>
                </div>
              </div>
            </section>

            {/* Full-width 4-Column Quick Overview Strip below Hero */}
            <section className="grid grid-cols-2 gap-4 border-y border-slate-200 py-5 sm:grid-cols-4">
              <div>
                <div className="text-xs text-slate-500">Listed Machinery</div>
                <div className="mt-1 font-mono-tabular text-2xl font-bold text-slate-900">
                  {equipment.length} Units
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500">Available Now</div>
                <div className="mt-1 font-mono-tabular text-2xl font-bold text-emerald-700">
                  {equipment.filter((e) => e.available).length} Ready
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500">Assistant Languages</div>
                <div className="mt-1 text-lg font-bold text-slate-900">KN · EN · HI · TE</div>
              </div>
              <div>
                <div className="text-xs text-slate-500">Local Weather</div>
                <div className="mt-1 text-sm font-semibold text-slate-800">
                  {weather?.connected && weather.current
                    ? `${weather.location}: ${weather.current.tempC}°C`
                    : locatingGps
                      ? 'Detecting GPS...'
                      : 'Check Local Weather'}
                </div>
                <button
                  type="button"
                  onClick={() => void handleDetectGpsLocation()}
                  disabled={locatingGps}
                  className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:underline disabled:opacity-50"
                >
                  <LocateFixed className="h-3 w-3" aria-hidden="true" />
                  {locatingGps ? 'Detecting...' : 'Use My GPS Location'}
                </button>
              </div>
            </section>

            {/* Live Location & Weather-Aware Field Tips Strip */}
            <section className="rounded-xl border border-emerald-200/80 bg-emerald-50/40 p-5">
              <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                <div className="space-y-2 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <CloudSun className="h-5 w-5 text-emerald-700" aria-hidden="true" />
                    <h2 className="text-base font-bold text-slate-900">
                      Real-Time Local Weather &amp; Field Preparation Tips
                    </h2>
                    {weather?.connected && (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-800">
                        <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                        {weather.location}
                      </span>
                    )}
                  </div>

                  {weather?.connected && weather.current ? (
                    <div className="space-y-2 text-sm text-slate-700">
                      <p className="font-medium text-slate-900">
                        <span className="font-mono-tabular">{weather.current.tempC}°C</span> ·{' '}
                        {weather.current.condition} · Humidity{' '}
                        <span className="font-mono-tabular">{weather.current.humidity}%</span> · Wind{' '}
                        <span className="font-mono-tabular">{weather.current.windKmh} km/h</span>
                      </p>

                      {weather.farmingTips && weather.farmingTips.length > 0 && (
                        <ul className="space-y-1 text-xs sm:text-sm text-slate-700">
                          {weather.farmingTips.map((tip, idx) => (
                            <li key={idx}>• {tip}</li>
                          ))}
                        </ul>
                      )}

                      {weather.forecast && weather.forecast.length > 0 && (
                        <div className="flex flex-wrap gap-2 pt-1">
                          {weather.forecast.map((day) => (
                            <div
                              key={day.date}
                              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs"
                            >
                              <span className="font-mono-tabular font-semibold text-slate-900">
                                {day.date.slice(5)}
                              </span>{' '}
                              · {day.condition} ·{' '}
                              <span className="font-mono-tabular">
                                {day.tempMinC}°–{day.tempMaxC}°C
                              </span>
                              {typeof day.rainProb === 'number' ? ` · Rain ${day.rainProb}%` : ''}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  ) : (
                    <p className="text-sm text-slate-600">
                      {weather?.message || 'Detect your GPS location or enter your village/town for live field weather tips.'}
                    </p>
                  )}

                  {locationNotice &&
                    (weather?.connected || locationNotice !== weather?.message) && (
                      <p
                        className={`text-xs font-medium ${
                          locationNoticeTone === 'warn' ? 'text-amber-800' : 'text-emerald-800'
                        }`}
                      >
                        {locationNotice}
                      </p>
                    )}
                </div>

                <div className="flex flex-col gap-2 lg:w-80 shrink-0">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleDetectGpsLocation()}
                      disabled={locatingGps}
                      className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-60"
                    >
                      <LocateFixed className="h-3.5 w-3.5" aria-hidden="true" />
                      {locatingGps ? 'Detecting GPS...' : 'Use My GPS Location'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setChatOpen(true);
                        setChatInitialPrompt(
                          `Based on current weather in ${weather?.location || locationQuery}, give me sowing and field preparation tips for 3 acres.`,
                        );
                      }}
                      className="rounded-lg border border-emerald-700 bg-white px-3 py-2 text-xs font-semibold text-emerald-900 hover:bg-emerald-50 whitespace-nowrap"
                    >
                      Ask AI Tips
                    </button>
                  </div>

                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (manualLocationInput.trim()) {
                        void handleSetManualLocation(manualLocationInput);
                      }
                    }}
                    className="flex items-center gap-1.5"
                  >
                    <input
                      type="text"
                      value={manualLocationInput}
                      onChange={(e) => setManualLocationInput(e.target.value)}
                      placeholder="Enter village or district (e.g. Tumakuru)"
                      aria-label="Enter village or district for weather"
                      className="h-9 min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3 text-xs focus:border-emerald-700 focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={locatingGps || !manualLocationInput.trim()}
                      className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800 hover:bg-slate-100 disabled:opacity-50"
                    >
                      Check
                    </button>
                  </form>
                </div>
              </div>
            </section>

            {/* Equipment Catalog & Filters */}
            <section className="space-y-6">
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                  <h2 className="font-display text-2xl font-bold text-slate-900">
                    Available Agricultural Equipment
                  </h2>
                  <p className="mt-1 text-sm text-slate-600">
                    Compare specifications, check live availability, or book directly with hub approval.
                  </p>
                </div>

                {compareIds.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setCompareOpen(true)}
                    className="inline-flex items-center gap-2 rounded-lg border border-emerald-700 bg-emerald-50 px-4 py-2 text-sm font-semibold text-emerald-900 hover:bg-emerald-100"
                  >
                    <GitCompare className="h-4 w-4" aria-hidden="true" />
                    Compare Selected ({compareIds.length}/3)
                  </button>
                )}
              </div>

              {/* Search & Filter Toolbar */}
              <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                <div className="relative flex-1 max-w-md">
                  <Search
                    className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                    aria-hidden="true"
                  />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search tractor, rotavator, paddy, sowing..."
                    className="h-10 w-full rounded-lg border border-slate-300 pl-9 pr-3 text-sm focus:border-emerald-700 focus:outline-none"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1">
                    {CATEGORIES.map((cat) => (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setSelectedCategory(cat)}
                        className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                          selectedCategory === cat
                            ? 'bg-white text-slate-900 shadow-sm'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {cat}
                      </button>
                    ))}
                  </div>

                  <select
                    aria-label="Filter by Hub Location"
                    value={selectedHub}
                    onChange={(e) => setSelectedHub(e.target.value)}
                    className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700 focus:border-emerald-700 focus:outline-none"
                  >
                    {allHubs.map((hub) => (
                      <option key={hub} value={hub}>
                        {hub === 'All' ? 'All Locations' : hub}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Equipment Grid */}
              {loadingData ? (
                <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
                  {[1, 2, 3].map((i) => (
                    <div key={i} className="h-96 animate-pulse rounded-xl border border-slate-200 bg-slate-100" />
                  ))}
                </div>
              ) : filteredEquipment.length === 0 ? (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-10 text-center">
                  <Tractor className="mx-auto h-8 w-8 text-slate-400" />
                  <p className="mt-2 font-semibold text-slate-800">No matching equipment found</p>
                  <p className="mt-1 text-sm text-slate-600">
                    Try clearing filters or ask the AI Farming Assistant for suitable alternatives.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
                  {filteredEquipment.map((item) => {
                    const isCompared = compareIds.includes(item.id);
                    const isExpanded = expandedEquipId === item.id;
                    return (
                      <motion.article
                        key={item.id}
                        layout="position"
                        initial={{ opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.22, ease: 'easeOut' }}
                        className={`flex flex-col overflow-hidden rounded-xl border bg-white transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md ${
                          isCompared
                            ? 'border-emerald-600 ring-2 ring-emerald-500/35 bg-emerald-50/20'
                            : 'border-slate-200'
                        }`}
                      >
                        <div className="aspect-[4/3] w-full overflow-hidden border-b border-slate-100 bg-slate-100">
                          {item.imageUrl ? (
                            <img
                              src={item.imageUrl}
                              alt={item.name}
                              referrerPolicy="no-referrer"
                              className="h-full w-full object-cover transition-transform duration-300 hover:scale-[1.03]"
                            />
                          ) : (
                            <ImplementFallbackIllustration category={item.category} />
                          )}
                        </div>

                        <div className="flex flex-1 flex-col p-5">
                          {/* Clean Unboxed Metadata */}
                          <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                            <div className="flex items-center gap-2">
                              <span className="font-medium text-slate-700">{item.category}</span>
                              <span aria-hidden="true">·</span>
                              <span
                                className={`font-semibold transition-colors duration-200 ${
                                  item.available ? 'text-emerald-700' : 'text-amber-700'
                                }`}
                              >
                                {item.available ? 'Available' : 'Unavailable'}
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() => setExpandedEquipId(isExpanded ? null : item.id)}
                              className="text-xs font-semibold text-emerald-700 hover:underline"
                            >
                              {isExpanded ? 'Hide Specs' : 'View Specs'}
                            </button>
                          </div>

                          <h3 className="mt-1.5 text-lg font-bold text-slate-900">{item.name}</h3>
                          <p className="mt-1 text-sm text-slate-600 line-clamp-2">{item.purpose}</p>

                          <div className="mt-3 text-xs text-slate-500">
                            {item.horsepowerOrCapacity} · Hubs: {item.hubs.join(', ')}
                          </div>

                          <AnimatePresence initial={false}>
                            {isExpanded && (
                              <motion.div
                                initial={{ opacity: 0, height: 0 }}
                                animate={{ opacity: 1, height: 'auto' }}
                                exit={{ opacity: 0, height: 0 }}
                                transition={{ duration: 0.2, ease: 'easeOut' }}
                                className="overflow-hidden"
                              >
                                <div className="mt-3 rounded-lg border border-emerald-100 bg-emerald-50/50 p-3 text-xs text-slate-700 space-y-1.5">
                                  <div>
                                    <span className="font-semibold text-slate-900">Suitable Crops: </span>
                                    {item.suitableCrops.join(', ')}
                                  </div>
                                  <div>
                                    <span className="font-semibold text-slate-900">Specs: </span>
                                    {item.specs.join(' · ')}
                                  </div>
                                </div>
                              </motion.div>
                            )}
                          </AnimatePresence>

                          <div className="mt-auto pt-4">
                            <div className="flex items-baseline justify-between border-t border-slate-100 pt-3">
                              <div>
                                <span className="font-mono-tabular text-lg font-bold text-slate-900">
                                  ₹{item.hourlyRate}
                                </span>
                                <span className="text-xs text-slate-500"> / hour</span>
                              </div>
                              <div className="font-mono-tabular text-sm font-semibold text-slate-700">
                                ₹{item.dailyRate} / day
                              </div>
                            </div>

                            {!item.available && (
                              <p className="mt-1.5 text-xs text-amber-700">{item.availabilityNote}</p>
                            )}

                            <div className="mt-4 flex items-center gap-2">
                              {item.available ? (
                                <button
                                  type="button"
                                  onClick={() => handleOpenBookingModal(item)}
                                  className="flex-1 rounded-lg bg-emerald-700 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-emerald-800"
                                >
                                  Book Equipment
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (!user) {
                                      setAuthModalTab('farmer');
                                      setAuthModalOpen(true);
                                      return;
                                    }
                                    api
                                      .createAlert({ equipmentId: item.id, village: user.village })
                                      .then(() => {
                                        void refreshAll();
                                        setPageBanner(`Availability alert saved for ${item.name}.`);
                                      })
                                      .catch((e) =>
                                        setPageBanner(e instanceof Error ? e.message : 'Alert failed'),
                                      );
                                  }}
                                  className="flex-1 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900 hover:bg-amber-100"
                                >
                                  Alert When Available
                                </button>
                              )}

                              <button
                                type="button"
                                onClick={() => toggleCompare(item)}
                                className={`rounded-lg border px-3 py-2 text-xs font-semibold transition-colors ${
                                  isCompared
                                    ? 'border-emerald-700 bg-emerald-50 text-emerald-800'
                                    : 'border-slate-300 text-slate-700 hover:bg-slate-50'
                                }`}
                              >
                                {isCompared ? 'Compared' : 'Compare'}
                              </button>

                              <button
                                type="button"
                                onClick={() => {
                                  setChatOpen(true);
                                  setChatInitialPrompt(`Tell me about ${item.name} rental price and suitability.`);
                                }}
                                className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                              >
                                Ask AI
                              </button>
                            </div>
                          </div>
                        </div>
                      </motion.article>
                    );
                  })}
                </div>
              )}
            </section>
          </>
        )}

        {/* SECTION: MY BOOKINGS */}
        {activeSection === 'bookings' && (
          <section className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
              <div>
                <h2 className="font-display text-2xl font-bold text-slate-900">My Equipment Bookings</h2>
                <p className="mt-1 text-sm text-slate-600">
                  Track approval status, estimated charges, and manage pending requests.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {availableEquipment.length > 0 && (
                  <button
                    type="button"
                    onClick={() => handleOpenBookingModal()}
                    className="inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800"
                  >
                    <Tractor className="h-4 w-4" /> Book Equipment
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setChatOpen(true);
                    setChatInitialPrompt('Where is my equipment booking? Check my booking status.');
                  }}
                  className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-50"
                >
                  <MessageSquare className="h-4 w-4 text-emerald-700" /> Ask AI Booking Assistant
                </button>
              </div>
            </div>

            {!user ? (
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-8 text-center">
                <p className="font-semibold text-slate-900">Sign in to view your equipment bookings</p>
                <p className="mt-1 text-sm text-slate-600">
                  Your booking records are private and only visible when signed in.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setAuthModalTab('farmer');
                    setAuthModalOpen(true);
                  }}
                  className="mt-4 rounded-lg bg-emerald-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800"
                >
                  Sign In / Demo Farmer
                </button>
              </div>
            ) : bookings.length === 0 ? (
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-8 text-center">
                <p className="font-semibold text-slate-900">No bookings yet</p>
                <p className="mt-1 text-sm text-slate-600">
                  Browse the equipment fleet or ask the AI Farming Assistant to book a machine.
                </p>
                <button
                  type="button"
                  onClick={() => setActiveSection('equipment')}
                  className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white"
                >
                  Browse Equipment <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                    <tr>
                      <th className="px-4 py-3">Booking ID</th>
                      <th className="px-4 py-3">Equipment</th>
                      <th className="px-4 py-3">Date &amp; Hours</th>
                      <th className="px-4 py-3">Village</th>
                      <th className="px-4 py-3">Estimate</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {bookings.map((bk) => (
                      <tr key={bk.id}>
                        <td className="px-4 py-3.5 font-mono-tabular font-semibold">{bk.id}</td>
                        <td className="px-4 py-3.5 font-medium text-slate-900">{bk.equipmentName}</td>
                        <td className="px-4 py-3.5 font-mono-tabular text-slate-600">
                          {bk.date} · {bk.durationHours} hrs
                        </td>
                        <td className="px-4 py-3.5 text-slate-700">{bk.village}</td>
                        <td className="px-4 py-3.5 font-mono-tabular font-semibold">
                          ₹{bk.estimatedTotal}
                        </td>
                        <td className="px-4 py-3.5">
                          <BookingStatusBadge status={bk.status} />
                        </td>
                        <td className="px-4 py-3.5 text-right">
                          {isActiveBookingStatus(bk.status) ? (
                            <button
                              type="button"
                              onClick={() => handleCancelBooking(bk.id)}
                              className="rounded-md border border-red-200 px-3 py-1 text-xs font-semibold text-red-700 hover:bg-red-50"
                            >
                              Cancel
                            </button>
                          ) : (
                            <span className="text-xs text-slate-400">—</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {user?.authProvider === 'firebase' && notifications.length > 0 && (
              <div className="rounded-xl border border-slate-200 bg-white">
                <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
                  <div className="flex items-center gap-2">
                    <Bell className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                    <h3 className="text-sm font-semibold text-slate-900">
                      Account Notifications ({notifications.filter((n) => !n.read).length} unread)
                    </h3>
                  </div>
                </div>
                <ul className="divide-y divide-slate-200">
                  {notifications.slice(0, 10).map((ntf) => (
                    <li
                      key={ntf.id}
                      className={`flex flex-wrap items-start justify-between gap-3 px-4 py-3 text-xs ${
                        ntf.read ? 'bg-white' : 'bg-emerald-50/40'
                      }`}
                    >
                      <div>
                        <div className="font-semibold text-slate-900">{ntf.title}</div>
                        <p className="mt-0.5 text-slate-600">{ntf.message}</p>
                        <p className="mt-0.5 font-mono-tabular text-[11px] text-slate-400">
                          {new Date(ntf.createdAt).toLocaleString()}
                        </p>
                      </div>
                      {!ntf.read && (
                        <button
                          type="button"
                          onClick={() => void handleMarkNotificationRead(ntf.id)}
                          className="rounded-md border border-slate-300 bg-white px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-50"
                        >
                          Mark Read
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {user && alerts.length > 0 && (
              <div className="rounded-xl border border-slate-200 bg-white p-5">
                <h3 className="text-base font-semibold text-slate-900">
                  Equipment Availability Alerts ({alerts.length})
                </h3>
                <ul className="mt-2 space-y-1.5 text-sm text-slate-700">
                  {alerts.map((a) => (
                    <li key={a.id}>
                      {a.equipmentName} · {a.village} (saved {a.createdAt.slice(0, 10)})
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>
        )}

        {/* SECTION: LOANS, REPAYMENT REMINDERS & WEATHER */}
        {activeSection === 'loans' && (
          <section className="space-y-8">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
              <div>
                <h2 className="font-display text-2xl font-bold text-slate-900">
                  Agricultural Loans &amp; Smart Repayment Reminders
                </h2>
                <p className="mt-1 text-sm text-slate-600">
                  Verified bank application guidance, demo repayment schedules, and calendar reminders.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setChatOpen(true);
                  setChatInitialPrompt('Explain agricultural loan options and check my next repayment.');
                }}
                className="inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800"
              >
                <MessageSquare className="h-4 w-4" /> Ask Loan Assistant
              </button>
            </div>

            {/* Authenticated Farmer Repayment Schedule & Reminders */}
            {user ? (
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                <div className="space-y-4 lg:col-span-7">
                  <h3 className="text-lg font-semibold text-slate-900">
                    Your Loan &amp; Repayment Schedule
                  </h3>
                  {userLoans.length === 0 ? (
                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-6 text-sm text-slate-600">
                      No active loan records are linked to this account. Contact your lending bank branch or try the Demo Farmer account to preview repayment schedule tracking.
                    </div>
                  ) : (
                    userLoans.map((loan) => (
                      <div key={loan.id} className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div>
                            <div className="text-xs font-medium text-amber-700">
                              Demo Loan Record · {loan.applicationStatus}
                            </div>
                            <h4 className="mt-0.5 text-base font-bold text-slate-900">
                              {loan.programTitle}
                            </h4>
                            <p className="text-xs text-slate-600">
                              {loan.lenderName} · {loan.lenderContact}
                            </p>
                          </div>
                          {loan.nextDueDate && (
                            <div className="text-right">
                              <div className="text-xs text-slate-500">Next Repayment</div>
                              <div className="font-mono-tabular text-base font-bold text-emerald-800">
                                {loan.nextDueDate} · ₹{loan.nextDueAmount}
                              </div>
                            </div>
                          )}
                        </div>

                        <div className="overflow-x-auto border-t border-slate-100 pt-3">
                          <table className="w-full text-left text-xs">
                            <thead className="text-slate-500">
                              <tr>
                                <th className="py-2">#</th>
                                <th className="py-2">Due Date</th>
                                <th className="py-2">Amount</th>
                                <th className="py-2">Status</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {loan.installments.map((inst) => (
                                <tr key={inst.id}>
                                  <td className="py-2 font-mono-tabular">{inst.installmentNumber}</td>
                                  <td className="py-2 font-mono-tabular">{inst.dueDate}</td>
                                  <td className="py-2 font-mono-tabular font-semibold">₹{inst.amount}</td>
                                  <td className="py-2">
                                    <span
                                      className={`font-semibold ${
                                        inst.status === 'Completed' ? 'text-emerald-700' : 'text-amber-700'
                                      }`}
                                    >
                                      {inst.status}
                                    </span>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>

                        {loan.nextDueDate && (
                          <div className="flex flex-wrap gap-2 pt-1">
                            <button
                              type="button"
                              onClick={() => handleSaveLoanReminder(loan)}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
                            >
                              <Bell className="h-3.5 w-3.5" /> Save Repayment Reminder
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                downloadCalendarReminderIcs(
                                  loan.programTitle,
                                  loan.nextDueDate!,
                                  loan.nextDueAmount,
                                )
                              }
                              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                            >
                              <Calendar className="h-3.5 w-3.5" /> Download Phone Calendar (.ics)
                            </button>
                          </div>
                        )}
                      </div>
                    ))
                  )}
                </div>

                {/* Saved Reminders */}
                <div className="space-y-4 lg:col-span-5">
                  <h3 className="text-lg font-semibold text-slate-900">Saved Reminders</h3>
                  <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
                    {reminders.length === 0 ? (
                      <p className="text-sm text-slate-600">
                        No repayment reminders saved yet.
                      </p>
                    ) : (
                      reminders.map((rem) => (
                        <div
                          key={rem.id}
                          className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3 last:border-b-0 last:pb-0"
                        >
                          <div>
                            <div className="text-sm font-semibold text-slate-900">{rem.title}</div>
                            <div className="font-mono-tabular text-xs text-emerald-800">
                              Due: {rem.dueDate}
                              {rem.amount !== null ? ` · ₹${rem.amount}` : ''}
                            </div>
                            <p className="mt-1 text-xs text-slate-500">{rem.channelNote}</p>
                          </div>
                          <button
                            type="button"
                            aria-label="Delete reminder"
                            onClick={() => handleDeleteReminder(rem.id)}
                            className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      ))
                    )}
                    <p className="border-t border-slate-100 pt-3 text-xs text-slate-500">
                      Note: Local browser alerts depend on browser permission and open tabs. Use the .ics file to add reliable phone calendar alarms. SMS/WhatsApp reminders require a connected messaging gateway.
                    </p>
                  </div>
                </div>
              </div>
            ) : (
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-6 text-center">
                <p className="font-semibold text-slate-900">
                  Sign in to check your repayment schedule and reminders
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setAuthModalTab('farmer');
                    setAuthModalOpen(true);
                  }}
                  className="mt-3 rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white"
                >
                  Sign In / Demo Farmer
                </button>
              </div>
            )}

            {/* Verified Loan Programs Reference */}
            <div className="space-y-4">
              <h3 className="text-lg font-semibold text-slate-900">
                Agricultural Loan Information Guides
              </h3>
              <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
                {loanPrograms.map((prog) => (
                  <div key={prog.id} className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
                    <div className="flex items-center gap-2 text-xs font-medium text-emerald-800">
                      <Landmark className="h-4 w-4" aria-hidden="true" />
                      <span>{prog.provider}</span>
                    </div>
                    <h4 className="text-base font-bold text-slate-900">{prog.title}</h4>
                    <p className="text-sm text-slate-600">{prog.summary}</p>
                    <div>
                      <div className="text-xs font-semibold text-slate-800">Required Documents:</div>
                      <ul className="mt-1 list-disc space-y-0.5 pl-4 text-xs text-slate-600">
                        {prog.requiredDocuments.map((d, i) => (
                          <li key={i}>{d}</li>
                        ))}
                      </ul>
                    </div>
                    <p className="border-t border-slate-100 pt-2.5 text-xs text-slate-500">
                      {prog.contactInfo}
                    </p>
                  </div>
                ))}
              </div>
            </div>

            {/* Weather-Aware Farming Tips Card */}
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-base font-bold text-slate-900">
                  <CloudSun className="h-5 w-5 text-emerald-700" aria-hidden="true" />
                  Weather-Aware Farming Tips
                </div>
                <button
                  type="button"
                  onClick={() => void handleDetectGpsLocation()}
                  disabled={locatingGps}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-700 bg-white px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-50 disabled:opacity-60"
                >
                  <LocateFixed className="h-3.5 w-3.5" aria-hidden="true" />
                  {locatingGps ? 'Detecting GPS...' : 'Use My GPS Location'}
                </button>
              </div>
              {weather?.connected && weather.current ? (
                <div className="mt-2 space-y-3 text-sm text-slate-700">
                  <p>
                    <strong>{weather.location}:</strong> {weather.current.tempC}°C ·{' '}
                    {weather.current.condition} · Humidity {weather.current.humidity}% · Wind{' '}
                    {weather.current.windKmh} km/h
                  </p>
                  {weather.forecast && weather.forecast.length > 0 && (
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                      {weather.forecast.map((day) => (
                        <div
                          key={day.date}
                          className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs"
                        >
                          <div className="font-mono-tabular font-semibold text-slate-900">
                            {day.date}
                          </div>
                          <div className="mt-0.5 text-slate-600">
                            {day.condition} ·{' '}
                            <span className="font-mono-tabular">
                              {day.tempMinC}°–{day.tempMaxC}°C
                            </span>
                            {typeof day.rainProb === 'number' ? ` · Rain ${day.rainProb}%` : ''}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                  <div className="space-y-1">
                    {weather.farmingTips?.map((t, i) => (
                      <p key={i} className="text-slate-600">
                        • {t}
                      </p>
                    ))}
                  </div>
                </div>
              ) : (
                <p className="mt-2 text-sm text-slate-600">
                  {weather?.message ||
                    'Live weather information is temporarily unavailable.'}
                </p>
              )}
            </div>
          </section>
        )}

        {/* SECTION: ADMIN DASHBOARD */}
        {activeSection === 'admin' && (
          <AdminDashboard
            user={user}
            firebaseUser={firebaseUser}
            equipment={equipment}
            bookings={bookings}
            managedUsers={managedUsers}
            notifications={notifications}
            onMarkNotificationRead={handleMarkNotificationRead}
            knowledge={knowledge}
            loanPrograms={loanPrograms}
            onRequestAdminLogin={() => {
              setAuthModalTab('admin');
              setAuthModalOpen(true);
            }}
            onRefreshData={refreshAll}
          />
        )}
      </main>

      {/* Footer */}
      <footer className="mt-16 border-t border-slate-200 bg-slate-50 py-8">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 text-xs text-slate-500 sm:px-6">
          <span>
            KrishiConnect · Agricultural Equipment Booking &amp; Multilingual AI Farming Assistant
          </span>
          <span>
            Equipment catalog, loans, and AI run via KrishiConnect Express; Google accounts sync live with Firebase Firestore.
          </span>
        </div>
      </footer>

      {/* Growing Intelligence Circular Floating AI Assistant Launcher */}
      <AnimatePresence>
        {!chatOpen && (
          <motion.button
            key="floating-ai-launcher"
            type="button"
            initial={{ scale: 0.75, opacity: 0, y: 12 }}
            animate={{ scale: 1, opacity: 1, y: 0 }}
            exit={{ scale: 0.8, opacity: 0, y: 12 }}
            whileHover={{ scale: 1.07 }}
            whileTap={{ scale: 0.94 }}
            transition={{ duration: 0.22, ease: 'easeOut' }}
            onClick={() => setChatOpen(true)}
            aria-label="Open KrishiConnect AI Farming Assistant"
            title="KrishiConnect AI Farming Assistant"
            className="kc-floating-launcher-glow fixed bottom-5 right-5 z-40 flex h-15 w-15 items-center justify-center rounded-full bg-gradient-to-br from-emerald-500 via-emerald-600 to-teal-700 text-white ring-2 ring-emerald-200/80 transition-colors hover:from-emerald-400 hover:to-teal-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700 sm:h-16 sm:w-16"
          >
            <AiLeafLogo className="h-7 w-7 sm:h-8 sm:w-8" animateGlow />
            {launcherNotificationCount > 0 && (
              <span
                aria-label={`${launcherNotificationCount} updates available`}
                className="absolute -right-0.5 -top-0.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-amber-400 px-1 font-mono-tabular text-[10px] font-bold text-slate-950 ring-2 ring-white"
              >
                {launcherNotificationCount > 9 ? '9+' : launcherNotificationCount}
              </span>
            )}
          </motion.button>
        )}
      </AnimatePresence>

      {/* Equipment Comparison Modal */}
      {compareOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-4xl rounded-xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h3 className="text-lg font-bold text-slate-900">Equipment Comparison</h3>
              <button
                type="button"
                onClick={() => setCompareOpen(false)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200">
                    <th className="py-2 pr-4 text-xs font-semibold text-slate-500">Attribute</th>
                    {comparedItems.map((item) => (
                      <th key={item.id} className="py-2 px-3 font-bold text-slate-900">
                        {item.name}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-xs sm:text-sm">
                  <tr>
                    <td className="py-2.5 pr-4 font-medium text-slate-500">Category</td>
                    {comparedItems.map((i) => (
                      <td key={i.id} className="py-2.5 px-3">{i.category}</td>
                    ))}
                  </tr>
                  <tr>
                    <td className="py-2.5 pr-4 font-medium text-slate-500">Purpose</td>
                    {comparedItems.map((i) => (
                      <td key={i.id} className="py-2.5 px-3 text-slate-700">{i.purpose}</td>
                    ))}
                  </tr>
                  <tr>
                    <td className="py-2.5 pr-4 font-medium text-slate-500">Hourly / Daily Rate</td>
                    {comparedItems.map((i) => (
                      <td key={i.id} className="py-2.5 px-3 font-mono-tabular font-semibold">
                        ₹{i.hourlyRate}/hr · ₹{i.dailyRate}/day
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="py-2.5 pr-4 font-medium text-slate-500">Availability</td>
                    {comparedItems.map((i) => (
                      <td key={i.id} className="py-2.5 px-3">
                        <span className={i.available ? 'font-semibold text-emerald-700' : 'font-semibold text-amber-700'}>
                          {i.available ? 'Available' : 'Unavailable'}
                        </span>
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="py-2.5 pr-4 font-medium text-slate-500">Specs</td>
                    {comparedItems.map((i) => (
                      <td key={i.id} className="py-2.5 px-3 text-slate-600">{i.specs.join(', ')}</td>
                    ))}
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Direct Booking Modal */}
      {bookingEquipment && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="booking-modal-title"
        >
          <div className="max-h-[92vh] w-full max-w-md overflow-y-auto rounded-xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h3 id="booking-modal-title" className="text-lg font-bold text-slate-900">
                Book {bookingEquipment.name}
              </h3>
              <button
                type="button"
                onClick={() => {
                  setBookingEquipment(null);
                  setBookError(null);
                }}
                aria-label="Close booking dialog"
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleSubmitBooking} className="mt-4 space-y-3.5 text-sm">
              {bookError && (
                <div
                  role="alert"
                  className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-800"
                >
                  {bookError}
                </div>
              )}

              <div>
                <label htmlFor="booking-equipment-select" className="block font-medium text-slate-700">
                  Selected Equipment
                </label>
                <select
                  id="booking-equipment-select"
                  value={bookingEquipment.id}
                  onChange={(e) => {
                    const next = availableEquipment.find((eq) => eq.id === e.target.value);
                    if (next) {
                      setBookingEquipment(next);
                      setBookError(null);
                    }
                  }}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-emerald-700 focus:outline-none"
                >
                  {availableEquipment.map((eq) => (
                    <option key={eq.id} value={eq.id}>
                      {eq.name} — ₹{eq.hourlyRate}/hr · ₹{eq.dailyRate}/day
                    </option>
                  ))}
                </select>
                <p className="mt-1 text-xs text-slate-500">
                  {bookingEquipment.horsepowerOrCapacity} · Hubs: {bookingEquipment.hubs.join(', ')}
                </p>
              </div>

              <div>
                <label className="block font-medium text-slate-700">Village / Field Location</label>
                <input
                  type="text"
                  required
                  maxLength={120}
                  value={bookVillage}
                  onChange={(e) => {
                    setBookVillage(e.target.value);
                    if (bookError) setBookError(null);
                  }}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 focus:border-emerald-700 focus:outline-none"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700">Required Date</label>
                  <input
                    type="date"
                    required
                    min={new Date().toISOString().slice(0, 10)}
                    value={bookDate}
                    onChange={(e) => {
                      setBookDate(e.target.value);
                      if (bookError) setBookError(null);
                    }}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono-tabular focus:border-emerald-700 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700">Hours Needed</label>
                  <input
                    type="number"
                    min={1}
                    max={72}
                    required
                    value={bookHours}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      setBookHours(Number.isFinite(val) ? Math.max(1, Math.min(72, Math.round(val))) : 1);
                      if (bookError) setBookError(null);
                    }}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono-tabular focus:border-emerald-700 focus:outline-none"
                  />
                </div>
              </div>
              <div>
                <label className="block font-medium text-slate-700">Field / Crop Notes</label>
                <textarea
                  rows={2}
                  maxLength={300}
                  value={bookNotes}
                  onChange={(e) => setBookNotes(e.target.value)}
                  placeholder="e.g. 3 acres paddy land preparation"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 focus:border-emerald-700 focus:outline-none"
                />
              </div>

              <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-950">
                <div className="flex justify-between font-semibold">
                  <span>Estimated Rental Total</span>
                  <span className="font-mono-tabular">₹{estimateBookingPrice}</span>
                </div>
                <p className="mt-1 text-emerald-800">
                  Booking requests enter Pending Admin Approval until confirmed by your hub coordinator.
                </p>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setBookingEquipment(null);
                    setBookError(null);
                  }}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={bookBusy}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-60"
                >
                  <Check className="h-4 w-4" />
                  {bookBusy ? 'Submitting...' : 'Confirm & Submit Request'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Equipment Owner Listing Management Modal */}
      {ownerModalOpen && user?.role === 'equipment_owner' && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="owner-eq-modal-title"
        >
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-slate-200 bg-white p-6 shadow-xl space-y-5">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div>
                <h3 id="owner-eq-modal-title" className="text-lg font-bold text-slate-900">
                  Manage My Equipment Listings
                </h3>
                <p className="text-xs text-slate-500">
                  Add or remove your machinery directly in Cloud Firestore.
                </p>
              </div>
              <button
                type="button"
                aria-label="Close owner equipment modal"
                onClick={() => setOwnerModalOpen(false)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {ownerEqError && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800">
                {ownerEqError}
              </div>
            )}

            <form
              onSubmit={handleOwnerCreateEquipment}
              className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:grid-cols-2 text-sm"
            >
              <div>
                <label className="block text-xs font-medium text-slate-700">Machine Name</label>
                <input
                  type="text"
                  required
                  value={ownerNewEq.name}
                  onChange={(e) => setOwnerNewEq((d) => ({ ...d, name: e.target.value }))}
                  placeholder="e.g. John Deere 5050D Tractor"
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">Category</label>
                <select
                  value={ownerNewEq.category}
                  onChange={(e) =>
                    setOwnerNewEq((d) => ({
                      ...d,
                      category: e.target.value as EquipmentItem['category'],
                    }))
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
                >
                  {CATEGORIES.filter((c) => c !== 'All').map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700">Purpose / Details</label>
                <input
                  type="text"
                  required
                  value={ownerNewEq.purpose}
                  onChange={(e) => setOwnerNewEq((d) => ({ ...d, purpose: e.target.value }))}
                  placeholder="Tillage, sowing, haulage..."
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">HP / Capacity</label>
                <input
                  type="text"
                  value={ownerNewEq.horsepowerOrCapacity}
                  onChange={(e) =>
                    setOwnerNewEq((d) => ({ ...d, horsepowerOrCapacity: e.target.value }))
                  }
                  placeholder="e.g. 50 HP"
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">Hubs (comma-separated)</label>
                <input
                  type="text"
                  value={ownerNewEq.hubsText}
                  onChange={(e) => setOwnerNewEq((d) => ({ ...d, hubsText: e.target.value }))}
                  placeholder="Mandya"
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">Hourly Rate (₹)</label>
                <input
                  type="number"
                  min={1}
                  required
                  value={ownerNewEq.hourlyRate}
                  onChange={(e) =>
                    setOwnerNewEq((d) => ({ ...d, hourlyRate: Number(e.target.value) }))
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">Daily Rate (₹)</label>
                <input
                  type="number"
                  min={1}
                  required
                  value={ownerNewEq.dailyRate}
                  onChange={(e) =>
                    setOwnerNewEq((d) => ({ ...d, dailyRate: Number(e.target.value) }))
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
                />
              </div>
              <div className="sm:col-span-2 flex justify-end pt-1">
                <button
                  type="submit"
                  disabled={ownerEqBusy}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-60"
                >
                  <Plus className="h-3.5 w-3.5" />
                  {ownerEqBusy ? 'Saving...' : 'Add Equipment Listing'}
                </button>
              </div>
            </form>

            <div className="space-y-2">
              <h4 className="text-xs font-semibold text-slate-700">
                Your Listings ({ownerEquipment.length})
              </h4>
              {ownerEquipment.length === 0 ? (
                <p className="text-xs text-slate-500">You have not listed any equipment yet.</p>
              ) : (
                <ul className="divide-y divide-slate-200 rounded-lg border border-slate-200">
                  {ownerEquipment.map((item) => (
                    <li key={item.id} className="flex items-center justify-between gap-3 px-4 py-3 text-xs">
                      <div>
                        <div className="font-semibold text-slate-900">{item.name}</div>
                        <div className="text-slate-500">
                          {item.category} · ₹{item.hourlyRate}/hr · ₹{item.dailyRate}/day ·{' '}
                          {item.hubs.join(', ')}
                        </div>
                      </div>
                      <button
                        type="button"
                        aria-label={`Remove ${item.name}`}
                        onClick={() => void handleOwnerDeleteEquipment(item)}
                        className="rounded-md border border-red-200 p-1.5 text-red-700 hover:bg-red-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Auth Modal */}
      <AuthModal
        isOpen={authModalOpen}
        initialTab={authModalTab}
        contextMessage={
          pendingBookingEquipment
            ? `Sign in as a farmer to continue booking ${pendingBookingEquipment.name}.`
            : null
        }
        onClose={() => {
          setAuthModalOpen(false);
          setPendingBookingEquipment(null);
        }}
        onAuthenticated={(authUser) => {
          setUser(authUser);
          if (authUser.authProvider === 'firebase' && auth.currentUser) {
            setFirebaseUser(auth.currentUser);
          }
          if (pendingBookingEquipment) {
            const target = pendingBookingEquipment;
            setPendingBookingEquipment(null);
            if (authUser.role === 'admin') {
              setActiveSection('admin');
              showPageBanner(
                'Signed in as Hub Admin. Please use a farmer account to submit equipment bookings.',
                'info',
                true,
              );
            } else if (target.available) {
              if (!bookVillage.trim() && authUser.village) {
                setBookVillage(authUser.village);
              }
              setBookError(null);
              setBookingEquipment(target);
              setPageBanner(null);
            }
            return;
          }
          if (authUser.role === 'admin') {
            setActiveSection('admin');
          }
        }}
      />

      {/* Multilingual AI Farming Assistant Drawer */}
      <ChatbotAssistant
        isOpen={chatOpen}
        user={user}
        equipment={equipment}
        bookings={bookings}
        comparedEquipmentIds={compareIds}
        language={language}
        onChangeLanguage={setLanguage}
        onClose={() => setChatOpen(false)}
        onOpenAuth={() => {
          setAuthModalTab('farmer');
          setAuthModalOpen(true);
        }}
        onOpenCompare={(item) => {
          setCompareIds((prev) =>
            prev.includes(item.id) ? prev : [...prev.slice(-2), item.id],
          );
          setCompareOpen(true);
        }}
        onOpenDirectBooking={(item) => {
          setChatOpen(false);
          handleOpenBookingModal(item);
        }}
        onRefreshUserData={refreshAll}
        initialPrompt={chatInitialPrompt}
        onClearInitialPrompt={() => setChatInitialPrompt(null)}
        locationName={weather?.location || locationQuery}
        geoCoords={geoCoords}
        liveWeather={weather}
        locatingGps={locatingGps}
        onDetectGps={handleDetectGpsLocation}
        onSetManualLocation={handleSetManualLocation}
        onCoordinatesChange={(coords) => {
          persistCoordinates(coords.lat, coords.lon, coords.source || 'gps', coords.label);
        }}
      />
    </div>
    </MotionConfig>
  );
}
