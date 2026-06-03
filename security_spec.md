# Security Specification: Family Command Calendar (Firestore ABAC)

This document maps out authorization requirements and malicious payload vectors (the "Dirty Dozen") used to verify our Zero-Trust security rules before deployment.

## Data Invariants
1. **User Ownership**: A user's details, preferences, family members, and calendar coloring rules are strictly private. Only the authenticated user matching `{userId}` can read, create, update, or delete records in their sub-branch under `/users/{userId}`.
2. **Immutability of Key Associations**: The `userId` property on nested resources is immutable once declared, preventing resource hijacking.
3. **SMS Verification Map**: A user can map their verified phone number to their accounts to let the SMS agent parse records. They cannot link another user's account identifier.

---

## The "Dirty Dozen" Malicious Payloads

The rules are designed to fail these payloads with `PERMISSION_DENIED`.

### Pillar 1: Identity Spoofing & Profiling Overrides
1. **Payload 1**: Attempt by User `attacker123` to overwrite preferences of User `victim456`.
2. **Payload 2**: Attempt by User `attacker123` to add a new family member to User `victim456` family member subcollection.
3. **Payload 3**: User `attacker123` attempts to modify their own profile record and inject a ghost administrator permission field (`isAdmin: true`) or change the `userId` field to a different account.

### Pillar 2: Cross-Tenant Reading & Directory Scrapes
4. **Payload 4**: Authenticated Client tries to do a blanket read (`list`) on all user preferences without querying their own matching `userId`.
5. **Payload 5**: Malicious User tries to scroll `/users/victim456/family_members` to harvest profiles of an unrelated family.

### Pillar 3: Out-of-Bound Resource Poisoning & ID Attacks
6. **Payload 6**: Attacker attempts to register a family member with a bloated ID string (> 128 characters or containing SQL/command injection bytes) to exhausting database memory indices.
7. **Payload 7**: Attacker submits a family member with an empty name or empty color to break frontend rendering layers.

### Pillar 4: SMS Hijacking & Number Cloning
8. **Payload 8**: User `attacker123` tries to claim ownership of the phoneNumber `+15550199999` belongs to `victim456` in `/sms_phone_mappings`.
9. **Payload 9**: Anonymous client attempts to scrape the list of all global phone mappings to build target listings of connected calendars.

### Pillar 5: Temporal Integrity & Key Tampering
10. **Payload 10**: Client registers a profile but forces `createdAt` to be a historic timestamp or future timestamp instead of standard `request.time`.
11. **Payload 11**: Attacker updates UserPreferences but alters whitelisted fields and adds un-sanitized keys to bypass schema validators.
12. **Payload 12**: Attacker attempts to delete or overwrite another user's color_rules configurations.

---

## Verification Mapping

All payloads must result in access rejection inside `firestore.rules`.
- Path `/users/{userId}` matches `request.auth.uid == userId`
- Path `/sms_phone_mappings/{phoneNumber}` validates that `request.resource.data.userId == request.auth.uid` during creation so that a user can only map their own phone number.
