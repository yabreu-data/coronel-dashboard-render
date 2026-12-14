import "dotenv/config";
import { chromium } from "playwright-core";
import pg from "pg";
import path from "node:path";

const BASE = process.argv[2] || "http://127.0.0.1:3000";
const SUPABASE = process.env.SUPABASE_URL.replace(/\/+$/, "");
const KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const stamp = Date.now();
const correo = `llam-${stamp}@coronel.local`;
const pass = "Coronel-Llam-123!";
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
    user_metadata: { full_name: "Yennifer Llam" },
  }),
});
await db.query(
  `INSERT INTO public."users" ("openId","name","email","loginMethod","role","active")
   VALUES ($1,'Yennifer Llam',$2,'supabase','admin',1)`,
  [created.id, correo]
);

// sembrar llamadas de prueba
const ahora = new Date();
const hace = dias => {
  const d = new Date(ahora);
  d.setDate(d.getDate() - dias);
  return d.toISOString();
};
const filas = [
  ["Eyvi", "903288247", hace(0), "Contactado", "Premio de cumpleaños", 1, "Se le ofreció 20% y vuelve el viernes"],
  ["Enshel Burga", "903288247", hace(0), "No contestó", "Premio de cumpleaños", 0, "No contestó. Se reintenta mañana"],
  ["Talia Vilcapoma", "916115420", hace(2), "Contactado", "2x1 en pollo", 0, "Dejó mensaje en el WhatsApp"],
  ["Cesar Augusto Ito", "970377873", hace(9), "Contactado", "Premio de cumpleaños", 1, "Vino con la promo"],
  ["Sr Carlos", "955512345", hace(0), "No contestó", "Ninguna", 0, "Buzón lleno"],
];
for (const [nombre, tel, fecha, resultado, promo, canje, nota] of filas) {
  await db.query(
    `INSERT INTO public."call_logs"
      ("clientKey","clientName","phone","callDate","outcome","promotion","promotionRedeemed","notes","createdBy")
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'Yennifer')`,
    [nombre.toLowerCase().replace(/\s+/g, "-"), nombre, tel, fecha, resultado, promo, canje, nota]
  );
}

let browser;
try {
  browser = await chromium.launch({
    executablePath: "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    headless: true,
  });
  const page = await browser.newPage({
    viewport: { width: 1200, height: 1300 },
    deviceScaleFactor: 1.6,
  });
  const errores = [];
  page.on("pageerror", e => errores.push(e.message));

  await page.goto(`${BASE}/login`, { waitUntil: "domcontentloaded" });
  await page.fill("#email", correo);
  await page.fill("#password", pass);
  await page.click('button[type="submit"]');
  await page.waitForURL(`${BASE}/`, { timeout: 60000 });
  await page.waitForSelector(".ini-hero", { timeout: 90000 });
  await page.goto(`${BASE}/?page=calls`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(4500);

  const leer = () =>
    page.evaluate(() => ({
      franja: Array.from(document.querySelectorAll(".llamadas-datos span")).map(s =>
        s.textContent.trim().replace(/\s+/g, " ")
      ),
      filtros: Array.from(document.querySelectorAll(".llamadas-filtros button")).map(b => ({
        texto: b.textContent.trim().replace(/\s+/g, " "),
        activo: b.className.includes("activo"),
      })),
      historial: document.querySelectorAll(
        ".calls-history-panel article, .calls-history-panel li, .call-log-row"
      ).length,
      vacio: Boolean(document.querySelector(".calls-empty-first")),
    }));

  const inicial = await leer();
  console.log("INICIAL:", JSON.stringify(inicial, null, 1));

  // probar el filtro "Hoy"
  const botones = await page.$$(".llamadas-filtros button");
  let hoy = null;
  for (const b of botones) {
    const t = (await b.textContent()) || "";
    if (/^Hoy/.test(t.trim())) hoy = b;
  }
  if (hoy) {
    await hoy.click();
    await page.waitForTimeout(1800);
    const trasHoy = await leer();
    console.log("TRAS FILTRO HOY:", JSON.stringify(trasHoy.filtros, null, 1));
    console.log("historial tras Hoy:", trasHoy.historial);
  }

  // probar "Sin respuesta"
  const botones2 = await page.$$(".llamadas-filtros button");
  let sinResp = null;
  for (const b of botones2) {
    const t = (await b.textContent()) || "";
    if (/Sin respuesta/.test(t)) sinResp = b;
  }
  if (sinResp) {
    await sinResp.click();
    await page.waitForTimeout(1800);
    const trasSin = await leer();
    console.log("TRAS SIN RESPUESTA:", JSON.stringify(trasSin.filtros.find(f => f.activo)));
    console.log("historial tras Sin respuesta:", trasSin.historial);
  }

  await page.screenshot({ path: path.join(OUT, `${prefijo}-llamadas-datos.png`), fullPage: true });
  console.log("errores:", errores.length ? errores.slice(0, 3) : "ninguno");
} catch (e) {
  console.error("FALLO:", e instanceof Error ? e.message : String(e));
} finally {
  await browser?.close().catch(() => undefined);
  await db.query(`DELETE FROM public."call_logs" WHERE "createdBy"='Yennifer'`).catch(() => undefined);
  await db.query(`DELETE FROM public."users" WHERE "openId"=$1`, [created.id]).catch(() => undefined);
  await admin(`/auth/v1/admin/users/${created.id}`, { method: "DELETE" }).catch(() => undefined);
  await db.end().catch(() => undefined);
}
