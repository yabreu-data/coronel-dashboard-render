import "dotenv/config";
import { chromium } from "playwright-core";
import pg from "pg";
import path from "node:path";

const BASE = process.argv[2] || "http://127.0.0.1:3000";
const SUPABASE = process.env.SUPABASE_URL.replace(/\/+$/, "");
const KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const stamp = Date.now();
const correo = `nav-${stamp}@coronel.local`;
const pass = "Coronel-Nav-123!";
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
    user_metadata: { full_name: "Yennifer Nav" },
  }),
});
await db.query(
  `INSERT INTO public."users" ("openId","name","email","loginMethod","role","active")
   VALUES ($1,'Yennifer Nav',$2,'supabase','admin',1)`,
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

  const barra = await page.$(".sidebar");
  if (barra) {
    await barra.screenshot({ path: path.join(OUT, `${prefijo}-nav-detalle.png`) });
  }

  const detalles = await page.evaluate(() => {
    const tomar = (sel, props) => {
      const el = document.querySelector(sel);
      if (!el) return null;
      const s = getComputedStyle(el);
      return Object.fromEntries(props.map(p => [p, s[p]]));
    };
    const pie = document.querySelector(".sidebar-foot, .sidebar-footer, .side-foot");
    const pieTexto = pie
      ? Array.from(pie.querySelectorAll("*"))
          .filter(e => e.children.length === 0 && e.textContent?.trim())
          .slice(0, 4)
          .map(e => ({
            clase: e.className,
            texto: e.textContent.trim().slice(0, 40),
            color: getComputedStyle(e).color,
            tamano: getComputedStyle(e).fontSize,
          }))
      : null;
    return {
      tagline: tomar(".brand-tagline", ["color", "fontSize", "letterSpacing"]),
      taglineAntes: (() => {
        const el = document.querySelector(".brand-tagline");
        if (!el) return null;
        const s = getComputedStyle(el, "::before");
        return { contenido: s.content, ancho: s.width, fondo: s.backgroundColor };
      })(),
      etiquetaSeccion: tomar(".nav-section-label", ["color", "fontSize", "letterSpacing"]),
      itemActivo: tomar(".nav-item.active", ["color", "backgroundColor", "fontSize"]),
      itemNormal: tomar(".nav-item:not(.active)", ["color", "fontSize"]),
      flechaActivo: tomar(".nav-item.active .nav-arrow", ["color", "display"]),
      estado: tomar(".sidebar-status, .connection-status, .status-dot", ["color"]),
      pie,
      pieTexto,
      logoTamano: (() => {
        const el = document.querySelector(".sidebar-logo");
        if (!el) return null;
        const r = el.getBoundingClientRect();
        return { ancho: Math.round(r.width), alto: Math.round(r.height) };
      })(),
    };
  });
  console.log(JSON.stringify(detalles, null, 1));
} catch (e) {
  console.error("FALLO:", e instanceof Error ? e.message : String(e));
} finally {
  await browser?.close().catch(() => undefined);
  await db.query(`DELETE FROM public."users" WHERE "openId"=$1`, [created.id]).catch(() => undefined);
  await admin(`/auth/v1/admin/users/${created.id}`, { method: "DELETE" }).catch(() => undefined);
  await db.end().catch(() => undefined);
}
