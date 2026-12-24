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
  AccountStatus,
  ApprovalHistoryEntry,
  AvailabilityAlert,
  BookingRecord,
  EquipmentItem,
  ManagedUserProfile,
  NotificationRecord,
  NotificationType,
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
const MAX_NTF_TITLE = 140;
const MAX_NTF_MESSAGE = 400;
const MAX_CHANNEL_NOTE = 240;
const MAX_EQUIP_NAME = 140;
const MAX_PURPOSE = 400;
const MAX_HP = 120;
const MAX_AVAIL_NOTE = 240;
const MAX_HUBS = 10;

const PENDING_SIGNUP_PREFIX = 'kc_pending_signup_';

export interface PendingSignupMeta {
  displayName: string;
  village: string;
  phone: string;
  role: 'farmer' | 'equipment_owner';
}

export function savePendingSignupMeta(uid: string, meta: PendingSignupMeta): void {
  try {
    // Never store passwords — only non-secret registration metadata until email verification completes
    localStorage.setItem(`${PENDING_SIGNUP_PREFIX}${uid}`, JSON.stringify(meta));
  } catch {
    // Ignore storage quota / iframe restrictions
  }
}

export function loadPendingSignupMeta(uid: string): PendingSignupMeta | null {
  try {
    const raw = localStorage.getItem(`${PENDING_SIGNUP_PREFIX}${uid}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PendingSignupMeta>;
    if (!parsed || typeof parsed.displayName !== 'string') return null;
    return {
      displayName: parsed.displayName,
      village: typeof parsed.village === 'string' && parsed.village.trim() ? parsed.village : 'Mandya',
      phone: typeof parsed.phone === 'string' ? parsed.phone : '',
      role: parsed.role === 'equipment_owner' ? 'equipment_owner' : 'farmer',
    };
  } catch {
    return null;
  }
}

export function clearPendingSignupMeta(uid: string): void {
  try {
    localStorage.removeItem(`${PENDING_SIGNUP_PREFIX}${uid}`);
  } catch {
    // Ignore
  }
}

function sanitizeId(raw: string, fallbackPrefix: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_\-]/g, '-').slice(0, 128);
  if (cleaned && ID_PATTERN.test(cleaned)) return cleaned;
  return `${fallbackPrefix}-${Date.now()}`;
}

function makeShortId(prefix: string): string {
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `${prefix}-${Date.now().toString(36).toUpperCase()}-${rand}`;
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

function parseAccountStatus(raw: unknown, isAdmin: boolean): AccountStatus {
  if (isAdmin) return 'approved';
  if (raw === 'approved' || raw === 'rejected' || raw === 'pending') return raw;
  return 'pending';
}

function parseUserRole(raw: unknown, isAdmin: boolean): UserPublic['role'] {
  if (isAdmin || raw === 'admin') return 'admin';
  if (raw === 'equipment_owner') return 'equipment_owner';
  return 'farmer';
}

async function createNotificationSafe(payload: {
  userId: string;
  type: NotificationType;
  title: string;
  message: string;
  relatedId?: string;
}): Promise<void> {
  const ntfId = makeShortId('ntf');
  const path = `notifications/${ntfId}`;
  const docData: Record<string, unknown> = {
    userId: sanitizeId(payload.userId, 'admin'),
    type: payload.type,
    title: clampString(payload.title, MAX_NTF_TITLE, 'Notification'),
    message: clampString(payload.message, MAX_NTF_MESSAGE, 'Update from KrishiConnect'),
    read: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (payload.relatedId) {
    docData.relatedId = sanitizeId(payload.relatedId, 'ref');
  }
  try {
    await setDoc(doc(db, 'notifications', ntfId), docData);
  } catch (error) {
    console.warn(`Notification write skipped (${path}):`, error);
  }
}

const inFlightProfileEnsures = new Map<string, Promise<UserPublic>>();

async function ensureFirebaseUserProfileInner(
  fbUser: User,
  overrides?: Partial<PendingSignupMeta>,
): Promise<UserPublic> {
  const uid = sanitizeId(fbUser.uid, 'user');
  const isAdmin = isFirebaseAdminUser(fbUser);
  const storedPending = loadPendingSignupMeta(uid);
  const effectiveName = clampString(
    overrides?.displayName || storedPending?.displayName || fbUser.displayName || fbUser.email?.split('@')[0],
    MAX_DISPLAY_NAME,
    'Farmer',
  );
  const effectiveVillage = clampString(
    overrides?.village || storedPending?.village,
    MAX_VILLAGE,
    'Mandya',
  );
  const effectivePhone = clampString(
    overrides?.phone || storedPending?.phone || fbUser.phoneNumber,
    MAX_PHONE,
  );
  const effectiveRole: 'farmer' | 'equipment_owner' =
    overrides?.role || storedPending?.role || 'farmer';

  // Firestore rules require email_verified == true for profile writes.
  // Keep newly signed-up unverified email/password users in a safe pending state until they verify.
  if (!fbUser.emailVerified) {
    return {
      id: uid,
      name: effectiveName,
      phone: effectivePhone,
      village: effectiveVillage,
      role: effectiveRole,
      accountStatus: 'pending',
      email: fbUser.email || undefined,
      emailVerified: false,
      authProvider: 'firebase',
    };
  }

  const userPath = `users/${uid}`;
  const contactPath = `users/${uid}/private/contact`;
  const userRef = doc(db, 'users', uid);

  let snap;
  try {
    snap = await getDoc(userRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, userPath);
  }

  if (snap.exists()) {
    clearPendingSignupMeta(uid);
    const data = snap.data();
    return {
      id: uid,
      name: typeof data.displayName === 'string' ? data.displayName : effectiveName,
      phone: effectivePhone,
      village: typeof data.village === 'string' ? data.village : effectiveVillage,
      role: parseUserRole(data.role, isAdmin),
      accountStatus: parseAccountStatus(data.status, isAdmin),
      reviewNote: typeof data.reviewNote === 'string' ? data.reviewNote : undefined,
      reviewedBy: typeof data.reviewedBy === 'string' ? data.reviewedBy : undefined,
      reviewedAt: data.reviewedAt ? toIsoString(data.reviewedAt) : undefined,
      email: fbUser.email || undefined,
      emailVerified: fbUser.emailVerified,
      authProvider: 'firebase',
    };
  }

  try {
    const batch = writeBatch(db);
    batch.set(userRef, {
      uid,
      displayName: effectiveName,
      village: effectiveVillage,
      role: effectiveRole,
      status: 'pending',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'users', uid, 'private', 'contact'), {
      uid,
      email: clampString(fbUser.email, MAX_EMAIL),
      phone: effectivePhone,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    clearPendingSignupMeta(uid);

    // Notify admin inbox about the new pending registration
    void createNotificationSafe({
      userId: 'admin',
      type: 'registration_submitted',
      title: 'New User Registration Pending Approval',
      message: `${effectiveName} (${effectiveRole === 'equipment_owner' ? 'Equipment Owner' : 'Farmer'} · ${effectiveVillage}) registered and is awaiting approval.`,
      relatedId: uid,
    });

    return {
      id: uid,
      name: effectiveName,
      phone: effectivePhone,
      village: effectiveVillage,
      role: isAdmin ? 'admin' : effectiveRole,
      accountStatus: isAdmin ? 'approved' : 'pending',
      email: fbUser.email || undefined,
      emailVerified: fbUser.emailVerified,
      authProvider: 'firebase',
    };
  } catch (error) {
    // Handle cross-tab race where the profile was created milliseconds before this batch committed
    try {
      const retrySnap = await getDoc(userRef);
      if (retrySnap.exists()) {
        clearPendingSignupMeta(uid);
        const data = retrySnap.data();
        return {
          id: uid,
          name: typeof data.displayName === 'string' ? data.displayName : effectiveName,
          phone: effectivePhone,
          village: typeof data.village === 'string' ? data.village : effectiveVillage,
          role: parseUserRole(data.role, isAdmin),
          accountStatus: parseAccountStatus(data.status, isAdmin),
          reviewNote: typeof data.reviewNote === 'string' ? data.reviewNote : undefined,
          reviewedBy: typeof data.reviewedBy === 'string' ? data.reviewedBy : undefined,
          reviewedAt: data.reviewedAt ? toIsoString(data.reviewedAt) : undefined,
          email: fbUser.email || undefined,
          emailVerified: fbUser.emailVerified,
          authProvider: 'firebase',
        };
      }
    } catch {
      // Fall through to report original error
    }
    handleFirestoreError(error, OperationType.CREATE, `${userPath} | ${contactPath}`);
  }
}

export async function ensureFirebaseUserProfile(
  fbUser: User,
  overrides?: Partial<PendingSignupMeta>,
): Promise<UserPublic> {
  const uid = sanitizeId(fbUser.uid, 'user');
  if (!overrides) {
    const existing = inFlightProfileEnsures.get(uid);
    if (existing) return existing;
  }
  const promise = ensureFirebaseUserProfileInner(fbUser, overrides).finally(() => {
    inFlightProfileEnsures.delete(uid);
  });
  inFlightProfileEnsures.set(uid, promise);
  return promise;
}

export function subscribeToCurrentUserProfile(
  fbUser: User,
  onChange: (profile: UserPublic) => void,
): Unsubscribe {
  const uid = sanitizeId(fbUser.uid, 'user');
  const isAdmin = isFirebaseAdminUser(fbUser);
  const path = `users/${uid}`;
  return onSnapshot(
    doc(db, 'users', uid),
    (snap) => {
      if (!snap.exists()) return;
      const data = snap.data();
      onChange({
        id: uid,
        name: typeof data.displayName === 'string' ? data.displayName : fbUser.displayName || 'Farmer',
        phone: fbUser.phoneNumber || '',
        village: typeof data.village === 'string' ? data.village : 'Mandya',
        role: parseUserRole(data.role, isAdmin),
        accountStatus: parseAccountStatus(data.status, isAdmin),
        reviewNote: typeof data.reviewNote === 'string' ? data.reviewNote : undefined,
        reviewedBy: typeof data.reviewedBy === 'string' ? data.reviewedBy : undefined,
        reviewedAt: data.reviewedAt ? toIsoString(data.reviewedAt) : undefined,
        email: fbUser.email || undefined,
        emailVerified: fbUser.emailVerified,
        authProvider: 'firebase',
      });
    },
    (error) => {
      handleFirestoreError(error, OperationType.GET, path);
    },
  );
}

export function subscribeToAllUsers(
  onChange: (users: ManagedUserProfile[]) => void,
  onError?: (err: unknown) => void,
): Unsubscribe {
  const path = 'users';
  const q = query(collection(db, path), limit(200));
  return onSnapshot(
    q,
    (snapshot) => {
      const list: ManagedUserProfile[] = snapshot.docs.map((d) => {
        const data = d.data();
        const role: UserPublic['role'] =
          data.role === 'admin'
            ? 'admin'
            : data.role === 'equipment_owner'
              ? 'equipment_owner'
              : 'farmer';
        const status: AccountStatus =
          data.status === 'approved' || data.status === 'rejected' || data.status === 'pending'
            ? data.status
            : 'pending';
        return {
          uid: d.id,
          displayName: String(data.displayName ?? 'Farmer'),
          village: String(data.village ?? 'Mandya'),
          role,
          status,
          reviewedBy: typeof data.reviewedBy === 'string' ? data.reviewedBy : undefined,
          reviewedAt: data.reviewedAt ? toIsoString(data.reviewedAt) : undefined,
          reviewNote: typeof data.reviewNote === 'string' ? data.reviewNote : undefined,
          createdAt: toIsoString(data.createdAt),
          updatedAt: toIsoString(data.updatedAt),
        };
      });
      list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      onChange(list);
    },
    (error) => {
      if (onError) onError(error);
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch {
        // Logged by handleFirestoreError; avoid crashing React tree inside snapshot listener
      }
    },
  );
}

export async function getUserPrivateContact(
  userIdRaw: string,
): Promise<{ email: string; phone: string }> {
  const uid = sanitizeId(userIdRaw, 'user');
  const path = `users/${uid}/private/contact`;
  try {
    const snap = await getDoc(doc(db, 'users', uid, 'private', 'contact'));
    if (!snap.exists()) return { email: '', phone: '' };
    const data = snap.data();
    return {
      email: typeof data.email === 'string' ? data.email : '',
      phone: typeof data.phone === 'string' ? data.phone : '',
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function loadApprovalHistory(userIdRaw: string): Promise<ApprovalHistoryEntry[]> {
  const uid = sanitizeId(userIdRaw, 'user');
  const path = `users/${uid}/approvalHistory`;
  try {
    const q = query(collection(db, 'users', uid, 'approvalHistory'), limit(50));
    const snap = await getDocs(q);
    const items = snap.docs.map((d) => {
      const data = d.data();
      const action: AccountStatus =
        data.action === 'approved' || data.action === 'rejected' || data.action === 'pending'
          ? data.action
          : 'pending';
      return {
        id: d.id,
        userId: String(data.userId ?? uid),
        action,
        note: String(data.note ?? ''),
        reviewedBy: String(data.reviewedBy ?? 'Admin'),
        createdAt: toIsoString(data.createdAt),
      };
    });
    items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return items;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function reviewUserAccountInFirestore(
  adminFbUser: User,
  targetUserIdRaw: string,
  decision: 'approved' | 'rejected',
  note?: string,
): Promise<void> {
  const targetUid = sanitizeId(targetUserIdRaw, 'user');
  const reviewer = clampString(adminFbUser.email || adminFbUser.uid, MAX_EMAIL, 'Admin');
  const cleanNote = clampString(
    note,
    MAX_NOTES,
    decision === 'approved' ? 'Account verified and approved by Hub Admin.' : 'Registration rejected by Hub Admin.',
  );
  const eventId = makeShortId('rev');
  const ntfId = makeShortId('ntf');
  const path = `users/${targetUid}`;

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'users', targetUid), {
      status: decision,
      reviewedBy: reviewer,
      reviewedAt: serverTimestamp(),
      reviewNote: cleanNote,
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'users', targetUid, 'approvalHistory', eventId), {
      userId: targetUid,
      action: decision,
      note: cleanNote,
      reviewedBy: reviewer,
      createdAt: serverTimestamp(),
    });
    batch.set(doc(db, 'notifications', ntfId), {
      userId: targetUid,
      type: decision === 'approved' ? 'account_approved' : 'account_rejected',
      title: decision === 'approved' ? 'Your KrishiConnect account is approved' : 'Registration update',
      message: cleanNote,
      relatedId: targetUid,
      read: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export function subscribeToEquipment(
  onChange: (items: EquipmentItem[]) => void,
  onError?: (err: unknown) => void,
): Unsubscribe {
  const path = 'equipment';
  const q = query(collection(db, path), limit(100));
  return onSnapshot(
    q,
    (snapshot) => {
      const items: EquipmentItem[] = snapshot.docs.map((d) => {
        const data = d.data();
        const hubs = Array.isArray(data.hubs)
          ? data.hubs.filter((h): h is string => typeof h === 'string')
          : [];
        return {
          id: d.id,
          name: String(data.name ?? 'Equipment'),
          category: (data.category as EquipmentItem['category']) || 'Tractor',
          purpose: String(data.purpose ?? ''),
          suitableCrops: [],
          suitableActivities: [],
          horsepowerOrCapacity: String(data.horsepowerOrCapacity ?? ''),
          hourlyRate: Number(data.hourlyRate ?? 0),
          dailyRate: Number(data.dailyRate ?? 0),
          available: Boolean(data.available),
          availabilityNote: String(data.availabilityNote ?? ''),
          hubs,
          specs: [],
          isDemoData: false,
          ownerId: typeof data.ownerId === 'string' ? data.ownerId : undefined,
          ownerName: typeof data.ownerName === 'string' ? data.ownerName : undefined,
        };
      });
      onChange(items);
    },
    (error) => {
      if (onError) onError(error);
    },
  );
}

export async function saveEquipmentToFirestore(
  fbUser: User,
  item: {
    id?: string;
    name: string;
    category: EquipmentItem['category'];
    purpose: string;
    horsepowerOrCapacity: string;
    hourlyRate: number;
    dailyRate: number;
    available: boolean;
    availabilityNote: string;
    hubs: string[];
    ownerId?: string;
    ownerName?: string;
  },
  isNew: boolean,
  isAdmin: boolean,
): Promise<string> {
  const eqId = sanitizeId(item.id || makeShortId('eq'), 'eq');
  const path = `equipment/${eqId}`;
  const cleanHubs = (item.hubs || [])
    .map((h) => clampString(h, 60))
    .filter(Boolean)
    .slice(0, MAX_HUBS);

  const docData: Record<string, unknown> = {
    id: eqId,
    name: clampString(item.name, MAX_EQUIP_NAME, 'Equipment'),
    category: item.category,
    purpose: clampString(item.purpose, MAX_PURPOSE, 'Agricultural equipment'),
    horsepowerOrCapacity: clampString(item.horsepowerOrCapacity, MAX_HP),
    hourlyRate: Math.max(1, Math.min(1000000, Math.round(Number(item.hourlyRate) || 1))),
    dailyRate: Math.max(1, Math.min(1000000, Math.round(Number(item.dailyRate) || 1))),
    available: Boolean(item.available),
    availabilityNote: clampString(item.availabilityNote, MAX_AVAIL_NOTE),
    hubs: cleanHubs.length > 0 ? cleanHubs : ['Mandya'],
    updatedAt: serverTimestamp(),
  };

  if (isNew && !isAdmin) {
    docData.ownerId = sanitizeId(fbUser.uid, 'user');
    docData.ownerName = clampString(item.ownerName || fbUser.displayName || 'Equipment Owner', MAX_DISPLAY_NAME);
  } else if (item.ownerId) {
    docData.ownerId = sanitizeId(item.ownerId, 'user');
    if (item.ownerName) {
      docData.ownerName = clampString(item.ownerName, MAX_DISPLAY_NAME);
    }
  }

  try {
    if (isNew) {
      await setDoc(doc(db, 'equipment', eqId), docData);
      if (!isAdmin) {
        void createNotificationSafe({
          userId: 'admin',
          type: 'equipment_added',
          title: 'New Equipment Listing Added',
          message: `${docData.name} (${docData.category}) was listed by ${docData.ownerName || 'an owner'}.`,
          relatedId: eqId,
        });
      }
    } else {
      await updateDoc(doc(db, 'equipment', eqId), docData);
    }
    return eqId;
  } catch (error) {
    handleFirestoreError(error, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

export async function deleteEquipmentFromFirestore(equipmentIdRaw: string): Promise<void> {
  const eqId = sanitizeId(equipmentIdRaw, 'eq');
  const path = `equipment/${eqId}`;
  try {
    await deleteDoc(doc(db, 'equipment', eqId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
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
    status: 'pending' as const,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'bookings', bookingId), docData);
    void createNotificationSafe({
      userId: 'admin',
      type: 'booking_created',
      title: `New Booking Request: ${bookingId}`,
      message: `${docData.farmerName} requested ${docData.equipmentName} for ${dateStr} (${hours} hrs, ₹${total}).`,
      relatedId: bookingId,
    });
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
      status: 'pending',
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
  notifyRecipient?: { userId: string; equipmentName: string },
): Promise<void> {
  const bookingId = sanitizeId(bookingIdRaw, 'bk');
  const path = `bookings/${bookingId}`;
  try {
    await updateDoc(doc(db, 'bookings', bookingId), {
      status,
      updatedAt: serverTimestamp(),
    });
    if (notifyRecipient?.userId) {
      void createNotificationSafe({
        userId: notifyRecipient.userId,
        type: 'booking_updated',
        title: `Booking ${bookingId} ${status}`,
        message: `Your booking for ${notifyRecipient.equipmentName} has been updated to "${status}".`,
        relatedId: bookingId,
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export function subscribeToBookings(
  fbUser: User,
  isAdmin: boolean,
  onChange: (bookings: BookingRecord[]) => void,
  onError?: (err: unknown) => void,
): Unsubscribe {
  const path = 'bookings';
  const q = isAdmin
    ? query(collection(db, path), limit(200))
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
          status: (data.status as BookingRecord['status']) || 'pending',
          createdAt: toIsoString(data.createdAt),
          updatedAt: toIsoString(data.updatedAt),
        };
      });
      items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      onChange(items);
    },
    (error) => {
      if (onError) onError(error);
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch {
        // Logged by handleFirestoreError
      }
    },
  );
}

export function subscribeToNotifications(
  fbUser: User,
  isAdmin: boolean,
  onChange: (notifications: NotificationRecord[]) => void,
): Unsubscribe {
  const path = 'notifications';
  const targetUserId = isAdmin ? 'admin' : fbUser.uid;
  const q = query(collection(db, path), where('userId', '==', targetUserId), limit(50));
  return onSnapshot(
    q,
    (snapshot) => {
      const items: NotificationRecord[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          userId: String(data.userId ?? ''),
          type: (data.type as NotificationType) || 'booking_updated',
          title: String(data.title ?? ''),
          message: String(data.message ?? ''),
          relatedId: typeof data.relatedId === 'string' ? data.relatedId : undefined,
          read: Boolean(data.read),
          createdAt: toIsoString(data.createdAt),
          updatedAt: toIsoString(data.updatedAt),
        };
      });
      items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      onChange(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch {
        // Logged by handleFirestoreError
      }
    },
  );
}

export async function markNotificationReadInFirestore(notificationIdRaw: string): Promise<void> {
  const ntfId = sanitizeId(notificationIdRaw, 'ntf');
  const path = `notifications/${ntfId}`;
  try {
    await updateDoc(doc(db, 'notifications', ntfId), {
      read: true,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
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
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch {
        // Logged by handleFirestoreError
      }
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
