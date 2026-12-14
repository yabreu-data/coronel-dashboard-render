import "dotenv/config";
import { chromium } from "playwright-core";
import pg from "pg";
import path from "node:path";
const BASE = "http://127.0.0.1:3000";
const S = process.env.SUPABASE_URL.replace(/\/+$/,"");
const K = process.env.SUPABASE_SERVICE_ROLE_KEY;
const correo = `pc-${Date.now()}@coronel.local`;
const pass = "Coronel-Pc-123!";
const OUT = "docs/screenshots/audit";
const admin = (p,o={}) => fetch(`${S}${p}`,{...o,headers:{apikey:K,Authorization:`Bearer ${K}`,"Content-Type":"application/json",...(o.headers??{})}}).then(r=>r.json());
const db = new pg.Client({connectionString:process.env.DATABASE_URL,ssl:{rejectUnauthorized:false}});
await db.connect();
const u = await admin("/auth/v1/admin/users",{method:"POST",body:JSON.stringify({email:correo,password:pass,email_confirm:true,user_metadata:{full_name:"Pc QA"}})});
await db.query(`INSERT INTO public."users" ("openId","name","email","loginMethod","role","active") VALUES ($1,'Yennifer Pc',$2,'supabase','admin',1)`,[u.id,correo]);
const b = await chromium.launch({executablePath:"C:\\Program Files\\BraveSoftware\\Brave-Browser\\Application\\brave.exe",headless:true});
const pg1 = await b.newPage({viewport:{width:1200,height:1200},deviceScaleFactor:2});
const errores=[]; pg1.on("pageerror",e=>errores.push(e.message));
await pg1.goto(`${BASE}/login`,{waitUntil:"domcontentloaded"});
await pg1.fill("#email",correo); await pg1.fill("#password",pass);
await pg1.click('button[type="submit"]');
await pg1.waitForURL(`${BASE}/`,{timeout:60000});
await pg1.waitForSelector(".ini-hero",{timeout:90000});
await pg1.goto(`${BASE}/?page=clients`,{waitUntil:"domcontentloaded"});
await pg1.waitForTimeout(4200);
const panel = await pg1.$(".clients-birthday-panel");
if (panel) await panel.screenshot({path: path.join(OUT,"clientes-cumple-panel.png")});
const info = await pg1.evaluate(() => {
  const p = document.querySelector(".clients-birthday-panel");
  if (!p) return null;
  const filas = Array.from(p.querySelectorAll("button, a")).map(e => ({
    clase: e.className.toString().slice(0,32),
    texto: e.textContent.trim().replace(/\s+/g," ").slice(0,34),
  }));
  return { alto: Math.round(p.getBoundingClientRect().height), controles: filas.slice(0,8) };
});
console.log(JSON.stringify(info,null,1));
console.log("errores:", errores.length ? errores.slice(0,2) : "ninguno");
await b.close();
await db.query(`DELETE FROM public."users" WHERE "openId"=$1`,[u.id]);
await admin(`/auth/v1/admin/users/${u.id}`,{method:"DELETE"});
await db.end();
