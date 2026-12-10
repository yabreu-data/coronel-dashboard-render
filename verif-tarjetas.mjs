import "dotenv/config";
import { chromium } from "playwright-core";
import pg from "pg";
import path from "node:path";

const BASE = process.argv[2] || "http://127.0.0.1:3000";
const SUPABASE = process.env.SUPABASE_URL.replace(/\/+$/, "");
const KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const stamp = Date.now();
const correo = `tar-${stamp}@coronel.local`;
const pass = "Coronel-Tar-123!";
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
    user_metadata: { full_name: "Yennifer Tar" },
  }),
});
await db.query(
  `INSERT INTO public."users" ("openId","name","email","loginMethod","role","active")
   VALUES ($1,'Yennifer Tar',$2,'supabase','admin',1)`,
  [created.id, correo]
);

let browser;
try {
  browser = await chromium.launch({
    executablePath: "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    headless: true,
  });
  const page = await browser.newPage({
    viewport: { width: 1280, height: 1200 },
    deviceScaleFactor: 2,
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
  await page.waitForTimeout(4200);

  const info = await page.evaluate(() => {
    const tarjetas = Array.from(document.querySelectorAll(".bw-card"));
    const primera = tarjetas[0];
    const pal = primera?.querySelector(".party-pal");
    const hoy = document.querySelector(".bw-card.is-birthday-today");
    const r = el => {
      if (!el) return null;
      const b = el.getBoundingClientRect();
      return { w: Math.round(b.width), h: Math.round(b.height) };
    };
    return {
      total: tarjetas.length,
      hayTarjetaHoy: Boolean(hoy),
      tarjeta: r(primera),
      muneco: r(pal),
      munecoPosicion: pal ? getComputedStyle(pal).position : null,
      fichaFecha: r(primera?.querySelector(".bw-date")),
    };
  });
  console.log(JSON.stringify(info, null, 1));

  await page.screenshot({
    path: path.join(OUT, `${prefijo}-cumple-tarjetas.png`),
    fullPage: true,
  });
  console.log("errores:", errores.length ? errores.slice(0, 2) : "ninguno");
} catch (e) {
  console.error("FALLO:", e instanceof Error ? e.message : String(e));
} finally {
  await browser?.close().catch(() => undefined);
  await db.query(`DELETE FROM public."users" WHERE "openId"=$1`, [created.id]).catch(() => undefined);
  await admin(`/auth/v1/admin/users/${created.id}`, { method: "DELETE" }).catch(() => undefined);
  await db.end().catch(() => undefined);
}
