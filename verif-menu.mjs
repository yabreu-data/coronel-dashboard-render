import "dotenv/config";
import { chromium } from "playwright-core";
import pg from "pg";
import path from "node:path";

const BASE = process.argv[2] || "http://127.0.0.1:3000";
const SUPABASE = process.env.SUPABASE_URL.replace(/\/+$/, "");
const KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const stamp = Date.now();
const correo = `menu-${stamp}@coronel.local`;
const pass = "Coronel-Menu-123!";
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
    user_metadata: { full_name: "Yennifer Menu" },
  }),
});
await db.query(
  `INSERT INTO public."users" ("openId","name","email","loginMethod","role","active")
   VALUES ($1,'Yennifer Menu',$2,'supabase','admin',1)`,
  [created.id, correo]
);

let browser;
try {
  browser = await chromium.launch({
    executablePath: "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    headless: true,
  });

  const pagina = await browser.newPage({
    viewport: { width: 1280, height: 1000 },
    deviceScaleFactor: 2,
  });
  const errores = [];
  pagina.on("pageerror", e => errores.push(e.message));

  await pagina.goto(`${BASE}/login`, { waitUntil: "domcontentloaded" });
  await pagina.fill("#email", correo);
  await pagina.fill("#password", pass);
  await pagina.click('button[type="submit"]');
  await pagina.waitForURL(`${BASE}/`, { timeout: 60000 });
  await pagina.waitForSelector(".ini-hero", { timeout: 90000 });
  await pagina.waitForTimeout(2800);

  const datos = await pagina.evaluate(() => {
    const barra = document.querySelector(".sidebar");
    const activo = document.querySelector(".nav-item.active");
    const badge = document.querySelector(".nav-badge");
    const colapsar = document.querySelector(".sidebar-collapse");
    return {
      fondoBarra: barra ? getComputedStyle(barra).backgroundColor : null,
      activoFondo: activo ? getComputedStyle(activo).backgroundColor : null,
      activoColor: activo ? getComputedStyle(activo).color : null,
      radialBadge: badge ? getComputedStyle(badge).backgroundColor : null,
      colapsarFondo: colapsar ? getComputedStyle(colapsar).backgroundColor : null,
      colapsarRadio: colapsar ? getComputedStyle(colapsar).borderRadius : null,
    };
  });
  console.log(JSON.stringify(datos, null, 1));

  // solo la franja del menú
  const barra = await pagina.$(".sidebar");
  if (barra) {
    await barra.screenshot({ path: path.join(OUT, `${prefijo}-menu.png`) });
  }
  await pagina.screenshot({
    path: path.join(OUT, `${prefijo}-menu-completo.png`),
    fullPage: false,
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
