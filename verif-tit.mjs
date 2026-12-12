import "dotenv/config";
import { chromium } from "playwright-core";
import pg from "pg";
import path from "node:path";
const BASE = "http://127.0.0.1:3000";
const S = process.env.SUPABASE_URL.replace(/\/+$/,"");
const K = process.env.SUPABASE_SERVICE_ROLE_KEY;
const correo = `tit-${Date.now()}@coronel.local`;
const pass = "Coronel-Tit-123!";
const OUT = "docs/screenshots/audit";
const admin = (p,o={}) => fetch(`${S}${p}`,{...o,headers:{apikey:K,Authorization:`Bearer ${K}`,"Content-Type":"application/json",...(o.headers??{})}}).then(r=>r.json());
const db = new pg.Client({connectionString:process.env.DATABASE_URL,ssl:{rejectUnauthorized:false}});
await db.connect();
const u = await admin("/auth/v1/admin/users",{method:"POST",body:JSON.stringify({email:correo,password:pass,email_confirm:true,user_metadata:{full_name:"Tit QA"}})});
await db.query(`INSERT INTO public."users" ("openId","name","email","loginMethod","role","active") VALUES ($1,'Yennifer Tit',$2,'supabase','admin',1)`,[u.id,correo]);
const b = await chromium.launch({executablePath:"C:\\Program Files\\BraveSoftware\\Brave-Web\\Application\\brave.exe",headless:true}).catch(() => chromium.launch({executablePath:"C:\\Program Files\\BraveSoftware\\Brave-Browser\\Application\\brave.exe",headless:true}));
const pg1 = await b.newPage({viewport:{width:1100,height:1000},deviceScaleFactor:2});
await pg1.goto(`${BASE}/login`,{waitUntil:"domcontentloaded"});
await pg1.fill("#email",correo); await pg1.fill("#password",pass);
await pg1.click('button[type="submit"]');
await pg1.waitForURL(`${BASE}/`,{timeout:60000});
await pg1.waitForSelector(".ini-hero",{timeout:90000});
await pg1.goto(`${BASE}/?page=birthdays`,{waitUntil:"domcontentloaded"});
await pg1.waitForTimeout(4000);
const r = await pg1.evaluate(() => {
  const h = document.querySelector(".birthday-page-intro h2");
  const s = h?.querySelector(".titular-suave");
  return {
    completo: h?.textContent?.trim().replace(/\s+/g," "),
    colorPrincipal: h ? getComputedStyle(h).color : null,
    colorSuave: s ? getComputedStyle(s).color : null,
  };
});
console.log(JSON.stringify(r,null,1));
const el = await pg1.$(".birthday-page-intro");
if (el) await el.screenshot({path: path.join(OUT,"cumple-titular.png")});
await b.close();
await db.query(`DELETE FROM public."users" WHERE "openId"=$1`,[u.id]);
await admin(`/auth/v1/admin/users/${u.id}`,{method:"DELETE"});
await db.end();
