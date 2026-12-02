# StudyQB — accounting practice software for students

StudyQB lets students practise real bookkeeping workflows (invoices, bills, banking, reconciliation, GST, payroll, inventory and reports) in a safe practice environment.
Independent educational project — not affiliated with any commercial accounting software vendor.

## What's in this repository

| Folder | What it is |
|---|---|
| `index.html`, `styles.css`, `js/`, `assets/` | The StudyQB app (runs in any browser) |
| `admin/` | Admin panel: users, access, plans & pricing, payments, settings, activity log |
| `server/server.js` | The server: sign-in, access control and the admin API. Also hosts the app. Needs only Node.js 18+ — no other installs |
| `desktop/` | Windows and Mac desktop app (Electron) |
| `config.js` | Where the app finds the server, and whether sign-in is required |

## 1. Run the server

```
node server/server.js
```

Then open `http://localhost:8080/admin` and create the first admin account. Students use `http://localhost:8080/`.

Settings (environment variables): `PORT` (default 8080), `DATA_DIR` (where `db.json` with users, plans and payments is stored — **back this up**).

### Put it online
The server must run on a host that keeps files between restarts (GitHub Pages cannot run it). Any of these work:
- **A VPS** (Hostinger, DigitalOcean, AWS Lightsail…): copy the repo, run `node server/server.js` with a process manager such as `pm2`, put it behind HTTPS (Caddy or Nginx).
- **Docker** hosts (Render, Railway, Fly.io…): use the included `Dockerfile` and attach a persistent disk/volume at `/data`.

## 2. Admin panel (`/admin`)
The first admin account can only be created with the designated admin email (set by the `ADMIN_EMAIL` environment variable on the server). No other account can be given the admin role.

- **Users & access** — add students one by one or import a CSV; set role (student / instructor), batch, student plan, access-until date and company limit; suspend, extend, reset passwords, release certificates, bulk actions, export.
- **Institutes** — an institute has one sign-in email and an *institute plan* with **company credits** (1 credit = 1 practice company for one student). It signs in to the normal app and gets an **Institute panel**: plan dates, credits used/remaining, add students, reset passwords, exam results, release completion certificates, and certificate settings (logo, signature, signatory name and role, course title). Institutes cannot delete current students; they send a **removal request** with a reason. After a renewal, previous students are listed to *Continue* (uses credits) or *Delete*; they keep access until the previous plan ends.
- **Requests** — plan requests (choose a plan and send the payment reference; approve after payment) and student removal requests from institutes (approve with or without returning credits, or reject).
- **Plans & pricing** — separate *Student plans* and *Institute plans*: duration, practice companies / company credits, price, on/off. The student price list is pre-loaded; institute plans are created by the admin.
- **Payments** — record payments for students or institutes (UPI, cash, bank transfer…); choosing a plan gives or extends access.
- **Settings** — organisation name, currency, support contact and payment instructions. Accounts are only created by the admin or an institute (no self sign-up).
- **Activity log** — who did what, when.

Prices are never shown publicly: the sign-in page shows no prices, and plans appear only to a signed-in user whose access has ended or ends within 5 days. There is no free trial.

**Exam & certificates** — students take a 20-question multiple-choice exam drawn from a question bank (`api/_questions.js`, never sent to browsers with answers); questions and options are shuffled on every attempt and marks are shown after submitting. Completion certificates (certificate.html, A4 landscape) are released by the institute or admin, carry the institute's name, logo and signatory, and never show marks.

Students' practice data stays on their own device (browser or desktop app), separate for each user. Use ⚙ → Back up company to move it between devices.

## 3. Desktop apps (Windows .exe, Mac .dmg)
Installers are built automatically by GitHub Actions on real Windows and Mac machines:
1. (Optional) In GitHub → Settings → Secrets and variables → Actions → **Variables**, add `STUDYQB_SERVER` = your server address (e.g. `https://studyqb.example.com`). Without it, the app asks students for the address on first launch.
2. Go to **Actions → Desktop installers → Run workflow**, or push a tag (`git tag v1.0.0 && git push --tags`) to publish a Release with the files.
3. You get `StudyQB-Setup-1.0.0.exe` (installer), `StudyQB-1.0.0-portable.exe`, `StudyQB-1.0.0-mac.dmg` and a Mac `.zip`.

Build locally instead: `cd desktop && npm install && npm run dist:win` (on Windows) or `npm run dist:mac` (on a Mac).

**Unsigned apps:** until you buy code-signing certificates, Windows shows "Windows protected your PC" (click *More info → Run anyway*) and macOS says the developer cannot be verified (right-click the app → *Open*, or System Settings → Privacy & Security → *Open Anyway*).

## 4. Practice mode without sign-in
Set `requireLogin: false` in `config.js` to run StudyQB as a free demo with no accounts (for example on GitHub Pages).
