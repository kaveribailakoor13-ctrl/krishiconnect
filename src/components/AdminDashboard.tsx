import React, { useCallback, useEffect, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Activity,
  Bell,
  Check,
  CheckCircle2,
  Cloud,
  Eye,
  Plus,
  RefreshCw,
  Save,
  Search,
  Shield,
  Trash2,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import {
  deleteEquipmentFromFirestore,
  getUserPrivateContact,
  loadApprovalHistory,
  reviewUserAccountInFirestore,
  saveEquipmentToFirestore,
  syncEquipmentCatalogToFirestore,
  updateBookingStatusInFirestore,
} from '../services/firestoreService.ts';
import {
  formatBookingStatusLabel,
  isCancelledBookingStatus,
  isCompletedBookingStatus,
  isConfirmedBookingStatus,
  isPendingBookingStatus,
  isRejectedBookingStatus,
  type AdminOverviewResponse,
  type ApprovalHistoryEntry,
  type BookingRecord,
  type EquipmentItem,
  type KnowledgeBase,
  type KnowledgeFaq,
  type LoanProgram,
  type ManagedUserProfile,
  type NotificationRecord,
  type UserPublic,
} from '../types.ts';
import { api } from '../utils/api.ts';

interface AdminDashboardProps {
  user: UserPublic | null;
  firebaseUser?: User | null;
  equipment: EquipmentItem[];
  bookings: BookingRecord[];
  managedUsers?: ManagedUserProfile[];
  notifications?: NotificationRecord[];
  onMarkNotificationRead?: (id: string) => Promise<void>;
  knowledge: KnowledgeBase;
  loanPrograms: LoanProgram[];
  onRequestAdminLogin: () => void;
  onRefreshData: () => Promise<void>;
}

const EQUIPMENT_CATEGORIES: EquipmentItem['category'][] = [
  'Tractor',
  'Rotavator',
  'Cultivator',
  'Harvester',
  'Sprayer',
  'Seed Drill',
  'Plough',
];

function formatFirestoreErr(err: unknown, fallback: string): string {
  const raw = err instanceof Error ? err.message : fallback;
  try {
    const parsed = JSON.parse(raw) as { error?: string };
    if (parsed && typeof parsed.error === 'string') return parsed.error;
  } catch {
    // Plain error
  }
  return raw || fallback;
}

export const AdminDashboard: React.FC<AdminDashboardProps> = ({
  user,
  firebaseUser,
  equipment,
  bookings,
  managedUsers = [],
  notifications = [],
  onMarkNotificationRead,
  knowledge,
  loanPrograms,
  onRequestAdminLogin,
  onRefreshData,
}) => {
  const [activeTab, setActiveTab] = useState<
    'overview' | 'users' | 'equipment' | 'bookings' | 'notifications' | 'knowledge'
  >('overview');
  const [overview, setOverview] = useState<AdminOverviewResponse | null>(null);
  const [overviewLoading, setOverviewLoading] = useState(false);
  const [editingEqId, setEditingEqId] = useState<string | null>(null);
  const [eqDraft, setEqDraft] = useState<{
    available: boolean;
    availabilityNote: string;
    hourlyRate: number;
    dailyRate: number;
  }>({ available: true, availabilityNote: '', hourlyRate: 0, dailyRate: 0 });

  const [rulesText, setRulesText] = useState(() => knowledge.bookingRules.join('\n'));
  const [faqsDraft, setFaqsDraft] = useState<KnowledgeFaq[]>(() => knowledge.faqs);
  const [loansDraft, setLoansDraft] = useState<LoanProgram[]>(() => loanPrograms);
  const [busyMsg, setBusyMsg] = useState<string | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  // User approvals & search/filter state
  const [userSearch, setUserSearch] = useState('');
  const [userStatusFilter, setUserStatusFilter] = useState<'all' | 'pending' | 'approved' | 'rejected'>('all');
  const [userRoleFilter, setUserRoleFilter] = useState<'all' | 'farmer' | 'equipment_owner'>('all');
  const [selectedUser, setSelectedUser] = useState<ManagedUserProfile | null>(null);
  const [selectedUserContact, setSelectedUserContact] = useState<{ email: string; phone: string } | null>(null);
  const [selectedUserHistory, setSelectedUserHistory] = useState<ApprovalHistoryEntry[]>([]);
  const [detailLoading, setDetailLoading] = useState(false);
  const [reviewNote, setReviewNote] = useState('');
  const [reviewBusy, setReviewBusy] = useState(false);

  // Booking search & filter state
  const [bookingSearch, setBookingSearch] = useState('');
  const [bookingStatusFilter, setBookingStatusFilter] = useState<
    'all' | 'pending' | 'confirmed' | 'rejected' | 'completed' | 'cancelled'
  >('all');

  // Firestore Add Equipment form
  const [showAddEqForm, setShowAddEqForm] = useState(false);
  const [newEq, setNewEq] = useState<{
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
    availabilityNote: 'Available for immediate dispatch',
    hubsText: 'Mandya',
  });

  const isFirebaseAdmin = user?.authProvider === 'firebase' && user?.role === 'admin';

  // Live dynamic Firestore KPI metrics
  const userCounts = useMemo(() => {
    const nonAdmin = managedUsers.filter((u) => u.role !== 'admin');
    return {
      total: managedUsers.length,
      pending: nonAdmin.filter((u) => u.status === 'pending').length,
      approved: nonAdmin.filter((u) => u.status === 'approved').length,
      rejected: nonAdmin.filter((u) => u.status === 'rejected').length,
    };
  }, [managedUsers]);

  const bookingCounts = useMemo(
    () => ({
      total: bookings.length,
      pending: bookings.filter((b) => isPendingBookingStatus(b.status)).length,
      confirmed: bookings.filter((b) => isConfirmedBookingStatus(b.status)).length,
      completed: bookings.filter((b) => isCompletedBookingStatus(b.status)).length,
      rejected: bookings.filter((b) => isRejectedBookingStatus(b.status)).length,
      cancelled: bookings.filter((b) => isCancelledBookingStatus(b.status)).length,
    }),
    [bookings],
  );

  const unreadNotificationsCount = useMemo(
    () => notifications.filter((n) => !n.read).length,
    [notifications],
  );

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    return managedUsers.filter((u) => {
      if (userStatusFilter !== 'all' && u.status !== userStatusFilter) return false;
      if (userRoleFilter !== 'all' && u.role !== userRoleFilter) return false;
      if (!q) return true;
      return (
        u.displayName.toLowerCase().includes(q) ||
        u.village.toLowerCase().includes(q) ||
        u.uid.toLowerCase().includes(q) ||
        u.role.toLowerCase().includes(q)
      );
    });
  }, [managedUsers, userSearch, userStatusFilter, userRoleFilter]);

  const filteredBookings = useMemo(() => {
    const q = bookingSearch.trim().toLowerCase();
    return bookings.filter((b) => {
      if (bookingStatusFilter === 'pending' && !isPendingBookingStatus(b.status)) return false;
      if (bookingStatusFilter === 'confirmed' && !isConfirmedBookingStatus(b.status)) return false;
      if (bookingStatusFilter === 'rejected' && !isRejectedBookingStatus(b.status)) return false;
      if (bookingStatusFilter === 'completed' && !isCompletedBookingStatus(b.status)) return false;
      if (bookingStatusFilter === 'cancelled' && !isCancelledBookingStatus(b.status)) return false;
      if (!q) return true;
      return (
        b.id.toLowerCase().includes(q) ||
        b.farmerName.toLowerCase().includes(q) ||
        b.equipmentName.toLowerCase().includes(q) ||
        b.village.toLowerCase().includes(q)
      );
    });
  }, [bookings, bookingSearch, bookingStatusFilter]);

  const fetchOverview = useCallback(async () => {
    if (!user || user.role !== 'admin' || user.authProvider === 'firebase') return;
    setOverviewLoading(true);
    try {
      const data = await api.adminGetOverview();
      setOverview(data);
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Failed to load admin overview.');
    } finally {
      setOverviewLoading(false);
    }
  }, [user]);

  useEffect(() => {
    void fetchOverview();
  }, [fetchOverview]);

  if (!user || user.role !== 'admin') {
    return (
      <section className="rounded-xl border border-slate-200 bg-white p-8 text-center">
        <Shield className="mx-auto h-8 w-8 text-emerald-700" aria-hidden="true" />
        <h2 className="mt-3 text-xl font-semibold text-slate-900">
          Hub Administrator Access Required
        </h2>
        <p className="mx-auto mt-2 max-w-lg text-sm text-slate-600">
          Equipment availability updates, booking approvals, and AI Farming Assistant knowledge management are restricted to authorized KrishiConnect administrators.
        </p>
        <button
          type="button"
          onClick={onRequestAdminLogin}
          className="mt-5 inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800"
        >
          Sign In as Hub Admin
        </button>
      </section>
    );
  }

  const startEditEq = (item: EquipmentItem) => {
    setEditingEqId(item.id);
    setEqDraft({
      available: item.available,
      availabilityNote: item.availabilityNote,
      hourlyRate: item.hourlyRate,
      dailyRate: item.dailyRate,
    });
  };

  const saveEqEdit = async (id: string) => {
    setErrMsg(null);
    setBusyMsg('Updating equipment in database...');
    try {
      const existing = equipment.find((e) => e.id === id);
      if (isFirebaseAdmin && firebaseUser && existing) {
        await saveEquipmentToFirestore(
          firebaseUser,
          {
            id: existing.id,
            name: existing.name,
            category: existing.category,
            purpose: existing.purpose,
            horsepowerOrCapacity: existing.horsepowerOrCapacity,
            hourlyRate: eqDraft.hourlyRate,
            dailyRate: eqDraft.dailyRate,
            available: eqDraft.available,
            availabilityNote: eqDraft.availabilityNote,
            hubs: existing.hubs,
            ownerId: existing.ownerId,
            ownerName: existing.ownerName,
          },
          false,
          true,
        );
        setEditingEqId(null);
        setBusyMsg('Equipment updated live in Firebase Firestore.');
      } else {
        await api.adminUpdateEquipment(id, eqDraft);
        setEditingEqId(null);
        await onRefreshData();
        setBusyMsg('Equipment updated. The AI Assistant now sees this updated data.');
      }
    } catch (err) {
      setErrMsg(formatFirestoreErr(err, 'Failed to update equipment.'));
      setBusyMsg(null);
    }
  };

  const handleCreateEquipment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !isFirebaseAdmin) return;
    setErrMsg(null);
    setBusyMsg('Adding equipment to Firebase Firestore...');
    try {
      const hubs = newEq.hubsText
        .split(',')
        .map((h) => h.trim())
        .filter(Boolean);
      await saveEquipmentToFirestore(
        firebaseUser,
        {
          name: newEq.name,
          category: newEq.category,
          purpose: newEq.purpose,
          horsepowerOrCapacity: newEq.horsepowerOrCapacity,
          hourlyRate: newEq.hourlyRate,
          dailyRate: newEq.dailyRate,
          available: newEq.available,
          availabilityNote: newEq.availabilityNote,
          hubs: hubs.length > 0 ? hubs : ['Mandya'],
        },
        true,
        true,
      );
      setShowAddEqForm(false);
      setNewEq({
        name: '',
        category: 'Tractor',
        purpose: '',
        horsepowerOrCapacity: '',
        hourlyRate: 500,
        dailyRate: 3500,
        available: true,
        availabilityNote: 'Available for immediate dispatch',
        hubsText: 'Mandya',
      });
      setBusyMsg('New equipment listing added to Firebase Firestore.');
    } catch (err) {
      setErrMsg(formatFirestoreErr(err, 'Failed to add equipment.'));
      setBusyMsg(null);
    }
  };

  const handleDeleteEquipment = async (item: EquipmentItem) => {
    if (!isFirebaseAdmin) return;
    setErrMsg(null);
    setBusyMsg(`Deleting ${item.name} from Firestore...`);
    try {
      await deleteEquipmentFromFirestore(item.id);
      setBusyMsg(`${item.name} removed from Firebase Firestore.`);
    } catch (err) {
      setErrMsg(formatFirestoreErr(err, 'Failed to delete equipment.'));
      setBusyMsg(null);
    }
  };

  const handleOpenUserDetails = async (target: ManagedUserProfile) => {
    setSelectedUser(target);
    setSelectedUserContact(null);
    setSelectedUserHistory([]);
    setReviewNote(target.reviewNote || '');
    setDetailLoading(true);
    try {
      const [contact, history] = await Promise.all([
        getUserPrivateContact(target.uid).catch(() => ({ email: '', phone: '' })),
        loadApprovalHistory(target.uid).catch(() => []),
      ]);
      setSelectedUserContact(contact);
      setSelectedUserHistory(history);
    } finally {
      setDetailLoading(false);
    }
  };

  const handleReviewUser = async (
    target: ManagedUserProfile,
    decision: 'approved' | 'rejected',
    noteText?: string,
  ) => {
    if (!firebaseUser || !isFirebaseAdmin) return;
    setErrMsg(null);
    setReviewBusy(true);
    setBusyMsg(`${decision === 'approved' ? 'Approving' : 'Rejecting'} ${target.displayName}...`);
    try {
      await reviewUserAccountInFirestore(firebaseUser, target.uid, decision, noteText);
      setBusyMsg(`${target.displayName} marked as ${decision}. Notification sent.`);
      if (selectedUser && selectedUser.uid === target.uid) {
        const updatedHistory = await loadApprovalHistory(target.uid).catch(() => []);
        setSelectedUserHistory(updatedHistory);
        setSelectedUser({
          ...selectedUser,
          status: decision,
          reviewNote: noteText || selectedUser.reviewNote,
          reviewedBy: firebaseUser.email || firebaseUser.uid,
          reviewedAt: new Date().toISOString(),
        });
      }
    } catch (err) {
      setErrMsg(formatFirestoreErr(err, 'Failed to update user approval status.'));
      setBusyMsg(null);
    } finally {
      setReviewBusy(false);
    }
  };

  const handleBookingStatus = async (
    bk: BookingRecord,
    status: BookingRecord['status'],
  ) => {
    setErrMsg(null);
    setBusyMsg(`Updating booking ${bk.id}...`);
    try {
      if (user.authProvider === 'firebase' && firebaseUser) {
        await updateBookingStatusInFirestore(bk.id, status, {
          userId: bk.userId,
          equipmentName: bk.equipmentName,
        });
      } else {
        await api.adminUpdateBookingStatus(bk.id, status);
        await onRefreshData();
        await fetchOverview();
      }
      setBusyMsg(`Booking ${bk.id} marked as ${formatBookingStatusLabel(status)}.`);
    } catch (err) {
      setErrMsg(formatFirestoreErr(err, 'Failed to update booking.'));
      setBusyMsg(null);
    }
  };

  const handleSyncToFirebase = async () => {
    setErrMsg(null);
    setBusyMsg('Syncing equipment catalog to Firebase Firestore...');
    try {
      const count = await syncEquipmentCatalogToFirestore(equipment);
      setBusyMsg(`Synced ${count} equipment items to Firebase Firestore.`);
    } catch (err) {
      setErrMsg(formatFirestoreErr(err, 'Failed to sync catalog to Firebase.'));
      setBusyMsg(null);
    }
  };

  const handleSaveKnowledge = async () => {
    setErrMsg(null);
    setBusyMsg('Saving AI knowledge base...');
    try {
      const bookingRules = rulesText
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean);
      await api.adminUpdateKnowledge({
        bookingRules,
        faqs: faqsDraft,
        loanPrograms: loansDraft,
      });
      await onRefreshData();
      setBusyMsg('Booking rules, FAQs, and loan guidance saved and synced with the AI Assistant.');
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Failed to save knowledge base.');
      setBusyMsg(null);
    }
  };

  return (
    <section className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-slate-900">
            Hub Admin & AI Knowledge Console
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Changes made here immediately update both the KrishiConnect marketplace and the AI Farming Assistant.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {user.authProvider === 'firebase' && firebaseUser && (
            <button
              type="button"
              onClick={handleSyncToFirebase}
              className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-900 hover:bg-emerald-100 whitespace-nowrap"
            >
              <Cloud className="h-3.5 w-3.5" aria-hidden="true" />
              Sync Catalog to Firebase
            </button>
          )}

          <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1">
            {(
              isFirebaseAdmin
                ? ([
                    ['overview', 'Overview'],
                    ['users', `Users & Approvals (${userCounts.pending})`],
                    ['equipment', `Equipment (${equipment.length})`],
                    ['bookings', `Bookings (${bookings.length})`],
                    ['notifications', `Alerts (${unreadNotificationsCount})`],
                    ['knowledge', 'AI Knowledge'],
                  ] as const)
                : ([
                    ['overview', 'Overview & Users'],
                    ['equipment', 'Equipment Fleet'],
                    ['bookings', `Bookings (${bookings.length})`],
                    ['knowledge', 'AI Knowledge & Loans'],
                  ] as const)
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setActiveTab(key)}
                className={`rounded-md px-3 py-2 text-xs sm:text-sm font-medium transition-colors whitespace-nowrap ${
                  activeTab === key
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {busyMsg && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
          {busyMsg}
        </div>
      )}
      {errMsg && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {errMsg}
        </div>
      )}

      {activeTab === 'overview' && (
        <div className="space-y-6">
          {user.authProvider === 'firebase' ? (
            <div className="space-y-6">
              {/* All 8 Live Firestore KPI Cards */}
              <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
                <div className="rounded-xl border border-slate-200 bg-white p-4">
                  <div className="text-xs text-slate-500">Total Registered Users</div>
                  <div className="mt-1 font-mono-tabular text-2xl font-bold text-slate-900">
                    {userCounts.total}
                  </div>
                </div>
                <div className="rounded-xl border border-amber-200 bg-amber-50/40 p-4">
                  <div className="text-xs text-amber-800">Pending Registration Requests</div>
                  <div className="mt-1 font-mono-tabular text-2xl font-bold text-amber-700">
                    {userCounts.pending}
                  </div>
                </div>
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-4">
                  <div className="text-xs text-emerald-800">Approved Users</div>
                  <div className="mt-1 font-mono-tabular text-2xl font-bold text-emerald-700">
                    {userCounts.approved}
                  </div>
                </div>
                <div className="rounded-xl border border-red-200 bg-red-50/30 p-4">
                  <div className="text-xs text-red-700">Rejected Users</div>
                  <div className="mt-1 font-mono-tabular text-2xl font-bold text-red-700">
                    {userCounts.rejected}
                  </div>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-4">
                  <div className="text-xs text-slate-500">Total Equipment Listings</div>
                  <div className="mt-1 font-mono-tabular text-2xl font-bold text-slate-900">
                    {equipment.length}
                  </div>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-4">
                  <div className="text-xs text-slate-500">Total Bookings</div>
                  <div className="mt-1 font-mono-tabular text-2xl font-bold text-slate-900">
                    {bookingCounts.total}
                  </div>
                </div>
                <div className="rounded-xl border border-amber-200 bg-amber-50/40 p-4">
                  <div className="text-xs text-amber-800">Pending Bookings</div>
                  <div className="mt-1 font-mono-tabular text-2xl font-bold text-amber-700">
                    {bookingCounts.pending}
                  </div>
                </div>
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-4">
                  <div className="text-xs text-emerald-800">Confirmed Bookings</div>
                  <div className="mt-1 font-mono-tabular text-2xl font-bold text-emerald-700">
                    {bookingCounts.confirmed}
                  </div>
                </div>
              </div>

              {/* Quick Pending Approvals Preview */}
              {userCounts.pending > 0 && (
                <div className="rounded-xl border border-amber-200 bg-white">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-200 bg-amber-50/60 px-4 py-3">
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900">
                        Pending Registration Requests ({userCounts.pending})
                      </h3>
                      <p className="text-xs text-slate-600">
                        Approve or reject new farmers and equipment owners before they can book or list equipment.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveTab('users')}
                      className="rounded-md border border-amber-300 bg-white px-3 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-50"
                    >
                      Manage All Users
                    </button>
                  </div>
                  <div className="divide-y divide-slate-200">
                    {managedUsers
                      .filter((u) => u.role !== 'admin' && u.status === 'pending')
                      .slice(0, 5)
                      .map((u) => (
                        <div key={u.uid} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                          <div>
                            <div className="text-sm font-semibold text-slate-900">
                              {u.displayName}{' '}
                              <span className="ml-1 text-xs font-medium text-slate-500">
                                ({u.role === 'equipment_owner' ? 'Equipment Owner' : 'Farmer'})
                              </span>
                            </div>
                            <div className="text-xs text-slate-500">
                              {u.village} · Registered {new Date(u.createdAt).toLocaleDateString()}
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => void handleOpenUserDetails(u)}
                              className="inline-flex items-center gap-1 rounded-md border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                            >
                              <Eye className="h-3.5 w-3.5" /> Details
                            </button>
                            <button
                              type="button"
                              disabled={reviewBusy}
                              onClick={() => void handleReviewUser(u, 'approved')}
                              className="rounded-md bg-emerald-700 px-2.5 py-1 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-60"
                            >
                              Approve
                            </button>
                            <button
                              type="button"
                              disabled={reviewBusy}
                              onClick={() => void handleReviewUser(u, 'rejected')}
                              className="rounded-md border border-red-200 px-2.5 py-1 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-60"
                            >
                              Reject
                            </button>
                          </div>
                        </div>
                      ))}
                  </div>
                </div>
              )}

              <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 text-xs sm:text-sm text-emerald-950">
                All registration counts, approvals, equipment listings, bookings, and notifications update in real time from Cloud Firestore. For local Hub passcode OTP audit logs, sign in via the <strong>Hub Admin</strong> passcode tab.
              </div>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-sm text-slate-600">
                  <Activity className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                  <span>Live usage, incoming requests, and OTP verification status</span>
                </div>
                <button
                  type="button"
                  disabled={overviewLoading}
                  onClick={() => void fetchOverview()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${overviewLoading ? 'animate-spin' : ''}`} />
                  Refresh
                </button>
              </div>

              {overviewLoading && !overview ? (
                <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
                  {[1, 2, 3, 4, 5].map((i) => (
                    <div key={i} className="h-24 animate-pulse rounded-xl border border-slate-200 bg-slate-100" />
                  ))}
                </div>
              ) : overview ? (
                <>
                  <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
                    <div className="rounded-xl border border-slate-200 bg-white p-4">
                      <div className="text-xs text-slate-500">Registered Users</div>
                      <div className="mt-1 font-mono-tabular text-2xl font-bold text-slate-900">
                        {overview.totalUsers}
                      </div>
                    </div>
                    <div className="rounded-xl border border-slate-200 bg-white p-4">
                      <div className="text-xs text-slate-500">Unique Visitors</div>
                      <div className="mt-1 font-mono-tabular text-2xl font-bold text-emerald-700">
                        {overview.uniqueVisitors}
                      </div>
                    </div>
                    <div className="rounded-xl border border-slate-200 bg-white p-4">
                      <div className="text-xs text-slate-500">Active Today</div>
                      <div className="mt-1 font-mono-tabular text-2xl font-bold text-slate-900">
                        {overview.activeToday}
                      </div>
                    </div>
                    <div className="rounded-xl border border-slate-200 bg-white p-4">
                      <div className="text-xs text-slate-500">Booking Requests</div>
                      <div className="mt-1 font-mono-tabular text-2xl font-bold text-slate-900">
                        {overview.totalBookings}
                      </div>
                      <div className="mt-0.5 text-xs font-medium text-amber-700">
                        {overview.pendingBookings} pending
                      </div>
                    </div>
                    <div className="rounded-xl border border-slate-200 bg-white p-4">
                      <div className="text-xs text-slate-500">Alerts &amp; Reminders</div>
                      <div className="mt-1 font-mono-tabular text-2xl font-bold text-slate-900">
                        {overview.totalAlerts + overview.totalReminders}
                      </div>
                      <div className="mt-0.5 text-xs text-slate-500">
                        {overview.totalAlerts} alerts · {overview.totalReminders} reminders
                      </div>
                    </div>
                  </div>

                  {/* OTP Delivery Status */}
                  <div className="flex flex-wrap items-center gap-x-6 gap-y-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs">
                    <span className="font-semibold text-slate-800">OTP Delivery Status:</span>
                    <span
                      className={
                        overview.otpStatus.mode === 'demo'
                          ? 'rounded-md bg-sky-100 px-2 py-0.5 font-semibold text-sky-900'
                          : 'rounded-md bg-emerald-100 px-2 py-0.5 font-semibold text-emerald-900'
                      }
                    >
                      {overview.otpStatus.mode === 'demo' ? 'Demo / Development Mode' : 'Production Mode'}
                    </span>
                    <span
                      className={
                        overview.otpStatus.smsConfigured
                          ? 'font-medium text-emerald-800'
                          : 'font-medium text-amber-800'
                      }
                    >
                      SMS:{' '}
                      {overview.otpStatus.smsConfigured
                        ? overview.otpStatus.smsProvider || 'Configured'
                        : 'Not configured'}
                    </span>
                    <span
                      className={
                        overview.otpStatus.emailConfigured
                          ? 'font-medium text-emerald-800'
                          : 'font-medium text-amber-800'
                      }
                    >
                      Email:{' '}
                      {overview.otpStatus.emailConfigured
                        ? `Configured (${overview.otpStatus.emailProvider || 'Provider'})`
                        : 'Not configured'}
                    </span>
                  </div>

                  {/* Who Sent Booking Requests */}
                  <div className="rounded-xl border border-slate-200 bg-white">
                    <div className="border-b border-slate-200 px-4 py-3">
                      <h3 className="text-sm font-semibold text-slate-900">
                        Who Sent Booking Requests
                      </h3>
                      <p className="text-xs text-slate-500">
                        Review incoming farmer requests and approve, complete, or reject directly.
                      </p>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-sm">
                        <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                          <tr>
                            <th className="px-4 py-2.5">Farmer &amp; Contact</th>
                            <th className="px-4 py-2.5">Equipment</th>
                            <th className="px-4 py-2.5">Date &amp; Hours</th>
                            <th className="px-4 py-2.5">Estimate</th>
                            <th className="px-4 py-2.5">Status</th>
                            <th className="px-4 py-2.5 text-right">Action</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200">
                          {overview.recentRequests.length === 0 ? (
                            <tr>
                              <td colSpan={6} className="px-4 py-6 text-center text-slate-500">
                                No booking requests submitted yet.
                              </td>
                            </tr>
                          ) : (
                            overview.recentRequests.map((bk) => (
                              <tr key={bk.id} className="hover:bg-slate-50/60">
                                <td className="px-4 py-3">
                                  <div className="font-medium text-slate-900">{bk.farmerName}</div>
                                  <div className="text-xs text-slate-500">
                                    {bk.farmerPhone} · {bk.village}
                                  </div>
                                </td>
                                <td className="px-4 py-3 text-slate-800">{bk.equipmentName}</td>
                                <td className="px-4 py-3 font-mono-tabular text-xs text-slate-600">
                                  {bk.date} · {bk.durationHours}h
                                </td>
                                <td className="px-4 py-3 font-mono-tabular font-semibold text-slate-900">
                                  ₹{bk.estimatedTotal}
                                </td>
                                <td className="px-4 py-3">
                                    <span
                                      className={`text-xs font-semibold ${
                                        isConfirmedBookingStatus(bk.status)
                                          ? 'text-emerald-700'
                                          : isPendingBookingStatus(bk.status)
                                            ? 'text-amber-700'
                                            : isCancelledBookingStatus(bk.status) || isRejectedBookingStatus(bk.status)
                                              ? 'text-red-700'
                                              : 'text-slate-700'
                                      }`}
                                    >
                                      {formatBookingStatusLabel(bk.status)}
                                    </span>
                                  </td>
                                  <td className="px-4 py-3 text-right">
                                    <div className="inline-flex items-center gap-1.5">
                                      {isPendingBookingStatus(bk.status) && (
                                        <button
                                          type="button"
                                          onClick={() => handleBookingStatus(bk, 'Approved')}
                                          className="rounded-md bg-emerald-700 px-2.5 py-1 text-xs font-semibold text-white hover:bg-emerald-800"
                                        >
                                          Approve
                                        </button>
                                      )}
                                      {isConfirmedBookingStatus(bk.status) && (
                                        <button
                                          type="button"
                                          onClick={() => handleBookingStatus(bk, 'Completed')}
                                          className="rounded-md bg-slate-900 px-2.5 py-1 text-xs font-semibold text-white hover:bg-slate-800"
                                        >
                                          Complete
                                        </button>
                                      )}
                                      {!isCancelledBookingStatus(bk.status) &&
                                        !isRejectedBookingStatus(bk.status) &&
                                        !isCompletedBookingStatus(bk.status) && (
                                          <button
                                            type="button"
                                            onClick={() => handleBookingStatus(bk, 'Cancelled')}
                                            className="rounded-md border border-red-200 px-2.5 py-1 text-xs font-medium text-red-700 hover:bg-red-50"
                                          >
                                            Reject
                                          </button>
                                        )}
                                    </div>
                                </td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* Registered Users & Recent Logins */}
                  <div className="rounded-xl border border-slate-200 bg-white">
                    <div className="flex items-center gap-2 border-b border-slate-200 px-4 py-3">
                      <Users className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                      <div>
                        <h3 className="text-sm font-semibold text-slate-900">
                          Registered Users &amp; Recent Logins
                        </h3>
                      </div>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-sm">
                        <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                          <tr>
                            <th className="px-4 py-2.5">Name</th>
                            <th className="px-4 py-2.5">Phone / Email</th>
                            <th className="px-4 py-2.5">Village</th>
                            <th className="px-4 py-2.5">Login Method</th>
                            <th className="px-4 py-2.5">Last Active</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200">
                          {overview.recentUsers.length === 0 ? (
                            <tr>
                              <td colSpan={5} className="px-4 py-6 text-center text-slate-500">
                                No registered users yet.
                              </td>
                            </tr>
                          ) : (
                            overview.recentUsers.map((u) => (
                              <tr key={u.id} className="hover:bg-slate-50/60">
                                <td className="px-4 py-3 font-medium text-slate-900">
                                  {u.name}
                                  {u.isDemo && (
                                    <span className="ml-2 text-xs font-normal text-slate-500">
                                      (Demo)
                                    </span>
                                  )}
                                </td>
                                <td className="px-4 py-3 text-xs text-slate-700">
                                  {u.phone || '—'}
                                  {u.email ? ` · ${u.email}` : ''}
                                </td>
                                <td className="px-4 py-3 text-xs text-slate-600">
                                  {u.village || '—'}
                                </td>
                                <td className="px-4 py-3 text-xs font-medium text-slate-700">
                                  {u.authMethod === 'otp-sms'
                                    ? 'SMS OTP'
                                    : u.authMethod === 'otp-sms-demo'
                                      ? 'Demo SMS OTP'
                                      : u.authMethod === 'otp-email'
                                        ? 'Email OTP'
                                        : u.authMethod === 'otp-email-demo'
                                          ? 'Demo Email OTP'
                                          : u.authMethod === 'demo'
                                            ? 'Demo'
                                            : 'Password'}
                                </td>
                                <td className="px-4 py-3 font-mono-tabular text-xs text-slate-500">
                                  {u.lastLoginAt
                                    ? new Date(u.lastLoginAt).toLocaleString()
                                    : '—'}
                                </td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* Alerts & Masked OTP Activity */}
                  <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                    <div className="rounded-xl border border-slate-200 bg-white">
                      <div className="flex items-center gap-2 border-b border-slate-200 px-4 py-3">
                        <Bell className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                        <h3 className="text-sm font-semibold text-slate-900">
                          Availability Alerts
                        </h3>
                      </div>
                      <ul className="divide-y divide-slate-200 text-xs">
                        {overview.recentAlerts.length === 0 ? (
                          <li className="px-4 py-6 text-center text-slate-500">
                            No availability alerts requested yet.
                          </li>
                        ) : (
                          overview.recentAlerts.map((alert) => (
                            <li key={alert.id} className="flex items-center justify-between px-4 py-3">
                              <div>
                                <div className="font-semibold text-slate-900">
                                  {alert.equipmentName}
                                </div>
                                <div className="text-slate-500">Village: {alert.village}</div>
                              </div>
                              <span className="font-mono-tabular text-slate-500">
                                {new Date(alert.createdAt).toLocaleDateString()}
                              </span>
                            </li>
                          ))
                        )}
                      </ul>
                    </div>

                    <div className="rounded-xl border border-slate-200 bg-white">
                      <div className="border-b border-slate-200 px-4 py-3">
                        <h3 className="text-sm font-semibold text-slate-900">
                          Recent OTP Activity (Masked)
                        </h3>
                      </div>
                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs">
                          <thead className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                            <tr>
                              <th className="px-4 py-2">Destination</th>
                              <th className="px-4 py-2">Channel</th>
                              <th className="px-4 py-2">Status</th>
                              <th className="px-4 py-2">Time</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-200">
                            {overview.recentOtpRequests.length === 0 ? (
                              <tr>
                                <td colSpan={4} className="px-4 py-6 text-center text-slate-500">
                                  No OTP requests recorded yet.
                                </td>
                              </tr>
                            ) : (
                              overview.recentOtpRequests.map((entry) => (
                                <tr key={entry.id}>
                                  <td className="px-4 py-2.5 font-mono-tabular text-slate-800">
                                    {entry.destination}
                                  </td>
                                  <td className="px-4 py-2.5 uppercase text-slate-600">
                                    {entry.channel}
                                  </td>
                                  <td className="px-4 py-2.5">
                                    <span
                                      className={`font-semibold ${
                                        entry.status === 'verified'
                                          ? 'text-emerald-700'
                                          : entry.status === 'sent'
                                            ? 'text-slate-700'
                                            : 'text-red-700'
                                      }`}
                                    >
                                      {entry.status}
                                    </span>
                                  </td>
                                  <td className="px-4 py-2.5 font-mono-tabular text-slate-500">
                                    {new Date(entry.createdAt).toLocaleString()}
                                  </td>
                                </tr>
                              ))
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </div>
                </>
              ) : null}
            </>
          )}
        </div>
      )}

      {activeTab === 'users' && isFirebaseAdmin && (
        <div className="space-y-4">
          {/* Live Registration Counters */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-lg border border-slate-200 bg-white px-4 py-3">
              <div className="text-xs text-slate-500">Total Users</div>
              <div className="font-mono-tabular text-xl font-bold text-slate-900">{userCounts.total}</div>
            </div>
            <div className="rounded-lg border border-amber-200 bg-amber-50/50 px-4 py-3">
              <div className="text-xs text-amber-800">Pending Approval</div>
              <div className="font-mono-tabular text-xl font-bold text-amber-700">{userCounts.pending}</div>
            </div>
            <div className="rounded-lg border border-emerald-200 bg-emerald-50/50 px-4 py-3">
              <div className="text-xs text-emerald-800">Approved</div>
              <div className="font-mono-tabular text-xl font-bold text-emerald-700">{userCounts.approved}</div>
            </div>
            <div className="rounded-lg border border-red-200 bg-red-50/40 px-4 py-3">
              <div className="text-xs text-red-700">Rejected</div>
              <div className="font-mono-tabular text-xl font-bold text-red-700">{userCounts.rejected}</div>
            </div>
          </div>

          {/* Search & Filters */}
          <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white p-3">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={userSearch}
                onChange={(e) => setUserSearch(e.target.value)}
                placeholder="Search name, village, role, or UID..."
                className="h-9 w-full rounded-lg border border-slate-300 pl-9 pr-3 text-sm focus:border-emerald-700 focus:outline-none"
              />
            </div>
            <select
              value={userStatusFilter}
              onChange={(e) =>
                setUserStatusFilter(e.target.value as 'all' | 'pending' | 'approved' | 'rejected')
              }
              aria-label="Filter by approval status"
              className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700 focus:border-emerald-700 focus:outline-none"
            >
              <option value="all">All Statuses</option>
              <option value="pending">Pending</option>
              <option value="approved">Approved</option>
              <option value="rejected">Rejected</option>
            </select>
            <select
              value={userRoleFilter}
              onChange={(e) =>
                setUserRoleFilter(e.target.value as 'all' | 'farmer' | 'equipment_owner')
              }
              aria-label="Filter by account role"
              className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700 focus:border-emerald-700 focus:outline-none"
            >
              <option value="all">All Roles</option>
              <option value="farmer">Farmers</option>
              <option value="equipment_owner">Equipment Owners</option>
            </select>
          </div>

          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <tr>
                  <th className="px-4 py-3">User &amp; Village</th>
                  <th className="px-4 py-3">Role</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Registered</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filteredUsers.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                      No users match the selected filters.
                    </td>
                  </tr>
                ) : (
                  filteredUsers.map((u) => (
                    <tr key={u.uid} className="hover:bg-slate-50/60">
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-900">{u.displayName}</div>
                        <div className="text-xs text-slate-500">
                          {u.village} · <span className="font-mono-tabular">{u.uid.slice(0, 10)}…</span>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-xs font-medium text-slate-700">
                        {u.role === 'admin'
                          ? 'Admin'
                          : u.role === 'equipment_owner'
                            ? 'Equipment Owner'
                            : 'Farmer'}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex rounded-md px-2 py-0.5 text-xs font-semibold capitalize ${
                            u.status === 'approved'
                              ? 'bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-200'
                              : u.status === 'rejected'
                                ? 'bg-red-50 text-red-700 ring-1 ring-inset ring-red-200'
                                : 'bg-amber-50 text-amber-800 ring-1 ring-inset ring-amber-200'
                          }`}
                        >
                          {u.status}
                        </span>
                      </td>
                      <td className="px-4 py-3 font-mono-tabular text-xs text-slate-500">
                        {new Date(u.createdAt).toLocaleDateString()}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => void handleOpenUserDetails(u)}
                            className="inline-flex items-center gap-1 rounded-md border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                          >
                            <Eye className="h-3.5 w-3.5" /> Details
                          </button>
                          {u.role !== 'admin' && u.status !== 'approved' && (
                            <button
                              type="button"
                              disabled={reviewBusy}
                              onClick={() => void handleReviewUser(u, 'approved')}
                              className="inline-flex items-center gap-1 rounded-md bg-emerald-700 px-2.5 py-1 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-60"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" /> Approve
                            </button>
                          )}
                          {u.role !== 'admin' && u.status !== 'rejected' && (
                            <button
                              type="button"
                              disabled={reviewBusy}
                              onClick={() => void handleReviewUser(u, 'rejected')}
                              className="inline-flex items-center gap-1 rounded-md border border-red-200 px-2.5 py-1 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-60"
                            >
                              <XCircle className="h-3.5 w-3.5" /> Reject
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {activeTab === 'notifications' && isFirebaseAdmin && (
        <div className="rounded-xl border border-slate-200 bg-white">
          <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
            <div className="flex items-center gap-2">
              <Bell className="h-4 w-4 text-emerald-700" />
              <h3 className="text-sm font-semibold text-slate-900">
                Admin Notifications ({unreadNotificationsCount} unread)
              </h3>
            </div>
          </div>
          {notifications.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              No notifications yet. New registrations, equipment listings, and booking requests will appear here automatically.
            </div>
          ) : (
            <ul className="divide-y divide-slate-200">
              {notifications.map((ntf) => (
                <li
                  key={ntf.id}
                  className={`flex flex-wrap items-start justify-between gap-3 px-4 py-3.5 ${
                    ntf.read ? 'bg-white' : 'bg-emerald-50/40'
                  }`}
                >
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2">
                      {!ntf.read && (
                        <span className="h-2 w-2 rounded-full bg-emerald-600" aria-hidden="true" />
                      )}
                      <span className="text-sm font-semibold text-slate-900">{ntf.title}</span>
                    </div>
                    <p className="text-xs text-slate-600">{ntf.message}</p>
                    <p className="font-mono-tabular text-[11px] text-slate-400">
                      {new Date(ntf.createdAt).toLocaleString()}
                    </p>
                  </div>
                  {!ntf.read && onMarkNotificationRead && (
                    <button
                      type="button"
                      onClick={() => void onMarkNotificationRead(ntf.id)}
                      className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      Mark Read
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {activeTab === 'equipment' && (
        <div className="space-y-4">
          {isFirebaseAdmin && (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-slate-600">
                Add new machinery, update hourly/daily rates, or remove listings in Cloud Firestore.
              </p>
              <button
                type="button"
                onClick={() => setShowAddEqForm((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
              >
                <Plus className="h-3.5 w-3.5" />
                {showAddEqForm ? 'Close Form' : 'Add Equipment'}
              </button>
            </div>
          )}

          {showAddEqForm && isFirebaseAdmin && (
            <form
              onSubmit={handleCreateEquipment}
              className="grid grid-cols-1 gap-3 rounded-xl border border-emerald-200 bg-emerald-50/40 p-4 sm:grid-cols-2 lg:grid-cols-3 text-sm"
            >
              <div>
                <label className="block text-xs font-medium text-slate-700">Equipment Name</label>
                <input
                  type="text"
                  required
                  value={newEq.name}
                  onChange={(e) => setNewEq((d) => ({ ...d, name: e.target.value }))}
                  placeholder="e.g. Mahindra 575 DI Tractor"
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">Category</label>
                <select
                  value={newEq.category}
                  onChange={(e) =>
                    setNewEq((d) => ({ ...d, category: e.target.value as EquipmentItem['category'] }))
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
                >
                  {EQUIPMENT_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">HP / Capacity</label>
                <input
                  type="text"
                  value={newEq.horsepowerOrCapacity}
                  onChange={(e) => setNewEq((d) => ({ ...d, horsepowerOrCapacity: e.target.value }))}
                  placeholder="e.g. 45 HP"
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700">Purpose / Description</label>
                <input
                  type="text"
                  required
                  value={newEq.purpose}
                  onChange={(e) => setNewEq((d) => ({ ...d, purpose: e.target.value }))}
                  placeholder="Primary ploughing, rotavation, haulage..."
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">Hubs (comma-separated)</label>
                <input
                  type="text"
                  value={newEq.hubsText}
                  onChange={(e) => setNewEq((d) => ({ ...d, hubsText: e.target.value }))}
                  placeholder="Mandya, Maddur"
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">Hourly Rate (₹)</label>
                <input
                  type="number"
                  min={1}
                  required
                  value={newEq.hourlyRate}
                  onChange={(e) => setNewEq((d) => ({ ...d, hourlyRate: Number(e.target.value) }))}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">Daily Rate (₹)</label>
                <input
                  type="number"
                  min={1}
                  required
                  value={newEq.dailyRate}
                  onChange={(e) => setNewEq((d) => ({ ...d, dailyRate: Number(e.target.value) }))}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
                />
              </div>
              <div className="flex items-end gap-2">
                <button
                  type="submit"
                  className="rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
                >
                  Save Equipment
                </button>
                <button
                  type="button"
                  onClick={() => setShowAddEqForm(false)}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700"
                >
                  Cancel
                </button>
              </div>
            </form>
          )}

          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
            <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
              <tr>
                <th className="px-4 py-3">Equipment</th>
                <th className="px-4 py-3">Hourly (₹)</th>
                <th className="px-4 py-3">Daily (₹)</th>
                <th className="px-4 py-3">Availability & Note</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {equipment.map((item) => {
                const isEditing = editingEqId === item.id;
                return (
                  <tr key={item.id} className="hover:bg-slate-50/60">
                    <td className="px-4 py-3.5">
                      <div className="font-semibold text-slate-900">{item.name}</div>
                      <div className="text-xs text-slate-500">
                        {item.category} · {item.hubs.join(', ')}
                      </div>
                    </td>
                    <td className="px-4 py-3.5 font-mono-tabular">
                      {isEditing ? (
                        <input
                          type="number"
                          min={50}
                          value={eqDraft.hourlyRate}
                          onChange={(e) =>
                            setEqDraft((d) => ({ ...d, hourlyRate: Number(e.target.value) }))
                          }
                          className="w-24 rounded-md border border-slate-300 px-2 py-1 text-sm"
                        />
                      ) : (
                        `₹${item.hourlyRate}`
                      )}
                    </td>
                    <td className="px-4 py-3.5 font-mono-tabular">
                      {isEditing ? (
                        <input
                          type="number"
                          min={100}
                          value={eqDraft.dailyRate}
                          onChange={(e) =>
                            setEqDraft((d) => ({ ...d, dailyRate: Number(e.target.value) }))
                          }
                          className="w-24 rounded-md border border-slate-300 px-2 py-1 text-sm"
                        />
                      ) : (
                        `₹${item.dailyRate}`
                      )}
                    </td>
                    <td className="px-4 py-3.5">
                      {isEditing ? (
                        <div className="space-y-2">
                          <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700">
                            <input
                              type="checkbox"
                              checked={eqDraft.available}
                              onChange={(e) =>
                                setEqDraft((d) => ({ ...d, available: e.target.checked }))
                              }
                            />
                            Available for booking
                          </label>
                          <input
                            type="text"
                            value={eqDraft.availabilityNote}
                            onChange={(e) =>
                              setEqDraft((d) => ({ ...d, availabilityNote: e.target.value }))
                            }
                            className="w-full rounded-md border border-slate-300 px-2.5 py-1 text-xs"
                          />
                        </div>
                      ) : (
                        <div>
                          <span
                            className={`text-xs font-semibold ${
                              item.available ? 'text-emerald-700' : 'text-amber-700'
                            }`}
                          >
                            {item.available ? 'Available' : 'Unavailable'}
                          </span>
                          <p className="text-xs text-slate-500">{item.availabilityNote}</p>
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3.5 text-right">
                      {isEditing ? (
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => saveEqEdit(item.id)}
                            className="inline-flex items-center gap-1 rounded-md bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800"
                          >
                            <Check className="h-3.5 w-3.5" /> Save
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingEqId(null)}
                            className="inline-flex items-center gap-1 rounded-md border border-slate-300 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
                          >
                            <X className="h-3.5 w-3.5" /> Cancel
                          </button>
                        </div>
                      ) : (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => startEditEq(item)}
                            className="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
                          >
                            Edit Rate / Status
                          </button>
                          {isFirebaseAdmin && (
                            <button
                              type="button"
                              aria-label={`Delete ${item.name}`}
                              onClick={() => void handleDeleteEquipment(item)}
                              className="rounded-md border border-red-200 p-1.5 text-red-700 hover:bg-red-50"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        </div>
      )}

      {activeTab === 'bookings' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white p-3">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={bookingSearch}
                onChange={(e) => setBookingSearch(e.target.value)}
                placeholder="Search booking ID, farmer, equipment, village..."
                className="h-9 w-full rounded-lg border border-slate-300 pl-9 pr-3 text-sm focus:border-emerald-700 focus:outline-none"
              />
            </div>
            <select
              value={bookingStatusFilter}
              onChange={(e) =>
                setBookingStatusFilter(
                  e.target.value as 'all' | 'pending' | 'confirmed' | 'rejected' | 'completed' | 'cancelled',
                )
              }
              aria-label="Filter bookings by status"
              className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700 focus:border-emerald-700 focus:outline-none"
            >
              <option value="all">All Statuses ({bookingCounts.total})</option>
              <option value="pending">Pending ({bookingCounts.pending})</option>
              <option value="confirmed">Confirmed / Approved ({bookingCounts.confirmed})</option>
              <option value="completed">Completed ({bookingCounts.completed})</option>
              <option value="rejected">Rejected ({bookingCounts.rejected})</option>
              <option value="cancelled">Cancelled ({bookingCounts.cancelled})</option>
            </select>
          </div>

          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <tr>
                  <th className="px-4 py-3">Booking ID</th>
                  <th className="px-4 py-3">Farmer &amp; Village</th>
                  <th className="px-4 py-3">Equipment &amp; Date</th>
                  <th className="px-4 py-3">Estimate</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Decision</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filteredBookings.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                      No bookings match the current filter.
                    </td>
                  </tr>
                ) : (
                  filteredBookings.map((bk) => (
                    <tr key={bk.id} className="hover:bg-slate-50/60">
                      <td className="px-4 py-3.5 font-mono-tabular font-semibold text-slate-900">
                        {bk.id}
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="font-medium text-slate-900">{bk.farmerName}</div>
                        <div className="text-xs text-slate-500">
                          {bk.village}
                          {bk.farmerPhone ? ` · ${bk.farmerPhone}` : ''}
                        </div>
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="font-medium text-slate-900">{bk.equipmentName}</div>
                        <div className="text-xs text-slate-500 font-mono-tabular">
                          {bk.date} · {bk.durationHours} hrs
                        </div>
                      </td>
                      <td className="px-4 py-3.5 font-mono-tabular font-semibold text-slate-900">
                        ₹{bk.estimatedTotal}
                      </td>
                      <td className="px-4 py-3.5">
                        <span
                          className={`text-xs font-semibold ${
                            isConfirmedBookingStatus(bk.status)
                              ? 'text-emerald-700'
                              : isPendingBookingStatus(bk.status)
                                ? 'text-amber-700'
                                : isCancelledBookingStatus(bk.status) || isRejectedBookingStatus(bk.status)
                                  ? 'text-red-700'
                                  : 'text-slate-700'
                          }`}
                        >
                          {formatBookingStatusLabel(bk.status)}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {isPendingBookingStatus(bk.status) && (
                            <button
                              type="button"
                              onClick={() =>
                                handleBookingStatus(bk, isFirebaseAdmin ? 'confirmed' : 'Approved')
                              }
                              className="rounded-md bg-emerald-700 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800"
                            >
                              Confirm
                            </button>
                          )}
                          {isConfirmedBookingStatus(bk.status) && (
                            <button
                              type="button"
                              onClick={() =>
                                handleBookingStatus(bk, isFirebaseAdmin ? 'completed' : 'Completed')
                              }
                              className="rounded-md bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
                            >
                              Complete
                            </button>
                          )}
                          {!isCancelledBookingStatus(bk.status) &&
                            !isRejectedBookingStatus(bk.status) &&
                            !isCompletedBookingStatus(bk.status) && (
                              <button
                                type="button"
                                onClick={() =>
                                  handleBookingStatus(bk, isFirebaseAdmin ? 'rejected' : 'Cancelled')
                                }
                                className="rounded-md border border-red-200 px-2.5 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50"
                              >
                                Reject
                              </button>
                            )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {activeTab === 'knowledge' && (
        <div className="space-y-6 rounded-xl border border-slate-200 bg-white p-6">
          <div>
            <h3 className="text-base font-semibold text-slate-900">
              Booking Rules (One Rule Per Line)
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">
              Used directly by the AI Farming Assistant when explaining rental terms and cancellations.
            </p>
            <textarea
              rows={4}
              value={rulesText}
              onChange={(e) => setRulesText(e.target.value)}
              className="mt-2 w-full rounded-lg border border-slate-300 p-3 text-sm focus:border-emerald-700 focus:outline-none"
            />
          </div>

          <div className="border-t border-slate-200 pt-5">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900">Frequently Asked Questions</h3>
              <button
                type="button"
                onClick={() =>
                  setFaqsDraft((prev) => [
                    ...prev,
                    { id: `faq-${Date.now()}`, question: '', answer: '' },
                  ])
                }
                className="inline-flex items-center gap-1 rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <Plus className="h-3.5 w-3.5" /> Add FAQ
              </button>
            </div>
            <div className="mt-3 space-y-3">
              {faqsDraft.map((faq, idx) => (
                <div key={faq.id} className="rounded-lg border border-slate-200 p-3.5 space-y-2">
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={faq.question}
                      onChange={(e) =>
                        setFaqsDraft((prev) =>
                          prev.map((f, i) => (i === idx ? { ...f, question: e.target.value } : f)),
                        )
                      }
                      placeholder="Farmer question..."
                      className="flex-1 rounded-md border border-slate-300 px-3 py-1.5 text-sm font-medium"
                    />
                    <button
                      type="button"
                      aria-label="Remove FAQ"
                      onClick={() =>
                        setFaqsDraft((prev) => prev.filter((_, i) => i !== idx))
                      }
                      className="rounded-md p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                  <textarea
                    rows={2}
                    value={faq.answer}
                    onChange={(e) =>
                      setFaqsDraft((prev) =>
                        prev.map((f, i) => (i === idx ? { ...f, answer: e.target.value } : f)),
                      )
                    }
                    placeholder="Verified answer..."
                    className="w-full rounded-md border border-slate-300 px-3 py-1.5 text-sm text-slate-700"
                  />
                </div>
              ))}
            </div>
          </div>

          <div className="border-t border-slate-200 pt-5">
            <h3 className="text-base font-semibold text-slate-900">
              Agricultural Loan Reference Guides
            </h3>
            <div className="mt-3 space-y-3">
              {loansDraft.map((loan, idx) => (
                <div key={loan.id} className="rounded-lg border border-slate-200 p-4 space-y-2">
                  <input
                    type="text"
                    value={loan.title}
                    onChange={(e) =>
                      setLoansDraft((prev) =>
                        prev.map((l, i) => (i === idx ? { ...l, title: e.target.value } : l)),
                      )
                    }
                    className="w-full rounded-md border border-slate-300 px-3 py-1.5 text-sm font-semibold"
                  />
                  <textarea
                    rows={2}
                    value={loan.summary}
                    onChange={(e) =>
                      setLoansDraft((prev) =>
                        prev.map((l, i) => (i === idx ? { ...l, summary: e.target.value } : l)),
                      )
                    }
                    className="w-full rounded-md border border-slate-300 px-3 py-1.5 text-sm text-slate-700"
                  />
                  <input
                    type="text"
                    value={loan.contactInfo}
                    onChange={(e) =>
                      setLoansDraft((prev) =>
                        prev.map((l, i) => (i === idx ? { ...l, contactInfo: e.target.value } : l)),
                      )
                    }
                    placeholder="Bank or coordinator contact info"
                    className="w-full rounded-md border border-slate-300 px-3 py-1.5 text-xs text-slate-600"
                  />
                </div>
              ))}
            </div>
          </div>

          <div className="flex justify-end pt-2">
            <button
              type="button"
              onClick={handleSaveKnowledge}
              className="inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800"
            >
              <Save className="h-4 w-4" /> Save Knowledge Changes
            </button>
          </div>
        </div>
      )}

      {/* User Details & Approval History Modal */}
      {selectedUser && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="user-detail-title"
        >
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-xl border border-slate-200 bg-white p-6 shadow-xl space-y-4">
            <div className="flex items-start justify-between border-b border-slate-200 pb-3">
              <div>
                <h3 id="user-detail-title" className="text-lg font-bold text-slate-900">
                  {selectedUser.displayName}
                </h3>
                <p className="text-xs text-slate-500">
                  {selectedUser.role === 'equipment_owner'
                    ? 'Equipment Owner'
                    : selectedUser.role === 'admin'
                      ? 'Administrator'
                      : 'Farmer'}{' '}
                  · {selectedUser.village} · Status:{' '}
                  <span className="font-semibold capitalize text-slate-800">{selectedUser.status}</span>
                </p>
              </div>
              <button
                type="button"
                aria-label="Close user details"
                onClick={() => setSelectedUser(null)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-xs space-y-1.5">
              <div>
                <span className="font-semibold text-slate-700">User UID: </span>
                <span className="font-mono-tabular text-slate-600">{selectedUser.uid}</span>
              </div>
              <div>
                <span className="font-semibold text-slate-700">Email: </span>
                <span className="text-slate-700">
                  {detailLoading ? 'Loading...' : selectedUserContact?.email || '—'}
                </span>
              </div>
              <div>
                <span className="font-semibold text-slate-700">Phone: </span>
                <span className="text-slate-700">
                  {detailLoading ? 'Loading...' : selectedUserContact?.phone || '—'}
                </span>
              </div>
              <div>
                <span className="font-semibold text-slate-700">Registered: </span>
                <span className="font-mono-tabular text-slate-600">
                  {new Date(selectedUser.createdAt).toLocaleString()}
                </span>
              </div>
              {selectedUser.reviewedBy && (
                <div>
                  <span className="font-semibold text-slate-700">Last Reviewed By: </span>
                  <span className="text-slate-600">
                    {selectedUser.reviewedBy}
                    {selectedUser.reviewedAt
                      ? ` (${new Date(selectedUser.reviewedAt).toLocaleString()})`
                      : ''}
                  </span>
                </div>
              )}
            </div>

            {selectedUser.role !== 'admin' && (
              <div className="space-y-2.5">
                <label className="block text-xs font-semibold text-slate-700">
                  Review Note (shared with the user)
                </label>
                <textarea
                  rows={2}
                  maxLength={300}
                  value={reviewNote}
                  onChange={(e) => setReviewNote(e.target.value)}
                  placeholder="Optional reason or welcome message..."
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs focus:border-emerald-700 focus:outline-none"
                />
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={reviewBusy}
                    onClick={() => void handleReviewUser(selectedUser, 'approved', reviewNote)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-60"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" /> Approve Account
                  </button>
                  <button
                    type="button"
                    disabled={reviewBusy}
                    onClick={() => void handleReviewUser(selectedUser, 'rejected', reviewNote)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 px-4 py-2 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-60"
                  >
                    <XCircle className="h-3.5 w-3.5" /> Reject Account
                  </button>
                </div>
              </div>
            )}

            <div className="border-t border-slate-200 pt-3">
              <h4 className="text-xs font-semibold text-slate-900">Approval History</h4>
              {detailLoading ? (
                <p className="mt-2 text-xs text-slate-500">Loading history...</p>
              ) : selectedUserHistory.length === 0 ? (
                <p className="mt-2 text-xs text-slate-500">No approval decisions recorded yet.</p>
              ) : (
                <ul className="mt-2 space-y-2">
                  {selectedUserHistory.map((h) => (
                    <li key={h.id} className="rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold capitalize text-slate-900">{h.action}</span>
                        <span className="font-mono-tabular text-[11px] text-slate-500">
                          {new Date(h.createdAt).toLocaleString()}
                        </span>
                      </div>
                      <p className="mt-0.5 text-slate-600">{h.note}</p>
                      <p className="mt-0.5 text-[11px] text-slate-400">By {h.reviewedBy}</p>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
