export type LanguageCode = 'kn' | 'en' | 'hi' | 'te';

export type UserRole = 'farmer' | 'equipment_owner' | 'admin';

export type AccountStatus = 'pending' | 'approved' | 'rejected';

export interface UserPublic {
  id: string;
  name: string;
  phone: string;
  village: string;
  role: UserRole;
  accountStatus?: AccountStatus;
  reviewNote?: string;
  reviewedBy?: string;
  reviewedAt?: string;
  isDemo?: boolean;
  email?: string;
  phoneVerified?: boolean;
  emailVerified?: boolean;
  authProvider?: 'local' | 'firebase';
}

export interface ManagedUserProfile {
  uid: string;
  displayName: string;
  village: string;
  role: UserRole;
  status: AccountStatus;
  reviewedBy?: string;
  reviewedAt?: string;
  reviewNote?: string;
  createdAt: string;
  updatedAt: string;
  email?: string;
  phone?: string;
}

export interface ApprovalHistoryEntry {
  id: string;
  userId: string;
  action: AccountStatus;
  note: string;
  reviewedBy: string;
  createdAt: string;
}

export type NotificationType =
  | 'registration_submitted'
  | 'account_approved'
  | 'account_rejected'
  | 'booking_created'
  | 'booking_updated'
  | 'equipment_added';

export interface NotificationRecord {
  id: string;
  userId: string;
  type: NotificationType;
  title: string;
  message: string;
  relatedId?: string;
  read: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AdminUserSummary {
  id: string;
  name: string;
  phone: string;
  email?: string;
  village: string;
  authMethod: string;
  isDemo?: boolean;
  createdAt: string;
  lastLoginAt: string;
}

export interface OtpAuditRecord {
  id: string;
  channel: 'sms' | 'email';
  destination: string;
  status: 'sent' | 'verified' | 'failed';
  createdAt: string;
}

export interface AdminOverviewResponse {
  totalUsers: number;
  uniqueVisitors: number;
  activeToday: number;
  totalBookings: number;
  pendingBookings: number;
  approvedBookings: number;
  completedBookings: number;
  cancelledBookings: number;
  totalAlerts: number;
  totalReminders: number;
  otpStatus: {
    mode: 'demo' | 'production';
    smsConfigured: boolean;
    emailConfigured: boolean;
    smsProvider: string | null;
    emailProvider: string | null;
    missingSmsKeys?: string[];
  };
  recentUsers: AdminUserSummary[];
  recentRequests: BookingRecord[];
  recentAlerts: AvailabilityAlert[];
  recentOtpRequests: OtpAuditRecord[];
}

export interface EquipmentItem {
  id: string;
  name: string;
  category: 'Tractor' | 'Rotavator' | 'Cultivator' | 'Harvester' | 'Sprayer' | 'Seed Drill' | 'Plough';
  purpose: string;
  suitableCrops: string[];
  suitableActivities: string[];
  horsepowerOrCapacity: string;
  hourlyRate: number;
  dailyRate: number;
  available: boolean;
  availabilityNote: string;
  hubs: string[];
  imageUrl?: string;
  specs: string[];
  isDemoData: boolean;
  ownerId?: string;
  ownerName?: string;
}

export type BookingStatus =
  | 'pending'
  | 'approved'
  | 'confirmed'
  | 'rejected'
  | 'completed'
  | 'cancelled'
  | 'Pending Admin Approval'
  | 'Approved'
  | 'Completed'
  | 'Cancelled';

export function isPendingBookingStatus(status: BookingStatus): boolean {
  return status === 'pending' || status === 'Pending Admin Approval';
}

export function isConfirmedBookingStatus(status: BookingStatus): boolean {
  return status === 'approved' || status === 'confirmed' || status === 'Approved';
}

export function isRejectedBookingStatus(status: BookingStatus): boolean {
  return status === 'rejected';
}

export function isCancelledBookingStatus(status: BookingStatus): boolean {
  return status === 'cancelled' || status === 'Cancelled';
}

export function isCompletedBookingStatus(status: BookingStatus): boolean {
  return status === 'completed' || status === 'Completed';
}

export function isActiveBookingStatus(status: BookingStatus): boolean {
  return isPendingBookingStatus(status) || isConfirmedBookingStatus(status);
}

export function formatBookingStatusLabel(status: BookingStatus): string {
  switch (status) {
    case 'pending':
      return 'Pending';
    case 'Pending Admin Approval':
      return 'Pending Admin Approval';
    case 'approved':
    case 'Approved':
      return 'Approved';
    case 'confirmed':
      return 'Confirmed';
    case 'rejected':
      return 'Rejected';
    case 'completed':
    case 'Completed':
      return 'Completed';
    case 'cancelled':
    case 'Cancelled':
      return 'Cancelled';
    default:
      return status;
  }
}

export interface BookingRecord {
  id: string;
  userId: string;
  farmerName: string;
  farmerPhone: string;
  equipmentId: string;
  equipmentName: string;
  village: string;
  date: string;
  durationHours: number;
  estimatedTotal: number;
  notes: string;
  status: BookingStatus;
  createdAt: string;
  updatedAt: string;
}

export interface LoanProgram {
  id: string;
  title: string;
  provider: string;
  summary: string;
  applicationSteps: string[];
  requiredDocuments: string[];
  eligibilityNote: string;
  contactInfo: string;
  isDemoReference: boolean;
}

export interface RepaymentInstallment {
  id: string;
  installmentNumber: number;
  dueDate: string;
  amount: number;
  status: 'Completed' | 'Pending';
  paidDate?: string;
}

export interface FarmerLoanRecord {
  id: string;
  userId: string;
  programId: string;
  programTitle: string;
  lenderName: string;
  lenderContact: string;
  applicationStatus: string;
  nextDueDate: string | null;
  nextDueAmount: number | null;
  installments: RepaymentInstallment[];
  isDemoRecord: boolean;
}

export interface RepaymentReminder {
  id: string;
  userId: string;
  loanId: string;
  title: string;
  dueDate: string;
  amount: number | null;
  channelNote: string;
  createdAt: string;
}

export interface AvailabilityAlert {
  id: string;
  userId: string;
  equipmentId: string;
  equipmentName: string;
  village: string;
  createdAt: string;
}

export interface KnowledgeFaq {
  id: string;
  question: string;
  answer: string;
}

export interface KnowledgeBase {
  bookingRules: string[];
  faqs: KnowledgeFaq[];
}

export interface WeatherResponse {
  connected: boolean;
  location: string;
  latitude?: number;
  longitude?: number;
  message: string;
  current?: {
    tempC: number;
    humidity: number;
    condition: string;
    windKmh: number;
    rainMm?: number;
  };
  forecast?: Array<{
    date: string;
    tempMinC: number;
    tempMaxC: number;
    condition: string;
    rainProb?: number;
  }>;
  farmingTips?: string[];
}

export interface BookingDraft {
  equipmentId: string;
  equipmentName: string;
  date: string;
  village: string;
  durationHours: number;
  notes: string;
  readyToConfirm: boolean;
}

export interface ActivityChecklist {
  activityTitle: string;
  steps: string[];
  suggestedCategories: string[];
  infoToConfirm: string[];
}

export interface ReminderDraft {
  loanId: string;
  title: string;
  dueDate: string;
  amount: number | null;
}

export interface ChatStructuredResponse {
  reply: string;
  detectedLanguage: LanguageCode;
  verificationSource: 'verified_db' | 'general_guidance' | 'mixed';
  recommendedEquipmentIds: string[];
  bookingDraft: BookingDraft | null;
  activityChecklist: ActivityChecklist | null;
  reminderDraft: ReminderDraft | null;
}

export interface FieldAdvisorInput {
  locationText?: string;
  lat?: number;
  lon?: number;
  locationSource?: 'gps' | 'map' | 'manual';
  soilType?: string;
  soilPh?: string;
  soilNitrogen?: string;
  soilPhosphorus?: string;
  soilPotassium?: string;
  soilMoistureObservation?: string;
  waterSource?: string;
  irrigationMethod?: string;
  fieldSize?: string;
  fieldSizeUnit?: 'acres' | 'hectares';
  language?: LanguageCode;
}

export interface ClimateHistorySummary {
  resolvedLocation: string;
  latitude: number;
  longitude: number;
  historicalAvailable: boolean;
  historicalPeriod: string;
  historicalSource: string;
  annualRainfallMm: Array<{ year: number; totalMm: number }>;
  meanAnnualRainfallMm: number | null;
  seasonalWindowLabel: string;
  seasonalHistoricalAvgRainfallMm: number | null;
  seasonalHistoricalMeanMinC: number | null;
  seasonalHistoricalMeanMaxC: number | null;
  extremeHotDays5Yr: number | null;
  heavyRainDays5Yr: number | null;
  forecastAvailable: boolean;
  forecastSource: string;
  forecastDays: number;
  currentTempC: number | null;
  currentHumidityPct: number | null;
  currentWindKmh: number | null;
  forecastTotalRainMm: number | null;
  forecastMinTempC: number | null;
  forecastMaxTempC: number | null;
  forecastMaxRainProbPct: number | null;
  modelledTopsoilMoisture: number | null;
  modelledSoilTempC: number | null;
  dataLimitations: string[];
}

export interface CropRecommendationCard {
  cropName: string;
  suitabilityLevel: 'strong' | 'moderate' | 'uncertain';
  suitabilityExplanation: string;
  whyItSuits: string;
  supportingWeather: string;
  suggestedSowingWindow: string;
  waterAndSoilNeeds: string;
  suitableVarieties: string;
  risksAndPrecautions: string;
}

export interface CropRecommendationResult {
  detectedLanguage: LanguageCode;
  summary: string;
  climateData: ClimateHistorySummary;
  rainfallSummary: string;
  temperatureAndExtremesSummary: string;
  currentOutlookSummary: string;
  soilAndWaterAssessment: string;
  missingInfoQuestions: string[];
  risksOverview: string[];
  farmingMethods: string[];
  recommendations: CropRecommendationCard[];
  recommendedEquipmentIds: string[];
  advisoryDisclaimer: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  language: LanguageCode;
  timestamp: string;
  imagePreviewUrl?: string;
  verificationSource?: 'verified_db' | 'general_guidance' | 'mixed';
  recommendedEquipment?: EquipmentItem[];
  bookingDraft?: BookingDraft | null;
  activityChecklist?: ActivityChecklist | null;
  reminderDraft?: ReminderDraft | null;
  bookingResult?: BookingRecord | null;
  cropRecommendation?: CropRecommendationResult | null;
  error?: string;
  retryPrompt?: string;
  retryImage?: {
    previewUrl: string;
    base64: string;
    mimeType: string;
  };
}
