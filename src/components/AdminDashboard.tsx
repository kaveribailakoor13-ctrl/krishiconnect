import React, { useCallback, useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Activity,
  Bell,
  Check,
  Cloud,
  Plus,
  RefreshCw,
  Save,
  Shield,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import {
  syncEquipmentCatalogToFirestore,
  updateBookingStatusInFirestore,
} from '../services/firestoreService.ts';
import type {
  AdminOverviewResponse,
  BookingRecord,
  EquipmentItem,
  KnowledgeBase,
  KnowledgeFaq,
  LoanProgram,
  UserPublic,
} from '../types.ts';
import { api } from '../utils/api.ts';

interface AdminDashboardProps {
  user: UserPublic | null;
  firebaseUser?: User | null;
  equipment: EquipmentItem[];
  bookings: BookingRecord[];
  knowledge: KnowledgeBase;
  loanPrograms: LoanProgram[];
  onRequestAdminLogin: () => void;
  onRefreshData: () => Promise<void>;
}

export const AdminDashboard: React.FC<AdminDashboardProps> = ({
  user,
  firebaseUser,
  equipment,
  bookings,
  knowledge,
  loanPrograms,
  onRequestAdminLogin,
  onRefreshData,
}) => {
  const [activeTab, setActiveTab] = useState<'overview' | 'equipment' | 'bookings' | 'knowledge'>(
    'overview',
  );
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
      await api.adminUpdateEquipment(id, eqDraft);
      setEditingEqId(null);
      await onRefreshData();
      setBusyMsg('Equipment updated. The AI Assistant now sees this updated data.');
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Failed to update equipment.');
      setBusyMsg(null);
    }
  };

  const handleBookingStatus = async (id: string, status: BookingRecord['status']) => {
    setErrMsg(null);
    setBusyMsg(`Updating booking ${id}...`);
    try {
      if (user.authProvider === 'firebase' && firebaseUser) {
        await updateBookingStatusInFirestore(id, status);
      } else {
        await api.adminUpdateBookingStatus(id, status);
        await onRefreshData();
        await fetchOverview();
      }
      setBusyMsg(`Booking ${id} marked as ${status}.`);
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Failed to update booking.');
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
      setErrMsg(err instanceof Error ? err.message : 'Failed to sync catalog to Firebase.');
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
              [
                ['overview', 'Overview & Users'],
                ['equipment', 'Equipment Fleet'],
                ['bookings', `Bookings (${bookings.length})`],
                ['knowledge', 'AI Knowledge & Loans'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setActiveTab(key)}
                className={`rounded-md px-3.5 py-2 text-sm font-medium transition-colors whitespace-nowrap ${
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
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
                <div className="rounded-xl border border-slate-200 bg-white p-4">
                  <div className="text-xs text-slate-500">Total Firestore Bookings</div>
                  <div className="mt-1 font-mono-tabular text-2xl font-bold text-slate-900">
                    {bookings.length}
                  </div>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-4">
                  <div className="text-xs text-slate-500">Pending Approval</div>
                  <div className="mt-1 font-mono-tabular text-2xl font-bold text-amber-700">
                    {bookings.filter((b) => b.status === 'Pending Admin Approval').length}
                  </div>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-4">
                  <div className="text-xs text-slate-500">Approved</div>
                  <div className="mt-1 font-mono-tabular text-2xl font-bold text-emerald-700">
                    {bookings.filter((b) => b.status === 'Approved').length}
                  </div>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-4">
                  <div className="text-xs text-slate-500">Completed</div>
                  <div className="mt-1 font-mono-tabular text-2xl font-bold text-slate-900">
                    {bookings.filter((b) => b.status === 'Completed').length}
                  </div>
                </div>
              </div>
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 text-sm text-emerald-950">
                You are signed in via Google (Firebase Cloud Admin). To view OTP-verified users, anonymous visitor counts, and SMS/Email OTP logs, sign in using the <strong>Hub Admin</strong> passcode tab.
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
                                      bk.status === 'Approved'
                                        ? 'text-emerald-700'
                                        : bk.status === 'Pending Admin Approval'
                                          ? 'text-amber-700'
                                          : bk.status === 'Cancelled'
                                            ? 'text-red-700'
                                            : 'text-slate-700'
                                    }`}
                                  >
                                    {bk.status}
                                  </span>
                                </td>
                                <td className="px-4 py-3 text-right">
                                  <div className="inline-flex items-center gap-1.5">
                                    {bk.status === 'Pending Admin Approval' && (
                                      <button
                                        type="button"
                                        onClick={() => handleBookingStatus(bk.id, 'Approved')}
                                        className="rounded-md bg-emerald-700 px-2.5 py-1 text-xs font-semibold text-white hover:bg-emerald-800"
                                      >
                                        Approve
                                      </button>
                                    )}
                                    {bk.status === 'Approved' && (
                                      <button
                                        type="button"
                                        onClick={() => handleBookingStatus(bk.id, 'Completed')}
                                        className="rounded-md bg-slate-900 px-2.5 py-1 text-xs font-semibold text-white hover:bg-slate-800"
                                      >
                                        Complete
                                      </button>
                                    )}
                                    {bk.status !== 'Cancelled' && bk.status !== 'Completed' && (
                                      <button
                                        type="button"
                                        onClick={() => handleBookingStatus(bk.id, 'Cancelled')}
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

      {activeTab === 'equipment' && (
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
                        <button
                          type="button"
                          onClick={() => startEditEq(item)}
                          className="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
                        >
                          Edit Rate / Status
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {activeTab === 'bookings' && (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
              <tr>
                <th className="px-4 py-3">Booking ID</th>
                <th className="px-4 py-3">Farmer & Village</th>
                <th className="px-4 py-3">Equipment & Date</th>
                <th className="px-4 py-3">Estimate</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Decision</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {bookings.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                    No bookings submitted yet.
                  </td>
                </tr>
              ) : (
                bookings.map((bk) => (
                  <tr key={bk.id} className="hover:bg-slate-50/60">
                    <td className="px-4 py-3.5 font-mono-tabular font-semibold text-slate-900">
                      {bk.id}
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="font-medium text-slate-900">{bk.farmerName}</div>
                      <div className="text-xs text-slate-500">
                        {bk.village} · {bk.farmerPhone}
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
                          bk.status === 'Approved'
                            ? 'text-emerald-700'
                            : bk.status === 'Pending Admin Approval'
                              ? 'text-amber-700'
                              : bk.status === 'Cancelled'
                                ? 'text-red-700'
                                : 'text-slate-700'
                        }`}
                      >
                        {bk.status}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        {bk.status === 'Pending Admin Approval' && (
                          <button
                            type="button"
                            onClick={() => handleBookingStatus(bk.id, 'Approved')}
                            className="rounded-md bg-emerald-700 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800"
                          >
                            Approve
                          </button>
                        )}
                        {bk.status === 'Approved' && (
                          <button
                            type="button"
                            onClick={() => handleBookingStatus(bk.id, 'Completed')}
                            className="rounded-md bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
                          >
                            Complete
                          </button>
                        )}
                        {bk.status !== 'Cancelled' && bk.status !== 'Completed' && (
                          <button
                            type="button"
                            onClick={() => handleBookingStatus(bk.id, 'Cancelled')}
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
    </section>
  );
};
