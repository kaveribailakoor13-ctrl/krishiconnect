import fs from 'node:fs';
import path from 'node:path';
import type {
  AvailabilityAlert,
  BookingRecord,
  EquipmentItem,
  FarmerLoanRecord,
  KnowledgeBase,
  LoanProgram,
  OtpAuditRecord,
  RepaymentReminder,
  UserPublic,
} from '../src/types.ts';
import { hashPassword } from './auth.ts';

export interface StoredUser extends UserPublic {
  passwordHash: string;
  authMethod?: string;
  createdAt?: string;
  lastLoginAt?: string;
}

export interface VisitorRecord {
  id: string;
  firstSeenAt: string;
  lastSeenAt: string;
}

export interface DatabaseState {
  adminPasswordHash: string | null;
  users: StoredUser[];
  equipment: EquipmentItem[];
  bookings: BookingRecord[];
  loanPrograms: LoanProgram[];
  farmerLoans: FarmerLoanRecord[];
  reminders: RepaymentReminder[];
  alerts: AvailabilityAlert[];
  knowledge: KnowledgeBase;
  visitors: VisitorRecord[];
  otpLogs: OtpAuditRecord[];
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_FILE = path.resolve(DATA_DIR, 'krishiconnect-db.json');

const SEED_EQUIPMENT: EquipmentItem[] = [
  {
    id: 'eq-tractor-arjun',
    name: 'Mahindra Arjun Novo 605 DI-i',
    category: 'Tractor',
    purpose: 'Heavy ploughing, rotavation, haulage, and multi-implement field preparation',
    suitableCrops: ['Paddy', 'Sugarcane', 'Maize', 'Cotton', 'Wheat'],
    suitableActivities: ['Ploughing', 'Field preparation', 'Sowing', 'Haulage', 'Tilling'],
    horsepowerOrCapacity: '57 HP · 4WD Dual Clutch',
    hourlyRate: 850,
    dailyRate: 4800,
    available: true,
    availabilityNote: '2 tractors ready at Mandya & Hassan hubs',
    hubs: ['Mandya', 'Hassan', 'Mysuru'],
    imageUrl: '/src/assets/images/equip_tractor_50hp_1795858549495.jpg',
    specs: ['57 HP Engine', '2200 kg Lift Capacity', '15F + 3R Gearbox', 'Fuel Efficient'],
    isDemoData: true,
  },
  {
    id: 'eq-tractor-jd',
    name: 'John Deere 5050D GearPro',
    category: 'Tractor',
    purpose: 'All-round farming tractor for cultivation, seed drilling, and spraying',
    suitableCrops: ['Groundnut', 'Jowar', 'Ragi', 'Soybean', 'Pulses'],
    suitableActivities: ['Cultivation', 'Seed drilling', 'Spraying', 'Field preparation'],
    horsepowerOrCapacity: '50 HP · 12F + 4R Speeds',
    hourlyRate: 780,
    dailyRate: 4400,
    available: true,
    availabilityNote: 'Available for immediate dispatch',
    hubs: ['Hubballi', 'Dharwad', 'Mandya'],
    imageUrl: '/src/assets/images/hero_krishiconnect_farm_1795858549410.jpg',
    specs: ['50 HP Engine', '1600 kg Lift Capacity', 'Power Steering', 'Oil-Immersed Brakes'],
    isDemoData: true,
  },
  {
    id: 'eq-rotavator-maschio',
    name: 'Maschio Virata RS200 Rotavator',
    category: 'Rotavator',
    purpose: 'Fine seedbed preparation, residue mixing, and weed pulverization before sowing',
    suitableCrops: ['Paddy', 'Wheat', 'Maize', 'Vegetables', 'Sugarcane'],
    suitableActivities: ['Seedbed preparation', 'Field preparation', 'Sowing preparation', 'Puddling'],
    horsepowerOrCapacity: '6 Feet Width · 42 L-Blades',
    hourlyRate: 450,
    dailyRate: 2500,
    available: true,
    availabilityNote: 'Ready with compatible PTO shaft',
    hubs: ['Mandya', 'Mysuru', 'Tumakuru'],
    imageUrl: '/src/assets/images/equip_rotavator_tiller_1795858550059.jpg',
    specs: ['Working Width 185 cm', 'Multi-speed Gearbox', 'Requires 45–55 HP Tractor'],
    isDemoData: true,
  },
  {
    id: 'eq-harvester-claas',
    name: 'Claas Crop Tiger 30 Combine Harvester',
    category: 'Harvester',
    purpose: 'Fast harvesting and threshing for paddy, wheat, and pulse fields',
    suitableCrops: ['Paddy', 'Wheat', 'Soybean', 'Mustard'],
    suitableActivities: ['Harvesting', 'Threshing'],
    horsepowerOrCapacity: '76 HP · 2.1m Cutter Bar',
    hourlyRate: 2200,
    dailyRate: 12500,
    available: true,
    availabilityNote: '1 unit available (advance booking recommended)',
    hubs: ['Mandya', 'Raichur', 'Davangere'],
    imageUrl: '/src/assets/images/equip_combine_harvester_1795858549577.jpg',
    specs: ['2.1m Cutter Bar', 'Rubber Track / Wheel Option', 'Clean Grain Tank'],
    isDemoData: true,
  },
  {
    id: 'eq-sprayer-terraflo',
    name: 'Terra-Flo BT 1200 Boom Sprayer',
    category: 'Sprayer',
    purpose: 'Uniform crop protection spraying across medium and large plots',
    suitableCrops: ['Cotton', 'Chilli', 'Maize', 'Paddy', 'Vegetables'],
    suitableActivities: ['Spraying', 'Crop protection', 'Foliar nutrition'],
    horsepowerOrCapacity: '1200 L Tank · 12m Boom',
    hourlyRate: 400,
    dailyRate: 2200,
    available: true,
    availabilityNote: 'Cleaned & calibrated at Mysuru & Hubballi hubs',
    hubs: ['Mysuru', 'Hubballi', 'Hassan'],
    imageUrl: '/src/assets/images/equip_power_sprayer_1795858550605.jpg',
    specs: ['1200 Litre Tank', '24 Brass Nozzles', 'Pressure Regulator Valve'],
    isDemoData: true,
  },
  {
    id: 'eq-seed-drill',
    name: 'Kverneland 11-Row Precision Seed Drill',
    category: 'Seed Drill',
    purpose: 'Row-accurate sowing with simultaneous fertilizer placement',
    suitableCrops: ['Wheat', 'Maize', 'Groundnut', 'Soybean', 'Gram'],
    suitableActivities: ['Sowing', 'Planting', 'Fertilizer placement'],
    horsepowerOrCapacity: '11 Rows · Adjustable Spacing',
    hourlyRate: 480,
    dailyRate: 2600,
    available: false,
    availabilityNote: 'Currently undergoing scheduled calibration until next Monday',
    hubs: ['Dharwad', 'Belagavi'],
    imageUrl: '/src/assets/images/equip_seed_drill_1795858550896.jpg',
    specs: ['11 Seed Tynes', 'Dual Seed & Fertilizer Hopper', 'Depth Control Wheels'],
    isDemoData: true,
  },
  {
    id: 'eq-cultivator-shakti',
    name: 'Shaktiman 9-Tyne Spring Cultivator',
    category: 'Cultivator',
    purpose: 'Loosening hard soil, inter-cultivation, and clod breaking before sowing',
    suitableCrops: ['Ragi', 'Jowar', 'Maize', 'Pulses', 'Cotton'],
    suitableActivities: ['Cultivation', 'Soil loosening', 'Weeding', 'Field preparation'],
    horsepowerOrCapacity: '9 Heavy-Duty Spring Tynes',
    hourlyRate: 350,
    dailyRate: 1900,
    available: true,
    availabilityNote: 'Available across all Karnataka hubs',
    hubs: ['Mandya', 'Tumakuru', 'Hassan', 'Hubballi'],
    specs: ['9 Spring-Loaded Tynes', 'Reversible Shovels', 'Requires 35–50 HP Tractor'],
    isDemoData: true,
  },
  {
    id: 'eq-plough-lemken',
    name: 'Lemken Reversible 2-Furrow MB Plough',
    category: 'Plough',
    purpose: 'Deep primary tillage, soil inversion, and bund-free turning of tough soil',
    suitableCrops: ['Sugarcane', 'Cotton', 'Turmeric', 'Maize'],
    suitableActivities: ['Deep ploughing', 'Primary tillage', 'Land reclamation'],
    horsepowerOrCapacity: '2-Furrow Hydraulic Reversible',
    hourlyRate: 380,
    dailyRate: 2100,
    available: true,
    availabilityNote: 'Available for booking with 45+ HP tractor',
    hubs: ['Belagavi', 'Mandya', 'Raichur'],
    specs: ['Working Depth up to 30 cm', 'Boron Steel Mouldboards', 'Hydraulic Turnover'],
    isDemoData: true,
  },
];

const SEED_LOAN_PROGRAMS: LoanProgram[] = [
  {
    id: 'loan-kcc',
    title: 'Kisan Credit Card (KCC) Crop Loan Reference',
    provider: 'Participating Public Sector & Cooperative Banks',
    summary:
      'Short-term credit support for seeds, fertilizers, and seasonal cultivation expenses. Actual interest rates and interest subvention depend on bank & government scheme verification.',
    applicationSteps: [
      'Visit your nearest participating bank branch or cooperative society.',
      'Submit identity, address, and verified landholding/cultivation documents.',
      'Bank verifies land records and cropping pattern before sanctioning credit limit.',
    ],
    requiredDocuments: [
      'Aadhaar Card & PAN (if applicable)',
      'Land Record (RTC / Pahani / Khatauni)',
      '2 Passport-size photographs',
      'Bank passbook copy',
    ],
    eligibilityNote:
      'Owner cultivators, tenant farmers, and sharecroppers subject to participating bank verification.',
    contactInfo: 'Contact nearest District Cooperative Bank or KrishiConnect Coordinator (+91-80-4100-2200 Demo Desk)',
    isDemoReference: true,
  },
  {
    id: 'loan-mech',
    title: 'Farm Mechanization Equipment Loan Guide',
    provider: 'Regional Rural & Agricultural Development Banks',
    summary:
      'Term loan support for purchasing tractors, harvesters, rotavators, and irrigation machinery. Final loan amount, tenure, and subsidy depend strictly on bank appraisal.',
    applicationSteps: [
      'Obtain equipment quotation from an authorized dealer.',
      'Submit loan application with landholding and income documents to the bank.',
      'Complete bank field inspection and sanction agreement.',
    ],
    requiredDocuments: [
      'Aadhaar & Identity Proof',
      'Land Ownership / RTC Document',
      'Authorized Equipment Quotation',
      'Last 6 months bank statement',
    ],
    eligibilityNote:
      'Eligibility, margin money, and interest rates are determined solely by the lending bank.',
    contactInfo: 'Contact your lending bank branch or KrishiConnect Loan Helpdesk',
    isDemoReference: true,
  },
];

const DEMO_FARMER_ID = 'farmer-demo-ramesh';

function createInitialState(): DatabaseState {
  const now = new Date().toISOString();
  const demoFarmer: StoredUser = {
    id: DEMO_FARMER_ID,
    name: 'Ramesh Gowda',
    phone: '9845012345',
    village: 'Mandya',
    role: 'farmer',
    isDemo: true,
    authMethod: 'demo',
    createdAt: now,
    lastLoginAt: now,
    // Non-privileged demo farmer only; signed in via explicit demo button
    passwordHash: hashPassword('demo-farmer-krishiconnect'),
  };

  return {
    adminPasswordHash: null,
    users: [demoFarmer],
    visitors: [],
    otpLogs: [],
    equipment: SEED_EQUIPMENT,
    bookings: [
      {
        id: 'KC-BK-1041',
        userId: DEMO_FARMER_ID,
        farmerName: 'Ramesh Gowda',
        farmerPhone: '9845012345',
        equipmentId: 'eq-tractor-arjun',
        equipmentName: 'Mahindra Arjun Novo 605 DI-i',
        village: 'Mandya',
        date: '2026-12-02',
        durationHours: 6,
        estimatedTotal: 5100,
        notes: '3 acres paddy field preparation near VC Farm road',
        status: 'Approved',
        createdAt: '2026-11-26T09:30:00.000Z',
        updatedAt: '2026-11-26T14:10:00.000Z',
      },
      {
        id: 'KC-BK-1048',
        userId: DEMO_FARMER_ID,
        farmerName: 'Ramesh Gowda',
        farmerPhone: '9845012345',
        equipmentId: 'eq-rotavator-maschio',
        equipmentName: 'Maschio Virata RS200 Rotavator',
        village: 'Mandya',
        date: '2026-12-05',
        durationHours: 4,
        estimatedTotal: 1800,
        notes: 'Seedbed finishing before sowing',
        status: 'Pending Admin Approval',
        createdAt: '2026-11-27T11:15:00.000Z',
        updatedAt: '2026-11-27T11:15:00.000Z',
      },
    ],
    loanPrograms: SEED_LOAN_PROGRAMS,
    farmerLoans: [
      {
        id: 'KC-LN-2026-01',
        userId: DEMO_FARMER_ID,
        programId: 'loan-kcc',
        programTitle: 'Kisan Credit Card (KCC) Crop Loan (Demo Record)',
        lenderName: 'Mandya District Cooperative Bank (Demo)',
        lenderContact: 'Branch Officer · +91-8232-220145 (Demo Contact)',
        applicationStatus: 'Active — Disbursed (Demo)',
        nextDueDate: '2026-12-15',
        nextDueAmount: 12500,
        isDemoRecord: true,
        installments: [
          {
            id: 'inst-1',
            installmentNumber: 1,
            dueDate: '2026-06-15',
            amount: 12500,
            status: 'Completed',
            paidDate: '2026-06-12',
          },
          {
            id: 'inst-2',
            installmentNumber: 2,
            dueDate: '2026-12-15',
            amount: 12500,
            status: 'Pending',
          },
          {
            id: 'inst-3',
            installmentNumber: 3,
            dueDate: '2027-06-15',
            amount: 12500,
            status: 'Pending',
          },
        ],
      },
    ],
    reminders: [
      {
        id: 'rem-demo-1',
        userId: DEMO_FARMER_ID,
        loanId: 'KC-LN-2026-01',
        title: 'KCC Crop Loan Installment #2',
        dueDate: '2026-12-15',
        amount: 12500,
        channelNote: 'Saved in KrishiConnect Demo Account (use Browser Alert or Calendar .ics for device notification)',
        createdAt: '2026-11-26T10:00:00.000Z',
      },
    ],
    alerts: [],
    knowledge: {
      bookingRules: [
        'All equipment bookings start with status "Pending Admin Approval" until confirmed by a KrishiConnect hub coordinator.',
        'Farmers can cancel pending booking requests at no charge before admin approval or dispatch.',
        'Hourly rates apply for 2 to 6 hours; daily rates apply for full-day (8-hour) field work.',
        'Operator & fuel terms are confirmed during admin approval based on village distance.',
      ],
      faqs: [
        {
          id: 'faq-1',
          question: 'How long does booking approval take?',
          answer: 'Hub administrators usually review and confirm equipment availability within 2 to 4 hours during daytime.',
        },
        {
          id: 'faq-2',
          question: 'Can I book a rotavator or cultivator without a tractor?',
          answer: 'Yes, if you already own a compatible 45–55 HP tractor. Otherwise, book a Tractor + Implement together.',
        },
        {
          id: 'faq-3',
          question: 'Does KrishiConnect directly approve agricultural bank loans?',
          answer: 'No. KrishiConnect provides verified loan guidance and helps track demo/connected schedules, while actual loan sanction is handled solely by your bank.',
        },
      ],
    },
  };
}

let cachedState: DatabaseState | null = null;

function ensureDataDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

export function loadDb(): DatabaseState {
  if (cachedState) return cachedState;
  ensureDataDir();
  if (fs.existsSync(DB_FILE)) {
    try {
      const raw = fs.readFileSync(DB_FILE, 'utf8');
      const parsed = JSON.parse(raw) as Partial<DatabaseState>;
      const base = createInitialState();
      cachedState = {
        ...base,
        ...parsed,
        visitors: Array.isArray(parsed.visitors) ? parsed.visitors : [],
        otpLogs: Array.isArray(parsed.otpLogs) ? parsed.otpLogs : [],
      };
      return cachedState;
    } catch {
      // fall through to recreate clean seed
    }
  }
  cachedState = createInitialState();
  saveDb(cachedState);
  return cachedState;
}

export function saveDb(state: DatabaseState): void {
  ensureDataDir();
  cachedState = state;
  const tmpFile = `${DB_FILE}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(state, null, 2), 'utf8');
  fs.renameSync(tmpFile, DB_FILE);
}

export function toPublicUser(user: StoredUser): UserPublic {
  return {
    id: user.id,
    name: user.name,
    phone: user.phone,
    ...(user.email ? { email: user.email } : {}),
    ...(typeof user.phoneVerified === 'boolean' ? { phoneVerified: user.phoneVerified } : {}),
    ...(typeof user.emailVerified === 'boolean' ? { emailVerified: user.emailVerified } : {}),
    village: user.village,
    role: user.role,
    isDemo: user.isDemo,
  };
}
