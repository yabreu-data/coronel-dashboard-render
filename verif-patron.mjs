import "dotenv/config";
import { chromium } from "playwright-core";
import pg from "pg";
import path from "node:path";
import { pathToFileURL } from "node:url";

const BASE = process.argv[2] || "http://127.0.0.1:3000";
const SUPABASE = process.env.SUPABASE_URL.replace(/\/+$/, "");
const KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const stamp = Date.now();
const correo = `pat-${stamp}@coronel.local`;
const pass = "Coronel-Pat-123!";
const OUT = path.resolve("docs/screenshots/audit");
const prefijo = BASE.includes("onrender") ? "prod" : "loc";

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
    email: correo,
    password: pass,
    email_confirm: true,
    user_metadata: { full_name: "Yennifer Pat" },
  }),
});
await db.query(
  `INSERT INTO public."users" ("openId","name","email","loginMethod","role","active")
   VALUES ($1,'Yennifer Pat',$2,'supabase','admin',1)`,
  [created.id, correo]
);

let browser;
try {
  browser = await chromium.launch({
    executablePath: "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    headless: true,
  });
  const page = await browser.newPage({
    viewport: { width: 1280, height: 1000 },
    deviceScaleFactor: 2,
  });
  await page.goto(`${BASE}/login`, { waitUntil: "domcontentloaded" });
  await page.fill("#email", correo);
  await page.fill("#password", pass);
  await page.click('button[type="submit"]');
  await page.waitForURL(`${BASE}/`, { timeout: 60000 });
  await page.waitForSelector(".ini-hero", { timeout: 90000 });
  await page.waitForTimeout(2800);

  const estilo = await page.evaluate(() => {
    const c = document.querySelector(".content");
    if (!c) return null;
    const s = getComputedStyle(c, "::before");
    return { opacidad: s.opacity, tamano: s.backgroundSize, mezcla: s.mixBlendMode };
  });
  console.log("patron:", JSON.stringify(estilo));

  // desplazar a una zona con fondo vacío para verlo bien
  await page.evaluate(() => {
    const s = document.querySelector(".main-area");
    if (s) s.scrollTop = 950;
  });
  await page.waitForTimeout(700);
  await page.screenshot({
    path: path.join(OUT, `${prefijo}-patron-vista.png`),
    fullPage: false,
  });
  console.log("captura lista");
} catch (e) {
  console.error("FALLO:", e instanceof Error ? e.message : String(e));
} finally {
  await browser?.close().catch(() => undefined);
  await db.query(`DELETE FROM public."users" WHERE "openId"=$1`, [created.id]).catch(() => undefined);
  await admin(`/auth/v1/admin/users/${created.id}`, { method: "DELETE" }).catch(() => undefined);
  await db.end().catch(() => undefined);
}
