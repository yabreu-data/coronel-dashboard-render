import "dotenv/config";
import { chromium } from "playwright-core";
import pg from "pg";
import path from "node:path";
const BASE = "http://127.0.0.1:3000";
const S = process.env.SUPABASE_URL.replace(/\/+$/,"");
const K = process.env.SUPABASE_SERVICE_ROLE_KEY;
const correo = `cli2-${Date.now()}@coronel.local`;
const pass = "Coronel-Cli2-123!";
const OUT = "docs/screenshots/audit";
const admin = (p,o={}) => fetch(`${S}${p}`,{...o,headers:{apikey:K,Authorization:`Bearer ${K}`,"Content-Type":"application/json",...(o.headers??{})}}).then(r=>r.json());
const db = new pg.Client({connectionString:process.env.DATABASE_URL,ssl:{rejectUnauthorized:false}});
await db.connect();
const u = await admin("/auth/v1/admin/users",{method:"POST",body:JSON.stringify({email:correo,password:pass,email_confirm:true,user_metadata:{full_name:"Cli2 QA"}})});
await db.query(`INSERT INTO public."users" ("openId","name","email","loginMethod","role","active") VALUES ($1,'Yennifer Cli2',$2,'supabase','admin',1)`,[u.id,correo]);
const b = await chromium.launch({executablePath:"C:\\Program Files\\BraveSoftware\\Brave-Browser\\Application\\brave.exe",headless:true});
const pg1 = await b.newPage({viewport:{width:1180,height:1200},deviceScaleFactor:2});
const errores=[]; pg1.on("pageerror",e=>errores.push(e.message));
await pg1.goto(`${BASE}/login`,{waitUntil:"domcontentloaded"});
await pg1.fill("#email",correo); await pg1.fill("#password",pass);
await pg1.click('button[type="submit"]');
await pg1.waitForURL(`${BASE}/`,{timeout:60000});
await pg1.waitForSelector(".ini-hero",{timeout:90000});
await pg1.goto(`${BASE}/?page=clients`,{waitUntil:"domcontentloaded"});
await pg1.waitForTimeout(4200);
const r = await pg1.evaluate(() => {
  const muñecos = document.querySelectorAll(".clients-birthday-panel .party-pal");
  const tabs = document.querySelector(".clients-segments");
  const activo = tabs?.querySelector("button.active, button.is-active, button[aria-pressed='true']");
  const accion = document.querySelector(".clients-row-action");
  return {
    munecosEnCumples: muñecos.length,
    barraBlanca: tabs ? getComputedStyle(tabs).backgroundColor : null,
    activoTexto: activo ? activo.textContent.trim().slice(0,20) : null,
    activoFondo: activo ? getComputedStyle(activo).backgroundColor : null,
    botonLlamar: accion ? { texto: accion.textContent.trim().slice(0,16), fondo: getComputedStyle(accion).backgroundColor } : null,
  };
});
console.log(JSON.stringify(r,null,1));
await pg1.screenshot({path: path.join(OUT,"clientes-nuevo.png"), fullPage: true});
console.log("errores:", errores.length ? errores.slice(0,2) : "ninguno");
await b.close();
await db.query(`DELETE FROM public."users" WHERE "openId"=$1`,[u.id]);
await admin(`/auth/v1/admin/users/${u.id}`,{method:"DELETE"});
await db.end();
