import "dotenv/config";
import { chromium } from "playwright-core";
import pg from "pg";
import path from "node:path";

const BASE = process.argv[2] || "http://127.0.0.1:3000";
const SUPABASE = process.env.SUPABASE_URL.replace(/\/+$/, "");
const KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const stamp = Date.now();
const correo = `aire-${stamp}@coronel.local`;
const pass = "Coronel-Aire-123!";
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
    user_metadata: { full_name: "Yennifer Aire" },
  }),
});
await db.query(
  `INSERT INTO public."users" ("openId","name","email","loginMethod","role","active")
   VALUES ($1,'Yennifer Aire',$2,'supabase','admin',1)`,
  [created.id, correo]
);

let browser;
try {
  browser = await chromium.launch({
    executablePath: "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    headless: true,
  });

  for (const [ancho, alto, etiqueta] of [
    [1440, 1100, "escritorio"],
    [390, 844, "celular"],
  ]) {
    const pagina = await browser.newPage({
      viewport: { width: ancho, height: alto },
      deviceScaleFactor: 2,
      isMobile: etiqueta === "celular",
      hasTouch: etiqueta === "celular",
    });
    await pagina.goto(`${BASE}/login`, { waitUntil: "domcontentloaded" });
    await pagina.fill("#email", correo);
    await pagina.fill("#password", pass);
    await pagina.click('button[type="submit"]');
    await pagina.waitForURL(`${BASE}/`, { timeout: 60000 });
    await pagina.waitForSelector(".command-center", { timeout: 90000 });
    await pagina.waitForTimeout(2800);

    const medidas = await pagina.evaluate(() => {
      const hero = document.querySelector(".command-center");
      const saludo = document.querySelector(".command-greeting");
      if (!hero || !saludo) return null;
      const h = hero.getBoundingClientRect();
      const s = saludo.getBoundingClientRect();
      return {
        margenIzquierdo: Math.round(s.left - h.left),
        margenSuperior: Math.round(s.top - h.top),
        tipografia: getComputedStyle(saludo).fontFamily.split(",")[0],
      };
    });
    console.log(`${etiqueta}:`, JSON.stringify(medidas));

    await pagina.screenshot({
      path: path.join(OUT, `${prefijo}-aire-${etiqueta}.png`),
      fullPage: false,
    });
    await pagina.close();
  }
} catch (e) {
  console.error("FALLO:", e instanceof Error ? e.message : String(e));
} finally {
  await browser?.close().catch(() => undefined);
  await db.query(`DELETE FROM public."users" WHERE "openId"=$1`, [created.id]).catch(() => undefined);
  await admin(`/auth/v1/admin/users/${created.id}`, { method: "DELETE" }).catch(() => undefined);
  await db.end().catch(() => undefined);
}
