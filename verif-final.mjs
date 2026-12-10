import "dotenv/config";
import { chromium } from "playwright-core";
import pg from "pg";
import path from "node:path";

const BASE = process.argv[2] || "http://127.0.0.1:3000";
const SUPABASE = process.env.SUPABASE_URL.replace(/\/+$/, "");
const KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const stamp = Date.now();
const correo = `fin-${stamp}@coronel.local`;
const pass = "Coronel-Fin-123!";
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
    user_metadata: { full_name: "Yennifer Fin" },
  }),
});
await db.query(
  `INSERT INTO public."users" ("openId","name","email","loginMethod","role","active")
   VALUES ($1,'Yennifer Fin',$2,'supabase','admin',1)`,
  [created.id, correo]
);

let browser;
try {
  browser = await chromium.launch({
    executablePath: "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    headless: true,
  });

  const pagina = await browser.newPage({
    viewport: { width: 1280, height: 1400 },
    deviceScaleFactor: 1.4,
  });
  const errores = [];
  pagina.on("pageerror", e => errores.push(e.message));

  await pagina.goto(`${BASE}/login`, { waitUntil: "domcontentloaded" });
  await pagina.fill("#email", correo);
  await pagina.fill("#password", pass);
  await pagina.click('button[type="submit"]');
  await pagina.waitForURL(`${BASE}/`, { timeout: 60000 });
  await pagina.waitForSelector(".ini-hero", { timeout: 90000 });
  await pagina.waitForTimeout(3200);

  const estado = await pagina.evaluate(() => ({
    hero: Boolean(document.querySelector(".ini-hero")),
    titular: document.querySelector(".ini-titular")?.textContent?.trim().slice(0, 50),
    accesos: document.querySelectorAll(".overview-accesos button").length,
    turno: document.querySelectorAll(".turno-fila").length,
    motivos: document.querySelectorAll(".motivo").length,
    fichas: document.querySelectorAll(".cliente-ficha").length,
    banda: Boolean(document.querySelector(".inicio-banda")),
    hayPulse: Boolean(document.querySelector(".pulse-card")),
    hayDatos: Boolean(document.querySelector(".overview-datos")),
  }));
  console.log(JSON.stringify(estado, null, 1));

  await pagina.screenshot({
    path: path.join(OUT, `${prefijo}-final-inicio.png`),
    fullPage: true,
  });
  console.log("errores:", errores.length ? errores.slice(0, 3) : "ninguno");
} catch (e) {
  console.error("FALLO:", e instanceof Error ? e.message : String(e));
} finally {
  await browser?.close().catch(() => undefined);
  await db.query(`DELETE FROM public."users" WHERE "openId"=$1`, [created.id]).catch(() => undefined);
  await admin(`/auth/v1/admin/users/${created.id}`, { method: "DELETE" }).catch(() => undefined);
  await db.end().catch(() => undefined);
}
