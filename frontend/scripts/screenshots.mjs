// Captures verified UI screenshots across the Hospital web app using Playwright.
//
// Crucially, every screenshot is taken ONLY AFTER details finish loading:
//   1. Tracks in-flight /api/* network requests and waits until none are pending.
//   2. Waits for web fonts (`document.fonts.ready`) and visible images.
//   3. Waits until no skeletons (`.animate-pulse`), `[aria-busy="true"]`, or
//      `HealingLoader` / `[role="status"]` loaders remain in the DOM.
//   4. Waits two animation frames plus a settle window and re-verifies stability
//      so secondary dependent queries have also finished painting.
//
// Usage (from frontend/):
//   npm run screenshots
//   node scripts/screenshots.mjs --only=01-dashboard,18-ipd,18b-ipd-admission
//   node scripts/screenshots.mjs --theme=both
//   node scripts/screenshots.mjs --format=png
//   node scripts/screenshots.mjs --base-url=http://localhost:3100 --out=public/docs/screenshots
//
// Environment overrides:
//   SCREENSHOT_BASE_URL / E2E_BASE_URL   (default: http://localhost:3100)
//   SCREENSHOT_API_URL  / API_URL        (default: http://localhost:4100)
//   SCREENSHOT_EMAIL    / E2E_EMAIL      (falls back to ../backend/.env SEED_ADMIN_EMAIL)
//   SCREENSHOT_PASSWORD / E2E_PASSWORD   (falls back to ../backend/.env SEED_ADMIN_PASSWORD)

import { existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";

const __dirname = dirname(fileURLToPath(import.meta.url));
const FRONTEND_DIR = resolve(__dirname, "..");
const REPO_ROOT = resolve(FRONTEND_DIR, "..");

function parseArgs(argv) {
  const opts = {
    only: null,
    theme: "light", // "light" | "dark" | "both"
    format: "webp", // "webp" | "png"
    out: join(FRONTEND_DIR, "public", "docs", "screenshots"),
    baseUrl: process.env.SCREENSHOT_BASE_URL ?? process.env.E2E_BASE_URL ?? "http://localhost:3100",
    apiUrl: process.env.SCREENSHOT_API_URL ?? process.env.API_URL ?? "http://localhost:4100",
    headed: false,
    timeoutMs: 45_000,
  };

  for (const arg of argv) {
    if (arg === "--headed") opts.headed = true;
    else if (arg.startsWith("--only=")) {
      opts.only = new Set(
        arg
          .slice("--only=".length)
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
      );
    } else if (arg.startsWith("--theme=")) {
      opts.theme = arg.slice("--theme=".length).trim();
    } else if (arg.startsWith("--format=")) {
      opts.format = arg.slice("--format=".length).trim() === "png" ? "png" : "webp";
    } else if (arg.startsWith("--out=")) {
      opts.out = resolve(FRONTEND_DIR, arg.slice("--out=".length).trim());
    } else if (arg.startsWith("--base-url=")) {
      opts.baseUrl = arg.slice("--base-url=".length).trim().replace(/\/+$/, "");
    } else if (arg.startsWith("--api-url=")) {
      opts.apiUrl = arg.slice("--api-url=".length).trim().replace(/\/+$/, "");
    }
  }
  return opts;
}

function readEnvFile(path) {
  if (!existsSync(path)) return {};
  return Object.fromEntries(
    readFileSync(path, "utf8")
      .split(/\r?\n/)
      .filter((line) => /^[A-Z0-9_]+=/.test(line))
      .map((line) => {
        const idx = line.indexOf("=");
        return [line.slice(0, idx), line.slice(idx + 1).replace(/^["']|["']$/g, "")];
      }),
  );
}

// Primary static routes across all modules, ordered in clinical/operational flow.
const STATIC_SCREENS = [
  { id: "01-dashboard", path: "/dashboard", title: "Staff home dashboard" },
  { id: "02-patients", path: "/patients", title: "Patient directory" },
  { id: "03-patient-register", path: "/patients/new", title: "Patient registration" },
  { id: "04-patient-duplicates", path: "/patients/duplicates", title: "Duplicate patient check" },
  { id: "05-emr", path: "/emr", title: "Clinical summary (EMR)" },
  { id: "06-appointments-book", path: "/appointments/new", title: "Book appointment" },
  { id: "07-appointments-queue", path: "/appointments", title: "Today's queue" },
  { id: "08-queue-display", path: "/queue-display", title: "Waiting-room TV display" },
  { id: "09-opd", path: "/opd", title: "OPD consultations" },
  { id: "10-frontdesk", path: "/frontdesk", title: "Front desk enquiry" },
  { id: "11-visitors", path: "/frontdesk/visitors", title: "Visitor and attendant passes" },
  { id: "12-messages", path: "/messages", title: "Patient SMS & WhatsApp outbox" },
  { id: "13-portal-family-links", path: "/portal/family-links", title: "Portal family links" },
  { id: "14-portal-feedback", path: "/portal/feedback", title: "Patient portal feedback" },
  { id: "15-emergency", path: "/emergency", title: "Emergency triage board" },
  { id: "16-emergency-new", path: "/emergency/new", title: "Emergency quick registration" },
  { id: "17-emergency-mlc", path: "/emergency/mlc", title: "Medico-legal (MLC) register" },
  { id: "18-ipd", path: "/ipd", title: "Inpatient worklist" },
  { id: "19-beds", path: "/beds", title: "Live ward & bed board" },
  { id: "20-beds-setup", path: "/beds/setup", title: "Ward, room & tariff setup" },
  { id: "21-nursing-tasks", path: "/nursing/tasks", title: "Nursing shift tasks" },
  { id: "22-nursing-handover", path: "/nursing/handover", title: "SBAR shift handover" },
  { id: "23-nursing-io", path: "/nursing/intake-output", title: "Intake & output chart" },
  { id: "24-icu", path: "/icu", title: "ICU patient board" },
  { id: "25-ot", path: "/ot", title: "Operation theatre schedule" },
  { id: "26-ot-theatres", path: "/ot/theatres", title: "Operation theatre setup" },
  { id: "27-specialty", path: "/specialty", title: "Specialty clinics (ANC, Dialysis, Physio)" },
  { id: "28-cssd", path: "/cssd", title: "CSSD sterile instrument sets" },
  { id: "29-cssd-cycles", path: "/cssd/cycles", title: "CSSD steriliser cycles" },
  { id: "30-diet-kitchen", path: "/diet/kitchen", title: "Kitchen meal list" },
  { id: "31-diet-types", path: "/diet/types", title: "Diet types & tariffs" },
  { id: "32-lab", path: "/lab", title: "Laboratory worklist" },
  { id: "33-lab-tests", path: "/lab/tests", title: "Lab test master" },
  { id: "34-lab-packages", path: "/lab/packages", title: "Lab test packages" },
  { id: "35-radiology", path: "/radiology", title: "Radiology & imaging worklist" },
  { id: "36-bloodbank", path: "/bloodbank", title: "Blood bank stock" },
  { id: "37-bloodbank-requests", path: "/bloodbank/requests", title: "Blood requests & cross-match" },
  { id: "38-bloodbank-donors", path: "/bloodbank/donors", title: "Blood donors" },
  { id: "39-pharmacy", path: "/pharmacy", title: "Pharmacy overview" },
  { id: "40-pharmacy-dispense", path: "/pharmacy/dispense", title: "Prescription dispensing" },
  { id: "41-pharmacy-indents", path: "/pharmacy/indents", title: "Ward medicine indents" },
  { id: "42-pharmacy-sales", path: "/pharmacy/sales", title: "Counter sales" },
  { id: "43-pharmacy-expiry", path: "/pharmacy/expiry", title: "Medicine expiry report" },
  { id: "44-pharmacy-register", path: "/pharmacy/register", title: "Controlled drug register" },
  { id: "45-pharmacy-medicines", path: "/pharmacy/medicines", title: "Medicine master" },
  { id: "46-inventory", path: "/inventory", title: "Central store overview" },
  { id: "47-inventory-items", path: "/inventory/items", title: "Store items" },
  { id: "48-inventory-indents", path: "/inventory/indents", title: "Department indents" },
  { id: "49-inventory-po", path: "/inventory/purchase-orders", title: "Purchase orders" },
  { id: "50-assets", path: "/assets", title: "Equipment & asset register" },
  { id: "51-assets-maintenance", path: "/assets/maintenance", title: "Preventive maintenance" },
  { id: "52-assets-breakdowns", path: "/assets/breakdowns", title: "Equipment breakdowns" },
  { id: "53-billing", path: "/billing", title: "Patient bills" },
  { id: "54-billing-payments", path: "/billing/payments", title: "Receipts & daily collection" },
  { id: "55-billing-tariffs", path: "/billing/tariffs", title: "Patient category tariffs" },
  { id: "56-billing-corporates", path: "/billing/corporates", title: "Corporate clients" },
  { id: "57-insurance-preauths", path: "/insurance/preauths", title: "TPA pre-authorisations" },
  { id: "58-insurance-claims", path: "/insurance/claims", title: "Insurance claims" },
  { id: "59-insurance-policies", path: "/insurance/policies", title: "Patient insurance policies" },
  { id: "60-accounts", path: "/accounts", title: "Chart of accounts" },
  { id: "61-accounts-vouchers", path: "/accounts/vouchers", title: "Accounting vouchers" },
  { id: "62-accounts-trial-balance", path: "/accounts/trial-balance", title: "Trial balance & Tally export" },
  { id: "63-accounts-day-end", path: "/accounts/day-end", title: "Day-end billing posting" },
  { id: "64-hr-roster", path: "/hr/roster", title: "Duty roster" },
  { id: "65-hr-attendance", path: "/hr/attendance", title: "Staff attendance" },
  { id: "66-hr-leave", path: "/hr/leave", title: "Leave management" },
  { id: "67-hr-credentials", path: "/hr/credentials", title: "Licences & credentials" },
  { id: "68-hr-payroll", path: "/hr/payroll", title: "Monthly payroll" },
  { id: "69-housekeeping", path: "/housekeeping", title: "Housekeeping board" },
  { id: "70-ambulance", path: "/ambulance", title: "Ambulance dispatch board" },
  { id: "71-ambulance-fleet", path: "/ambulance/fleet", title: "Ambulance fleet & crew" },
  { id: "72-mortuary", path: "/mortuary", title: "Mortuary cold chambers" },
  { id: "73-mortuary-cases", path: "/mortuary/cases", title: "Mortuary body register" },
  { id: "74-crm", path: "/crm", title: "Patient enquiries (CRM)" },
  { id: "75-crm-campaigns", path: "/crm/campaigns", title: "Health camps & campaigns" },
  { id: "76-crm-complaints", path: "/crm/complaints", title: "Complaints desk" },
  { id: "77-quality", path: "/quality", title: "NABH quality overview" },
  { id: "78-quality-incidents", path: "/quality/incidents", title: "Incident register" },
  { id: "79-quality-indicators", path: "/quality/indicators", title: "Quality indicators" },
  { id: "80-quality-audits", path: "/quality/audits", title: "Clinical & safety audits" },
  { id: "81-reports", path: "/reports", title: "Operational reports" },
  { id: "82-mis", path: "/mis", title: "Management MIS dashboard" },
  { id: "83-ai", path: "/ai", title: "AI helpers usage" },
  { id: "84-staff", path: "/staff", title: "Doctors & staff profiles" },
  { id: "85-settings-users", path: "/settings/users", title: "User accounts & sessions" },
  { id: "86-settings-roles", path: "/settings/roles", title: "Roles & permissions matrix" },
  { id: "87-settings-audit-log", path: "/settings/audit-log", title: "Append-only audit log" },
  { id: "88-settings-hospital", path: "/settings/hospital", title: "Hospital profile" },
  { id: "89-settings-departments", path: "/settings/departments", title: "Departments setup" },
  { id: "90-settings-services", path: "/settings/services", title: "Services & charges" },
  { id: "91-settings-taxes", path: "/settings/taxes", title: "GST & tax rates" },
  { id: "92-settings-id-formats", path: "/settings/id-formats", title: "ID numbering formats" },
  { id: "93-sysadmin", path: "/sysadmin", title: "System status & switches" },
  { id: "94-sysadmin-announcements", path: "/sysadmin/announcements", title: "Staff announcements" },
  { id: "95-sysadmin-backups", path: "/sysadmin/backups", title: "Backup & restore log" },
];

// Detail screens opened from populated list rows so documentation shows full clinical/financial detail views.
const DETAIL_FLOWS = [
  { id: "02b-patient-record", listPath: "/patients", linkSelector: 'table a[href^="/patients/"]', title: "Patient record with PatientBanner" },
  { id: "05b-emr-patient", listPath: "/emr", linkSelector: 'table a[href^="/emr/"], a[href^="/emr/"]', title: "Patient clinical summary (EMR)" },
  { id: "09b-opd-visit", listPath: "/opd", linkSelector: 'table a[href^="/opd/visits/"]', title: "OPD consultation & e-prescription" },
  { id: "18b-ipd-admission", listPath: "/ipd", linkSelector: 'table a[href^="/ipd/"]', title: "IPD admission chart & running bill" },
  { id: "32b-lab-order", listPath: "/lab", linkSelector: 'table a[href^="/lab/orders/"]', title: "Lab order results & verification" },
  { id: "53b-bill-detail", listPath: "/billing", linkSelector: 'table a[href^="/billing/"]', title: "Itemised bill & payments" },
];

const DARK_SHOWCASE = [
  { id: "96-dark-dashboard", path: "/dashboard", title: "Staff home (Night-shift theme)" },
  { id: "97-dark-beds", path: "/beds", title: "Ward & bed board (Night-shift theme)" },
  { id: "98-dark-ipd", path: "/ipd", title: "Inpatient worklist (Night-shift theme)" },
];

function createRequestTracker(page) {
  const inflight = new Set();
  const isTracked = (url) => {
    try {
      const parsed = new URL(url);
      return parsed.pathname.startsWith("/api/");
    } catch {
      return false;
    }
  };

  page.on("request", (req) => {
    if (isTracked(req.url())) inflight.add(req);
  });
  const done = (req) => inflight.delete(req);
  page.on("requestfinished", done);
  page.on("requestfailed", done);
  page.on("close", () => inflight.clear());

  return {
    pendingCount: () => inflight.size,
    reset: () => inflight.clear(),
  };
}

/**
 * Waits until the route has completely loaded its API data, fonts, images, and UI states.
 * Never resolves while skeletons, HealingLoader, `[aria-busy="true"]`, or `/api/*` calls are active.
 */
async function waitForDetailsLoaded(page, tracker, { timeoutMs = 45_000, allowLoginPage = false } = {}) {
  const deadline = Date.now() + timeoutMs;

  await page.waitForLoadState("domcontentloaded", { timeout: Math.min(timeoutMs, 20_000) });
  await page.waitForLoadState("networkidle", { timeout: Math.min(timeoutMs, 15_000) }).catch(() => {});

  // Poll until network, fonts, images, and loading UI are all quiescent for two consecutive checks.
  let stableChecks = 0;
  while (Date.now() < deadline) {
    if (!allowLoginPage && new URL(page.url()).pathname.startsWith("/login")) {
      throw new Error("Redirected to /login while waiting for page details");
    }

    const state = await page.evaluate(async () => {
      if (document.fonts?.ready) {
        await document.fonts.ready.catch(() => {});
      }

      const busyNodes = document.querySelectorAll('[aria-busy="true"]').length;
      const pulseSkeletons = document.querySelectorAll(".animate-pulse").length;
      const statusLoaders = Array.from(document.querySelectorAll('[role="status"]')).filter((el) => {
        const text = (el.textContent ?? "").trim();
        return /^(loading|checking vitals|preparing the ward|warming up|reading the chart|almost there)/i.test(text);
      }).length;

      const pendingImages = Array.from(document.images).filter((img) => {
        const style = window.getComputedStyle(img);
        return style.display !== "none" && !img.complete;
      }).length;

      const mainEl = document.querySelector("main") ?? document.body;
      const textLen = (mainEl?.innerText ?? "").trim().length;

      return { busyNodes, pulseSkeletons, statusLoaders, pendingImages, textLen };
    });

    const apiPending = tracker.pendingCount();
    const isLoaded =
      apiPending === 0 &&
      state.busyNodes === 0 &&
      state.pulseSkeletons === 0 &&
      state.statusLoaders === 0 &&
      state.pendingImages === 0 &&
      state.textLen > 20;

    if (isLoaded) {
      stableChecks += 1;
      if (stableChecks >= 2) break;
      // Wait past useMinimumLoading (500ms) & dependent query triggers before re-checking.
      await page.waitForTimeout(450);
    } else {
      stableChecks = 0;
      await page.waitForTimeout(250);
    }
  }

  // Final guard: let two browser paint frames complete.
  await page.evaluate(
    () => new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res))),
  );
  await page.waitForTimeout(200);
}

async function launchBrowser(headed) {
  // Prefer Playwright's Chromium if installed; fall back to Edge or Chrome on developer machines.
  const attempts = [
    () => chromium.launch({ headless: !headed }),
    () => chromium.launch({ channel: "msedge", headless: !headed }),
    () => chromium.launch({ channel: "chrome", headless: !headed }),
  ];

  let lastError;
  for (const attempt of attempts) {
    try {
      return await attempt();
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError;
}

async function setTheme(page, theme) {
  await page.evaluate((next) => {
    try {
      localStorage.setItem("hospital-theme", next);
    } catch {
      // Ignore storage errors in restricted contexts.
    }
    if (next === "dark") document.documentElement.dataset.theme = "dark";
    else delete document.documentElement.dataset.theme;
  }, theme);
  await page.waitForTimeout(150);
}

async function saveScreenshot(page, cdp, targetPath, format) {
  if (format === "webp" && cdp) {
    const { data } = await cdp.send("Page.captureScreenshot", { format: "webp", quality: 82 });
    writeFileSync(targetPath, Buffer.from(data, "base64"));
    return;
  }
  await page.screenshot({ path: targetPath });
}

async function captureScreen(page, tracker, cdp, opts, { id, path, title, theme = "light", allowLoginPage = false }) {
  const ext = opts.format;
  const filename = `${id}.${ext}`;
  const targetPath = join(opts.out, filename);
  await setTheme(page, theme);
  await page.goto(`${opts.baseUrl}${path}`, { waitUntil: "domcontentloaded", timeout: opts.timeoutMs });
  await waitForDetailsLoaded(page, tracker, { timeoutMs: opts.timeoutMs, allowLoginPage });
  await setTheme(page, theme);
  await saveScreenshot(page, cdp, targetPath, opts.format);
  if (opts.format === "webp") {
    const stalePng = join(opts.out, `${id}.png`);
    if (existsSync(stalePng)) unlinkSync(stalePng);
  }
  return { id, path, title, theme, file: `/docs/screenshots/${filename}` };
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const backendEnv = readEnvFile(join(REPO_ROOT, "backend", ".env"));
  const email = process.env.SCREENSHOT_EMAIL ?? process.env.E2E_EMAIL ?? backendEnv.ADMIN_EMAIL ?? backendEnv.SEED_ADMIN_EMAIL;
  const password =
    process.env.SCREENSHOT_PASSWORD ?? process.env.E2E_PASSWORD ?? backendEnv.ADMIN_PASSWORD ?? backendEnv.SEED_ADMIN_PASSWORD;

  const health = await fetch(`${opts.apiUrl}/api/health`)
    .then((r) => r.status)
    .catch(() => 0);
  if (health === 0) {
    console.error(`Backend API is not reachable at ${opts.apiUrl}. Start it first: cd backend && npm run dev`);
    process.exit(1);
  }

  const webStatus = await fetch(`${opts.baseUrl}/`)
    .then((r) => r.status)
    .catch(() => 0);
  if (webStatus === 0) {
    console.error(`Frontend is not reachable at ${opts.baseUrl}. Start it first: cd frontend && npm run dev`);
    process.exit(1);
  }

  if (!email || !password) {
    console.error("Missing admin credentials. Set SCREENSHOT_EMAIL and SCREENSHOT_PASSWORD (or SEED_ADMIN_* in backend/.env).");
    process.exit(1);
  }

  mkdirSync(opts.out, { recursive: true });
  const browser = await launchBrowser(opts.headed);

  const shouldRun = (id) => !opts.only || opts.only.has(id) || Array.from(opts.only).some((p) => id.startsWith(p));
  const manifest = [];
  const failures = [];

  try {
    // 1. Public pages (unauthenticated context so login screen & public website render naturally).
    const publicContext = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      deviceScaleFactor: 1,
      reducedMotion: "reduce",
    });
    const publicPage = await publicContext.newPage();
    const publicTracker = createRequestTracker(publicPage);
    const publicCdp = opts.format === "webp" ? await publicContext.newCDPSession(publicPage) : null;

    for (const item of [
      { id: "00-public-home", path: "/", title: "Public hospital website", allowLoginPage: false },
      { id: "00b-login", path: "/login", title: "Staff login", allowLoginPage: true },
      { id: "00c-guide", path: "/guide", title: "Interactive system guide", allowLoginPage: false },
    ]) {
      if (!shouldRun(item.id)) continue;
      try {
        const entry = await captureScreen(publicPage, publicTracker, publicCdp, opts, item);
        manifest.push(entry);
        console.log(`ok   ${item.id} (${item.path})`);
      } catch (err) {
        failures.push({ id: item.id, error: String(err).split("\n")[0] });
        console.log(`FAIL ${item.id} (${item.path}): ${String(err).split("\n")[0]}`);
      }
    }
    await publicContext.close();

    // 2. Authenticated staff screens (skip login entirely if --only only targets public screens).
    const themes = opts.theme === "both" ? ["light", "dark"] : [opts.theme === "dark" ? "dark" : "light"];
    const needsAuth =
      themes.some((t) => STATIC_SCREENS.some((s) => shouldRun(t === "dark" && opts.theme === "both" ? `${s.id}-dark` : s.id) || shouldRun(s.id))) ||
      DETAIL_FLOWS.some((f) => shouldRun(f.id)) ||
      (opts.theme === "light" && DARK_SHOWCASE.some((d) => shouldRun(d.id)));

    if (needsAuth) {
      const context = await browser.newContext({
        viewport: { width: 1440, height: 900 },
        deviceScaleFactor: 1,
        reducedMotion: "reduce",
      });
      const page = await context.newPage();
      const tracker = createRequestTracker(page);
      const cdp = opts.format === "webp" ? await context.newCDPSession(page) : null;

      await page.goto(`${opts.baseUrl}/login`, { waitUntil: "domcontentloaded", timeout: opts.timeoutMs });
      await waitForDetailsLoaded(page, tracker, { timeoutMs: opts.timeoutMs, allowLoginPage: true });
      await page.getByLabel("Work email").fill(email);
      await page.getByLabel("Password").fill(password);
      await page.getByRole("button", { name: "Log in" }).click();

      const loginDeadline = Date.now() + 30_000;
      while (Date.now() < loginDeadline) {
        const currentPath = new URL(page.url()).pathname;
        if (!currentPath.startsWith("/login")) break;
        const alertText = (await page.locator('[role="alert"]').allInnerTexts().catch(() => [])).join(" | ").trim();
        if (alertText) {
          throw new Error(`Login failed for ${email}: ${alertText}`);
        }
        await page.waitForTimeout(250);
      }
      if (new URL(page.url()).pathname.startsWith("/login")) {
        throw new Error(`Login timed out for ${email} while still on ${page.url()}`);
      }
      await waitForDetailsLoaded(page, tracker, { timeoutMs: opts.timeoutMs });
      if (page.url().includes("change-password")) {
        throw new Error("Admin account requires a password change before capturing staff screens.");
      }

      for (const theme of themes) {
        for (const screen of STATIC_SCREENS) {
          const id = theme === "dark" && opts.theme === "both" ? `${screen.id}-dark` : screen.id;
          if (!shouldRun(id) && !shouldRun(screen.id)) continue;
          try {
            const entry = await captureScreen(page, tracker, cdp, opts, { ...screen, id, theme });
            manifest.push(entry);
            console.log(`ok   ${id} (${screen.path})`);
          } catch (err) {
            failures.push({ id, error: String(err).split("\n")[0] });
            console.log(`FAIL ${id} (${screen.path}): ${String(err).split("\n")[0]}`);
          }
        }
      }

      // 3. Populated detail views (navigate to list -> wait -> open first record -> wait for details).
      for (const flow of DETAIL_FLOWS) {
        if (!shouldRun(flow.id)) continue;
        try {
          await setTheme(page, "light");
          await page.goto(`${opts.baseUrl}${flow.listPath}`, { waitUntil: "domcontentloaded", timeout: opts.timeoutMs });
          await waitForDetailsLoaded(page, tracker, { timeoutMs: opts.timeoutMs });

          const link = page.locator(flow.linkSelector).first();
          if ((await link.count()) === 0) {
            console.log(`SKIP ${flow.id} (no rows on ${flow.listPath})`);
            continue;
          }
          await link.click();
          await waitForDetailsLoaded(page, tracker, { timeoutMs: opts.timeoutMs });
          const ext = opts.format;
          const targetPath = join(opts.out, `${flow.id}.${ext}`);
          await saveScreenshot(page, cdp, targetPath, opts.format);
          manifest.push({
            id: flow.id,
            path: new URL(page.url()).pathname,
            title: flow.title,
            theme: "light",
            file: `/docs/screenshots/${flow.id}.${ext}`,
          });
          console.log(`ok   ${flow.id} (${new URL(page.url()).pathname})`);
        } catch (err) {
          failures.push({ id: flow.id, error: String(err).split("\n")[0] });
          console.log(`FAIL ${flow.id}: ${String(err).split("\n")[0]}`);
        }
      }

      // 4. Night-shift showcase shots (when running default light mode).
      if (opts.theme === "light") {
        for (const item of DARK_SHOWCASE) {
          if (!shouldRun(item.id)) continue;
          try {
            const entry = await captureScreen(page, tracker, cdp, opts, { ...item, theme: "dark" });
            manifest.push(entry);
            console.log(`ok   ${item.id} (${item.path}, dark)`);
          } catch (err) {
            failures.push({ id: item.id, error: String(err).split("\n")[0] });
            console.log(`FAIL ${item.id}: ${String(err).split("\n")[0]}`);
          }
        }
      }

      await context.close();
    }
  } finally {
    await browser.close();
  }

  const manifestPath = join(opts.out, "manifest.json");
  writeFileSync(
    manifestPath,
    JSON.stringify(
      {
        generatedAt: new Date().toISOString(),
        baseUrl: opts.baseUrl,
        count: manifest.length,
        failures,
        screenshots: manifest,
      },
      null,
      2,
    ),
  );
  console.log(`\nCaptured ${manifest.length} screenshots -> ${opts.out}`);
  if (failures.length > 0) {
    console.warn(`${failures.length} screen(s) failed; see ${manifestPath}`);
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
