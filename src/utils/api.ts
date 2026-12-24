import type {
  AvailabilityAlert,
  BookingRecord,
  ChatStructuredResponse,
  CropRecommendationResult,
  EquipmentItem,
  FarmerLoanRecord,
  FieldAdvisorInput,
  KnowledgeBase,
  KnowledgeFaq,
  LanguageCode,
  LoanProgram,
  RepaymentReminder,
  UserPublic,
  WeatherResponse,
} from '../types.ts';

let authToken: string | null = null;

export function setAuthToken(token: string | null): void {
  authToken = token;
}

export function getAuthToken(): string | null {
  return authToken;
}

async function apiFetch<T>(url: string, options: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string>) || {}),
  };
  if (authToken) {
    headers.Authorization = `Bearer ${authToken}`;
  }

  const res = await fetch(url, { ...options, headers });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `Request failed with status ${res.status}`);
  }
  return data;
}

export const api = {
  health: () =>
    apiFetch<{ ok: boolean; geminiConfigured: boolean; weatherConfigured: boolean }>('/api/health'),

  getEquipment: () => apiFetch<{ equipment: EquipmentItem[] }>('/api/equipment'),

  getKnowledge: () =>
    apiFetch<{ knowledge: KnowledgeBase; loanPrograms: LoanProgram[] }>('/api/knowledge'),

  getAdminStatus: () =>
    apiFetch<{ envConfigured: boolean; claimed: boolean }>('/api/auth/admin-status'),

  claimAdmin: (passcode: string) =>
    apiFetch<{ user: UserPublic; token: string }>('/api/auth/admin-claim', {
      method: 'POST',
      body: JSON.stringify({ passcode }),
    }),

  adminLogin: (passcode: string) =>
    apiFetch<{ user: UserPublic; token: string }>('/api/auth/admin-login', {
      method: 'POST',
      body: JSON.stringify({ passcode }),
    }),

  registerFarmer: (payload: { name: string; phone: string; village: string; password: string }) =>
    apiFetch<{ user: UserPublic; token: string }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  loginFarmer: (payload: { phone: string; password: string }) =>
    apiFetch<{ user: UserPublic; token: string }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  loginDemoFarmer: () =>
    apiFetch<{ user: UserPublic; token: string }>('/api/auth/demo-farmer', {
      method: 'POST',
    }),

  getBookings: () => apiFetch<{ bookings: BookingRecord[] }>('/api/bookings'),

  createBooking: (payload: {
    equipmentId: string;
    village: string;
    date: string;
    durationHours: number;
    notes?: string;
  }) =>
    apiFetch<{ booking: BookingRecord }>('/api/bookings', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  cancelBooking: (id: string) =>
    apiFetch<{ booking: BookingRecord }>(`/api/bookings/${encodeURIComponent(id)}/cancel`, {
      method: 'PATCH',
    }),

  getLoans: () =>
    apiFetch<{ loanPrograms: LoanProgram[]; userLoans: FarmerLoanRecord[] }>('/api/loans'),

  getReminders: () => apiFetch<{ reminders: RepaymentReminder[] }>('/api/reminders'),

  createReminder: (payload: {
    loanId: string;
    title: string;
    dueDate: string;
    amount: number | null;
  }) =>
    apiFetch<{ reminder: RepaymentReminder }>('/api/reminders', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  deleteReminder: (id: string) =>
    apiFetch<{ deleted: boolean }>(`/api/reminders/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  getAlerts: () => apiFetch<{ alerts: AvailabilityAlert[] }>('/api/alerts'),

  createAlert: (payload: { equipmentId: string; village?: string }) =>
    apiFetch<{ alert: AvailabilityAlert }>('/api/alerts', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getWeather: (input: string | { location?: string; lat?: number; lon?: number; hint?: string }) => {
    const params = new URLSearchParams();
    if (typeof input === 'string') {
      params.set('location', input);
    } else {
      if (input.location) params.set('location', input.location);
      if (input.hint) params.set('hint', input.hint);
      if (typeof input.lat === 'number' && typeof input.lon === 'number') {
        params.set('lat', String(input.lat));
        params.set('lon', String(input.lon));
      }
    }
    return apiFetch<WeatherResponse>(`/api/weather?${params.toString()}`);
  },

  sendChat: (payload: {
    message: string;
    language: LanguageCode;
    farmerHelpMode: boolean;
    history: Array<{ role: 'user' | 'assistant'; text: string }>;
    imageBase64?: string;
    imageMimeType?: string;
    location?: string;
    lat?: number;
    lon?: number;
  }) =>
    apiFetch<ChatStructuredResponse>('/api/chat', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getCropRecommendation: (payload: FieldAdvisorInput) =>
    apiFetch<CropRecommendationResult>('/api/crop-recommendation', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  adminUpdateEquipment: (
    id: string,
    payload: Partial<Pick<EquipmentItem, 'available' | 'availabilityNote' | 'hourlyRate' | 'dailyRate'>>,
  ) =>
    apiFetch<{ equipment: EquipmentItem }>(`/api/admin/equipment/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  adminUpdateBookingStatus: (id: string, status: BookingRecord['status']) =>
    apiFetch<{ booking: BookingRecord }>(`/api/admin/bookings/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }),

  adminUpdateKnowledge: (payload: {
    bookingRules: string[];
    faqs: KnowledgeFaq[];
    loanPrograms: LoanProgram[];
  }) =>
    apiFetch<{ knowledge: KnowledgeBase; loanPrograms: LoanProgram[] }>('/api/admin/knowledge', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  getOtpStatus: () =>
    apiFetch<{
      mode: 'demo' | 'production';
      smsConfigured: boolean;
      emailConfigured: boolean;
      smsProvider: string | null;
      emailProvider: string | null;
      missingSmsKeys?: string[];
    }>('/api/auth/otp/status'),

  requestOtp: (payload: {
    channel: 'sms' | 'email';
    identifier: string;
    name?: string;
    village?: string;
  }) =>
    apiFetch<{
      sent: boolean;
      mode: 'demo' | 'production';
      expiresInSeconds: number;
      cooldownSeconds: number;
      maskedDestination: string;
      demoCode?: string;
    }>('/api/auth/otp/request', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  verifyOtp: (payload: {
    channel: 'sms' | 'email';
    identifier: string;
    otp: string;
    name?: string;
    village?: string;
  }) =>
    apiFetch<{ user: UserPublic; token: string; mode: 'demo' | 'production' }>('/api/auth/otp/verify', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  recordVisit: (visitorId: string) =>
    apiFetch<{ ok: boolean }>('/api/analytics/visit', {
      method: 'POST',
      body: JSON.stringify({ visitorId }),
    }),

  adminGetOverview: () =>
    apiFetch<import('../types.ts').AdminOverviewResponse>('/api/admin/overview'),
};
