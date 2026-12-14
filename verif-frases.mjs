import "dotenv/config";
import { chromium } from "playwright-core";
import pg from "pg";
import path from "node:path";
const BASE = "http://127.0.0.1:3000";
const S = process.env.SUPABASE_URL.replace(/\/+$/,"");
const K = process.env.SUPABASE_SERVICE_ROLE_KEY;
const correo = `fr-${Date.now()}@coronel.local`;
const pass = "Coronel-Fr-123!";
const OUT = "docs/screenshots/audit";
const admin = (p,o={}) => fetch(`${S}${p}`,{...o,headers:{apikey:K,Authorization:`Bearer ${K}`,"Content-Type":"application/json",...(o.headers??{})}}).then(r=>r.json());
const db = new pg.Client({connectionString:process.env.DATABASE_URL,ssl:{rejectUnauthorized:false}});
await db.connect();
const u = await admin("/auth/v1/admin/users",{method:"POST",body:JSON.stringify({email:correo,password:pass,email_confirm:true,user_metadata:{full_name:"Fr QA"}})});
await db.query(`INSERT INTO public."users" ("openId","name","email","loginMethod","role","active") VALUES ($1,'Yennifer Fr',$2,'supabase','admin',1)`,[u.id,correo]);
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
const r = await pg1.evaluate(() => {
  const panel = document.querySelector(".clientes-frases");
  const frases = Array.from(document.querySelectorAll(".clientes-frase")).map(f => ({
    texto: f.querySelector(".frase-texto")?.textContent,
    n: f.querySelector("b")?.textContent,
    tipo: f.className.includes("mal") ? "queja" : "elogio",
  }));
  return { alto: panel ? Math.round(panel.getBoundingClientRect().height) : null, frases };
});
console.log(JSON.stringify(r,null,1));
const el = await pg1.$(".clientes-frases");
if (el) await el.screenshot({path: path.join(OUT,"clientes-frases.png")});
console.log("errores:", errores.length ? errores.slice(0,2) : "ninguno");
await b.close();
await db.query(`DELETE FROM public."users" WHERE "openId"=$1`,[u.id]);
await admin(`/auth/v1/admin/users/${u.id}`,{method:"DELETE"});
await db.end();
