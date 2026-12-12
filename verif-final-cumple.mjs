import "dotenv/config";
import { chromium } from "playwright-core";
import pg from "pg";
import path from "node:path";
const BASE = "http://127.0.0.1:3000";
const S = process.env.SUPABASE_URL.replace(/\/+$/,"");
const K = process.env.SUPABASE_SERVICE_ROLE_KEY;
const correo = `fin-${Date.now()}@coronel.local`;
const pass = "Coronel-Fin-123!";
const OUT = path.join("docs/screenshots/audit");
const admin = (p,o={}) => fetch(`${S}${p}`,{...o,headers:{apikey:K,Authorization:`Bearer ${K}`,"Content-Type":"application/json",...(o.headers??{})}}).then(r=>r.json());
const db = new pg.Client({connectionString:process.env.DATABASE_URL,ssl:{rejectUnauthorized:false}});
await db.connect();
const u = await admin("/auth/v1/admin/users",{method:"POST",body:JSON.stringify({email:correo,password:pass,email_confirm:true,user_metadata:{full_name:"Fin QA"}})});
await db.query(`INSERT INTO public."users" ("openId","name","email","loginMethod","role","active") VALUES ($1,'Yennifer Fin',$2,'supabase','admin',1)`,[u.id,correo]);
const b = await chromium.launch({executablePath:"C:\\Program Files\\BraveSoftware\\Brave-Browser\\Application\\brave.exe",headless:true});
const pg1 = await b.newPage({viewport:{width:900,height:1200},deviceScaleFactor:2});
const errores=[]; pg1.on("pageerror",e=>errores.push(e.message));
await pg1.goto(`${BASE}/login`,{waitUntil:"domcontentloaded"});
await pg1.fill("#email",correo); await pg1.fill("#password",pass);
await pg1.click('button[type="submit"]');
await pg1.waitForURL(`${BASE}/`,{timeout:60000});
await pg1.waitForSelector(".ini-hero",{timeout:90000});
await pg1.goto(`${BASE}/?page=birthdays`,{waitUntil:"domcontentloaded"});
await pg1.waitForTimeout(4000);
const datos = await pg1.evaluate(() => {
  const card = document.querySelector(".bw-card");
  const pal = card?.querySelector(".party-pal");
  const acts = card?.querySelector(".bw-actions");
  const cmd = document.querySelector(".birthday-command");
  const cr = card?.getBoundingClientRect(), pr = pal?.getBoundingClientRect(), ar = acts?.getBoundingClientRect();
  return {
    insightVisible: cmd ? getComputedStyle(cmd).display : "no existe",
    munecoALaDerecha: (cr && pr) ? (pr.right > cr.right - 80) : null,
    botonesAbajo: (cr && ar) ? (ar.top > cr.top + cr.height * 0.45) : null,
    patron: getComputedStyle(document.querySelector(".content"), "::before").opacity,
    tituloProtocolo: document.querySelector(".birthday-playbook h3")?.textContent?.trim().slice(0,52),
  };
});
console.log(JSON.stringify(datos,null,1));
const c = await pg1.$(".bw-card"); if (c) await c.screenshot({path: path.join(OUT,"cumple-tarjeta-nueva.png")});
await pg1.screenshot({path: path.join(OUT,"cumple-final.png"), fullPage: false});
console.log("errores:", errores.length ? errores.slice(0,2) : "ninguno");
await b.close();
await db.query(`DELETE FROM public."users" WHERE "openId"=$1`,[u.id]);
await admin(`/auth/v1/admin/users/${u.id}`,{method:"DELETE"});
await db.end();
