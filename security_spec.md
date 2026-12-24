# KrishiConnect Firestore Security Specification

## 1. Data Invariants
1. **Default-Deny Baseline:** Every Firestore path is denied unless explicitly matched by a collection rule.
2. **Verified Identity:** Standard authenticated writes require `request.auth != null && request.auth.token.email_verified == true`.
3. **Owner & Admin RBAC:**
   - Admin identity is derived exclusively from a verified bootstrapped email (`kaveribailakoor13@gmail.com` with `email_verified == true`) OR existence of `/admins/$(request.auth.uid)`. Client tokens/claims or profile `role` fields are never trusted.
   - Users cannot self-assign `role: 'admin'`, create `/admins/{uid}`, or escalate their own role during update.
4. **PII Isolation:** Contact PII (`email`, `phone`) is stored separately in `/users/{userId}/private/{docId}` with a Master Gate lookup against `/users/$(userId)` and restricted strictly to the owner or admin.
5. **Booking Lifecycle Integrity:**
   - Farmers can only create bookings with `userId == request.auth.uid` and `status == 'Pending Admin Approval'`.
   - Terminal states (`Completed`, `Cancelled`) are locked against non-admin updates.
   - Farmers can only cancel their own active bookings (`status` + `updatedAt` only).
6. **Temporal & Structural Integrity:**
   - All `createdAt` and `updatedAt` values must equal `request.time`.
   - All document IDs match `^[a-zA-Z0-9_\-]+$` and are `<= 128` characters.
   - All strings, numbers, and bounded arrays (`hubs.size() <= 10`) are validated on both `create` and `update`.

## 2. The "Dirty Dozen" Attack Payloads
1. **Self-Assigned Admin Role (`users/u1` create):** `{ "uid": "u1", "displayName": "Attacker", "village": "Mandya", "role": "admin", "createdAt": "<SERVER>", "updatedAt": "<SERVER>" }` -> **DENIED** (`role == 'farmer'` enforced).
2. **Shadow Ghost Field (`bookings/b1` create):** Valid booking payload plus `"isVerified": true` -> **DENIED** (`hasOnly` rejects extra keys).
3. **Spoofed Owner ID (`bookings/b2` create):** Authenticated as `u1` with `"userId": "u2"` -> **DENIED** (`userId == request.auth.uid`).
4. **Booking Status Shortcut (`bookings/b3` create):** Authenticated farmer submitting `"status": "Approved"` -> **DENIED** (must start as `'Pending Admin Approval'`).
5. **Farmer Approving Own Booking (`bookings/b1` update):** Farmer changing `status` to `'Approved'` -> **DENIED** (farmers may only set `'Cancelled'`).
6. **Terminal State Mutation (`bookings/b_done` update):** Farmer altering a booking whose existing `status` is `'Completed'` -> **DENIED** (terminal state locked).
7. **ID Poisoning (`bookings/<1500 chars>` create):** Document ID exceeds 128 chars or includes invalid chars -> **DENIED** (`isValidId`).
8. **Value Poisoning on Update (`bookings/b1` update):** Farmer setting `"durationHours": "99999"` or 1MB `notes` -> **DENIED** (`isValidBooking` wraps update).
9. **Spoofed Client Timestamp (`reminders/r1` create):** Client passing past/future hardcoded timestamp instead of `request.time` -> **DENIED**.
10. **Unverified Admin Email Spoof (`equipment/eq1` write):** Token has `email: "kaveribailakoor13@gmail.com"` with `email_verified: false` -> **DENIED**.
11. **PII Leak (`users/victim/private/contact` get):** Authenticated user `u1` reading `victim`'s private contact doc -> **DENIED**.
12. **Unscoped List Scraping (`bookings` list):** Query without `where('userId', '==', auth.uid)` by a non-admin -> **DENIED** (`resource.data.userId == request.auth.uid`).
