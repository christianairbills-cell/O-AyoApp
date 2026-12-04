# O'Riental Ayo Wellness Spa — Static Management System

## Package contents
`index.html`, `admin.html`, `therapist.html`, `styles.css`, `app.js`, `data.js`, and this `README.md`.

## Run locally / publish
1. Extract the ZIP.
2. Open `index.html` in a modern browser. For camera access, serve it from `localhost` or use GitHub Pages HTTPS.
3. First-launch demo accounts: `admin / admin123` and `receptionist / recep123`.
4. Admin creates therapist accounts from **Therapists**.
5. Upload every file to the root of a GitHub repository.
6. Open repository **Settings → Pages → Deploy from a branch**, choose `main` and `/ (root)`, then Save.
7. The URL is `https://YOUR-USERNAME.github.io/REPOSITORY/`.

## Initial company data
Company name: O'Riental Ayo Wellness Spa. Locations and opening hours are prefilled in `data.js`; edit them there before first launch. Service names, prices and durations are also in `data.js`. Once initialized, browser data is held in localStorage; editing `data.js` does not overwrite already-saved data. Use the Services and Settings screens for later edits.

### Services / initial prices
AYO Signature ₱650 / 1.5h; AYO Combi ₱400 / 1h; Swedish ₱300 / 1h; Shiatsu ₱350 / 1h; Hand & Foot ₱300 / 1h; Pregnant ₱350 / 1h; Kids ₱150 / 0.5h; Aromatic ₱350 / 1h; Ventosa w/ Massage ₱550 / 1h; AYO Hot Stone ₱750 / 1.5h; AYO Signature + AYO Stone ₱1,100 / 2h; AYO Signature + Ventosa ₱900 / 1.5h; Underarm Waxing ₱150; Lower Leg Waxing ₱300; Whole Leg Waxing ₱550; Body Scrub ₱350; Foot Spa ₱300. Home service fee +₱50. Package discount setting 10%; the package prices are prefilled at the flyer values and are not automatically recalculated when the discount setting changes.

## What the prototype supports
- Role-specific Admin, Receptionist and Therapist menus.
- Dashboard with today's sales, transaction count, therapist count and pending requests.
- Client name, new/returning marker, optional phone, therapist assignment.
- Multiple service lines; session hours can be changed. Time-based calculation: `base price × (selected hours ÷ standard duration) × quantity`. Non-time-based services charge base price × quantity.
- Editable service prices/durations and home-service fee.
- Therapist accounts, daily allowance, commission percentage and sales-threshold commission tiers.
- Camera photo snapshot plus timestamp for clock-in/out.
- Therapist-specific transaction, attendance, request and payslip views.
- Rest-day request, transaction correction concern, password-change request approval.
- JSON backup/restore; browser print / Save as PDF.

## Important security limitations
**This is a static client-side prototype, not a secure production payroll system. Do not enter real confidential client or employee data.** JavaScript and localStorage can be inspected and altered by the device user. The prototype hashes passwords with SHA-256 instead of saving readable passwords, but client-side hashes are still exposed to offline guessing and local tampering. A user can bypass role checks by modifying the browser. A technically capable admin or user of the same browser cannot be reliably prevented from inspecting or changing local data. Real access control must be enforced by a backend and database policies.

Therapist password-change requests keep only a hash of the requested new password; the Admin UI sees status and generic request text. This is still not a secure reset workflow until moved server-side. The transaction correction password prompt is also only a client-side check. Secure bulk reset/delete is deliberately not provided in this static version rather than falsely claiming it is protected by a therapist password.

## Facial verification / camera
The camera function saves a photo snapshot; **it does not perform facial recognition, face matching, or liveness detection**. Do not call the photo “facial verification.” Real identity verification needs a trusted verification service, liveness controls, server-side processing, informed notice/consent, access controls and a retention policy. Camera permission requires HTTPS or localhost. If blocked, allow camera access in browser settings and operating-system privacy settings; close other apps using the camera. Current Chrome, Edge, Firefox and Safari are recommended. Mobile Safari may need a tap before playback; this app opens the camera from a button click.

## LocalStorage, backup and multi-device
- Data is stored in the current browser profile and website origin only.
- Clearing browser/site data, using private browsing, resetting the profile, switching browsers/devices or changing from HTTP to HTTPS may make records unavailable.
- GitHub Pages only hosts files. It does not synchronize data. A therapist's phone and the reception PC have separate localStorage.
- Download JSON backup daily and after payroll/important corrections. Keep it in a secure, access-controlled location; it contains sensitive business/employee information.
- Test restore with a backup copy before depending on it. A backup can be lost or corrupted; keep multiple dated copies.
- Do not treat browser cache as backup. LocalStorage is separate from ordinary cache, but users can still clear site data.

## Payroll and cut-offs
Cut-off labels are 28th–12th and 13th–27th. Payroll estimate uses clock-in days × daily allowance, plus commission, minus no adjustments in this prototype. Commission tiers use the highest sales threshold reached and return that tier's configured commission amount; otherwise percentage commission is used. Confirm whether actual contracts use threshold tiers, per-₱1,000 increments, service-specific commissions, or other rules. The current build does not calculate statutory deductions, OT premiums, loans, advances, leave pay, holiday pay or taxes. It does not fully enforce the requested monthly rest-day quota/advance filing rules. Missing clock-in is not automatically marked as approved Rest Day: absence of a punch is not proof of a scheduled day off.

## Daily-use checklist
1. Export a backup before/after each business day.
2. Confirm date, client, therapist, service, duration, quantity, home service and payment before saving a sale.
3. Compare totals with actual cash/GCash/bank collection.
4. Ask therapists to confirm clock-in and clock-out records before leaving.
5. Review rest-day and correction requests; reconcile missing punches against the approved roster.
6. Print payslips only after checking the cutoff range and commission rule.
7. Store backups securely and restrict who can access the device/browser profile.

## Troubleshooting
- **Login fails:** use demo credentials only on first launch. If local data already exists, the initial passwords may have been changed; browser data reset also deletes all local records.
- **Camera won't open:** use HTTPS/localhost, allow camera permission, check OS privacy settings, close other camera apps and reload.
- **Page is blank:** make sure all six code files are uploaded in the same folder/root and filenames match exactly. Check browser DevTools Console for JavaScript errors.
- **Data missing:** confirm the same browser profile and exact site URL/origin. Restore a known JSON backup.
- **GitHub 404:** confirm `index.html` is in the selected publishing root and Pages is configured for the correct branch/folder.
- **Print layout:** use Chrome/Edge print preview, select paper size, adjust margins and turn off browser headers/footers if needed.

## Backend migration roadmap
1. Add a backend such as Supabase, Firebase or a custom API.
2. Move authentication, password changes, role checks and transaction approvals server-side.
3. Create tables for users/roles, therapists, clients, services, transactions/items, attendance, OT, rest-day requests, password-change requests, payroll periods, adjustments, payslips and immutable audit logs.
4. Enforce therapist row-level access: each therapist can read only their own attendance, sales, commission and payslips.
5. Add secure cloud storage for attendance evidence with access restrictions and retention limits.
6. Add facial verification only through a vetted provider after privacy/legal review.
7. Implement sync, offline queueing, server timestamps and conflict resolution for phones and reception.
8. Implement cutoff-aware rest-day validation, OT approvals, commission formulas and PDF payslips on the server.
9. Add monitoring, automated backups and restore testing.

## Privacy note
Attendance photos and biometric identifiers can be sensitive personal data. Before collecting them in a real business, establish an appropriate lawful basis, provide clear privacy notice, minimize collection, restrict access and retention, and consult applicable Philippine privacy requirements.
