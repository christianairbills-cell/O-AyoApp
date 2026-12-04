# System Audit and Change Notes

## Source inspected

This update was made from the newly uploaded `oriental_ayo_wellness_spa_github_ready(1).zip`. It retains the existing static/PWA application architecture and its `ayo_static_v3` localStorage key to preserve compatible browser data.

## Requested changes implemented in this revision

1. **Editable transaction base price**
   - Each selected service line now has its own editable base-price input.
   - The amount is calculated from the editable base price, service duration, selected session hours, and quantity.
   - The transaction stores the actual price used (`price` and `basePrice`) as a historical snapshot. Changing the current service catalog does not rewrite an already-saved transaction.

2. **Location-specific home-service charge**
   - Both existing locations start with a ₱50 charge.
   - Admin and Manager / Receptionist can edit each location's fee in Settings.
   - New transactions require a service location. Selecting Home Service applies that location's configured amount.
   - The selected location and applied home-service amount are saved with the transaction, so later fee changes do not alter old transactions.

3. **Manager / Receptionist accounts and password recovery**
   - The Admin has a Staff Accounts screen to create separate Manager / Receptionist credentials and register three distinct security questions.
   - The legacy demo Receptionist login remains compatible. It must have recovery questions registered by Admin before self-service recovery can be used.
   - A Manager / Receptionist can change their own password and recovery questions from My Account after verifying the current password.
   - The login screen now offers a Forgot Manager / Receptionist Password flow. It verifies all three saved answers before resetting the password.
   - Recovery answers are normalized, salted, and processed with PBKDF2-HMAC-SHA-256 before storage. Plaintext answers are not saved.
   - The Manager / Receptionist role uses the legacy `receptionist` role value in storage to preserve compatibility with existing records.

4. **Client name lookup**
   - New Transaction includes a searchable list of client names from saved transaction history.
   - Selecting a matching existing client fills the client name and the most recent saved contact number, and selects Returning Client. Details remain editable before saving.

5. **Therapist information editing**
   - Admin and Manager / Receptionist can edit therapist name, username, daily allowance, commission percentage, and commission tiers.
   - Therapist password fields are deliberately excluded from the manager/receptionist editor.
   - Creating a new therapist login remains Admin-only, preserving the previous account-creation boundary.

## Data migration and compatibility

- The localStorage key remains `ayo_static_v3`; existing data is normalized to schema version 3 during initialization.
- Existing transactions, therapist accounts, attendance, requests, service catalog entries, reports, and backup data are retained.
- Existing transactions are not assigned invented locations or altered prices. New transaction fields are written only for new transactions.
- Existing Receptionist accounts have an empty recovery-question list until Admin registers questions under Staff Accounts.

## Validation completed for this update

- JavaScript syntax checks passed for `app.js`, `data.js`, and `service-worker.js`.
- HTML structure check found no duplicate static element IDs and confirmed the new login recovery controls are present.
- A Node-based logic harness passed checks for legacy schema migration, location-fee lookup, PBKDF2 recovery-answer verification and password reset, transaction form field generation, editable base-price arithmetic, saved per-location fee snapshots, and Manager / Receptionist therapist editing while preserving the therapist password hash.
- `npm run build:web` completed and copied the current root web files into `www/` for Capacitor.
- The updated app shell cache version was incremented so clients can refresh the changed web assets.
- A full live-browser acceptance test could not be completed in the provided browser environment because navigation to local HTTP and file URLs is blocked by the environment's browser policy. The complete click-through workflows should still receive final acceptance testing on the GitHub Pages HTTPS deployment or in a local development browser.

## Important production limitation

This remains a static GitHub Pages/localStorage application. All users on a device share the same browser database; separate devices do not synchronize. Client-side roles, password checks, local backups, and security-question recovery can be bypassed by a person who can modify browser storage or JavaScript. PBKDF2 protects recovery-answer hashes against simple precomputed lookups, but does not turn a client-only website into server-authenticated access control. Before using confidential client, employee, attendance-photo, or payroll data in production, move authentication, roles, transaction writes, recovery, audit trails, and backups to a secured backend with database-level authorization.
