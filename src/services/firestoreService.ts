import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Timestamp,
  type Unsubscribe,
} from 'firebase/firestore';
import { OperationType, db, handleFirestoreError } from '../firebase.ts';
import type {
  AvailabilityAlert,
  BookingRecord,
  EquipmentItem,
  RepaymentReminder,
  UserPublic,
} from '../types.ts';

// Mirror validation constants from firebase-blueprint.json verbatim
const ID_PATTERN = /^[a-zA-Z0-9_\-]+$/;
const DATE_PATTERN = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/;
const BOOTSTRAPPED_ADMIN_EMAIL = 'kaveribailakoor13@gmail.com';

const MAX_DISPLAY_NAME = 120;
const MAX_VILLAGE = 120;
const MAX_EMAIL = 160;
const MAX_PHONE = 30;
const MAX_NOTES = 300;
const MAX_TITLE = 120;
const MAX_CHANNEL_NOTE = 240;
const MAX_EQUIP_NAME = 140;
const MAX_PURPOSE = 400;
const MAX_HP = 120;
const MAX_AVAIL_NOTE = 240;
const MAX_HUBS = 10;

function sanitizeId(raw: string, fallbackPrefix: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_\-]/g, '-').slice(0, 128);
  if (cleaned && ID_PATTERN.test(cleaned)) return cleaned;
  return `${fallbackPrefix}-${Date.now()}`;
}

function clampString(val: string | undefined | null, maxLen: number, fallback = ''): string {
  const trimmed = (val ?? '').trim();
  if (!trimmed) return fallback;
  return trimmed.slice(0, maxLen);
}

function toIsoString(val: unknown): string {
  if (val && typeof val === 'object' && 'toDate' in val && typeof (val as Timestamp).toDate === 'function') {
    return (val as Timestamp).toDate().toISOString();
  }
  if (typeof val === 'string') return val;
  return new Date().toISOString();
}

export function isFirebaseAdminUser(user: User | null): boolean {
  return Boolean(
    user &&
      user.emailVerified &&
      user.email?.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase(),
  );
}

const inFlightProfileEnsures = new Map<string, Promise<UserPublic>>();

async function ensureFirebaseUserProfileInner(fbUser: User): Promise<UserPublic> {
  const uid = sanitizeId(fbUser.uid, 'user');
  const userPath = `users/${uid}`;
  const contactPath = `users/${uid}/private/contact`;
  const userRef = doc(db, 'users', uid);
  const displayName = clampString(
    fbUser.displayName || fbUser.email?.split('@')[0],
    MAX_DISPLAY_NAME,
    'Farmer',
  );
  const isAdmin = isFirebaseAdminUser(fbUser);

  let snap;
  try {
    snap = await getDoc(userRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, userPath);
  }

  if (snap.exists()) {
    const data = snap.data();
    return {
      id: uid,
      name: typeof data.displayName === 'string' ? data.displayName : displayName,
      phone: fbUser.phoneNumber || '',
      village: typeof data.village === 'string' ? data.village : 'Mandya',
      role: isAdmin || data.role === 'admin' ? 'admin' : 'farmer',
      email: fbUser.email || undefined,
      authProvider: 'firebase',
    };
  }

  try {
    const batch = writeBatch(db);
    batch.set(userRef, {
      uid,
      displayName,
      village: 'Mandya',
      role: 'farmer',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'users', uid, 'private', 'contact'), {
      uid,
      email: clampString(fbUser.email, MAX_EMAIL),
      phone: clampString(fbUser.phoneNumber, MAX_PHONE),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();

    return {
      id: uid,
      name: displayName,
      phone: fbUser.phoneNumber || '',
      village: 'Mandya',
      role: isAdmin ? 'admin' : 'farmer',
      email: fbUser.email || undefined,
      authProvider: 'firebase',
    };
  } catch (error) {
    // Handle cross-tab race where the profile was created milliseconds before this batch committed
    try {
      const retrySnap = await getDoc(userRef);
      if (retrySnap.exists()) {
        const data = retrySnap.data();
        return {
          id: uid,
          name: typeof data.displayName === 'string' ? data.displayName : displayName,
          phone: fbUser.phoneNumber || '',
          village: typeof data.village === 'string' ? data.village : 'Mandya',
          role: isAdmin || data.role === 'admin' ? 'admin' : 'farmer',
          email: fbUser.email || undefined,
          authProvider: 'firebase',
        };
      }
    } catch {
      // Fall through to report the original write error
    }
    handleFirestoreError(error, OperationType.CREATE, `${userPath} | ${contactPath}`);
  }
}

export async function ensureFirebaseUserProfile(fbUser: User): Promise<UserPublic> {
  const uid = sanitizeId(fbUser.uid, 'user');
  const existing = inFlightProfileEnsures.get(uid);
  if (existing) {
    return existing;
  }
  const promise = ensureFirebaseUserProfileInner(fbUser).finally(() => {
    inFlightProfileEnsures.delete(uid);
  });
  inFlightProfileEnsures.set(uid, promise);
  return promise;
}

export async function saveBookingToFirestore(
  fbUser: User,
  booking: {
    id: string;
    farmerName: string;
    equipmentId: string;
    equipmentName: string;
    village: string;
    date: string;
    durationHours: number;
    estimatedTotal: number;
    notes?: string;
  },
): Promise<BookingRecord> {
  const uid = sanitizeId(fbUser.uid, 'user');
  const bookingId = sanitizeId(booking.id, 'bk');
  const eqId = sanitizeId(booking.equipmentId, 'eq');
  const dateStr = DATE_PATTERN.test(booking.date)
    ? booking.date
    : new Date().toISOString().slice(0, 10);
  const hours = Math.max(1, Math.min(72, Math.round(Number(booking.durationHours) || 4)));
  const total = Math.max(0, Math.min(10000000, Math.round(Number(booking.estimatedTotal) || 0)));
  const path = `bookings/${bookingId}`;

  const docData = {
    userId: uid,
    farmerName: clampString(booking.farmerName, MAX_DISPLAY_NAME, 'Farmer'),
    equipmentId: eqId,
    equipmentName: clampString(booking.equipmentName, MAX_EQUIP_NAME, 'Equipment'),
    village: clampString(booking.village, MAX_VILLAGE, 'Mandya'),
    date: dateStr,
    durationHours: hours,
    estimatedTotal: total,
    notes: clampString(booking.notes, MAX_NOTES),
    status: 'Pending Admin Approval' as const,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'bookings', bookingId), docData);
    const now = new Date().toISOString();
    return {
      id: bookingId,
      userId: uid,
      farmerName: docData.farmerName,
      farmerPhone: fbUser.phoneNumber || '',
      equipmentId: eqId,
      equipmentName: docData.equipmentName,
      village: docData.village,
      date: dateStr,
      durationHours: hours,
      estimatedTotal: total,
      notes: docData.notes,
      status: 'Pending Admin Approval',
      createdAt: now,
      updatedAt: now,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateBookingStatusInFirestore(
  bookingIdRaw: string,
  status: BookingRecord['status'],
): Promise<void> {
  const bookingId = sanitizeId(bookingIdRaw, 'bk');
  const path = `bookings/${bookingId}`;
  try {
    await updateDoc(doc(db, 'bookings', bookingId), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export function subscribeToBookings(
  fbUser: User,
  isAdmin: boolean,
  onChange: (bookings: BookingRecord[]) => void,
): Unsubscribe {
  const path = 'bookings';
  const q = isAdmin
    ? query(collection(db, path), limit(50))
    : query(collection(db, path), where('userId', '==', fbUser.uid), limit(50));

  return onSnapshot(
    q,
    (snapshot) => {
      const items: BookingRecord[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          userId: String(data.userId ?? ''),
          farmerName: String(data.farmerName ?? 'Farmer'),
          farmerPhone: '',
          equipmentId: String(data.equipmentId ?? ''),
          equipmentName: String(data.equipmentName ?? ''),
          village: String(data.village ?? ''),
          date: String(data.date ?? ''),
          durationHours: Number(data.durationHours ?? 4),
          estimatedTotal: Number(data.estimatedTotal ?? 0),
          notes: String(data.notes ?? ''),
          status: (data.status as BookingRecord['status']) || 'Pending Admin Approval',
          createdAt: toIsoString(data.createdAt),
          updatedAt: toIsoString(data.updatedAt),
        };
      });
      items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      onChange(items);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    },
  );
}

export async function saveReminderToFirestore(
  fbUser: User,
  reminder: {
    id: string;
    loanId: string;
    title: string;
    dueDate: string;
    amount: number | null;
    channelNote?: string;
  },
): Promise<RepaymentReminder> {
  const uid = sanitizeId(fbUser.uid, 'user');
  const reminderId = sanitizeId(reminder.id, 'rem');
  const loanId = sanitizeId(reminder.loanId || 'custom', 'loan');
  const dueDate = DATE_PATTERN.test(reminder.dueDate)
    ? reminder.dueDate
    : new Date().toISOString().slice(0, 10);
  const path = `reminders/${reminderId}`;

  const docData = {
    userId: uid,
    loanId,
    title: clampString(reminder.title, MAX_TITLE, 'Loan Repayment Reminder'),
    dueDate,
    amount:
      typeof reminder.amount === 'number' && Number.isFinite(reminder.amount) && reminder.amount >= 0
        ? Math.min(100000000, reminder.amount)
        : null,
    channelNote: clampString(
      reminder.channelNote,
      MAX_CHANNEL_NOTE,
      'Saved in Firebase Firestore. Use Browser Alerts or Calendar (.ics) for device alerts.',
    ),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'reminders', reminderId), docData);
    return {
      id: reminderId,
      userId: uid,
      loanId,
      title: docData.title,
      dueDate,
      amount: docData.amount,
      channelNote: docData.channelNote,
      createdAt: new Date().toISOString(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteReminderFromFirestore(reminderIdRaw: string): Promise<void> {
  const reminderId = sanitizeId(reminderIdRaw, 'rem');
  const path = `reminders/${reminderId}`;
  try {
    await deleteDoc(doc(db, 'reminders', reminderId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribeToReminders(
  fbUser: User,
  onChange: (reminders: RepaymentReminder[]) => void,
): Unsubscribe {
  const path = 'reminders';
  const q = query(collection(db, path), where('userId', '==', fbUser.uid), limit(50));

  return onSnapshot(
    q,
    (snapshot) => {
      const items: RepaymentReminder[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          userId: String(data.userId ?? ''),
          loanId: String(data.loanId ?? 'custom'),
          title: String(data.title ?? ''),
          dueDate: String(data.dueDate ?? ''),
          amount: typeof data.amount === 'number' ? data.amount : null,
          channelNote: String(data.channelNote ?? ''),
          createdAt: toIsoString(data.createdAt),
        };
      });
      items.sort((a, b) => a.dueDate.localeCompare(b.dueDate));
      onChange(items);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    },
  );
}

export async function saveAlertToFirestore(
  fbUser: User,
  alert: { id: string; equipmentId: string; equipmentName: string; village: string },
): Promise<AvailabilityAlert> {
  const uid = sanitizeId(fbUser.uid, 'user');
  const alertId = sanitizeId(alert.id, 'alt');
  const eqId = sanitizeId(alert.equipmentId, 'eq');
  const path = `alerts/${alertId}`;

  const docData = {
    userId: uid,
    equipmentId: eqId,
    equipmentName: clampString(alert.equipmentName, MAX_EQUIP_NAME, 'Equipment'),
    village: clampString(alert.village, MAX_VILLAGE, 'Mandya'),
    createdAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'alerts', alertId), docData);
    return {
      id: alertId,
      userId: uid,
      equipmentId: eqId,
      equipmentName: docData.equipmentName,
      village: docData.village,
      createdAt: new Date().toISOString(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function loadAlertsFromFirestore(fbUser: User): Promise<AvailabilityAlert[]> {
  const path = 'alerts';
  try {
    const q = query(collection(db, path), where('userId', '==', fbUser.uid), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        userId: String(data.userId ?? ''),
        equipmentId: String(data.equipmentId ?? ''),
        equipmentName: String(data.equipmentName ?? ''),
        village: String(data.village ?? ''),
        createdAt: toIsoString(data.createdAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function syncEquipmentCatalogToFirestore(items: EquipmentItem[]): Promise<number> {
  const path = 'equipment';
  const bounded = items.slice(0, 10);
  try {
    const batch = writeBatch(db);
    for (const item of bounded) {
      const eqId = sanitizeId(item.id, 'eq');
      batch.set(doc(db, path, eqId), {
        id: eqId,
        name: clampString(item.name, MAX_EQUIP_NAME, 'Equipment'),
        category: item.category,
        purpose: clampString(item.purpose, MAX_PURPOSE, 'Agricultural implement'),
        horsepowerOrCapacity: clampString(item.horsepowerOrCapacity, MAX_HP),
        hourlyRate: Math.max(1, Math.min(1000000, Math.round(item.hourlyRate))),
        dailyRate: Math.max(1, Math.min(1000000, Math.round(item.dailyRate))),
        available: Boolean(item.available),
        availabilityNote: clampString(item.availabilityNote, MAX_AVAIL_NOTE),
        hubs: (item.hubs || []).slice(0, MAX_HUBS).map((h) => clampString(h, 60)),
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
    return bounded.length;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}
