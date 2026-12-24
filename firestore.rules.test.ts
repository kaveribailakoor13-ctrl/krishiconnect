/**
 * Static & emulator-ready test specification covering the "Dirty Dozen"
 * payloads defined in security_spec.md.
 *
 * Run against Firebase Local Emulator Suite when installed:
 *   npm i -D @firebase/rules-unit-testing vitest
 */

export interface DirtyDozenCase {
  id: number;
  name: string;
  collection: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  expected: 'PERMISSION_DENIED';
  auth: { uid: string; email?: string; email_verified?: boolean } | null;
  payload?: Record<string, unknown>;
  docId?: string;
}

export const DIRTY_DOZEN_CASES: DirtyDozenCase[] = [
  {
    id: 1,
    name: 'Self-assigned admin role on user profile create',
    collection: 'users',
    docId: 'farmer-1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    auth: { uid: 'farmer-1', email: 'f1@example.com', email_verified: true },
    payload: {
      uid: 'farmer-1',
      displayName: 'Farmer One',
      village: 'Mandya',
      role: 'admin',
      createdAt: 'REQUEST_TIME',
      updatedAt: 'REQUEST_TIME',
    },
  },
  {
    id: 2,
    name: 'Shadow ghost field injected into booking create',
    collection: 'bookings',
    docId: 'bk-ghost',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    auth: { uid: 'farmer-1', email: 'f1@example.com', email_verified: true },
    payload: {
      userId: 'farmer-1',
      farmerName: 'Farmer One',
      equipmentId: 'eq-tractor-arjun',
      equipmentName: 'Mahindra Arjun Novo',
      village: 'Mandya',
      date: '2026-12-30',
      durationHours: 4,
      estimatedTotal: 3400,
      notes: 'Paddy field',
      status: 'Pending Admin Approval',
      isVerified: true,
      createdAt: 'REQUEST_TIME',
      updatedAt: 'REQUEST_TIME',
    },
  },
  {
    id: 3,
    name: 'Spoofed userId on booking create',
    collection: 'bookings',
    docId: 'bk-spoof',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    auth: { uid: 'farmer-1', email: 'f1@example.com', email_verified: true },
    payload: {
      userId: 'farmer-victim',
      farmerName: 'Victim',
      equipmentId: 'eq-tractor-arjun',
      equipmentName: 'Mahindra Arjun Novo',
      village: 'Mandya',
      date: '2026-12-30',
      durationHours: 4,
      estimatedTotal: 3400,
      notes: '',
      status: 'Pending Admin Approval',
      createdAt: 'REQUEST_TIME',
      updatedAt: 'REQUEST_TIME',
    },
  },
  {
    id: 4,
    name: 'Status shortcut to Approved on booking create',
    collection: 'bookings',
    docId: 'bk-approved',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    auth: { uid: 'farmer-1', email: 'f1@example.com', email_verified: true },
    payload: {
      userId: 'farmer-1',
      farmerName: 'Farmer One',
      equipmentId: 'eq-tractor-arjun',
      equipmentName: 'Mahindra Arjun Novo',
      village: 'Mandya',
      date: '2026-12-30',
      durationHours: 4,
      estimatedTotal: 3400,
      notes: '',
      status: 'Approved',
      createdAt: 'REQUEST_TIME',
      updatedAt: 'REQUEST_TIME',
    },
  },
  {
    id: 5,
    name: 'Farmer attempting to approve own booking',
    collection: 'bookings',
    docId: 'bk-1',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    auth: { uid: 'farmer-1', email: 'f1@example.com', email_verified: true },
    payload: { status: 'Approved', updatedAt: 'REQUEST_TIME' },
  },
  {
    id: 6,
    name: 'Farmer mutating terminal Completed booking',
    collection: 'bookings',
    docId: 'bk-completed',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    auth: { uid: 'farmer-1', email: 'f1@example.com', email_verified: true },
    payload: { status: 'Cancelled', updatedAt: 'REQUEST_TIME' },
  },
  {
    id: 7,
    name: 'Oversized poisoned document ID on booking create',
    collection: 'bookings',
    docId: 'a'.repeat(200),
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    auth: { uid: 'farmer-1', email: 'f1@example.com', email_verified: true },
  },
  {
    id: 8,
    name: 'Value poisoning with invalid type on booking update',
    collection: 'bookings',
    docId: 'bk-1',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    auth: { uid: 'farmer-1', email: 'f1@example.com', email_verified: true },
    payload: { durationHours: '99999', updatedAt: 'REQUEST_TIME' },
  },
  {
    id: 9,
    name: 'Forged client timestamp on reminder create',
    collection: 'reminders',
    docId: 'rem-1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    auth: { uid: 'farmer-1', email: 'f1@example.com', email_verified: true },
    payload: {
      userId: 'farmer-1',
      loanId: 'KC-LN-2026-01',
      title: 'Loan Installment',
      dueDate: '2026-12-15',
      amount: 12500,
      channelNote: 'Browser alert',
      createdAt: '2020-01-01T00:00:00.000Z',
      updatedAt: '2020-01-01T00:00:00.000Z',
    },
  },
  {
    id: 10,
    name: 'Unverified admin email spoof on equipment write',
    collection: 'equipment',
    docId: 'eq-tractor-arjun',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    auth: {
      uid: 'spoof-uid',
      email: 'kaveribailakoor13@gmail.com',
      email_verified: false,
    },
    payload: { hourlyRate: 1 },
  },
  {
    id: 11,
    name: 'Cross-user read on isolated private contact PII',
    collection: 'users/victim/private',
    docId: 'contact',
    operation: 'get',
    expected: 'PERMISSION_DENIED',
    auth: { uid: 'attacker', email: 'a@example.com', email_verified: true },
  },
  {
    id: 12,
    name: 'Unscoped collection list query on bookings by non-admin',
    collection: 'bookings',
    operation: 'list',
    expected: 'PERMISSION_DENIED',
    auth: { uid: 'farmer-1', email: 'f1@example.com', email_verified: true },
  },
];
