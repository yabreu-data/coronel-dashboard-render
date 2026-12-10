import "dotenv/config";
import { chromium } from "playwright-core";
import pg from "pg";
import path from "node:path";

const BASE = process.argv[2] || "http://127.0.0.1:3000";
const SUPABASE = process.env.SUPABASE_URL.replace(/\/+$/, "");
const KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const stamp = Date.now();
const correo = `btn-${stamp}@coronel.local`;
const pass = "Coronel-Btn-123!";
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
    user_metadata: { full_name: "Yennifer Btn" },
  }),
});
await db.query(
  `INSERT INTO public."users" ("openId","name","email","loginMethod","role","active")
   VALUES ($1,'Yennifer Btn',$2,'supabase','admin',1)`,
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
    deviceScaleFactor: 3,
  });
  await page.goto(`${BASE}/login`, { waitUntil: "domcontentloaded" });
  await page.fill("#email", correo);
  await page.fill("#password", pass);
  await page.click('button[type="submit"]');
  await page.waitForURL(`${BASE}/`, { timeout: 60000 });
  await page.waitForSelector(".ini-hero", { timeout: 90000 });
  await page.waitForTimeout(2800);

  const datos = await page.evaluate(() => {
    const btn = document.querySelector(".sidebar-collapse");
    const barra = document.querySelector(".sidebar");
    const num = document.querySelector(".turno-num");
    const fila = document.querySelector(".turno-fila");
    const svg = btn?.querySelector("svg");
    const r = (el) => {
      if (!el) return null;
      const b = el.getBoundingClientRect();
      return { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height) };
    };
    return {
      boton: r(btn),
      barra: r(barra),
      icono: svg ? { color: getComputedStyle(svg).stroke, w: svg.getBoundingClientRect().width } : null,
      botonFondo: btn ? getComputedStyle(btn).backgroundColor : null,
      botonVisible: btn ? getComputedStyle(btn).display : null,
      numeroX: num ? Math.round(num.getBoundingClientRect().x) : null,
      filaX: fila ? Math.round(fila.getBoundingClientRect().x) : null,
      numeroAlineacion: num ? getComputedStyle(num).textAlign : null,
    };
  });
  console.log(JSON.stringify(datos, null, 1));

  // recorte del menú arriba, donde vive el botón
  await page.screenshot({
    path: path.join(OUT, `${prefijo}-boton.png`),
    clip: { x: 0, y: 0, width: 330, height: 240 },
  });
  // recorte del turno
  const panel = await page.$(".turno-lista");
  if (panel) {
    await panel.screenshot({ path: path.join(OUT, `${prefijo}-turno.png`) });
  }
} catch (e) {
  console.error("FALLO:", e instanceof Error ? e.message : String(e));
} finally {
  await browser?.close().catch(() => undefined);
  await db.query(`DELETE FROM public."users" WHERE "openId"=$1`, [created.id]).catch(() => undefined);
  await admin(`/auth/v1/admin/users/${created.id}`, { method: "DELETE" }).catch(() => undefined);
  await db.end().catch(() => undefined);
}
