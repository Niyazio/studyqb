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

- **Users & access** — add students one by one or import a CSV; set role (student / instructor / institute manager), institute, batch, student plan, access-until date and company limit; suspend, extend, reset passwords, bulk actions, export.
- **Institutes** — an institute buys an *institute plan* with a number of student seats. Its manager signs in to the **Institute panel** (same `/admin` address) to add and manage only their own students, up to the seat limit. Institute students get access while the institute's plan is active.
- **Plan requests** — when access ends, a student (or institute manager) chooses a plan inside StudyQB and sends a request with their payment reference. Approve it after you receive the payment: the payment is recorded and access is given automatically.
- **Plans & pricing** — separate *Student plans* and *Institute plans*: duration, practice companies per student, seats (institutes), price, on/off. The student price list is pre-loaded; institute plans are created by the admin.
- **Payments** — record payments for students or institutes (UPI, cash, bank transfer…); choosing a plan gives or extends access.
- **Settings** — organisation name, currency, support contact, payment instructions, and whether students may create their own account (off by default).
- **Activity log** — who did what, when.

Prices are never shown publicly: the sign-in page shows no prices, and plans appear only to a signed-in user whose access has ended or ends within 7 days. There is no free trial.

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
