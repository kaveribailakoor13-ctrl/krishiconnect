# KrishiConnect Firestore Security Specification

## 1. Data Invariants
1. **Default-Deny Baseline:** Every Firestore path is denied unless explicitly matched by a collection rule.
2. **Verified Identity:** Standard authenticated writes require `request.auth != null && request.auth.token.email_verified == true`.
3. **Owner, Approved User & Admin RBAC:**
   - Admin identity is derived exclusively from a verified bootstrapped email (`kaveribailakoor13@gmail.com` with `email_verified == true`) OR existence of `/admins/$(request.auth.uid)`. Client tokens/claims or profile `role` fields are never trusted.
   - Users cannot self-assign `role: 'admin'`, self-approve (`status: 'approved'`), create `/admins/{uid}`, or escalate their own role or approval status during update.
   - Protected writes (creating bookings, managing equipment-owner listings) require either `isAdmin()` or `isApprovedUser()` (verified against `/users/$(request.auth.uid).data.status == 'approved'`).
4. **PII Isolation & Auditability:**
   - Contact PII (`email`, `phone`) is stored separately in `/users/{userId}/private/contact` with a Master Gate lookup against `/users/$(userId)` and restricted strictly to owner or admin.
   - Approval/rejection audit entries under `/users/{userId}/approvalHistory/{eventId}` are append-only by admins and immutable (no update/delete).
5. **Booking Lifecycle Integrity:**
   - Approved farmers can only create bookings with `userId == request.auth.uid` and initial status `'pending'` (or legacy `'Pending Admin Approval'`).
   - Terminal states (`completed`, `cancelled`, `rejected`, `Completed`, `Cancelled`) are locked against non-admin updates.
   - Farmers can only cancel their own active bookings (`status` + `updatedAt` only).
6. **Notification Isolation:**
   - Users can read, mark read, and delete only their own notifications (`resource.data.userId == request.auth.uid`).
   - Non-admin verified users can only emit event notifications addressed to `'admin'` for registration, booking creation, or equipment listing creation; they cannot spoof messages into another user's inbox.
7. **Temporal & Structural Integrity:**
   - All `createdAt` and `updatedAt` values must equal `request.time`.
   - All document IDs match `^[a-zA-Z0-9_\-]+$` and are `<= 128` characters.
   - All strings, numbers, and bounded arrays (`hubs.size() <= 10`) are validated on both `create` and `update`.

## 2. The "Dirty Dozen" Attack Payloads
1. **Self-Assigned Admin Role (`users/u1` create):** `{ "uid": "u1", "displayName": "Attacker", "village": "Mandya", "role": "admin", "status": "pending", ... }` -> **DENIED** (`role in ['farmer', 'equipment_owner']`).
2. **Self-Approval on Create (`users/u1` create):** `{ "uid": "u1", "displayName": "Attacker", "village": "Mandya", "role": "farmer", "status": "approved", ... }` -> **DENIED** (`status == 'pending'` enforced).
3. **Self-Approval on Update (`users/u1` update):** Farmer updating `status: 'approved'` on their own profile -> **DENIED** (`affectedKeys` limited to `['displayName', 'village', 'updatedAt']` for owners).
4. **Shadow Ghost Field (`bookings/b1` create):** Valid booking payload plus `"isVerified": true` -> **DENIED** (`hasOnly` rejects extra keys).
5. **Unapproved User Booking (`bookings/b2` create):** Verified farmer with `status: 'pending'` creating a booking -> **DENIED** (`isApprovedUser()` required).
6. **Spoofed Owner ID (`bookings/b3` create):** Authenticated as `u1` with `"userId": "u2"` -> **DENIED** (`userId == request.auth.uid`).
7. **Booking Status Shortcut (`bookings/b4` create):** Approved farmer submitting `"status": "confirmed"` -> **DENIED** (must start as `'pending'`).
8. **Farmer Approving Own Booking (`bookings/b1` update):** Farmer changing `status` to `'approved'` or `'confirmed'` -> **DENIED** (farmers may only set `'cancelled'`).
9. **Approval History Forgery (`users/u1/approvalHistory/h1` create):** Non-admin user creating an approval history entry -> **DENIED** (`isAdmin()` required).
10. **Cross-User Notification Spoof (`notifications/n1` create):** Non-admin creating a notification with `userId: 'victim'` -> **DENIED** (non-admins may only target `'admin'`).
11. **Unverified Admin Email Spoof (`equipment/eq1` write):** Token has `email: "kaveribailakoor13@gmail.com"` with `email_verified: false` -> **DENIED**.
12. **Unscoped List Scraping (`bookings` / `notifications` / `users` list):** Query without `where('userId', '==', auth.uid)` by a non-admin -> **DENIED** (`resource.data.userId == request.auth.uid` / `isAdmin()`).
