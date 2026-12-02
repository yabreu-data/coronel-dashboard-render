import "dotenv/config";
import { chromium } from "playwright-core";
import pg from "pg";
import path from "node:path";

const BASE = "http://127.0.0.1:3000";
const SUPABASE = process.env.SUPABASE_URL.replace(/\/+$/, "");
const KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const stamp = Date.now();
const email = `party-${stamp}@coronel.local`;
const password = "Coronel-Party-123!";
const OUT = path.resolve("docs/screenshots/audit");

const admin = (p, options = {}) =>
  fetch(`${SUPABASE}${p}`, {
    ...options,
    headers: {
      apikey: KEY,
      Authorization: `Bearer ${KEY}`,
      "Content-Type": "application/json",
      ...(options.headers ?? {}),
    },
  }).then(r => r.json());

const db = new pg.Client({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
});
await db.connect();
const created = await admin("/auth/v1/admin/users", {
  method: "POST",
  body: JSON.stringify({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: "Party QA" },
  }),
});
await db.query(
  `INSERT INTO public."users" ("openId","name","email","loginMethod","role","active")
   VALUES ($1,'Yennifer Party',$2,'supabase','admin',1)`,
  [created.id, email]
);

let browser;
try {
  browser = await chromium.launch({
    executablePath: "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    headless: true,
  });

  const login = async page => {
    await page.goto(`${BASE}/login`, { waitUntil: "networkidle" });
    await page.fill("#email", email);
    await page.fill("#password", password);
    await page.click('button[type="submit"]');
    await page.waitForURL(`${BASE}/`, { timeout: 60000 });
    await page.waitForSelector(".command-center", { timeout: 90000 });
    await page.waitForTimeout(2500);
  };

  const errors = [];

  const desktop = await browser.newPage({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 2 });
  desktop.on("pageerror", e => errors.push(e.message));
  await login(desktop);
  const banner = desktop.locator(".today-birthday-banner");
  await banner.screenshot({ path: `${OUT}/fiesta-banner-desktop.png` });
  console.log("svg presente:", await desktop.locator(".birthday-art").count());
  console.log("texto de motivo eliminado:", (await desktop.locator(".today-birthday-gift").count()) === 0);

  const mobile = await browser.newPage({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 3,
    isMobile: true,
  });
  mobile.on("pageerror", e => errors.push(e.message));
  await login(mobile);
  await mobile.waitForTimeout(600);
  await mobile.locator(".today-birthday-banner").screenshot({ path: `${OUT}/fiesta-banner-mobile.png` });

  console.log("errores:", errors.length ? errors : "ninguno");
} catch (error) {
  console.error("FALLO:", error instanceof Error ? error.message : String(error));
} finally {
  await browser?.close().catch(() => undefined);
  await db.query(`DELETE FROM public."users" WHERE "openId"=$1`, [created.id]).catch(() => undefined);
  await admin(`/auth/v1/admin/users/${created.id}`, { method: "DELETE" }).catch(() => undefined);
  await db.end().catch(() => undefined);
}
