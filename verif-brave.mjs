import "dotenv/config";
import { chromium } from "playwright-core";
import pg from "pg";
import path from "node:path";

const BASE = process.argv[2] || "http://127.0.0.1:3000";
const SUPABASE = process.env.SUPABASE_URL.replace(/\/+$/, "");
const KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const stamp = Date.now();
const correo = `brave-${stamp}@coronel.local`;
const pass = "Coronel-Brave-123!";
const OUT = path.resolve("docs/screenshots/audit");
const BRAVE = "C:\\Program Files\\BraveSoftware\\Brave-Browser\\Application\\brave.exe";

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
    user_metadata: { full_name: "Yennifer Brave" },
  }),
});
await db.query(
  `INSERT INTO public."users" ("openId","name","email","loginMethod","role","active")
   VALUES ($1,'Yennifer Brave',$2,'supabase','admin',1)`,
  [created.id, correo]
);

let browser;
try {
  browser = await chromium.launch({ executablePath: BRAVE, headless: true });
  const page = await browser.newPage({
    viewport: { width: 542, height: 888 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
  });
  const errores = [];
  page.on("pageerror", e => errores.push(e.message));

  await page.goto(`${BASE}/login`, { waitUntil: "domcontentloaded" });
  await page.fill("#email", correo);
  await page.fill("#password", pass);
  await page.click('button[type="submit"]');
  await page.waitForURL(`${BASE}/`, { timeout: 60000 });
  await page.waitForSelector(".ini-hero", { timeout: 90000 });
  await page.goto(`${BASE}/?page=birthdays`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(4000);

  const antes = await page.evaluate(() => {
    const s = document.querySelector(".main-area");
    return {
      scrollTop: s ? Math.round(s.scrollTop) : null,
      altoContenido: s ? s.scrollHeight : null,
      altoVisible: s ? s.clientHeight : null,
    };
  });

  const btn = await page.$('button:has-text("Ver calendario")');
  if (btn) await btn.click();
  await page.waitForTimeout(2000);

  const despues = await page.evaluate(() => {
    const s = document.querySelector(".main-area");
    const p = document.querySelector(".birthday-calendar-panel");
    const b = p?.getBoundingClientRect();
    return {
      scrollTop: s ? Math.round(s.scrollTop) : null,
      panelTop: b ? Math.round(b.top) : null,
      panelVisible: b ? b.top >= -20 && b.top < window.innerHeight : false,
      textoBoton: Array.from(document.querySelectorAll("button"))
        .map(x => x.textContent?.trim())
        .find(t => /calendario/i.test(t || "")),
    };
  });

  console.log("Brave antes:", JSON.stringify(antes));
  console.log("Brave despues:", JSON.stringify(despues));
  console.log("¿se movio?", (despues.scrollTop ?? 0) > (antes.scrollTop ?? 0));
  console.log("errores:", errores.length ? errores.slice(0, 2) : "ninguno");

  await page.screenshot({ path: path.join(OUT, "brave-calendario.png"), fullPage: false });
} catch (e) {
  console.error("FALLO:", e instanceof Error ? e.message : String(e));
} finally {
  await browser?.close().catch(() => undefined);
  await db.query(`DELETE FROM public."users" WHERE "openId"=$1`, [created.id]).catch(() => undefined);
  await admin(`/auth/v1/admin/users/${created.id}`, { method: "DELETE" }).catch(() => undefined);
  await db.end().catch(() => undefined);
}
