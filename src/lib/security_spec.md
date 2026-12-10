# Security Specification - Mapa Maestro

## Data Invariants
1. A Transaction cannot exist without a valid account ID and owner ID matching the authenticated user.
2. Accounts, Cards, Envelopes, and Benefits must always be tied to the `ownerId` of the creator.
3. Pending transactions can only be transitioned between 'pending', 'confirmed', and 'rejected'.
4. User profiles can only be read or written by the owner.

## The Dirty Dozen Payloads (Attack Vectors)
1. **Identity Spoofing**: Attempting to create an account with an `ownerId` that is not the current user's UID.
2. **Resource Poisoning**: Sending a transaction with a massive description string (e.g., 2MB) to cause storage bloat or rendering lag.
3. **State Shortcutting**: Directly updating a pending transaction to 'confirmed' without going through the validation logic (this is prevented by rule-side status check).
4. **Privilege Escalation**: Attempting to read another user's accounts by guessing the account ID.
5. **Shadow Fields**: Creating a card with extra fields (e.g., `isVerified: true`) that aren't in the schema.
6. **Orphaned Writes**: Creating a transaction for an account that doesn't exist (relational check needed).
7. **Temporal Fraud**: Setting a `date` in the future for a transaction to skew historical data (can be mitigated with `request.time` if exactness matters, though here we use client-provided ISO strings for the 'date' field itself, but `updatedAt` should use `request.time`).
8. **ID Poisoning**: Using a 1KB string as a document ID.
9. **Bulk Scraping**: Attempting to list all transactions in the system without an owner ID filter.
10. **Immutable Field Tampering**: Changing the `ownerId` of an existing account to "transfer" it to another user.
11. **Type Mismatch**: Sending a string to a `balance` field.
12. **PII Leak**: Accessing the `User` document of another user which contains their email.

## Test Strategy (Audit Result)
| Pillar | Status | Notes |
| :--- | :--- | :--- |
| 1. Master Gate (Relational Sync) | Validated | Derive access from ownerId. |
| 2. Validation Blueprints | Validated | All entities have isValid[Entity] helpers. |
| 3. Path Variable Hardening | Validated | isValidId check on path IDs. |
| 4. Tiered Identity Logic | Validated | Update tiers for state fields. |
| 5. Array Guarding | Validated | benefits.days size limits. |
| 6. PII Isolation | Validated | Users collection is strictly 1:1. |
| 7. Atomicity Guarantee | N/A | Batch writes aren't currently complex. |
| 8. Secure List Queries | Validated | List rules check resource.data.ownerId. |
