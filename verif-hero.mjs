import "dotenv/config";
import { chromium } from "playwright-core";
import pg from "pg";
import path from "node:path";
const BASE = "http://127.0.0.1:3000";
const S = process.env.SUPABASE_URL.replace(/\/+$/,"");
const K = process.env.SUPABASE_SERVICE_ROLE_KEY;
const correo = `hero-${Date.now()}@coronel.local`;
const pass = "Coronel-Hero-123!";
const admin = (p,o={}) => fetch(`${S}${p}`,{...o,headers:{apikey:K,Authorization:`Bearer ${K}`,"Content-Type":"application/json",...(o.headers??{})}}).then(r=>r.json());
const db = new pg.Client({connectionString:process.env.DATABASE_URL,ssl:{rejectUnauthorized:false}});
await db.connect();
const u = await admin("/auth/v1/admin/users",{method:"POST",body:JSON.stringify({email:correo,password:pass,email_confirm:true,user_metadata:{full_name:"Yennifer Hero"}})});
await db.query(`INSERT INTO public."users" ("openId","name","email","loginMethod","role","active") VALUES ($1,'Yennifer Hero',$2,'supabase','admin',1)`,[u.id,correo]);
const b = await chromium.launch({executablePath:"C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",headless:true});
const pg1 = await b.newPage({viewport:{width:1280,height:1200},deviceScaleFactor:2});
const errores = []; pg1.on("pageerror", e => errores.push(e.message));
await pg1.goto(`${BASE}/login`,{waitUntil:"domcontentloaded"});
await pg1.fill("#email",correo); await pg1.fill("#password",pass);
await pg1.click('button[type="submit"]');
await pg1.waitForURL(`${BASE}/`,{timeout:60000});
await pg1.waitForSelector(".ini-hero",{timeout:90000});
await pg1.goto(`${BASE}/?page=birthdays`,{waitUntil:"domcontentloaded"});
await pg1.waitForTimeout(4200);
const r = await pg1.evaluate(() => {
  const intro = document.querySelector(".birthday-page-intro");
  const flot = document.querySelector(".floating-tools");
  const s = intro ? getComputedStyle(intro) : null;
  return {
    heroConFoto: s ? s.backgroundImage.includes("banda") : false,
    alto: intro ? Math.round(intro.getBoundingClientRect().height) : null,
    titularBlanco: intro ? getComputedStyle(intro.querySelector("h2")).color : null,
    flotantes: flot ? getComputedStyle(flot).display : "no existe",
  };
});
console.log(JSON.stringify(r,null,1));
await pg1.screenshot({path:path.join("docs/screenshots/audit","loc-cumple-hero.png"),fullPage:false});
console.log("errores:", errores.length ? errores.slice(0,2) : "ninguno");
await b.close();
await db.query(`DELETE FROM public."users" WHERE "openId"=$1`,[u.id]);
await admin(`/auth/v1/admin/users/${u.id}`,{method:"DELETE"});
await db.end();
