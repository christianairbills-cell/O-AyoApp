# O'Riental Ayo Wellness Spa — Repaired Management System

A static, mobile-responsive web application and installable PWA for the spa's existing management workflow. The project is prepared for GitHub Pages and includes the configuration needed to generate an Android project with Capacitor.

> **Production warning:** This build still stores business records in the browser's `localStorage`. It is not a secure multi-user production system. Browser-side passwords and role checks can be inspected or bypassed. Do not enter real confidential client, employee, attendance-photo, or payroll data until a secured backend and database authorization are implemented.

## 1. Project contents

| File | Purpose |
|---|---|
| `index.html` | Login page and application shell |
| `app.js` | Login, role menus, transactions, reports, attendance, payroll, requests, backups |
| `data.js` | Company details and initial services/prices |
| `styles.css` | Responsive desktop/mobile styling and print layout |
| `manifest.webmanifest` | PWA install metadata |
| `service-worker.js` | App-shell caching for offline opening after first successful load |
| `icon.svg` | Application icon |
| `capacitor.config.json` | Capacitor Android wrapper configuration (`www` web directory) |
| `package.json` | Capacitor dependencies and helper scripts |
| `scripts/copy-web.js` | Copies the root web app into `www/` for Android packaging |
| `www/` | Prepared copy of the web app used by Capacitor |

The earlier `admin.html` and `therapist.html` pages were only redirects back to `index.html`; role-specific menus are now shown after signing in.

## 2. Run locally

For a simple local preview, use a local web server rather than opening `index.html` as a `file://` URL. Camera access and browser cryptography require a secure context such as localhost or HTTPS.

### Python

```bash
python -m http.server 8000
```

Open `http://localhost:8000`.

### Node alternative

```bash
npx http-server . -p 8000
```

## 3. First-launch demo accounts

| Role | Username | Initial password |
|---|---|---|
| Admin | `admin` | `admin123` |
| Receptionist | `receptionist` | `recep123` |

Sign in as Admin and create Therapist accounts from **Therapists**. Change the demo credentials before testing with any non-demo records.

The existing browser storage key `ayo_static_v3` is intentionally retained so a previously used browser installation can load its existing data. The repaired app normalizes missing arrays/fields but does not intentionally reset valid existing records.

## 4. Existing business setup retained

Company: **O'Riental Ayo Wellness Spa**

Locations and hours are prefilled in `data.js`. Current initial defaults include:

- San Miguel, Corporacion, Centro Lupon, Davao Oriental
- Public Market, Exit Side, Banaybanay, Davao Oriental
- Monday–Sunday, 1:00 PM–12:00 MN
- Home-service fee: ₱50
- Package discount setting: 10%

Initial services and prices:

| Service | Price | Standard duration |
|---|---:|---:|
| AYO Signature | ₱650 | 1.5 hours |
| AYO Combi | ₱400 | 1 hour |
| Swedish | ₱300 | 1 hour |
| Shiatsu | ₱350 | 1 hour |
| Hand & Foot | ₱300 | 1 hour |
| Pregnant | ₱350 | 1 hour |
| Kids | ₱150 | 0.5 hour |
| Aromatic | ₱350 | 1 hour |
| Ventosa w/ Massage | ₱550 | 1 hour |
| AYO Hot Stone | ₱750 | 1.5 hours |
| AYO Signature + AYO Stone | ₱1,100 | 2 hours |
| AYO Signature + Ventosa | ₱900 | 1.5 hours |
| Underarm Waxing | ₱150 | Non-time-based |
| Lower Leg Waxing | ₱300 | Non-time-based |
| Whole Leg Waxing | ₱550 | Non-time-based |
| Body Scrub | ₱350 | Non-time-based |
| Foot Spa | ₱300 | Non-time-based |

The package prices are explicit flyer prices. Changing the discount setting does not automatically reprice existing services or prior transactions.

## 5. Features retained and repaired

- Role-specific Admin, Receptionist, and Therapist navigation.
- Dashboard with today's sales, today's transaction count, therapist count, and pending requests.
- Client name, new/returning client marker, optional contact, assigned therapist, date, and payment method.
- Multi-line service transactions, session-hour calculation, quantities, and home-service add-on.
- Editable service names, categories, prices, and standard durations.
- Therapist accounts, daily allowance, percentage commission, and sales-threshold commission tiers.
- Attendance clock-in/clock-out with camera snapshot and timestamp.
- Therapist-only views for the therapist's own transactions, attendance, requests, and payslip estimate.
- Rest-day and transaction-concern requests, plus password-change requests requiring Admin review.
- Transaction total correction with a corresponding client-side audit entry.
- Philippine-local date handling for new daily records and report ranges.
- Recovery screen when browser data cannot be parsed: download the raw stored value before choosing to initialize a fresh demo database.
- Validation around transaction lines, therapist setup, service pricing, requests, and backup restoration.

## 6. Daily, weekly, and monthly reports

Open **Business Reports**.

- **Daily:** one selected calendar day.
- **Weekly:** Monday through Sunday for the week containing the selected date.
- **Monthly:** the selected calendar month.

Each report contains total sales, transaction count, average transaction value, home-service visits, payment-method breakdown, service breakdown, therapist-attributed sales, and the transaction register.

Available outputs:

- **Print / Save PDF:** opens the browser print dialog. Choose **Save as PDF** as the destination to save a PDF file, or choose a printer to print a hard copy.
- **Download CSV:** downloads a spreadsheet-compatible transaction register for the report period.

Therapists see only their own transactions in reports; Admin and Receptionist see all transactions held in that browser's database.

For older records created before the repaired version, the home-service fee may not have been stored per transaction. When reporting those records, the home-service fee breakdown uses the currently configured fee and is labelled as a possible estimate. Total recorded sales continue to use each transaction's saved total.

## 7. Daily, weekly, and monthly backup files

Admin → **Backup & Data**:

- **Download full backup** — complete JSON snapshot.
- **Create daily backup** — full database snapshot labelled with a selected date.
- **Create weekly backup** — full database snapshot labelled with the Monday–Sunday range containing the selected date.
- **Create monthly backup** — full database snapshot labelled with the selected month.
- **Validate and restore backup** — checks the backup structure, then asks before replacing the current browser data.

These are full-system snapshots with period labels, rather than partial record exports. This makes each period file suitable for full recovery. Keep copies in a separate, access-controlled location.

**Important:** creating a file is a user-initiated download. A static GitHub Pages site cannot reliably schedule downloads to a device, upload backup files to GitHub, or synchronize backups in the background. The Admin must create and store the daily/weekly/monthly backup files manually. Do not store real business backup files in a public GitHub repository.

## 8. GitHub Pages deployment

1. Create a new GitHub repository. Use a private repository for source control where your GitHub plan and organization permit it; never commit real database backups or confidential business data.
2. Upload the contents of this project folder to the repository root. `index.html` must be at the root selected for publishing.
3. Open **Settings → Pages**.
4. Select **Deploy from a branch**, choose the `main` branch and `/ (root)`, then save.
5. Wait for GitHub Pages to publish, then open the generated HTTPS address.
6. Sign in with the demo credentials for a first-run demonstration, then create Therapist accounts.

GitHub Pages only hosts the static files. It does not provide a database or synchronize records among the reception PC and therapists' phones.

## 9. Android APK preparation

The project includes `capacitor.config.json` and package scripts. Generate the native Android project on a computer with Node.js, npm, Android Studio, and the Android SDK installed:

```bash
npm install
npm run build:web
npx cap add android
npx cap sync android
npx cap open android
```

Then use Android Studio to build an APK or signed Android App Bundle. For subsequent web changes:

```bash
npm run android:sync
```

The `build:web` script copies the GitHub Pages root files into `www/`, which Capacitor uses as its native web asset folder. The `android/` Gradle project is not included in this source package because it must be generated and built with the Android toolchain on the target development computer. This folder is the web app plus Capacitor wrapper configuration, not a prebuilt APK.

**Android data note:** a Capacitor-installed app has its own local app storage. It will not automatically share records with the GitHub Pages website or other phones. Use a secured backend and authentication service before operating across multiple devices.

## 10. Static-build security and data limitations

The original application design uses `localStorage` and client-side role checks. This repaired version keeps that storage model to remain compatible with the existing data and to make the GitHub Pages version immediately runnable. It is still a prototype, not secure production infrastructure:

- JavaScript and browser storage can be inspected or edited by the device user.
- SHA-256 hashing in browser code does not make client-side authentication secure.
- Role-based access is enforced by UI code and can be bypassed by a technically capable user.
- Data is isolated to one browser profile and one site origin. A phone and a reception PC do not share records.
- Clearing site data, browser profile resets, private browsing, or device loss can make records unavailable.
- Attendance photos consume browser storage and can eventually cause quota errors. Export backups regularly.
- A static service worker can cache the app shell, but offline/browser data synchronization is not provided.
- The camera feature saves a snapshot and timestamp only; it does not verify identity or detect liveness.

Before using real personal or employee data, migrate authentication, roles, transaction approvals, payroll, audit records, and attendance evidence to a secured backend with database-level authorization, encrypted transport, retention controls, and tested backups. Review applicable Philippine privacy requirements before collecting attendance photos.

## 11. Payroll calculation retained

The current estimate calculates:

- Sales = transaction totals attributed to the therapist within the date range.
- Duty days = unique dates with a clock-in record.
- Allowance = duty days × configured daily allowance.
- Commission = the fixed commission amount for the highest sales threshold reached; otherwise, sales × configured commission percentage.
- Net payable = allowance + commission.

This prototype does not calculate SSS, PhilHealth, Pag-IBIG, withholding tax, overtime, holiday premiums, loans, advances, leave pay, rest-day quota, or other adjustments. Confirm the actual compensation rules before using these estimates for payroll.

## 12. Troubleshooting

- **Page is blank:** verify that `index.html`, `app.js`, `data.js`, and `styles.css` are in the same published folder. Check the browser developer console for script errors.
- **Login does not work:** first-launch accounts apply only when the browser storage key is empty. Existing saved accounts/passwords are retained. Do not clear site data before exporting a backup.
- **Saved data cannot be opened:** use the recovery screen to download the raw saved value before starting fresh. Keep that raw file for further recovery work.
- **Camera does not open:** use HTTPS/localhost, allow camera permission, and close other apps using the camera.
- **PDF does not save:** in the print dialog, select **Save as PDF** rather than a physical printer.
- **No data on another device:** expected for this static build. Each browser/device has separate local storage.
- **GitHub Pages 404:** confirm that Pages is enabled for the correct branch/folder and that `index.html` is in that publishing root.
