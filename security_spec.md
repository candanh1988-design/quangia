# Security Specification — MÁY TÍNH MŨI NÉ SMART (Firestore)

## 1. Data Invariants & Relationship Mapping
- **Master Source of Truth:** `/users/{userId}` (document ID == Firebase Auth `uid`, created only by that verified user).
- **Subcollections:**
  - `/users/{userId}/rooms/{roomId}`: Owned by `userId`. Requires parent `/users/{userId}` to exist with `uid == request.auth.uid`.
  - `/users/{userId}/devices/{deviceId}`: Owned by `userId`. Requires parent `/users/{userId}` to exist with `uid == request.auth.uid`.
  - `/users/{userId}/settings/{settingId}`: Owned by `userId`. Requires parent `/users/{userId}` to exist with `uid == request.auth.uid`.
  - `/users/{userId}/hardware/{nodeId}`: Owned by `userId`. Requires parent `/users/{userId}` to exist with `uid == request.auth.uid`; validates safe ESP32-C3 GPIOs (`[-1, 0..7, 10, 20, 21]`), device keys (`1..40` chars), and integer `applyRev` bounds.
- **PII Isolation:** `UserProfile` contains `email` and is readable/writable ONLY by `request.auth.uid == userId` with `email_verified == true`. No cross-user reads or blanket `isSignedIn()` reads exist anywhere.
- **Immutability & Temporal Integrity:** `uid`, `ownerId`, and `createdAt` are immutable after creation. `createdAt` (on create) and `updatedAt` (on create & update) MUST equal `request.time`.

## 2. "Dirty Dozen" Adversarial Payloads (All Must Return `PERMISSION_DENIED`)
1. **Unauthenticated read/write** on `/users/uid1/devices/d1` (`request.auth == null`).
2. **Unverified email write** (`request.auth.token.email_verified == false`) on `/users/uid1/devices/d1`.
3. **Cross-user PII read** (`uid2` reading `/users/uid1`).
4. **Cross-user device toggle** (`uid2` updating `/users/uid1/devices/d1`).
5. **Identity spoofing on create** (`uid1` creating `/users/uid1/devices/d1` with `ownerId: "uid2"`).
6. **Ghost / Shadow field injection** (`uid1` updating device with extra field `isAdmin: true`).
7. **Orphaned subcollection write** (`uid1` creating `/users/uid1/devices/d1` before `/users/uid1` profile exists).
8. **ID Poisoning** (`uid1` creating `/users/uid1/devices/bad..id` or 200-char ID).
9. **String size / Denial-of-Wallet attack** (`uid1` writing 500-char `name` > `maxLength: 80`).
10. **Invalid enum poisoning** (`uid1` setting device `state: "hacked"` instead of `"on" | "off"`).
11. **Client timestamp forgery** (`uid1` writing `updatedAt: new Date(0)` instead of `request.time`).
12. **Immutable field mutation** (`uid1` changing `createdAt` or `ownerId` during an update).
