import "dotenv/config";
import { chromium } from "playwright-core";
import pg from "pg";
import path from "node:path";

const BASE = process.argv[2] || "http://127.0.0.1:3000";
const PAGINA = process.argv[3] || "birthdays";
const SUPABASE = process.env.SUPABASE_URL.replace(/\/+$/, "");
const KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const stamp = Date.now();
const correo = `cap-${stamp}@coronel.local`;
const pass = "Coronel-Cap-123!";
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
    user_metadata: { full_name: "Yennifer Cap" },
  }),
});
await db.query(
  `INSERT INTO public."users" ("openId","name","email","loginMethod","role","active")
   VALUES ($1,'Yennifer Cap',$2,'supabase','admin',1)`,
  [created.id, correo]
);

let browser;
try {
  browser = await chromium.launch({
    executablePath: "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    headless: true,
  });

  const escritorio = await browser.newPage({
    viewport: { width: 1280, height: 1200 },
    deviceScaleFactor: 2,
  });
  const errores = [];
  escritorio.on("pageerror", e => errores.push(e.message));

  await escritorio.goto(`${BASE}/login`, { waitUntil: "domcontentloaded" });
  await escritorio.fill("#email", correo);
  await escritorio.fill("#password", pass);
  await escritorio.click('button[type="submit"]');
  await escritorio.waitForURL(`${BASE}/`, { timeout: 60000 });
  await escritorio.waitForSelector(".ini-hero", { timeout: 90000 });
  await escritorio.goto(`${BASE}/?page=${PAGINA}`, { waitUntil: "domcontentloaded" });
  await escritorio.waitForTimeout(4000);

  await escritorio.screenshot({
    path: path.join(OUT, `${prefijo}-${PAGINA}-escritorio.png`),
    fullPage: true,
  });

  const info = await escritorio.evaluate(() => {
    const contar = sel => document.querySelectorAll(sel).length;
    return {
      intro: Boolean(document.querySelector(".birthday-page-intro")),
      tarjetas: contar(".birthday-card, .birthday-item, .cumple-card"),
      clasesTarjetas: Array.from(
        document.querySelectorAll("[class*='birthday']")
      )
        .slice(0, 18)
        .map(e => e.className)
        .filter((v, i, a) => a.indexOf(v) === i),
    };
  });
  console.log(JSON.stringify(info, null, 1));

  const celular = await browser.newPage({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
  });
  await celular.goto(`${BASE}/login`, { waitUntil: "domcontentloaded" });
  await celular.fill("#email", correo);
  await celular.fill("#password", pass);
  await celular.click('button[type="submit"]');
  await celular.waitForURL(`${BASE}/`, { timeout: 60000 });
  await celular.waitForSelector(".ini-hero", { timeout: 90000 });
  await celular.goto(`${BASE}/?page=${PAGINA}`, { waitUntil: "domcontentloaded" });
  await celular.waitForTimeout(3500);
  await celular.screenshot({
    path: path.join(OUT, `${prefijo}-${PAGINA}-celular.png`),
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
