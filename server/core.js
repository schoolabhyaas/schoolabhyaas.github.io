// Abhyaas class site: Supabase Edge Function "api" (the site itself is on GitHub Pages).
// Nothing private is written in this file: accounts, passwords and scores live only in the database.
// - Students cannot change passwords. Only the admin can, at /__admin.
// - The admin sees every account (name, user ID, password), the sign-in log and everyone's scores,
//   and can rename, change passwords, block, add and delete accounts.
// - Accounts, the sign-in log and scores are kept in the Supabase table public.kv (key -> text).
// - A sign-in lasts at most 3 hours. The browser keeps the sign-in token and sends it in the x-aa-token header.

let SECRET = null;   // made once and kept in the database (key "secret"), so it never appears in any code
const HOURS = 3;
const COOKIE = "aa_session";
const MAX_RESULTS = 3000;      // kept per account
const MAX_LOG_SHOWN = 400;     // sign-ins listed on the admin page

// Accounts as they start. After the first visit they live in Netlify Blobs, and the admin changes them there.
// Accounts (names and passwords) live only in the database (key "users"); nothing private is written in this code.
function defaultUsers() { return {}; }

// ---------- helpers ----------
const enc = new TextEncoder();
const hex = buf => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, "0")).join("");
let STORE = null;
async function loadSecret() {
  if (SECRET) return SECRET;
  let v = null;
  try { v = await STORE.get("secret"); } catch (e) {}
  if (!v) {
    const b = new Uint8Array(32); crypto.getRandomValues(b); v = hex(b);
    await STORE.set("secret", v);
    try { v = (await STORE.get("secret")) || v; } catch (e) {}
  }
  SECRET = v; return v;
}
async function hmac(text) {
  await loadSecret();
  const key = await crypto.subtle.importKey("raw", enc.encode(SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return hex(await crypto.subtle.sign("HMAC", key, enc.encode(text)));
}
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const normal = name => String(name || "").trim().toLowerCase().replace(/\s+/g, "").replace(/^(roll)0+(?=\d)/, "$1");   // "Roll05" -> "roll5"
const display = id => id.replace(/^roll/, "Roll").replace(/^./, c => c.toUpperCase());                               // roll5 -> Roll5
const validId = id => /^[a-z][a-z0-9._-]{1,30}$/.test(id);
const when = iso => { try { return new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }).format(new Date(iso)); } catch (e) { return iso; } };
const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" } });
// The browser page reads x-aa-redirect and moves to that page itself (a real redirect cannot cross from the API to the site).
const redirect = (to, extra = {}) => new Response(JSON.stringify({ redirect: to }), { status: 200, headers: { "x-aa-redirect": to, "Content-Type": "application/json", "Cache-Control": "no-store", ...extra } });

// Key-value store on the Supabase table public.kv, with the same calls the site used on Netlify Blobs.
export function kvStore(sb) {
  const like = p => p.replace(/[\\%_]/g, "\\$&") + "%";
  return {
    async all(prefix) {   // every key and value that starts with the prefix, in one query per 1000 rows
      const out = {};
      for (let from = 0; ; from += 1000) {
        const { data, error } = await sb.from("kv").select("key,value").like("key", like(prefix)).order("key").range(from, from + 999);
        if (error) throw error;
        for (const d of data) out[d.key] = d.value;
        if (data.length < 1000) return out;
      }
    },
    async get(key, opt) {
      const { data, error } = await sb.from("kv").select("value").eq("key", key).maybeSingle();
      if (error) throw error;
      if (!data) return null;
      return opt && opt.type === "json" ? JSON.parse(data.value) : data.value;
    },
    async set(key, value) { const { error } = await sb.from("kv").upsert({ key, value: String(value), updated_at: new Date().toISOString() }); if (error) throw error; },
    async setJSON(key, value) { return this.set(key, JSON.stringify(value)); },
    async getMany(keys) {
      const out = {};
      for (let i = 0; i < keys.length; i += 100) {
        const { data, error } = await sb.from("kv").select("key,value").in("key", keys.slice(i, i + 100));
        if (error) throw error;
        for (const d of data) out[d.key] = d.value;
      }
      return out;
    },
    async delete(key) { const { error } = await sb.from("kv").delete().eq("key", key); if (error) throw error; },
    async list({ prefix }) {
      const blobs = [];
      for (let from = 0; ; from += 1000) {
        const { data, error } = await sb.from("kv").select("key").like("key", like(prefix)).order("key").range(from, from + 999);
        if (error) throw error;
        for (const d of data) blobs.push({ key: d.key });
        if (data.length < 1000) break;
      }
      return { blobs };
    },
  };
}
// School accounts (Roll no., Class, Teacher, Admin) share the key "users". Each Google / GitHub / email account has its
// own key "acct/<id>", so many students can sign up at the same moment without overwriting each other.
const SSO_SEEN = Symbol("sso");
async function loadUsers(store) {
  const [saved, sso] = await Promise.all([store.get("users", { type: "json" }), store.all("acct/")]);
  const users = { ...(saved || {}) }, seen = {};
  for (const [key, value] of Object.entries(sso)) { const id = key.slice(5); seen[id] = value; users[id] = { ...JSON.parse(value), sso: true }; }
  Object.defineProperty(users, SSO_SEEN, { value: seen });
  return users;
}
async function saveUsers(store, users) {
  const school = {}, seen = users[SSO_SEEN] || {}, jobs = [];
  for (const [id, u] of Object.entries(users)) {
    if (!u.sso) { school[id] = u; continue; }
    const text = JSON.stringify({ ...u, sso: undefined });
    if (text !== seen[id]) jobs.push(store.set("acct/" + id, text));
  }
  for (const id of Object.keys(seen)) if (!users[id]) jobs.push(store.delete("acct/" + id));
  if (!Object.keys(school).length) throw new Error("no school accounts");   // never wipe the accounts by mistake
  jobs.push(store.setJSON("users", school));
  await Promise.all(jobs);
}
// Google / GitHub / email sign-in: Supabase checks the token, then the person gets an Abhyaas account.
// New ones wait ("pending") until the admin approves them; until then they can practise but not see classmates.
let VERIFY = null;
export function setVerifier(fn) { VERIFY = fn; }
const KNOWN = new Map();
async function ssoSession(token) {
  const hit = KNOWN.get(token);
  if (hit && hit.until > Date.now()) return hit.id;
  const user = VERIFY ? await VERIFY(token) : null;
  if (!user || !user.id) return null;
  const id = "u" + user.id.replace(/-/g, "").slice(0, 12);
  if (!(await STORE.get("acct/" + id))) {
    const m = user.user_metadata || {};
    const name = String(m.full_name || m.name || m.user_name || String(user.email || "Student").split("@")[0]).replace(/\s+/g, " ").trim().slice(0, 60) || "Student";
    await STORE.setJSON("acct/" + id, { name, role: "student", blocked: false, pending: true, email: String(user.email || "").slice(0, 120), via: String(user.app_metadata?.provider || "email").slice(0, 20), created: new Date().toISOString() });
  }
  let exp = 0; try { exp = JSON.parse(atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))).exp * 1000; } catch (e) {}
  if (KNOWN.size > 2000) KNOWN.clear();
  KNOWN.set(token, { id, until: Math.min(Date.now() + 5 * 60e3, exp) });
  return id;
}

function passwordMatches(id, account, typed) {
  if (!account || account.sso || !account.password || typeof typed !== "string") return false;
  if (typed === account.password) return true;
  // A student's starting password (Roll5) works in small or capital letters.
  return /^roll\d+$/.test(id) && account.password === display(id) && typed.toLowerCase() === account.password.toLowerCase();
}

async function logSignIn(store, id, status, request) {
  if (!store) return;
  const who = String(id || "?").replace(/[^a-z0-9._-]/g, "").slice(0, 24) || "?";
  const ua = (request.headers.get("user-agent") || "");
  const device = /iPad/.test(ua) ? "iPad" : /iPhone/.test(ua) ? "iPhone" : /Android/.test(ua) ? "Android" : /Mac OS X/.test(ua) ? "Mac" : /Windows/.test(ua) ? "Windows" : /CrOS/.test(ua) ? "Chromebook" : /Linux/.test(ua) ? "Linux" : "Other";
  try { await store.set("signin/" + new Date().toISOString() + "|" + who + "|" + status + "|" + device, "1"); } catch (e) {}
}

// ---------- session ----------
async function makeToken(id) {
  const body = id + "." + (Date.now() + HOURS * 3600 * 1000);
  return body + "." + (await hmac(body));
}
async function readSession(request) {
  const t = request.headers.get("x-aa-token") || "";
  if (!t) return null;
  const parts = t.split(".");
  if (parts.length !== 3) return null;
  if (t.startsWith("eyJ")) return ssoSession(t);
  const [id, exp, sig] = parts;
  if (!id || Number(exp) < Date.now()) return null;
  if ((await hmac(id + "." + exp)) !== sig) return null;
  return id;
}
const cookie = (value, clear) => (clear ? "clear" : value);   // sent to the browser in the x-aa-token header
const safeNext = n => (typeof n === "string" && n.startsWith("/") && !n.startsWith("//") && !n.startsWith("/__login") && !n.startsWith("/__logout") && !n.startsWith("/__api")) ? n : "/";

// ---------- page frame ----------
const ICON = `<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 40 40'%3E%3Crect width='40' height='40' rx='9' fill='%2312283f'/%3E%3Cpath d='M6 11c5-1.5 9.5-.8 13 2v18c-3.5-2.5-8-3-13-1.6z' fill='%23ffd25c'/%3E%3Cpath d='M34 11c-5-1.5-9.5-.8-13 2v18c3.5-2.5 8-3 13-1.6z' fill='%23ffd25c'/%3E%3C/svg%3E">`;
const BOOK = `<svg viewBox="0 0 40 40" width="38" height="38" aria-hidden="true"><rect width="40" height="40" rx="10" fill="#ffd25c"/><path d="M8 12c4.5-1.3 8.5-.7 11.5 1.8v16c-3-2.2-7-2.7-11.5-1.4z" fill="#12283f"/><path d="M32 12c-4.5-1.3-8.5-.7-11.5 1.8v16c3-2.2 7-2.7 11.5-1.4z" fill="#12283f"/></svg>`;
const BASE_CSS = `*{box-sizing:border-box}html,body{margin:0;min-height:100%}
body{font-family:Rubik,system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif;color:#fff;background-color:#320d2d;background-image:radial-gradient(circle at 20% 0%,#6e1e57 0,transparent 55%),radial-gradient(circle at 100% 100%,#4a1240 0,transparent 50%);background-attachment:fixed;min-height:100vh}
.center{min-height:100vh;display:flex;align-items:center;justify-content:center;padding:24px}
.card{width:100%;max-width:400px;background:rgba(56,20,50,.92);border:1px solid rgba(255,255,255,.14);border-radius:20px;padding:30px 28px;box-shadow:0 20px 60px rgba(0,0,0,.35)}
.brand{display:flex;align-items:center;gap:10px;font-weight:700;font-size:1.15rem;margin-bottom:22px}
h1{font-size:1.55rem;margin:0 0 6px}p.sub{margin:0 0 22px;color:#e9cde1;font-size:.95rem;line-height:1.45}
label{display:block;font-size:.88rem;color:#e9cde1;margin:14px 0 6px}
input,select{width:100%;font:inherit;font-size:1.05rem;padding:12px 14px;border-radius:11px;border:1px solid rgba(255,255,255,.22);background:rgba(0,0,0,.25);color:#fff;outline:none}
select option{color:#000}input:focus,select:focus{border-color:#ffd25c;box-shadow:0 0 0 3px rgba(255,210,92,.25)}
.pw{position:relative}.pw input{padding-right:52px}
.eye{position:absolute;right:6px;top:50%;transform:translateY(-50%);width:40px;height:40px;border:0;border-radius:9px;background:transparent;color:#e9cde1;cursor:pointer;display:grid;place-items:center}
.eye:hover{background:rgba(255,255,255,.1);color:#fff}.eye svg{width:22px;height:22px}
.go{display:block;width:100%;margin-top:22px;padding:13px;border:0;border-radius:12px;background:#ffd25c;color:#320d2d;font:inherit;font-weight:700;font-size:1.05rem;cursor:pointer;text-align:center;text-decoration:none}
.go:hover{background:#ffdd80}
.err{background:rgba(235,74,96,.22);border:1px solid rgba(255,164,179,.5);color:#ffd0d7;border-radius:10px;padding:10px 12px;font-size:.92rem;margin-bottom:6px}
.ok{background:rgba(26,197,138,.18);border:1px solid rgba(135,245,187,.5);color:#bff7da;border-radius:10px;padding:10px 12px;font-size:.92rem;margin-bottom:6px}
.links{display:flex;justify-content:space-between;gap:10px;margin-top:20px;font-size:.92rem}
.links a,a.lnk{color:#ffe198;text-decoration:none}.links a:hover,a.lnk:hover{text-decoration:underline}
.help{margin:22px 0 0;padding-top:14px;border-top:1px solid rgba(255,255,255,.12);color:#dcbcd2;font-size:.85rem;line-height:1.45;text-align:center}`;
const EYE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></svg>';
const EYE_OFF = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 3l18 18"/><path d="M10.6 5.1A10.8 10.8 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-3.2 4.1M6.6 6.6A17 17 0 0 0 2 12s3.5 7 10 7a10 10 0 0 0 5.4-1.6"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/></svg>';
const EYE_JS = `<script>document.querySelectorAll('.eye').forEach(function(b){b.addEventListener('click',function(){var i=b.parentNode.querySelector('input');var s=i.type==='password';i.type=s?'text':'password';b.setAttribute('aria-label',s?'Hide password':'Show password');b.setAttribute('aria-pressed',s);b.innerHTML=s?b.dataset.hide:b.dataset.show;i.focus();});});</script>`;
const pwField = (name, label, auto) => `<label for="${name}">${label}</label><div class="pw"><input id="${name}" name="${name}" type="password" autocomplete="${auto}" required><button type="button" class="eye" aria-label="Show password" aria-pressed="false" data-show='${EYE}' data-hide='${EYE_OFF}'>${EYE}</button></div>`;

function page(title, body, { status = 200, css = "", wide = false } = {}) {
  const html = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)} · Abhyaas</title><meta name="theme-color" content="#122131"><meta name="robots" content="noindex">${ICON}
<style>${BASE_CSS}${css}</style></head><body>${wide ? body : `<div class="center"><main class="card"><div class="brand">${BOOK}Abhyaas</div>${body}</main></div>`}${EYE_JS}</body></html>`;
  return new Response(html, { status, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });
}

function loginPage(next, error, status = 200, typed = "") {
  return page("Sign in", `<h1>Sign in</h1><p class="sub">Enter your username and password.</p>
${error ? `<div class="err" role="alert">${esc(error)}</div>` : ""}
<form method="post" action="/__login"><input type="hidden" name="next" value="${esc(next)}">
<label for="username">Username</label><input id="username" name="username" value="${esc(typed)}" placeholder="Username" autocomplete="username" autocapitalize="none" autocorrect="off" spellcheck="false" required ${typed ? "" : "autofocus"}>
${pwField("password", "Password", "current-password")}
<button class="go" type="submit">Sign in</button></form>`, { status });
}

// ---------- hub (after sign-in) ----------
const HUB_CSS = `.hub{max-width:880px;margin:0 auto;padding:40px 22px 30px}
.top{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:34px}
.top .brand{margin:0}.who{display:flex;align-items:center;gap:14px;font-size:.95rem;color:#d0dbe6}
.hello{font-size:2rem;margin:0 0 6px}.hint{color:#d0dbe6;margin:0 0 26px}
.tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:18px}
.tile{display:block;padding:26px 24px;border-radius:20px;text-decoration:none;color:#fff;border:1px solid rgba(255,255,255,.16);background:rgba(25,40,56,.85);transition:transform .15s,border-color .15s}
.tile:hover{transform:translateY(-3px);border-color:#ffd25c}
.tile .tag{display:inline-block;font-size:.78rem;font-weight:700;letter-spacing:.04em;padding:5px 10px;border-radius:999px;background:#ffd25c;color:#122131;margin-bottom:14px}
.tile h2{margin:0 0 8px;font-size:1.45rem}.tile p{margin:0;color:#d0dbe6;line-height:1.45}
.tile.ncert .tag{background:#9be7c4}.tile.admin .tag{background:#f3a6c8}
.foot{margin-top:34px;text-align:center;color:#bfccd9;font-size:.85rem}`;
function hubPage(id, account) {
  const admin = account.role === "admin";
  return page("Home", `<div class="hub"><div class="top"><div class="brand">${BOOK}Abhyaas</div><div class="who">👤 ${esc(account.name)} <a class="lnk" href="/__logout">Sign out</a></div></div>
<h1 class="hello">Hi, ${esc(account.name)}!</h1><p class="hint">Welcome. What would you like to do today?</p>
<div class="tiles">
<a class="tile" href="/"><span class="tag">ABHYAAS</span><h2>Quizzes</h2><p>Physics, Chemistry, Biology and Maths chapter tests, practice and class quiz.</p></a>
${admin ? `<a class="tile admin" href="/__admin"><span class="tag">ADMIN</span><h2>Admin panel</h2><p>Accounts and passwords, sign-ins, everyone's scores.</p></a>` : ""}
</div></div>`, { css: HUB_CSS, wide: true });
}

function accountPage(id, account) {
  const note = account.pending ? "Your account is waiting for the school admin. You can practise now. The class leaderboard opens after the admin approves you."
    : account.sso ? "" : "Forgot your password or want a new one? Ask the admin.";
  return page("Profile", `<h1>${esc(account.name)}</h1><p class="sub" style="margin:-2px 0 18px">${account.sso ? esc(account.email) : "User ID: " + esc(display(id))}</p>
<a class="go" href="/">Home</a><div class="links"><a href="/choose-role.html">Switch role</a>${account.role === "admin" ? '<a href="/__admin">Admin panel</a>' : ""}<a href="/__logout">Sign out</a></div>
${note ? `<p class="sub" style="margin:18px 0 0;font-size:.9rem">${note}</p>` : ""}`, { css: ".card form button[type=submit]{width:100%;margin-top:18px;padding:12px;border-radius:11px;background:#ffd25c;color:#122131;border:0;cursor:pointer;font:inherit;font-weight:700}" });
}

// ---------- admin panel ----------
const ADMIN_CSS = `.wrap{max-width:1200px;margin:0 auto;padding:26px 20px 60px}
.top{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:22px;flex-wrap:wrap}.top .brand{margin:0}
.nav{display:flex;gap:16px;flex-wrap:wrap;font-size:.92rem}
.stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:12px;margin:0 0 22px}
.stat{background:rgba(56,20,50,.85);border:1px solid rgba(255,255,255,.14);border-radius:14px;padding:14px 16px}.stat b{display:block;font-size:1.6rem}.stat span{color:#e9cde1;font-size:.85rem}
section.box{background:rgba(56,20,50,.88);border:1px solid rgba(255,255,255,.14);border-radius:18px;padding:20px;margin-bottom:22px}
section.box h2{margin:0 0 4px;font-size:1.2rem}section.box p.note{margin:0 0 14px;color:#dcbcd2;font-size:.88rem}
.scroll{overflow-x:auto}
table{width:100%;border-collapse:collapse;font-size:.9rem}th,td{text-align:left;padding:8px 10px;border-bottom:1px solid rgba(255,255,255,.1);white-space:nowrap;vertical-align:middle}
th{color:#ffe198;font-weight:600;font-size:.8rem;text-transform:uppercase;letter-spacing:.03em;position:sticky;top:0;background:#3a1434}
td input,td select{padding:7px 9px;font-size:.9rem;border-radius:8px;min-width:120px}td input[name=name]{min-width:190px}td input.pwin{min-width:150px;font-family:ui-monospace,Menlo,monospace}
.pill{display:inline-block;padding:3px 9px;border-radius:999px;font-size:.78rem;font-weight:700}
.p-ok{background:#1f6b4f;color:#c9f7e1}.p-bad{background:#7b2335;color:#ffd0d7}.hostck{display:inline-flex;gap:4px;align-items:center;font-size:.78rem;margin-top:4px;white-space:nowrap}td .hostck input{width:auto;min-width:0}.p-role{background:#5a2a6a;color:#f1d7ff}.p-warn{background:#7a5a12;color:#ffe9b0}
.btn{font:inherit;font-size:.85rem;font-weight:600;padding:7px 12px;border-radius:9px;border:1px solid rgba(255,255,255,.25);background:rgba(255,255,255,.08);color:#fff;cursor:pointer}
.btn:hover{background:rgba(255,255,255,.16)}.btn.y{background:#ffd25c;color:#320d2d;border-color:#ffd25c}.btn.r{border-color:#ff9aac;color:#ffc3ce}
.row{display:flex;gap:10px;flex-wrap:wrap;align-items:end}.row label{margin:0 0 4px}.row>div{flex:1;min-width:160px}
.msg{margin-bottom:16px}.inline{display:inline}.filters{display:flex;gap:10px;flex-wrap:wrap;margin-bottom:12px}.filters select{width:auto;min-width:180px;padding:8px 10px;font-size:.9rem}
.muted{color:#cfaec6}.tall{max-height:520px;overflow:auto}`;
function pct(r) { return r.total ? Math.round((r.score / r.total) * 100) : 0; }
function adminPage(adminId, users, log, results, message, isError, extras = "", coins = {}) {
  const ids = Object.keys(users).sort((a, b) => {
    const ra = users[a].role, rb = users[b].role, order = { admin: 0, class: 1, teacher: 1, student: 2 };
    if (!!users[a].pending !== !!users[b].pending) return users[a].pending ? -1 : 1;
    if (ra !== rb) return order[ra] - order[rb];
    const na = +(a.match(/\d+$/) || [0])[0], nb = +(b.match(/\d+$/) || [0])[0];
    return na - nb || a.localeCompare(b);
  });
  const last = {}, count = {};
  for (const e of log) if (e.status === "ok") { count[e.id] = (count[e.id] || 0) + 1; if (!last[e.id] || e.time > last[e.id]) last[e.id] = e.time; }
  const tests = {}, avg = {};
  for (const r of results) { if (r.source === "QOTD") continue; tests[r.user] = (tests[r.user] || 0) + 1; avg[r.user] = (avg[r.user] || 0) + pct(r); }
  const today = new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
  const signedToday = new Set(log.filter(e => e.status === "ok" && new Date(new Date(e.time).getTime() + 5.5 * 3600e3).toISOString().slice(0, 10) === today).map(e => e.id)).size;

  const userRows = ids.map(id => {
    const u = users[id], self = id === adminId;
    return `<tr><td><b>${u.sso ? esc(u.email || "No email") + `<br><span class="muted">${esc(u.via)}</span>` : esc(display(id))}</b>${u.pending ? `<br><form method="post" action="/__admin" class="inline"><input type="hidden" name="action" value="approve"><input type="hidden" name="id" value="${esc(id)}"><button class="btn y" type="submit">Approve</button></form>` : ""}${u.role === "student" ? `<br><a class="lnk" href="/__admin/student?id=${esc(id)}" style="font-size:.82rem">Report card</a>` : ""}</td>
<td><form method="post" action="/__admin" class="inline" id="f-${esc(id)}"><input type="hidden" name="action" value="save"><input type="hidden" name="id" value="${esc(id)}"><input name="name" value="${esc(u.name)}" aria-label="Name of ${esc(display(id))}"></form></td>
<td>${u.sso ? '<span class="muted">Own login</span>' : `<input form="f-${esc(id)}" class="pwin" name="password" value="${esc(u.password)}" aria-label="Password of ${esc(display(id))}">`}</td>
<td>${u.sso ? `<select form="f-${esc(id)}" name="role" aria-label="Role of ${esc(u.name)}"><option value="student">student</option><option value="teacher"${u.role === "teacher" ? " selected" : ""}>teacher</option></select>` : `<span class="pill p-role">${esc(u.role)}</span>`}${u.role !== "class" ? `<br><label class="hostck" title="Can host a Live Quiz"><input type="checkbox" form="f-${esc(id)}" name="host"${canHost({ ...u, blocked: false }) ? " checked" : ""}> 🎮 Can host</label>` : ""}</td>
<td>${u.blocked ? '<span class="pill p-bad">Blocked</span>' : u.pending ? '<span class="pill p-warn">Waiting</span>' : '<span class="pill p-ok">Active</span>'}</td>
<td class="muted">${last[id] ? esc(when(last[id])) : "never"}</td><td>${count[id] || 0}</td><td>${tests[id] || 0}</td><td>${tests[id] ? Math.round(avg[id] / tests[id]) + "%" : "–"}</td><td>${u.role === "student" ? `<b>🪙 ${coins[id] ?? 0}</b>` : "–"}</td>
<td><button class="btn y" form="f-${esc(id)}" type="submit">Save</button>
${self ? "" : `<form method="post" action="/__admin" class="inline"><input type="hidden" name="action" value="${u.blocked ? "unblock" : "block"}"><input type="hidden" name="id" value="${esc(id)}"><button class="btn" type="submit">${u.blocked ? "Unblock" : "Block"}</button></form>`}
${u.role === "student" || u.role === "teacher" ? `<form method="post" action="/__admin" class="inline" onsubmit="return confirm('Delete this account and all its scores?')"><input type="hidden" name="action" value="delete"><input type="hidden" name="id" value="${esc(id)}"><button class="btn r" type="submit">Delete</button></form>` : ""}</td></tr>`;
  }).join("");

  const logRows = log.slice(0, MAX_LOG_SHOWN).map(e => `<tr><td class="muted">${esc(when(e.time))}</td><td><b>${esc(users[e.id]?.sso ? users[e.id].email : display(e.id))}</b></td><td>${esc(users[e.id]?.name || "")}</td>
<td>${e.status === "ok" ? '<span class="pill p-ok">Signed in</span>' : e.status === "blocked" ? '<span class="pill p-warn">Blocked</span>' : '<span class="pill p-bad">Wrong password</span>'}</td><td class="muted">${esc(e.device)}</td></tr>`).join("");

  const resultRows = results.map(r => `<tr data-user="${esc(r.user)}" data-src="${esc(r.source)}"><td class="muted">${esc(when(r.time))}</td><td><b>${esc(users[r.user]?.sso ? users[r.user].email : display(r.user))}</b></td><td>${esc(users[r.user]?.name || "")}</td>
<td>${esc(r.source)}</td><td>${esc(r.subject)}</td><td>${esc(r.chapter)}</td><td>${esc(r.test ?? "")}</td><td>${esc(r.mode)}</td>
<td><b>${esc(r.score)}/${esc(r.total)}</b>${r.answered != null && r.answered < r.total ? ` <span class="muted">(${esc(r.answered)} answered)</span>` : ""}</td><td>${pct(r)}%</td></tr>`).join("");

  const userOptions = ids.map(id => `<option value="${esc(id)}">${esc(users[id].sso ? users[id].email : display(id))} – ${esc(users[id].name)}</option>`).join("");
  const body = `<div class="wrap"><div class="top"><div class="brand">${BOOK}Abhyaas · Admin</div>
<div class="nav"><a class="lnk" href="#overview">Overview</a><a class="lnk" href="#assign">Assigned tests</a><a class="lnk" href="#reports">Reports</a><a class="lnk" href="#accounts">Accounts</a><a class="lnk" href="#signins">Sign-ins</a><a class="lnk" href="#scores">Scores</a><a class="lnk" href="/live.html?host=1">🎮 Host Live Quiz</a><a class="lnk" href="/">Home</a><a class="lnk" href="/__logout">Sign out</a></div></div>
${message ? `<div class="${isError ? "err" : "ok"} msg" role="${isError ? "alert" : "status"}">${esc(message)}</div>` : ""}
<div class="stats"><div class="stat"><b>${ids.filter(i => users[i].role === "student").length}</b><span>Students</span></div><div class="stat"><b>${ids.filter(i => users[i].blocked).length}</b><span>Blocked</span></div>
<div class="stat"><b>${signedToday}</b><span>Signed in today</span></div><div class="stat"><b>${results.length}</b><span>Tests finished</span></div>
<div class="stat"><b>${results.length ? Math.round(results.reduce((s, r) => s + pct(r), 0) / results.length) + "%" : "–"}</b><span>Average score</span></div></div>
${extras}

<section class="box" id="accounts"><h2>Accounts</h2><p class="note">Change a name or password, then press Save on that row. Blocked accounts cannot sign in, and are signed out at once.</p>
${ids.some(i => users[i].pending) ? `<p class="ok msg">${ids.filter(i => users[i].pending).length} new account(s) waiting. Press Approve to add them to the class leaderboard.</p>` : ""}
<p class="note">🎮 <b>Who can host a Live Quiz now:</b> ${ids.filter(i => canHost(users[i])).map(i => `<span class="pill p-ok">${esc(users[i].name)}</span>`).join(" ") || "nobody"}. Tick or untick <b>🎮 Can host</b> on any row (students too), then press Save on that row.</p>
<div class="scroll"><table><thead><tr><th>User ID</th><th>Name</th><th>Password</th><th>Role</th><th>Status</th><th>Last sign-in</th><th>Sign-ins</th><th>Tests</th><th>Average</th><th>Coins</th><th></th></tr></thead><tbody>${userRows}</tbody></table></div>
<h2 style="margin-top:22px">Add an account</h2>
<form method="post" action="/__admin" class="row"><input type="hidden" name="action" value="add">
<div><label for="nid">User ID</label><input id="nid" name="id" placeholder="Roll25" required></div>
<div><label for="nname">Name</label><input id="nname" name="name" placeholder="Full name" required></div>
<div><label for="npw">Password</label><input id="npw" name="password" placeholder="Roll25" required></div>
<div style="max-width:170px"><label for="nrole">Role</label><select id="nrole" name="role"><option value="student">Student</option><option value="teacher">Teacher (can host Live Quiz)</option></select></div>
<div style="flex:0"><button class="btn y" type="submit" style="padding:12px 18px">Add</button></div></form></section>

<section class="box" id="signins"><h2>Sign-ins</h2><p class="note">The latest ${MAX_LOG_SHOWN} sign-in attempts, newest first (India time).</p>
<div class="scroll tall"><table><thead><tr><th>When</th><th>User ID</th><th>Name</th><th>Result</th><th>Device</th></tr></thead><tbody>${logRows || '<tr><td colspan="5" class="muted">No sign-ins yet.</td></tr>'}</tbody></table></div>
<form method="post" action="/__admin" onsubmit="return confirm('Clear the whole sign-in log?')" style="margin-top:12px"><input type="hidden" name="action" value="clearlog"><button class="btn r" type="submit">Clear sign-in log</button></form></section>

<section class="box" id="scores"><h2>Scores</h2><p class="note">Every finished test, newest first. A test counts when it is finished or ended.</p>
<div class="filters"><select id="fu" aria-label="Show scores of"><option value="">All accounts</option>${userOptions}</select>
<button class="btn" id="csv" type="button">Download CSV</button></div>
<div class="scroll tall"><table id="rt"><thead><tr><th>When</th><th>User ID</th><th>Name</th><th>Section</th><th>Subject</th><th>Chapter</th><th>Test</th><th>Mode</th><th>Score</th><th>%</th></tr></thead><tbody>${resultRows || '<tr><td colspan="10" class="muted">No finished tests yet.</td></tr>'}</tbody></table></div>
<form method="post" action="/__admin" class="row" style="margin-top:14px" onsubmit="return confirm('Delete these scores? This cannot be undone.')"><input type="hidden" name="action" value="clearscores">
<div style="flex:0 0 auto"><label for="cs">Delete scores of</label><select id="cs" name="id" style="width:auto;min-width:220px"><option value="">Everyone</option>${userOptions}</select></div>
<div style="flex:0"><button class="btn r" type="submit" style="padding:11px 16px">Delete scores</button></div></form></section></div>
<script>(function(){var fu=document.getElementById('fu');function f(){document.querySelectorAll('#rt tbody tr[data-user]').forEach(function(tr){tr.style.display=(!fu.value||tr.dataset.user===fu.value)?'':'none';});}fu.onchange=f;
document.getElementById('csv').onclick=function(){var rows=[['When','User ID','Name','Section','Subject','Chapter','Test','Mode','Score','Total','Percent']];document.querySelectorAll('#rt tbody tr[data-user]').forEach(function(tr){if(tr.style.display==='none')return;var c=[].map.call(tr.cells,function(td){return td.innerText.trim();});var s=c[8].split(' ')[0].split('/');rows.push([c[0],c[1],c[2],c[3],c[4],c[5],c[6],c[7],s[0],s[1],c[9]]);});
var csv=rows.map(function(r){return r.map(function(v){return '"'+String(v).replace(/"/g,'""')+'"';}).join(',');}).join('\\r\\n');var a=document.createElement('a');a.href=URL.createObjectURL(new Blob(['\\ufeff'+csv],{type:'text/csv'}));a.download='Abhyaas-scores.csv';a.click();};})();</script>`;
  return page("Admin", body, { css: ADMIN_CSS + EXTRA_CSS, wide: true });
}


// ---------- progress, mistakes, leaderboard helpers ----------
const IST = 5.5 * 3600e3;
const dayKey = t => new Date(new Date(t).getTime() + IST).toISOString().slice(0, 10);
function weekStart() {
  const d = new Date(Date.now() + IST);
  const back = (d.getUTCDay() + 6) % 7;            // Monday = 0
  d.setUTCHours(0, 0, 0, 0);
  return new Date(d.getTime() - back * 86400e3 - IST).toISOString();
}
async function getJSON(store, key, fallback) {
  if (!store) return fallback;
  try { const v = await store.get(key, { type: "json" }); return v ?? fallback; } catch (e) { return fallback; }
}
const clip = (s, n) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, n);

function summarize(rowsIn, frozen = [], boosted = []) {
  const everything = rowsIn.filter(r => r && r.total);
  const tests = everything.filter(r => r.source !== "QOTD").sort((a, b) => (a.time < b.time ? -1 : 1));
  const answered = tests.reduce((s, r) => s + (r.answered ?? r.total), 0);
  const correct = tests.reduce((s, r) => s + r.score, 0);
  const avg = tests.length ? Math.round(tests.reduce((s, r) => s + pct(r), 0) / tests.length) : 0;
  const split = { correct, wrong: 0, skipped: 0, timeout: 0 };
  for (const r of tests) {
    const sk = r.skipped || 0, to = r.timeout || 0;
    split.skipped += sk; split.timeout += to;
    split.wrong += r.wrong ?? Math.max(0, (r.answered ?? r.total) - r.score - sk - to);
  }
  const chapters = {};
  for (const r of tests) {
    if (!r.chapter) continue;
    const k = r.subject + "|" + r.chapter;
    const c = chapters[k] || (chapters[k] = { subject: r.subject, chapter: r.chapter, ch: null, tests: 0, sum: 0, best: 0, latest: 0 });
    c.tests++; c.sum += pct(r); c.best = Math.max(c.best, pct(r)); c.latest = pct(r);
    if (r.ch != null) c.ch = r.ch;
  }
  const chList = Object.values(chapters).map(c => ({ subject: c.subject, chapter: c.chapter, ch: c.ch, tests: c.tests, best: c.best, latest: c.latest, avg: Math.round(c.sum / c.tests) }))
    .sort((a, b) => a.avg - b.avg);
  const weak = chList.filter(c => c.tests >= 2 && c.avg < 80).slice(0, 3);
  const days = [...new Set(everything.map(r => dayKey(r.time)).concat(frozen || []))].sort();
  let run = 0, bestRun = 0, prev = null;
  const boost = new Set(boosted || []);
  for (const d of days) { const step = boost.has(d) ? 2 : 1; run = prev && Date.parse(d) - Date.parse(prev) === 86400e3 ? run + step : step; bestRun = Math.max(bestRun, run); prev = d; }
  const streak = prev === dayKey(Date.now()) || prev === dayKey(Date.now() - 86400e3) ? run : 0;
  const bySubject = {};
  for (const r of tests) if (r.subject) bySubject[r.subject] = (bySubject[r.subject] || 0) + 1;
  let hot = 0, hotBest = 0;
  for (const r of tests) { hot = pct(r) >= 80 ? hot + 1 : 0; hotBest = Math.max(hotBest, hot); }
  const subjectsDone = new Set(tests.filter(r => r.source === "Quiz").map(r => r.subject).filter(Boolean)).size;
  const badges = [
    ["first", "🎯", "First test", "Finish your first test", tests.length >= 1],
    ["perfect", "💯", "Perfect score", "Get every question right in a test of 5 or more", tests.some(r => r.total >= 5 && r.score === r.total)],
    ["q100", "📚", "100 questions", "Answer 100 questions", answered >= 100],
    ["q500", "🏅", "500 questions", "Answer 500 questions", answered >= 500],
    ["streak7", "🔥", "7-day streak", "Practise 7 days in a row", bestRun >= 7],
    ["allsub", "🧪", "Every subject", "Finish a test in Physics, Chemistry, Biology and Maths", subjectsDone >= 4],
    ["hot5", "🏆", "On fire", "Score 80% or more in 5 tests in a row", hotBest >= 5],
    ["practice10", "🧠", "Practice pro", "Finish 10 practice sessions", tests.filter(r => r.source === "Practice").length >= 10],
  ].map(([id, icon, name, how, got]) => ({ id, icon, name, how, got }));
  return {
    tests: tests.length, answered, correct, avg, streak, bestStreak: bestRun, split, bySubject, chapters: chList, weak, badges,
    timeline: tests.slice(-40).map(r => ({ time: r.time, pct: pct(r), chapter: r.chapter, source: r.source })),
  };
}

// Questions the class finds hardest (under 45% right after 3+ tries), worked out once a day for the question of the day.
async function hardList(store, today) {
  const cached = await getJSON(store, "qotdhard/" + today, null);
  if (cached) return cached;
  const out = [];
  try {
    const { blobs } = await store.list({ prefix: "qstats/" });
    await Promise.all(blobs.map(async ({ key }) => {
      const c = Number(key.slice(7)), st = await getJSON(store, key, {});
      for (const [q, e] of Object.entries(st)) if (e[1] >= 3 && e[0] / e[1] < 0.45) out.push([c, Number(q)]);
    }));
  } catch (e) {}
  out.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const list = out.slice(0, 600);
  try { await store.setJSON("qotdhard/" + today, list); } catch (e) {}
  return list;
}

async function applyAnswers(store, id, qa) {
  if (!store || !Array.isArray(qa) || !qa.length) return;
  const items = qa.slice(0, 200).map(x => (Array.isArray(x) ? x.map(n => Math.trunc(Number(n))) : []))
    .filter(x => x.length === 3 && x.every(Number.isFinite) && x[0] >= 0 && x[0] < 100 && x[1] >= 0 && x[1] < 100000 && x[2] >= 0 && x[2] <= 5);
  if (!items.length) return;
  const now = new Date().toISOString();
  const mk = "mistakes/" + id;
  const m = await getJSON(store, mk, {});
  for (const [c, q, v] of items) {
    const k = c + ":" + q;
    if (v !== 0) m[k] = { c, q, w: (m[k]?.w || 0) + 1, r: 0, t: now, v };
    else if (m[k]) { m[k].r = (m[k].r || 0) + 1; if (m[k].r >= 2) delete m[k]; }
  }
  const keys = Object.keys(m);
  if (keys.length > 1500) keys.sort((a, b) => (m[a].t < m[b].t ? -1 : 1)).slice(0, keys.length - 1500).forEach(k => delete m[k]);
  await store.setJSON(mk, m);
  const byCh = {};
  for (const [c, q, v] of items) if (v < 4) (byCh[c] = byCh[c] || []).push([q, v === 0 ? 1 : 0]);
  await Promise.all(Object.entries(byCh).map(async ([c, list]) => {
    const k = "qstats/" + c;
    const s = await getJSON(store, k, {});
    for (const [q, ok] of list) { const e = s[q] || (s[q] = [0, 0]); e[0] += ok; e[1] += 1; }
    await store.setJSON(k, s);
  }));
}

// ---------- coins and power-ups ----------
// Every leaderboard point also gives one coin. Coins are spent in the power-up shop; spending never lowers points.
// kind: q = use during a question · use = switch on for your next practice test · auto = works by itself · live = Live Quiz only
const SHOP = {
  fifty:    { name: "50:50", price: 15, icon: "✂️", kind: "q", about: "Removes two wrong options from one question." },
  remove1:  { name: "Remove one", price: 7, icon: "🪓", kind: "q", about: "Removes one wrong option from one question." },
  hint:     { name: "Hint", price: 10, icon: "💡", kind: "q", about: "Shows the topic of the current question." },
  peek:     { name: "Class peek", price: 12, icon: "👀", kind: "q", about: "Shows what % of the class got this question right before." },
  stop:     { name: "Stop time", price: 20, icon: "⏸️", kind: "q", about: "Stops the timer for one question." },
  time:     { name: "Extra time", price: 10, icon: "⏱️", kind: "q", about: "Adds 15 seconds to one question." },
  retry:    { name: "Second chance", price: 25, icon: "🔁", kind: "q", about: "After a wrong answer, try that question again." },
  swap:     { name: "Swap question", price: 20, icon: "🔄", kind: "q", about: "Practice page: swaps the question for a different one from the same chapter." },
  double:   { name: "Double points", price: 40, icon: "✖️2", kind: "use", about: "Your next practice test gives 2× leaderboard points." },
  triple:   { name: "Triple points", price: 90, icon: "🔥", kind: "use", about: "Your next practice test gives 3× leaderboard points." },
  chapter:  { name: "Chapter master", price: 40, icon: "📚", kind: "use", about: "Your next practice test on your weakest chapter gives 2× points." },
  booster:  { name: "Coin booster", price: 30, icon: "💰", kind: "use", about: "Your next practice test gives 2× coins (points stay normal)." },
  slow:     { name: "Slow motion", price: 25, icon: "⏳", kind: "use", about: "Your next timed practice test gets 50% more time on every question." },
  autoretry:{ name: "Auto second chance", price: 45, icon: "🔁", kind: "use", about: "For one practice test, every wrong answer gets a second try by itself (up to 3)." },
  streak:   { name: "Streak boost", price: 35, icon: "🔥", kind: "use", about: "Today counts as 2 days for your streak and streak badges." },
  freeze:   { name: "Streak freeze", price: 50, icon: "🧊", kind: "auto", about: "Saves your streak if you miss a day (used by itself, hold up to 3)." },
  bank:     { name: "Coin bank", price: 50, icon: "🏦", kind: "bank", about: "Put 50 coins away and get 60 back after 3 days." },
  mystery:  { name: "Mystery box", price: 8, icon: "🎁", kind: "box", about: "Opens straight away: a random power-up, sometimes a rare one." },
  shield:   { name: "Shield", price: 20, icon: "🛡️", kind: "live", about: "Live Quiz: if you get a question wrong, you still get 200 points." },
  speed:    { name: "Speed boost", price: 20, icon: "⚡", kind: "live", about: "Live Quiz: this question's speed bonus counts double." },
  hide:     { name: "Hide my score", price: 10, icon: "🤫", kind: "live", about: "Live Quiz: your name is hidden on the scoreboard until the end." },
};
const USE_FLAGS = ["double", "triple", "chapter", "booster", "slow", "autoretry"];
const BOX = [["remove1", 25], ["hint", 25], ["fifty", 15], ["time", 15], ["stop", 8], ["retry", 6], ["peek", 4], ["double", 2]];
const SPIN = [["c5", 30], ["c10", 20], ["c20", 8], ["hint", 15], ["remove1", 12], ["fifty", 10], ["time", 5]];
function pickWeighted(list) { let t = list.reduce((n, x) => n + x[1], 0), r = Math.random() * t; for (const x of list) { if ((r -= x[1]) < 0) return x[0]; } return list[0][0]; }
const pmul = r => (r.x3 ? 3 : r.x2 ? 2 : 1);
function walletView(c, w) {
  return { coins: c.coins, earned: c.earned, spent: c.spent, inv: w.inv, on: w.on, doubleNext: !!w.on.double,
    boostToday: (w.boosted || []).includes(dayKey(Date.now())), spunToday: w.spin === dayKey(Date.now()),
    bank: (w.bank || []).filter(d => Date.parse(d.due) > Date.now()), frozen: (w.frozen || []).slice(-10), shop: SHOP };
}
const canHost = a => !!a && !a.blocked && ((a.role === "admin" || a.role === "teacher") ? a.host !== false : a.role === "student" ? a.host === true : false);
const emptyWallet = () => ({ spent: 0, inv: {}, on: {}, bank: [], boosted: [], frozen: [] });
async function getWallet(store, id) {
  const w = await getJSON(store, "wallet/" + id, null);
  const out = { ...emptyWallet(), ...(w || {}), inv: { ...((w && w.inv) || {}) }, on: { ...((w && w.on) || {}) } };
  if (out.doubleNext) { out.on.double = true; } delete out.doubleNext;
  return out;
}
// coins already paid back from the coin bank
const banked = w => (w.bank || []).filter(d => Date.parse(d.due) <= Date.now()).reduce((n, d) => n + d.amt, 0);
const spentOf = w => (w.spent || 0) - banked(w);
function earnedOf(rows) { return pointRows(rows).reduce((n, r) => n + r.score * pmul(r) * (r.c2 ? 2 : 1), 0); }
async function coinsOf(store, id) {
  const [rows, w] = await Promise.all([getJSON(store, "results/" + id, []), getWallet(store, id)]);
  const earned = earnedOf(rows.map(r => ({ ...r, user: id })));
  return { earned, spent: spentOf(w), coins: Math.max(0, earned - spentOf(w)), wallet: w, rows };
}
async function coinsMap(store, ids) {
  const out = {};
  const [res, wal] = await Promise.all([store.getMany ? store.getMany(ids.map(i => "results/" + i)) : null, store.getMany ? store.getMany(ids.map(i => "wallet/" + i)) : null]);
  for (const id of ids) {
    let rows = [], w = emptyWallet();
    try { rows = res ? JSON.parse(res["results/" + id] || "[]") : await getJSON(store, "results/" + id, []); } catch (e) {}
    try { w = { ...w, ...(wal ? JSON.parse(wal["wallet/" + id] || "null") || {} : await getJSON(store, "wallet/" + id, {})) }; } catch (e) {}
    out[id] = Math.max(0, earnedOf(rows.map(r => ({ ...r, user: id }))) - spentOf(w));
  }
  return out;
}
// Streak freeze: if a student missed day(s) and holds freezes, use them to fill the gap (at most 3 days).
function useFreezes(rows, w) {
  const inv = w.inv || {};
  if (!(inv.freeze > 0)) return false;
  const days = new Set(rows.filter(r => r && r.total).map(r => dayKey(r.time)).concat(w.frozen || []));
  if (!days.size) return false;
  const today = dayKey(Date.now()), yest = dayKey(Date.now() - 86400e3);
  if (days.has(today) || days.has(yest)) return false;
  const last = [...days].sort().pop();
  const gap = [];
  for (let t = Date.parse(last + "T00:00:00Z") + 86400e3; dayKey(t - IST) < today; t += 86400e3) gap.push(new Date(t).toISOString().slice(0, 10));
  if (!gap.length || gap.length > 3 || gap.length > inv.freeze) return false;
  inv.freeze -= gap.length; w.frozen = (w.frozen || []).concat(gap).slice(-60); w.inv = inv;
  return gap.length;
}

// Points leaderboard: +1 for every correct answer in practice (the quiz in Practice mode, the My progress
// practice page and the question of the day). Nothing is taken away. Only students are ranked (not Class Quiz or Admin).
// To stop point farming, only the first finish of the same test on the same day counts.
function pointRows(rows) {
  const seen = new Set(), out = [];
  for (const r of rows.slice().sort((a, b) => (a.time < b.time ? -1 : 1))) {
    if (!r || !r.total) continue;
    const practice = r.source === "Practice" || r.source === "QOTD" || r.source === "Live" || (r.source === "Quiz" && (r.mode || "Practice") === "Practice");
    if (!practice) continue;
    const what = r.source === "Quiz" ? "A" + r.ch + "." + r.test : r.source === "QOTD" || r.source === "Live" ? "Q" + (r.runId || "") : "P" + (r.ch ?? "m") + "." + (r.difficulty || "");
    const key = r.user + "|" + dayKey(r.time) + "|" + what;
    if (seen.has(key)) continue;
    seen.add(key); out.push(r);
  }
  return out;
}
function rankBoard(per, users, me) {
  const all = Object.values(per).map(p => ({ id: p.id, name: users[p.id]?.name || display(p.id), points: p.points, tests: p.tests }));
  const ranked = all.filter(p => p.points > 0).sort((a, b) => b.points - a.points || a.tests - b.tests || a.name.localeCompare(b.name));
  let rank = 0, prev = null;
  ranked.forEach((p, i) => { if (p.points !== prev) { rank = i + 1; prev = p.points; } p.rank = rank; });
  const mine = ranked.find(p => p.id === me);
  return {
    players: ranked.length,
    top: ranked.slice(0, 10).map(p => ({ id: p.id, rank: p.rank, name: p.name, points: p.points, tests: p.tests, me: p.id === me })),
    me: users[me]?.role === "student" ? { rank: mine ? mine.rank : null, points: mine ? mine.points : 0, tests: mine ? mine.tests : 0 } : null,
  };
}
async function leaderboard(store, users, me) {
  const since = weekStart(), lastWeek = new Date(Date.parse(since) - 7 * 86400e3).toISOString();
  const ids = Object.keys(users).filter(k => users[k].role === "student" && !users[k].pending && !users[k].blocked);
  const rows = pointRows(await readResults(store, ids));
  const week = {}, all = {}, prevWeek = {};
  const add = (map, r) => { const p = map[r.user] || (map[r.user] = { id: r.user, points: 0, tests: 0 }); p.points += r.score * pmul(r); p.tests++; };
  for (const r of rows) {
    add(all, r);
    if (r.time >= since) add(week, r);
    else if (r.time >= lastWeek) add(prevWeek, r);
  }
  let improved = null;
  for (const id of ids) {
    const up = (week[id]?.points || 0) - (prevWeek[id]?.points || 0);
    if (up > 0 && (!improved || up > improved.up)) improved = { name: users[id].name, up, me: id === me };
  }
  // Star of the week: last week's top scorer(s), shown in the banner all of this week.
  const pv = Object.values(prevWeek), best = Math.max(0, ...pv.map(p => p.points));
  const star = best > 0 ? { names: pv.filter(p => p.points === best).map(p => users[p.id]?.name || display(p.id)), points: best } : null;
  const coins = await coinsMap(store, ids);
  const out = { since, week: rankBoard(week, users, me), all: rankBoard(all, users, me), improved, star };
  for (const b of [out.week, out.all]) for (const p of b.top) p.coins = coins[p.id] ?? 0;
  if (out.week.me) out.week.me.coins = out.all.me.coins = coins[me] ?? 0;
  return out;
}


// ---------- admin: class overview, settings, assignments, reports ----------
const EXTRA_CSS = `.bars{display:flex;align-items:flex-end;gap:6px;height:120px;padding:8px 0 0;border-bottom:1px solid rgba(255,255,255,.15)}
.bars div{flex:1;background:#ffd25c;border-radius:5px 5px 0 0;min-height:2px;position:relative}.bars div span{position:absolute;top:-18px;left:0;right:0;text-align:center;font-size:.72rem;color:#ffe198}
.barlabels{display:flex;gap:6px;font-size:.68rem;color:#cfaec6;margin-top:4px}.barlabels span{flex:1;text-align:center}
.grid2{display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:18px}
.meter{height:9px;border-radius:9px;background:rgba(255,255,255,.12);overflow:hidden;min-width:110px}.meter i{display:block;height:100%}
.chips{display:flex;flex-wrap:wrap;gap:6px}.chip{padding:4px 10px;border-radius:999px;background:rgba(255,255,255,.1);font-size:.85rem}
.rep{border:1px solid rgba(255,255,255,.14);border-radius:12px;padding:12px 14px;margin-bottom:10px}.rep.fixed{opacity:.55}
.rep q{display:block;margin:6px 0;color:#fff;quotes:none}.rep .opts{color:#cfaec6;font-size:.85rem}
.switchrow{display:flex;align-items:center;gap:12px;flex-wrap:wrap}textarea{width:100%;font:inherit;font-size:1rem;padding:10px 12px;border-radius:11px;border:1px solid rgba(255,255,255,.22);background:rgba(0,0,0,.25);color:#fff;min-height:70px}`;
const colorFor = p => (p >= 75 ? "#4ade80" : p >= 50 ? "#facc15" : "#f87171");

function adminExtras(users, results, settings, assignments, reports, classruns = [], qotdToday = {}) {
  const students = Object.keys(users).filter(k => users[k].role === "student");
  const aice = results.filter(r => r.source === "Quiz");
  // hardest chapters
  const per = {};
  for (const r of aice) { if (!r.chapter) continue; const k = r.subject + "|" + r.chapter; const p = per[k] || (per[k] = { subject: r.subject, chapter: r.chapter, n: 0, sum: 0 }); p.n++; p.sum += pct(r); }
  const hard = Object.values(per).filter(p => p.n >= 3).map(p => ({ ...p, avg: Math.round(p.sum / p.n) })).sort((a, b) => a.avg - b.avg).slice(0, 8);
  const since = weekStart();
  const week = results.filter(r => r.time >= since);
  const activeCount = {};
  for (const r of week) activeCount[r.user] = (activeCount[r.user] || 0) + 1;
  const idle = students.filter(s => !activeCount[s]);
  const top = Object.entries(activeCount).filter(([u]) => users[u]?.role === "student").sort((a, b) => b[1] - a[1]).slice(0, 5);
  const days = [];
  for (let i = 13; i >= 0; i--) { const d = dayKey(Date.now() - i * 86400e3); days.push([d, results.filter(r => dayKey(r.time) === d).length]); }
  const maxDay = Math.max(1, ...days.map(d => d[1]));

  const overview = `<section class="box" id="overview"><h2>Class overview</h2><p class="note">This week means since Monday (India time).</p><div class="grid2">
<div><h3>Hardest chapters</h3>${hard.length ? `<table><tbody>${hard.map(h => `<tr><td>${esc(h.chapter)}<br><span class="muted">${esc(h.subject)} · ${h.n} tests</span></td><td><div class="meter"><i style="width:${h.avg}%;background:${colorFor(h.avg)}"></i></div></td><td><b>${h.avg}%</b></td></tr>`).join("")}</tbody></table>` : '<p class="muted">Needs at least 3 tests in a chapter.</p>'}</div>
<div><h3>Tests per day (last 14 days)</h3><div class="bars">${days.map(d => `<div style="height:${Math.round((d[1] / maxDay) * 100)}%"><span>${d[1] || ""}</span></div>`).join("")}</div>
<div class="barlabels">${days.map(d => `<span>${d[0].slice(8)}</span>`).join("")}</div>
<h3 style="margin-top:18px">Most active this week</h3>${top.length ? `<div class="chips">${top.map(([u, n]) => `<span class="chip">${esc(users[u].name)} · ${n}</span>`).join("")}</div>` : '<p class="muted">No tests yet this week.</p>'}
<h3 style="margin-top:18px">Not practised this week (${idle.length})</h3>${idle.length ? `<div class="chips">${idle.map(u => `<span class="chip">${esc(display(u))} ${esc(users[u].name)}</span>`).join("")}</div>` : '<p class="muted">Everyone has practised this week. 🎉</p>'}</div></div></section>`;

  const ann = settings.announcement || {};
  const controls = `<section class="box" id="settings"><h2>Leaderboard and announcement</h2>
<form method="post" action="/__admin" class="switchrow"><input type="hidden" name="action" value="leaderboard"><input type="hidden" name="on" value="${settings.leaderboard ? "0" : "1"}">
<span>Class leaderboard is <b>${settings.leaderboard ? "ON" : "OFF"}</b> for students.</span><button class="btn ${settings.leaderboard ? "r" : "y"}" type="submit">${settings.leaderboard ? "Turn off" : "Turn on"}</button></form>
<h3 style="margin-top:20px">Announcement banner</h3>${ann.text ? `<p class="note">Showing now: “${esc(ann.text)}”${ann.until ? " · until " + esc(ann.until) : ""}</p>` : '<p class="note">No announcement is showing.</p>'}
<form method="post" action="/__admin"><input type="hidden" name="action" value="announce"><textarea name="text" maxlength="200" placeholder="Quiz competition on Monday!" required>${esc(ann.text || "")}</textarea>
<div class="row" style="margin-top:10px"><div><label for="ak">Style</label><select id="ak" name="kind"><option value="info"${ann.kind !== "important" ? " selected" : ""}>Info (yellow)</option><option value="important"${ann.kind === "important" ? " selected" : ""}>Important (red)</option></select></div>
<div><label for="au">Show until (optional)</label><input id="au" type="date" name="until" value="${esc(ann.until || "")}"></div>
<div style="flex:0"><button class="btn y" type="submit" style="padding:12px 18px">Show</button></div></div></form>
${ann.text ? `<form method="post" action="/__admin" style="margin-top:10px"><input type="hidden" name="action" value="clearannounce"><button class="btn r" type="submit">Remove announcement</button></form>` : ""}</section>`;

  const assignRows = assignments.slice().reverse().map(a => {
    if (a.for === "class") {
      const run = classruns.find(c => c.ch === a.ch && c.test === a.test && c.time >= a.created);
      return `<tr><td><b>${esc(a.chapter)}</b><br><span class="muted">${esc(a.subject)} · Test ${a.test}</span><br><span class="pill p-role">Class Quiz</span></td><td>${a.due ? esc(a.due) : "–"}</td>
<td>${run ? `<b style="color:#7df0b5">✓ Done</b> · class score ${run.score}/${run.answered} · ${esc(when(run.time))}` : "Not played yet"}</td>
<td><form method="post" action="/__admin" onsubmit="return confirm('Remove this class test?')"><input type="hidden" name="action" value="unassign"><input type="hidden" name="aid" value="${esc(a.aid)}"><button class="btn r" type="submit">Remove</button></form></td></tr>`;
    }
    const done = students.filter(s => results.some(r => r.user === s && r.source === "Quiz" && r.ch === a.ch && r.test === a.test && r.time >= a.created));
    const scores = done.map(s => { const rr = results.filter(r => r.user === s && r.source === "Quiz" && r.ch === a.ch && r.test === a.test && r.time >= a.created); return pct(rr[rr.length - 1]); });
    const pending = students.filter(s => !done.includes(s));
    return `<tr><td><b>${esc(a.chapter)}</b><br><span class="muted">${esc(a.subject)} · Test ${a.test}</span></td><td>${a.due ? esc(a.due) : "–"}</td>
<td><b>${done.length}/${students.length}</b> done${scores.length ? ` · avg ${Math.round(scores.reduce((x, y) => x + y, 0) / scores.length)}%` : ""}
<details><summary class="muted">Pending (${pending.length})</summary><div class="chips" style="margin-top:6px">${pending.map(u => `<span class="chip">${esc(display(u))} ${esc(users[u].name)}</span>`).join("")}</div></details></td>
<td><form method="post" action="/__admin" onsubmit="return confirm('Remove this assigned test?')"><input type="hidden" name="action" value="unassign"><input type="hidden" name="aid" value="${esc(a.aid)}"><button class="btn r" type="submit">Remove</button></form></td></tr>`;
  }).join("");
  const assign = `<section class="box" id="assign"><h2>Assigned tests</h2><p class="note">Choose <b>Students</b> to give homework (each student finishes it in Practice mode), or <b>Class Quiz class</b> to give a Class Quiz that shows on the Class Quiz profile's home screen.</p>
<form method="post" action="/__admin" class="row" id="assignForm"><input type="hidden" name="action" value="assign"><input type="hidden" name="chapter"><input type="hidden" name="subject">
<div style="max-width:190px"><label for="afor">For</label><select id="afor" name="for"><option value="students">Students</option><option value="class">Class Quiz</option></select></div>
<div><label for="asub">Subject</label><select id="asub"><option>Loading…</option></select></div><div><label for="ach">Chapter</label><select id="ach" name="ch"></select></div>
<div style="max-width:140px"><label for="atest">Test number</label><input id="atest" name="test" type="number" min="1" max="200" value="1" required></div>
<div style="max-width:190px"><label for="adue">Due date</label><input id="adue" name="due" type="date"></div><div style="flex:0"><button class="btn y" type="submit" style="padding:12px 18px">Assign</button></div></form>
<div class="scroll" style="margin-top:16px"><table><thead><tr><th>Test</th><th>Due</th><th>Progress</th><th></th></tr></thead><tbody>${assignRows || '<tr><td colspan="4" class="muted">No tests assigned yet.</td></tr>'}</tbody></table></div></section>
<script>(function(){var s=document.getElementById('asub'),c=document.getElementById('ach'),f=document.getElementById('assignForm'),bank;
fetch('/bank.json?v=2',{credentials:'same-origin'}).then(function(r){return r.json();}).then(function(b){bank=b;s.innerHTML=b.subjects.map(function(n,i){return '<option value="'+i+'">'+n+'</option>';}).join('');fill();});
function fill(){var i=+s.value;c.innerHTML=bank.chapters.map(function(ch,k){return ch.subject===i&&ch.number?'<option value="'+k+'">'+ch.number+'. '+ch.title.replace(/</g,'&lt;')+'</option>':'';}).join('');}
s.onchange=fill;f.onsubmit=function(){if(!bank)return false;var ch=bank.chapters[+c.value];f.chapter.value=ch.title;f.subject.value=bank.subjects[ch.subject];};})();</script>`;

  const open = reports.filter(r => !r.fixed).length;
  const rep = reports.slice().reverse().map(r => `<div class="rep${r.fixed ? " fixed" : ""}"><div class="switchrow" style="justify-content:space-between"><span><b>${r.kind === "suggestion" ? "💡 Suggestion" : "⚠️ Question report"}</b>${r.reason ? " · " + esc(r.reason) : ""} · ${esc(users[r.user]?.name || display(r.user))} · <span class="muted">${esc(when(r.time))}</span></span>
<span><form method="post" action="/__admin" class="inline"><input type="hidden" name="action" value="${r.fixed ? "reopen" : "fixreport"}"><input type="hidden" name="rid" value="${esc(r.rid)}"><button class="btn${r.fixed ? "" : " y"}" type="submit">${r.fixed ? "Reopen" : "Mark as fixed"}</button></form>
<form method="post" action="/__admin" class="inline" onsubmit="return confirm('Delete this report?')"><input type="hidden" name="action" value="delreport"><input type="hidden" name="rid" value="${esc(r.rid)}"><button class="btn r" type="submit">Delete</button></form></span></div>
${r.ctx?.question ? `<q>${esc(r.ctx.question)}</q><div class="opts">${(r.ctx.options || []).map(esc).join(" · ")}</div><div class="muted">${esc(r.ctx.subject)} · ${esc(r.ctx.chapter)}${r.ctx.test ? " · Test " + esc(r.ctx.test) : ""}${r.ctx.where ? " · " + esc(r.ctx.where) : ""}</div>` : ""}
${r.note ? `<p style="margin:8px 0 0">${esc(r.note)}</p>` : ""}</div>`).join("");
  const reportsBox = `<section class="box" id="reports"><h2>Reports and suggestions (${open} open)</h2><p class="note">Question reports and ideas sent by students, newest first.</p>${rep || '<p class="muted">Nothing yet.</p>'}</section>`;
  // questions of the day (one per subject)
  const today = dayKey(Date.now()), q = settings.qotd2 || {};
  const upcoming = Object.keys(q).filter(d => d >= today).sort();
  const answers = Object.entries(qotdToday).filter(([u]) => users[u]?.role === "student");
  const subjectNames = ["Physics", "Chemistry", "Biology", "Maths"];
  const perSubject = subjectNames.map((n, i) => {
    const got = answers.filter(([, a]) => a && a[i]), ok = got.filter(([, a]) => a[i].v === 0);
    return `<tr><td><b>${n}</b><br><span class="muted">${q[today] && q[today][i] ? "set by you" : "hard question picked by the site"}</span></td><td><b>${got.length}/${students.length}</b> answered</td><td><b style="color:#7df0b5">${ok.length} right</b></td>
<td>${got.length ? `<details><summary class="muted">Who</summary><div class="chips" style="margin-top:6px">${got.map(([u, a]) => `<span class="chip">${a[i].v === 0 ? "✅" : "❌"} ${esc(display(u))} ${esc(users[u].name)}</span>`).join("")}</div></details>` : ""}</td></tr>`;
  }).join("");
  const setRows = [];
  for (const d of upcoming) for (const k of Object.keys(q[d]).sort()) setRows.push(`<tr><td><b>${esc(d)}</b></td><td>${esc(q[d][k].subject || subjectNames[k] || "")}</td><td>${esc(q[d][k].text || "Question " + q[d][k].q)}</td><td><form method="post" action="/__admin" class="inline"><input type="hidden" name="action" value="unqotd"><input type="hidden" name="date" value="${esc(d)}"><input type="hidden" name="s" value="${esc(k)}"><button class="btn r" type="submit">Remove</button></form></td></tr>`);
  const qotdBox = `<section class="box" id="qotd"><h2>Questions of the day</h2>
<p class="note">Students get one hard question a day in each subject (Physics, Chemistry, Biology, Maths) and one try at each. Each right answer gives 1 leaderboard point, so up to 4 a day. If you don't set a subject's question, the site picks a hard one: Maths Challenge questions, questions the class gets wrong most, or thinking and calculation questions.</p>
<h3>Today (${today})</h3><div class="scroll"><table><tbody>${perSubject}</tbody></table></div>
<h3 style="margin-top:18px">Set a question</h3>
<form method="post" action="/__admin" id="qotdForm"><input type="hidden" name="action" value="qotd"><input type="hidden" name="text"><input type="hidden" name="s"><input type="hidden" name="subjectName">
<div class="row"><div style="max-width:190px"><label for="qd">Date</label><input id="qd" name="date" type="date" value="${dayKey(Date.now() + 86400e3)}" min="${today}" required></div>
<div><label for="qsub">Subject</label><select id="qsub"><option>Loading…</option></select></div><div><label for="qch">Chapter</label><select id="qch" name="ch"></select></div></div>
<label style="display:flex;align-items:center;gap:8px;margin-top:12px"><input type="checkbox" id="qhard" checked style="width:auto"> 🔥 Show only hard questions</label>
<label for="qq">Question</label><select id="qq" name="q"></select><p class="note" id="qprev"></p>
<button class="btn y" type="submit" style="padding:12px 18px">Set question</button></form>
${setRows.length ? `<h3 style="margin-top:18px">Set by you</h3><table><tbody>${setRows.join("")}</tbody></table>` : ""}
</section>
<script>(function(){var s=document.getElementById('qsub'),c=document.getElementById('qch'),qq=document.getElementById('qq'),pv=document.getElementById('qprev'),hd=document.getElementById('qhard'),f=document.getElementById('qotdForm'),bank,stats={};
var RX=/what happens|why|establish|average|works best|predict|would happen|best explains|most likely|conclude|[0-9]/i;
function e(t){return String(t).replace(/[&<>"]/g,function(x){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[x];});}
fetch('/bank.json?v=2',{credentials:'same-origin'}).then(function(r){return r.json();}).then(function(b){bank=b;s.innerHTML=b.subjects.map(function(n,i){return '<option value="'+i+'">'+e(n)+'</option>';}).join('');fill();});
function fill(){var i=+s.value;c.innerHTML=bank.chapters.map(function(ch,k){return ch.subject===i&&ch.number?'<option value="'+k+'">'+ch.number+'. '+e(ch.title)+'</option>':'';}).join('');fillQ();}
function why(k,r){var st=stats[c.value]&&stats[c.value][k];if(st&&st[1]>=3&&st[0]/st[1]<0.45)return 'class gets '+Math.round(st[0]/st[1]*100)+'% right';if(/challenge/i.test(r[5]||''))return 'Challenge';if(bank.subjects[+s.value]!=='Math'&&RX.test(r[1]))return 'thinking question';return '';}
function fillQ(){var key=c.value;if(!stats[key]){stats[key]={};fetch('/__api/qstats?ch='+key,{credentials:'same-origin'}).then(function(r){return r.json();}).then(function(d){stats[key]=d;if(c.value===key)paint();}).catch(function(){});}paint();}
function paint(){var ch=bank.chapters[+c.value],h='';ch.q.forEach(function(r,k){if(r[4])return;var w=why(k,r);if(hd.checked&&!w)return;var t=r[1].length>100?r[1].slice(0,100)+'…':r[1];h+='<option value="'+k+'">'+(w?'🔥 ':'')+e(t)+(w?' ('+w+')':'')+'</option>';});qq.innerHTML=h||'<option value="">No hard questions in this chapter. Untick the box to see all.</option>';prev();}
function prev(){var r=bank.chapters[+c.value].q[+qq.value];pv.innerHTML=qq.value!==''&&r?'Answer: <b>'+e(r[2][0])+'</b> · other options: '+e(r[2].slice(1).join(' · ')):'';}
s.onchange=fill;c.onchange=fillQ;qq.onchange=prev;hd.onchange=paint;
f.onsubmit=function(){if(!bank||qq.value==='')return false;f.text.value=bank.chapters[+c.value].q[+qq.value][1];f.s.value=s.value;f.subjectName.value=bank.subjects[+s.value];};})();</script>`;

  // class quizzes played on Class Quiz (and Admin)
  const cq = `<section class="box" id="classquizzes"><h2>Class quizzes</h2><p class="note">Every Class Quiz finished on the Class Quiz profile (or by you). Open one to see the wrong, skipped and correct questions.</p>
${classruns.length ? `<div class="scroll"><table><thead><tr><th>When</th><th>Chapter</th><th>Mode</th><th>Class score</th><th>Winner</th><th></th></tr></thead><tbody>${classruns.slice(0, 25).map(c => `<tr><td class="muted">${esc(when(c.time))}</td><td><b>${esc(c.chapter)}</b><br><span class="muted">${esc(c.subject)} · Test ${c.test}</span></td><td>${esc(c.mode)}</td><td><b>${c.score}/${c.answered}</b> · ${c.answered ? Math.round(c.score / c.answered * 100) : 0}%<br><span class="muted">${c.wrong} wrong · ${c.skipped} skipped/time over</span></td><td>${esc(c.winner || "–")}</td><td><a class="lnk" href="/me/?run=${encodeURIComponent(c.runId)}#class">Open review</a></td></tr>`).join("")}</tbody></table></div>` : '<p class="muted">No class quizzes yet.</p>'}</section>`;

  const downloads = `<section class="box" id="downloads"><h2>Downloads</h2><div class="switchrow">
<a class="btn y" href="/__admin/scores.csv" style="text-decoration:none">📊 Download all scores (opens in Excel)</a>
<a class="btn" href="/__admin/backup.json" style="text-decoration:none">💾 Download full backup</a></div>
<p class="note">The backup has every account (with passwords), all scores, mistakes, class quizzes and settings. Keep it private.</p></section>`;
  return overview + controls + assign + cq + reportsBox + downloads;
}

async function extraAction(store, action, f) {
  if (action === "leaderboard") {
    const st = await getJSON(store, "settings", {}); st.leaderboard = f.get("on") === "1";
    await store.setJSON("settings", st); return [`The leaderboard is now ${st.leaderboard ? "on" : "off"} for students.`, false];
  }
  if (action === "announce") {
    const text = clip(f.get("text"), 200);
    if (!text) return ["Type the announcement first.", true];
    const until = /^\d{4}-\d{2}-\d{2}$/.test(String(f.get("until") || "")) ? String(f.get("until")) : "";
    const st = await getJSON(store, "settings", {}); st.announcement = { text, kind: f.get("kind") === "important" ? "important" : "info", until };
    await store.setJSON("settings", st); return ["The announcement is showing on everyone's home screen.", false];
  }
  if (action === "clearannounce") {
    const st = await getJSON(store, "settings", {}); delete st.announcement;
    await store.setJSON("settings", st); return ["The announcement was removed.", false];
  }
  if (action === "assign") {
    const ch = Math.trunc(Number(f.get("ch"))), test = Math.trunc(Number(f.get("test")));
    const chapter = clip(f.get("chapter"), 120), subject = clip(f.get("subject"), 40);
    if (!(ch >= 0 && ch < 100) || !(test >= 1 && test <= 200) || !chapter) return ["Choose a chapter and a test number from 1 to 200.", true];
    const due = /^\d{4}-\d{2}-\d{2}$/.test(String(f.get("due") || "")) ? String(f.get("due")) : "";
    const list = await getJSON(store, "assignments", []);
    const who = f.get("for") === "class" ? "class" : "students";
    list.push({ aid: Date.now().toString(36), ch, test, chapter, subject, due, for: who, created: new Date().toISOString() });
    await store.setJSON("assignments", list.slice(-50)); return [`Assigned ${chapter}, Test ${test} to ${who === "class" ? "the Class Quiz" : "students"}.`, false];
  }
  if (action === "qotd") {
    const date = String(f.get("date") || ""), sub = Math.trunc(Number(f.get("s"))), ch = Math.trunc(Number(f.get("ch"))), q = Math.trunc(Number(f.get("q")));
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !(sub >= 0 && sub < 10) || !(ch >= 0 && ch < 100) || !(q >= 0 && q < 100000)) return ["Choose a date, a subject, a chapter and a question.", true];
    const st = await getJSON(store, "settings", {}); st.qotd2 = st.qotd2 || {};
    st.qotd2[date] = st.qotd2[date] || {};
    st.qotd2[date][sub] = { ch, q, text: clip(f.get("text"), 160), subject: clip(f.get("subjectName"), 30) };
    for (const d of Object.keys(st.qotd2)) if (d < dayKey(Date.now() - 30 * 86400e3)) delete st.qotd2[d];
    await store.setJSON("settings", st); return [`${clip(f.get("subjectName"), 30) || "The"} question of the day is set for ${date}.`, false];
  }
  if (action === "unqotd") {
    const st = await getJSON(store, "settings", {}), d = String(f.get("date")), sub = String(f.get("s"));
    if (st.qotd2 && st.qotd2[d]) { delete st.qotd2[d][sub]; if (!Object.keys(st.qotd2[d]).length) delete st.qotd2[d]; }
    await store.setJSON("settings", st); return ["Removed. That subject gets a hard question picked by the site instead.", false];
  }
  if (action === "unassign") {
    const list = await getJSON(store, "assignments", []);
    await store.setJSON("assignments", list.filter(a => a.aid !== String(f.get("aid")))); return ["The assigned test was removed.", false];
  }
  if (action === "fixreport" || action === "reopen" || action === "delreport") {
    const list = await getJSON(store, "reports", []);
    const rid = String(f.get("rid"));
    const next = action === "delreport" ? list.filter(r => r.rid !== rid) : list.map(r => (r.rid === rid ? { ...r, fixed: action === "fixreport" } : r));
    await store.setJSON("reports", next);
    return [action === "delreport" ? "Report deleted." : action === "fixreport" ? "Marked as fixed." : "Reopened.", false];
  }
  return null;
}

function reportCardPage(sid, u, rows, mistakesCount, lastSignIn) {
  const s = summarize(rows);
  const recent = rows.filter(r => r.total).slice(-15).reverse();
  const css = `.wrap{max-width:900px;margin:0 auto;padding:26px 20px 60px}.top{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap}
.stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px;margin:18px 0}.stat{background:rgba(25,40,56,.85);border:1px solid rgba(255,255,255,.14);border-radius:14px;padding:14px 16px}.stat b{display:block;font-size:1.5rem}.stat span{color:#d0dbe6;font-size:.85rem}
section.box{background:rgba(25,40,56,.88);border:1px solid rgba(255,255,255,.14);border-radius:18px;padding:20px;margin-bottom:18px}section.box h2{margin:0 0 10px;font-size:1.15rem}
table{width:100%;border-collapse:collapse;font-size:.92rem}th,td{text-align:left;padding:7px 8px;border-bottom:1px solid rgba(255,255,255,.1)}th{color:#ffe198;font-size:.8rem;text-transform:uppercase}
.meter{height:9px;border-radius:9px;background:rgba(255,255,255,.12);overflow:hidden;min-width:120px}.meter i{display:block;height:100%}.muted{color:#b1becc}
.badges{display:flex;flex-wrap:wrap;gap:8px}.badge{padding:8px 12px;border-radius:12px;background:rgba(255,255,255,.1)}.badge.no{opacity:.35}
.btn{font:inherit;font-weight:600;padding:9px 14px;border-radius:10px;border:0;background:#ffd25c;color:#122131;cursor:pointer;text-decoration:none}
@media print{body{background:#fff!important;color:#000}.stat,section.box{background:#fff;border-color:#ccc;color:#000}.stat span,.muted,th{color:#444}.noprint{display:none}.meter{background:#eee}.badge{background:#f2f2f2}}`;
  const body = `<div class="wrap"><div class="top"><div><div class="brand" style="margin:0">${BOOK}Abhyaas · Report card</div></div>
<div class="noprint"><a class="lnk" href="/__admin">← Admin panel</a> &nbsp; <button class="btn" onclick="window.print()">Print / Save as PDF</button></div></div>
<h1 style="margin:22px 0 4px">${esc(u.name)}</h1><p class="muted" style="margin:0">User ID ${esc(display(sid))} · Last sign-in: ${lastSignIn ? esc(when(lastSignIn.time)) : "never"} · Printed ${esc(when(new Date().toISOString()))}</p>
<div class="stats"><div class="stat"><b>${s.tests}</b><span>Tests finished</span></div><div class="stat"><b>${s.answered}</b><span>Questions answered</span></div>
<div class="stat"><b>${s.tests ? s.avg + "%" : "–"}</b><span>Average score</span></div><div class="stat"><b>${s.streak} 🔥</b><span>Day streak (best ${s.bestStreak})</span></div><div class="stat"><b>${mistakesCount}</b><span>Mistakes to practise</span></div></div>
<section class="box"><h2>Chapters</h2>${s.chapters.length ? `<table><thead><tr><th>Chapter</th><th>Tests</th><th>Average</th><th></th><th>Best</th><th>Latest</th></tr></thead><tbody>${s.chapters.slice().sort((a, b) => b.avg - a.avg).map(c => `<tr><td>${esc(c.chapter)}<br><span class="muted">${esc(c.subject)}</span></td><td>${c.tests}</td><td><b>${c.avg}%</b></td><td><div class="meter"><i style="width:${c.avg}%;background:${colorFor(c.avg)}"></i></div></td><td>${c.best}%</td><td>${c.latest}%</td></tr>`).join("")}</tbody></table>` : '<p class="muted">No tests yet.</p>'}</section>
<section class="box"><h2>Needs practice</h2>${s.weak.length ? s.weak.map(w => `<p style="margin:4px 0">• <b>${esc(w.chapter)}</b> (${esc(w.subject)}): ${w.avg}% over ${w.tests} tests</p>`).join("") : '<p class="muted">No weak chapters yet (needs 2 tests in a chapter).</p>'}</section>
<section class="box"><h2>Badges</h2><div class="badges">${s.badges.map(b => `<span class="badge${b.got ? "" : " no"}" title="${esc(b.how)}">${b.icon} ${esc(b.name)}</span>`).join("")}</div></section>
<section class="box"><h2>Recent tests</h2>${recent.length ? `<table><thead><tr><th>When</th><th>Chapter</th><th>Test</th><th>Mode</th><th>Score</th></tr></thead><tbody>${recent.map(r => `<tr><td class="muted">${esc(when(r.time))}</td><td>${esc(r.chapter)}${r.source === "Practice" ? ' <span class="muted">(practice)</span>' : ""}</td><td>${esc(r.test ?? "")}</td><td>${esc(r.mode)}</td><td><b>${r.score}/${r.total}</b> (${pct(r)}%)</td></tr>`).join("")}</tbody></table>` : '<p class="muted">No tests yet.</p>'}</section></div>`;
  return page("Report card · " + u.name, body, { css, wide: true });
}

async function readLog(store) {
  if (!store) return [];
  try {
    const { blobs } = await store.list({ prefix: "signin/" });
    return blobs.map(b => { const [time, id, status, device] = b.key.slice(7).split("|"); return { key: b.key, time, id, status, device: device || "" }; })
      .sort((a, b) => (a.time < b.time ? 1 : -1));
  } catch (e) { return []; }
}
async function dayAnswers(store, date) {
  const out = {};
  try {
    const { blobs } = await store.list({ prefix: "qotd2/" + date + "/" });
    await Promise.all(blobs.map(async ({ key }) => { out[key.split("/")[2]] = await getJSON(store, key, {}); }));
  } catch (e) {}
  return out;
}
async function readResults(store, ids) {
  if (!store) return [];
  const all = [];
  if (store.getMany) {
    try {
      const got = await store.getMany(ids.map(id => "results/" + id));
      for (const id of ids) { const v = got["results/" + id]; if (!v) continue; const list = JSON.parse(v); if (Array.isArray(list)) for (const r of list) all.push({ ...r, user: id }); }
      return all.sort((a, b) => (a.time < b.time ? 1 : -1));
    } catch (e) { all.length = 0; }
  }
  await Promise.all(ids.map(async id => {
    try { const list = await store.get("results/" + id, { type: "json" }); if (Array.isArray(list)) for (const r of list) all.push({ ...r, user: id }); } catch (e) {}
  }));
  return all.sort((a, b) => (a.time < b.time ? 1 : -1));
}

async function adminAction(store, users, adminId, f) {
  const action = String(f.get("action") || "");
  const extra = await extraAction(store, action, f);
  if (extra) return extra;
  const id = normal(f.get("id"));
  const name = String(f.get("name") || "").trim().replace(/\s+/g, " ").slice(0, 60);
  const password = String(f.get("password") || "").slice(0, 60);
  if (action === "save") {
    if (!users[id]) return ["That account no longer exists.", true];
    if (!name) return ["The name cannot be empty.", true];
    if (!users[id].sso && password.length < 4) return ["A password needs at least 4 characters.", true];
    users[id].name = name; if (!users[id].sso) users[id].password = password;
    const newTeacher = users[id].sso && f.get("role") === "teacher" && users[id].role !== "teacher";
    if (users[id].sso) users[id].role = f.get("role") === "teacher" ? "teacher" : "student";
    if (users[id].role !== "class") users[id].host = newTeacher || f.get("host") === "on";
    await saveUsers(store, users); return [`Saved ${name}.`, false];
  }
  if (action === "approve") {
    if (!users[id]) return ["That account no longer exists.", true];
    delete users[id].pending;
    await saveUsers(store, users); return [`${users[id].name} is now in the class.`, false];
  }
  if (action === "block" || action === "unblock") {
    if (!users[id] || id === adminId) return ["You can't block that account.", true];
    users[id].blocked = action === "block";
    await saveUsers(store, users); return [`${users[id].name} is now ${action === "block" ? "blocked" : "active again"}.`, false];
  }
  if (action === "add") {
    if (!validId(id)) return ["A user ID uses only letters and numbers, like Roll25.", true];
    if (users[id]) return [`${display(id)} already exists.`, true];
    if (!name) return ["Type the name.", true];
    if (password.length < 4) return ["A password needs at least 4 characters.", true];
    const role = f.get("role") === "teacher" ? "teacher" : "student";
    users[id] = { name, password, role, blocked: false };
    if (role === "teacher") users[id].host = true;
    await saveUsers(store, users); return [`Added ${display(id)} (${name}).`, false];
  }
  if (action === "delete") {
    if (!users[id] || !["student", "teacher"].includes(users[id].role)) return ["Only student and teacher accounts can be deleted.", true];
    const gone = users[id].name;
    delete users[id];
    await saveUsers(store, users);
    try { await store.delete("results/" + id); } catch (e) {}
    try { await store.delete("mistakes/" + id); } catch (e) {}
    try { await store.delete("wallet/" + id); } catch (e) {}
    return [`Deleted ${gone} and their scores.`, false];
  }
  if (action === "clearlog") {
    const log = await readLog(store);
    for (let i = 0; i < log.length; i += 50) await Promise.all(log.slice(i, i + 50).map(e => store.delete(e.key).catch(() => {})));
    return [`Cleared ${log.length} sign-ins.`, false];
  }
  if (action === "clearscores") {
    const targets = id ? [id] : Object.keys(users);
    await Promise.all(targets.map(t => store.delete("results/" + t).catch(() => {})));
    return [id ? `Deleted the scores of ${display(id)}.` : "Deleted everyone's scores.", false];
  }
  return ["Unknown action.", true];
}

// ---------- injected into the quiz page ----------
function quizExtras(id, account, role = account.role) {
  const admin = account.role === "admin";
  const hosting = role === "teacher" || (role === "admin" && canHost(account));
  return `<div id="aaHello" role="status"><b>Hi, ${esc(account.name)}!</b> <span id="aaGreeting"></span></div>
<div id="aaBar" data-account-role="${esc(account.role)}" data-view-role="${esc(role)}" data-quiz-mode="${role === "class" ? "class" : hosting ? "host" : "practice"}"><a href="/__account" title="Profile">👤 ${esc(account.name)}</a><a href="/me/" class="aaN">📊 My progress</a>${role === "student" ? '<a href="/me/#power" id="aaCoins" title="Your coins: spend them in the power-up shop">🪙 …</a>' : ""}${role !== "class" ? `<a href="/live.html${hosting ? "?host=1" : ""}">🎮 ${hosting ? "Host Live Quiz" : "Join Live Quiz"}</a>` : ""}<button type="button" id="aaSuggest">💡 Suggestion</button>${admin ? '<a href="/__admin">⚙️ Admin</a>' : ""}</div>
<div id="aaPlay"><button type="button" id="aaReportBtn" title="Report a problem with this question">⚠️ Report</button><button type="button" id="aaProjBtn" title="Big screen mode for a projector">📽️ Projector</button></div>
<div id="aaShop" class="aaShopWrap" hidden><div class="aaBox" role="dialog" aria-modal="true" aria-labelledby="aaShopT" style="max-width:720px"><div class="aaTop2"><h2 id="aaShopT" style="margin:0">⚡ Power-up shop</h2><span id="aaShopInfo"></span></div><div id="aaShopBody"></div><div style="text-align:right"><button type="button" id="aaShopClose">Back to quiz</button></div></div></div>
<div id="aaModal" hidden><div class="aaBox" role="dialog" aria-modal="true" aria-labelledby="aaMT"><h2 id="aaMT"></h2><p id="aaMQ"></p>
<label id="aaRL" for="aaReason">What is wrong?</label><select id="aaReason"><option>The answer marked right is wrong</option><option>Spelling or typing mistake</option><option>Picture problem</option><option>The question is unclear</option><option>Other</option></select>
<label for="aaNote" id="aaNL">Anything to add? (optional)</label><textarea id="aaNote" maxlength="600"></textarea><p id="aaMsg" role="status"></p>
<div class="aaBtns"><button type="button" id="aaCancel">Cancel</button><button type="button" id="aaSend">Send</button></div></div></div>
<style>
#aaHello{position:fixed;top:84px;left:50%;transform:translateX(-50%);z-index:40;padding:8px 18px;border-radius:999px;background:#ffd25c;color:#320d2d;font:500 .95rem Rubik,system-ui,sans-serif;white-space:nowrap;box-shadow:0 6px 20px rgba(0,0,0,.25);animation:aaHide .4s ease 7s forwards}
#aaHello b{font-weight:700}@keyframes aaHide{to{opacity:0;visibility:hidden}}
#aaBar,#aaPlay{position:fixed;left:14px;bottom:10px;z-index:40;display:flex;gap:8px;flex-wrap:wrap}
#aaBar a,#aaBar button,#aaPlay button{padding:8px 13px;border-radius:999px;background:rgba(56,20,50,.92);border:1px solid rgba(255,255,255,.2);color:#fff;font:600 .9rem Rubik,system-ui,sans-serif;text-decoration:none;white-space:nowrap;max-width:40vw;overflow:hidden;text-overflow:ellipsis;cursor:pointer}
#aaBar a:hover,#aaBar button:hover,#aaPlay button:hover{background:#5a2350}#aaBar a.aaN{background:#ffd25c;color:#320d2d;border-color:#ffd25c}
#aaPlay{left:auto;right:14px;bottom:auto;top:84px}#aaPlay button{padding:6px 11px;font-size:.82rem;opacity:.85}
html.light #aaBar a,html.light #aaBar button,html.light #aaPlay button{background:#fff;color:#320d2d;border-color:#e3c6d8}html.light #aaBar a.aaN{background:#ffd25c}
body:not(.lobby) #aaBar,body:not(.lobby) #aaHello,body:not(.lobby) #aaTop{display:none}body:not(.playing) #aaPlay{display:none}
body.lobby{padding-bottom:58px}
#aaTop{display:flex;flex-direction:column;gap:10px;margin:14px auto 0;max-width:1100px;width:100%;padding:0 20px;box-sizing:border-box;position:relative;z-index:2}
.aaAnn{padding:12px 16px;border-radius:14px;background:#ffd25c;color:#320d2d;font:600 1rem Rubik,system-ui,sans-serif}.aaAnn.important{background:#e5485f;color:#fff}
.aaRow{display:flex;gap:10px;flex-wrap:wrap;align-items:stretch}
.aaCard{flex:1;min-width:240px;padding:12px 14px;border-radius:14px;background:rgba(56,20,50,.85);border:1px solid rgba(255,255,255,.16);color:#fff;font:400 .92rem Rubik,system-ui,sans-serif}
.aaCard b{font-weight:700}.aaCard .ok{color:#7df0b5}.aaCard .due{color:#ffd25c}html.light .aaCard{background:#fff;color:#320d2d;border-color:#ecd3e2}
.aaStreak{flex:0 0 auto;min-width:0;text-align:center;font-weight:700}
#aaModal,#aaShop{position:fixed;inset:0;z-index:100;background:rgba(0,0,0,.55);display:flex;align-items:center;justify-content:center;padding:18px}#aaModal[hidden],#aaShop[hidden]{display:none}
#aaShopClose{font:700 .95rem Rubik,system-ui,sans-serif;padding:10px 16px;border-radius:11px;border:1px solid rgba(255,255,255,.25);background:transparent;color:#fff;cursor:pointer}
.aaBox{width:100%;max-width:460px;background:#3a1434;color:#fff;border:1px solid rgba(255,255,255,.2);border-radius:18px;padding:22px;font:400 1rem Rubik,system-ui,sans-serif;box-shadow:0 20px 60px rgba(0,0,0,.4)}
.aaBox h2{margin:0 0 6px;font-size:1.25rem}.aaBox p{margin:0 0 8px;color:#e9cde1;font-size:.92rem;line-height:1.4}.aaBox label{display:block;margin:12px 0 6px;font-size:.88rem;color:#e9cde1}
.aaBox select,.aaBox textarea{width:100%;font:inherit;padding:10px 12px;border-radius:11px;border:1px solid rgba(255,255,255,.25);background:rgba(0,0,0,.25);color:#fff}.aaBox select option{color:#000}.aaBox textarea{min-height:90px}
.aaBtns{display:flex;justify-content:flex-end;gap:10px;margin-top:14px}.aaBtns button{font:inherit;font-weight:700;padding:10px 16px;border-radius:11px;border:1px solid rgba(255,255,255,.25);background:transparent;color:#fff;cursor:pointer}.aaBtns #aaSend{background:#ffd25c;color:#320d2d;border-color:#ffd25c}
#aaBoard{margin-top:18px}#aaBoard table{width:100%;border-collapse:collapse}#aaBoard td,#aaBoard th{padding:8px 10px;text-align:left;border-bottom:1px solid rgba(127,127,127,.25)}#aaBoard tr.me{background:rgba(255,210,92,.22);font-weight:700}
html.aaProj body.playing main.arena{zoom:1.3}
html.aaNoClass .mode[data-i="3"],html.aaNoClass .classModes{display:none!important}
#aaPow{display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:center;margin:12px auto 0;max-width:900px;font:600 .9rem Rubik,system-ui,sans-serif}
#aaPow .aaPowT{opacity:.8;margin-right:4px}
#aaPow button{font:inherit;padding:7px 12px;border-radius:999px;border:1px solid rgba(255,210,92,.6);background:rgba(255,210,92,.12);color:inherit;cursor:pointer}
#aaPow button:hover:not(:disabled){background:#ffd25c;color:#320d2d}#aaPow button:disabled{opacity:.4;cursor:default}
#aaPow button b{margin-left:4px;padding:0 6px;border-radius:999px;background:rgba(0,0,0,.25)}
#aaPow .aaHint{flex-basis:100%;text-align:center;padding:8px 12px;border-radius:12px;background:rgba(255,210,92,.15);font-weight:500}
.answer.aaGone{visibility:hidden}
#aaShop .aaGrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(190px,1fr));gap:10px;margin:12px 0}
#aaShop .aaItem{border:1px solid rgba(127,127,127,.35);border-radius:14px;padding:10px 12px;font-size:.9rem;line-height:1.35}
#aaShop .aaItem b{font-size:1rem}#aaShop .aaItem button{margin-top:8px;width:100%;font:700 .9rem Rubik,system-ui,sans-serif;padding:8px;border-radius:10px;border:0;background:#ffd25c;color:#320d2d;cursor:pointer}
#aaShop .aaItem button:disabled{opacity:.45;cursor:default}#aaShop .aaTop2{display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap}
#aaToast{position:fixed;left:50%;top:18px;transform:translateX(-50%);z-index:60;padding:10px 18px;border-radius:999px;background:#ffd25c;color:#320d2d;font:600 .95rem Rubik,system-ui,sans-serif;box-shadow:0 6px 20px rgba(0,0,0,.3)}
.aaCard.late{border-color:#ff7a8f;background:rgba(150,30,55,.9)}.aaCard.late .due{color:#ffd0d7;font-weight:700}html.light .aaCard.late{background:#ffe3e8;border-color:#e5485f}html.light .aaCard.late .due{color:#b3243c}
.aaStar{padding:12px 16px;border-radius:14px;background:linear-gradient(90deg,#ffd25c,#ffb347);color:#320d2d;font:600 1rem Rubik,system-ui,sans-serif}
.aaQ .aaQq{font-size:1.05rem;font-weight:600;margin:6px 0 10px;line-height:1.4}.aaQ .aaQo{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.aaQ .aaQo button{font:inherit;text-align:left;padding:9px 12px;border-radius:11px;border:1px solid rgba(255,255,255,.25);background:rgba(0,0,0,.2);color:inherit;cursor:pointer}.aaQ .aaQo button:hover:not(:disabled){border-color:#ffd25c}
.aaQ .aaQo button.r{background:#1f7a55;border-color:#4ade80;color:#fff}.aaQ .aaQo button.w{background:#8a2438;border-color:#ff7a8f;color:#fff}.aaQ .aaQo b{margin-right:6px}html.light .aaQ .aaQo button{background:#fff7fb;border-color:#e3c6d8}
@media(max-width:600px){.aaQ .aaQo{grid-template-columns:1fr}}
.aaTabs{display:flex;gap:6px;margin:6px 0 10px}.aaTabs button{font:inherit;font-weight:600;padding:6px 12px;border-radius:999px;border:1px solid rgba(127,127,127,.4);background:transparent;color:inherit;cursor:pointer}.aaTabs button.on{background:#ffd25c;color:#320d2d;border-color:#ffd25c}
#aaReview{margin-top:18px}#aaReview summary{cursor:pointer;margin-top:14px}#aaReview .aaRvTop{display:flex;gap:10px;flex-wrap:wrap;align-items:center;justify-content:space-between}#aaReview .aaRvBtns{display:flex;gap:8px;flex-wrap:wrap}
#aaReview .aaRvBtns button{font:inherit;font-weight:700;padding:9px 14px;border-radius:11px;border:1px solid rgba(127,127,127,.4);background:transparent;color:inherit;cursor:pointer}#aaReview .aaRvBtns button.p{background:#ffd25c;color:#320d2d;border-color:#ffd25c}
#aaReview .aaRvI{padding:10px 12px;border-radius:12px;border:1px solid rgba(127,127,127,.3);margin:8px 0;line-height:1.45}#aaReview .aaRvI .g{color:#4ade80;font-weight:600}#aaReview .aaRvI .x{color:#ff8a9c}html.light #aaReview .aaRvI .g{color:#137a4f}html.light #aaReview .aaRvI .x{color:#b3243c}
#aaReview .aaRvI small{opacity:.75}#aaReview h3{margin:16px 0 4px}
@media print{#aaBar,#aaPlay,#aaHello,header,.resultActions,#aaReview .aaRvBtns{display:none!important}#aaReview details{display:block}#aaReview details>*{display:block}}html.aaProj body.playing #aaProjBtn{background:#ffd25c;color:#320d2d}
@media(max-width:900px){#aaBar{position:static;justify-content:center;margin:0 auto 28px;padding:0 12px}#aaHello{top:70px;white-space:normal;width:max-content;max-width:92vw;text-align:center}#aaPlay{top:auto;bottom:8px;right:8px}#aaProjBtn{display:none}}
</style>
<script>(function(){
 var hour = new Date().getHours();
 var greeting = hour < 12 ? 'Good Morning' : hour < 17 ? 'Good Afternoon' : 'Good Evening';
 document.getElementById('aaGreeting').textContent = greeting + '.';
 var P='quizvolt6.v1.'+window.AbhyaasLocal.id+'.run.',SENT='aa.sent.v2.'+window.AbhyaasLocal.id,set=Storage.prototype.setItem,modesN=['Practice','Team-wise','Roll no. wise'],ME=${JSON.stringify(account.role)},CAN_CLASS=ME==='class'||ME==='admin'||ME==='teacher';
 if(!CAN_CLASS)document.documentElement.classList.add('aaNoClass');
 function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}
 function $(s){return document.querySelector(s);}
 var bankP=null;function bank(){if(!bankP)bankP=fetch('/bank.json?v=2',{credentials:'same-origin'}).then(function(r){return r.json();}).catch(function(){bankP=null;return null;});return bankP;}
 function sent(){try{return JSON.parse(localStorage.getItem(SENT)||'{}');}catch(e){return {};}}
 var reviewRun=null,lastSubject='',boardFor=null,home=null,boardTab='week',boardData=null;
 function head(){var el=$('header .subject');return el?el.textContent.trim():'';}
 function watch(){var m=head().match(/^Class 6 *[·•] *(.+)$/);if(m)lastSubject=m[1].trim();decorate();}
 // ---- send each finished test, with the questions answered, so progress, mistakes and the leaderboard work ----
 function report(g){
  if(!g||!g.id||(g.status!=='complete'&&g.status!=='ended'))return;
  var s=sent(),key=g.id+':'+g.status+':'+(g.answers||[]).length;if(s[key])return;
  var a=g.answers||[],correct=0,wrong=0,skipped=0,timeout=0;
  for(var i=0;i<a.length;i++){if(a[i]===0)correct++;else if(a[i]===4)skipped++;else if(a[i]===5)timeout++;else wrong++;}
  var chap=head(),subj=lastSubject;if(/^Class 6/.test(chap))chap='';
  bank().then(function(b){
   var qa=[];try{var chapter=b.chapters[g.ch];chap=chapter.title;subj=b.subjects[chapter.subject];var forms=chapter.v,row=forms[g.n%forms.length];for(var i=0;i<a.length;i++)qa.push([g.ch,row[i],a[i]]);}catch(e){}
   if(g.mode&&CAN_CLASS&&qa.length)sendClassRun(g,qa,subj,chap);
   var body={source:'Quiz',runId:g.id,ch:g.ch,subject:subj,chapter:chap,test:(g.n%500)+1,mode:modesN[g.mode]||'Practice',score:correct,total:g.total,answered:a.length,wrong:wrong,skipped:skipped,timeout:timeout,ended:g.status==='ended',qa:qa};
   return fetch('/__api/result',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),credentials:'same-origin',keepalive:true});
  }).then(function(r){if(r&&r.ok){r.clone().json().then(function(j){if(j&&j.x3)toast('🔥 Triple points! This test counts 3 times.');else if(j&&j.x2)toast('✖️2 Double points! This test counts twice.');if(j&&j.c2)setTimeout(function(){toast('💰 Coin booster: coins doubled!');},3600);refreshCoins();}).catch(function(){});s=sent();s[key]=1;set.call(localStorage,SENT,JSON.stringify(s));if(g.status==='complete'){boardFor=g.id;decorate();}}}).catch(function(){});
 }
 function winnerOf(g){
  if(g.mode!==1||g.status!=='complete')return '';
  var pts=[],i;for(i=0;i<g.t;i++)pts.push(-((g.deductions&&g.deductions[i])||0));
  for(i=0;i<g.answers.length;i++)if(g.answers[i]===0)pts[i%g.t]++;
  var best=Math.max.apply(null,pts),w=[];for(i=0;i<g.t;i++)if(pts[i]===best)w.push('Team '+'ABCDEFGH'.charAt(i));
  return w.length===g.t?'All tied':w.join(' & ')+' ('+best+')';
 }
 // Reports for attempts saved before the student count was recorded use their original rotation.
 function rollsInRun(g){return Number.isSafeInteger(g.rollCount)&&g.rollCount>0?g.rollCount:24;}
 function sendClassRun(g,qa,subj,chap){
  var body={runId:g.id,ch:g.ch,chapter:chap,subject:subj,test:(g.n%500)+1,mode:modesN[g.mode],teams:g.mode===1?g.t:rollsInRun(g),total:g.total,ended:g.status==='ended',
   winner:winnerOf(g),deductions:g.deductions||[],answers:qa.map(function(x){return x[2];}),qids:qa.map(function(x){return x[1];})};
  fetch('/__api/classrun',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),credentials:'same-origin',keepalive:true}).catch(function(){});
 }
 Storage.prototype.setItem=function(k,v){set.call(this,k,v);try{if(this===window.localStorage&&String(k).indexOf(P)===0)report(JSON.parse(v));}catch(e){}};
 // ---- home screen: announcement, assigned tests, streak ----
 function loadHome(){fetch('/__api/home',{credentials:'same-origin'}).then(function(r){return r.ok?r.json():null;}).then(function(h){home=h;var t=$('#aaTop');if(t)t.remove();decorate();
  if(h&&h.qotd)bank().then(function(b){QB=b;paintQ();});
  if(h){paintCoins();if(h.froze)toast('🧊 Streak freeze used for '+h.froze+' missed day'+(h.froze>1?'s':'')+'. Your streak is safe!');}}).catch(function(){});}
 function dayAfter(d){try{return new Date(Date.parse(d+'T00:00:00Z')+864e5).toISOString().slice(0,10);}catch(e){return '';}}
 // ---- question of the day ----
 var QB=null,qSub=null,qPicks={};
 var RX=/what happens|why|establish|average|works best|predict|would happen|best explains|most likely|conclude|[0-9]/i;
 function hashStr(t){var h=2166136261;for(var i=0;i<t.length;i++){h^=t.charCodeAt(i);h=Math.imul(h,16777619);}return h>>>0;}
 // A hard question for this subject and day: questions the class gets wrong most, Maths Challenge questions, or thinking/calculation questions.
 function autoPick(b,date,s,hard){
  var isMath=b.subjects[s]==='Math',classHard=[],other=[],all=[];
  (hard||[]).forEach(function(x){var ch=b.chapters[x[0]],r=ch&&ch.q[x[1]];if(r&&ch.subject===s&&ch.number&&!r[4])classHard.push(x);});
  b.chapters.forEach(function(ch,c){if(!ch.number||ch.subject!==s)return;ch.q.forEach(function(r,q){if(r[4])return;all.push([c,q]);if(isMath?/challenge/i.test(r[5]||''):RX.test(r[1]))other.push([c,q]);});});
  var pool=classHard.length>=5?classHard:classHard.concat(other);if(!pool.length)pool=all;if(!pool.length)return null;
  var x=pool[hashStr('aice'+date+':'+s)%pool.length];return {ch:x[0],q:x[1]};
 }
 function pickFor(s){var Q=home.qotd,m=Q.mine&&Q.mine[s];if(m)return {ch:m.ch,q:m.q};if(Q.picks&&Q.picks[s])return Q.picks[s];if(!qPicks[s])qPicks[s]=autoPick(QB,Q.date,s,Q.hard);return qPicks[s];}
 function qotdHtml(){
  var Q=home.qotd;if(!QB)return '🔥 <b>Questions of the day</b> · loading…';
  var subs=[];QB.subjects.forEach(function(n,i){if(QB.chapters.some(function(c){return c.subject===i&&c.number;}))subs.push(i);});
  if(qSub===null){qSub=subs[0];for(var u=0;u<subs.length;u++)if(!(Q.mine&&Q.mine[subs[u]])){qSub=subs[u];break;}}
  var done=subs.filter(function(i){return Q.mine&&Q.mine[i];}).length,right=subs.filter(function(i){return Q.mine&&Q.mine[i]&&Q.mine[i].v===0;}).length;
  var h='🔥 <b>Challenge questions of the day</b> <span style="opacity:.75">· '+done+'/'+subs.length+' done'+(done?' · '+right+' right':'')+'</span><div class="aaTabs" role="tablist">';
  subs.forEach(function(i){var m=Q.mine&&Q.mine[i];h+='<button type="button" role="tab" data-aaqs="'+i+'" class="'+(i===qSub?'on':'')+'" aria-selected="'+(i===qSub)+'">'+(m?(m.v===0?'✅ ':'❌ '):'')+esc(QB.subjects[i]==='Math'?'Maths':QB.subjects[i])+'</button>';});
  h+='</div>';
  var p=pickFor(qSub),ch=p&&QB.chapters[p.ch],row=ch&&ch.q[p.q],mine=Q.mine&&Q.mine[qSub];
  if(!row)return h+'<p>Not available today.</p>';
  var order=[0,1,2,3],seed=hashStr(Q.date+':'+p.ch+':'+p.q);for(var i=3;i>0;i--){seed=Math.imul(seed,1103515245)+12345>>>0;var j=seed%(i+1),t=order[i];order[i]=order[j];order[j]=t;}
  h+='<div style="opacity:.75;font-size:.85rem">'+esc(ch.title)+'</div><div class="aaQq">'+esc(row[1])+'</div><div class="aaQo">';
  order.forEach(function(oi,k){var c='';if(mine){if(oi===0)c=' r';else if(oi===mine.v)c=' w';}h+='<button type="button" data-aaq="'+oi+'" class="'+c+'"'+(mine?' disabled':'')+'><b>'+'ABCD'.charAt(k)+'</b>'+esc(row[2][oi])+'</button>';});
  h+='</div>';
  if(mine)h+='<p style="margin:10px 0 0">'+(mine.v===0?'✅ <b>Correct! +1 point.</b>':'❌ <b>Not this time.</b> The answer is <b>'+esc(row[2][0])+'</b>.')+(row[3]?' '+esc(row[3]):'')+(done<subs.length?' Try the other subjects too!':' All done for today. New questions tomorrow!')+'</p>';
  else h+='<p style="margin:10px 0 0;opacity:.8">Hard one! One try only. Each right answer gives 1 point, up to '+subs.length+' a day, and keeps your streak going.</p>';
  return h;
 }
 function paintQ(){var el=$('#aaQ');if(el)el.innerHTML=qotdHtml();}
 function answerQotd(v){
  var Q=home&&home.qotd;if(!Q||!QB||qSub===null||(Q.mine&&Q.mine[qSub]))return;
  var s=qSub,p=pickFor(s);if(!p)return;var ch=QB.chapters[p.ch];
  document.querySelectorAll('#aaQ .aaQo button').forEach(function(b){b.disabled=true;});
  fetch('/__api/qotd',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({date:Q.date,s:s,ch:p.ch,q:p.q,v:v,subject:QB.subjects[ch.subject],chapter:ch.title})})
   .then(function(r){return r.json().then(function(d){return [r.ok||r.status===409,d];});})
   .then(function(x){if(x[0]&&x[1].mine){Q.mine=x[1].mine;paintQ();}else throw 0;})
   .catch(function(){document.querySelectorAll('#aaQ .aaQo button').forEach(function(b){b.disabled=false;});msgQ('Could not save. Please try again.');});
 }
 function msgQ(t){var el=$('#aaQ');if(el){var p=el.querySelector('p');if(p)p.textContent=t;}}
 function topHtml(){
  if(!home)return '';var h='';
  if(home.announcement)h+='<div class="aaAnn '+(home.announcement.kind==='important'?'important':'')+'">📢 '+esc(home.announcement.text)+'</div>';
  if(home.star)h+='<div class="aaStar">⭐ Star of the week: <b>'+home.star.names.map(esc).join(' & ')+'</b> with '+home.star.points+' points last week! 🎉</div>';
  var row='',tomorrow=dayAfter(home.today);
  (home.assignments||[]).forEach(function(a){
   var cls=a.for==='class',late=!a.done&&a.due&&a.due<=tomorrow,dueTxt=!a.due?'':a.due<home.today?'overdue ('+esc(a.due)+')':a.due===home.today?'due today':a.due===tomorrow?'due tomorrow':'due '+esc(a.due);
   row+='<div class="aaCard'+(late?' late':'')+'">'+(cls?'🏫 <b>Class test from Admin:</b> ':'📌 <b>Assigned:</b> ')+esc(a.chapter)+', Test '+a.test+(a.due?' · <span class="due">'+(late?'⚠️ ':'')+dueTxt+'</span>':'')+'<br>'+(a.done?'<span class="ok">✓ Done'+(a.score?' · '+esc(a.score):'')+'</span>':'Open <b>'+esc(a.subject)+' → '+esc(a.chapter)+'</b>, then Test '+a.test+(cls?' as a Class Quiz.':'.'))+'</div>';});
  if(home.streak)row+='<div class="aaCard aaStreak">🔥 '+home.streak+'-day streak</div>';
  if(row)h+='<div class="aaRow">'+row+'</div>';
  if(home.qotd)h+='<div class="aaCard aaQ" id="aaQ">'+qotdHtml()+'</div>';
  return h;
 }
 // ---- results screen: leaderboard after a finished test ----
 var MEDAL=['🥇','🥈','🥉'];
 function boardHtml(d){
  if(!d||(!d.enabled&&ME!=='admin'))return '';
  var B=boardTab==='all'?d.all:d.week;
  var h='<div class="panel" id="aaBoard"><h2>🏆 Class leaderboard</h2><div class="aaTabs"><button type="button" data-aab="week" class="'+(boardTab==='week'?'on':'')+'">This week</button><button type="button" data-aab="all" class="'+(boardTab==='all'?'on':'')+'">All time</button></div>';
  if(!d.enabled)h+='<p style="opacity:.75">Only you (admin) can see this; it is off for students.</p>';
  if(B.me)h+=B.me.rank?'<p>You are <b>'+(MEDAL[B.me.rank-1]||'#'+B.me.rank)+'</b> of '+B.players+' with <b>'+B.me.points+' points</b>'+(B.me.coins!=null?' and <b>🪙 '+B.me.coins+' coins</b>':'')+'.</p>':'<p>Answer practice questions correctly to get points. You have 0 so far'+(boardTab==='week'?' this week':'')+'.</p>';
  if(d.improved&&boardTab==='week')h+='<p>📈 Most improved this week: <b>'+esc(d.improved.name)+'</b> (+'+d.improved.up+' points on last week)</p>';
  if(B.top.length)h+='<table><thead><tr><th>#</th><th>Name</th><th>Points</th><th>🪙 Coins</th><th>Tests</th></tr></thead><tbody>'+B.top.map(function(p){return '<tr'+(p.me?' class="me"':'')+'><td>'+(MEDAL[p.rank-1]||p.rank)+'</td><td>'+esc(p.name)+'</td><td><b>'+p.points+'</b></td><td>'+(p.coins!=null?p.coins:'–')+'</td><td>'+p.tests+'</td></tr>';}).join('')+'</tbody></table>';
  else h+='<p>No points yet'+(boardTab==='week'?' this week':'')+'.</p>';
  h+='<p style="opacity:.7;font-size:.85rem">+1 point (and 1 🪙 coin) for every correct answer in Practice mode and on the practice page. No minus marks. Repeating the same test on the same day does not add points.</p>';
  return h+'</div>';
 }
 // ---- class review after a Class Quiz (Class Quiz and Admin) ----
 function runOnScreen(b){
  var p=$('main.page.results .resultTop p');if(!p)return null;var t=p.textContent,m=t.match(/Test ([0-9]+) *$/);if(!m)return null;
  var best=null;
  for(var i=0;i<localStorage.length;i++){var k=localStorage.key(i);if(k.indexOf(P)!==0)continue;try{var g=JSON.parse(localStorage.getItem(k));
   if(g&&g.mode&&g.answers&&g.answers.length&&(g.n%500)+1===+m[1]&&b.chapters[g.ch]&&t.indexOf(b.chapters[g.ch].title)>=0&&(!best||g.when>best.when))best=g;}catch(e){}}
  return best;
 }
 function reviewHtml(g,b){
  var ch=b.chapters[g.ch];if(!ch)return '';var forms=ch.v,row=forms[g.n%forms.length];
  var n=g.mode===2?rollsInRun(g):g.t,wrong='',right='',w=0,r=0,sk=0;
  for(var i=0;i<g.answers.length;i++){
   var q=ch.q[row[i]];if(!q)continue;var v=g.answers[i],who=g.mode===1?'Team '+'ABCDEFGH'.charAt(i%n):'Roll '+(i%n+1);
   var head='<b>Q'+(i+1)+'</b> · <small>'+who+'</small>'+(q[4]?' · <small>🖼️ picture question</small>':'')+'<br>'+esc(q[1]);
   if(v===0){r++;right+='<div class="aaRvI">'+head+'<br><span class="g">✓ '+esc(q[2][0])+'</span></div>';}
   else{w++;if(v>=4)sk++;wrong+='<div class="aaRvI">'+head+'<br><span class="x">✗ '+(v===4?'Skipped':v===5?'Time over':esc(q[2][v]))+'</span> &nbsp; <span class="g">✓ '+esc(q[2][0])+'</span>'+(q[3]?'<br><small>'+esc(q[3])+'</small>':'')+'</div>';}
  }
  var h='<section class="panel" id="aaReview"><div class="aaRvTop"><h2 style="margin:0">📋 Class review</h2><div class="aaRvBtns">'+(w?'<button type="button" class="p" data-aarv="replay">🔁 Play only the wrong questions</button>':'')+'<button type="button" data-aarv="print">🖨️ Print</button></div></div>';
  h+='<p><b style="color:#4ade80">Correct '+r+'</b> · <b style="color:#ff8a9c">Wrong '+w+'</b>'+(sk?' ('+sk+' skipped or time over, counted as wrong)':'')+'</p>';
  h+='<h3>❌ Wrong and skipped ('+w+')</h3>'+(wrong||'<p>None! Everyone got every question right. 🎉</p>');
  h+='<details><summary><b>✅ Correct ('+r+')</b></summary>'+(right||'<p>None.</p>')+'</details></section>';
  return h;
 }
 function replayWrong(g,b){
  var ch=b.chapters[g.ch],row=ch.v[g.n%ch.v.length],list=[];
  for(var i=0;i<g.answers.length;i++)if(g.answers[i]!==0&&ch.q[row[i]]&&!ch.q[row[i]][4])list.push([g.ch,row[i]]);
  if(!list.length){alert('The wrong questions are all picture questions. Use Review answers instead.');return;}
  try{set.call(localStorage,'aa.replay',JSON.stringify({items:list,label:'Wrong questions · '+ch.title,subject:b.subjects[ch.subject],chapter:ch.title,ch:g.ch}));}catch(e){}
  location.href=((window.AA&&AA.BASE)||'/')+'me/?replay=1#practice';
 }
 var decorating=false;
 // ---- coins, power-ups, class lifelines, power-up break ----
 var POW={fifty:['✂️','50:50'],remove1:['🪓','Remove one'],hint:['💡','Hint'],peek:['👀','Class peek'],stop:['⏸️','Stop time'],time:['⏱️','+15 s'],retry:['🔁','Second chance']};
 var autoUsed={},slowDone={};
 var usedQ={k:'',items:{}},hintText='';
 function toast(t){var el=$('#aaToast');if(!el){el=document.createElement('div');el.id='aaToast';document.body.appendChild(el);}el.textContent=t;el.hidden=false;clearTimeout(el._t);el._t=setTimeout(function(){el.hidden=true;},3500);}
 function paintCoins(){var c=$('#aaCoins');if(c&&home)c.textContent='🪙 '+(home.coins||0)+(home.doubleNext?' · ✖️2 on':'');}
 function refreshCoins(){if(ME!=='student')return;fetch('/__api/wallet').then(function(r){return r.json();}).then(function(w){applyWallet(w);}).catch(function(){});}
 function qOf(b,info){var ch=b.chapters[info.ch];if(!ch)return null;var row=ch.v[info.n%ch.v.length];return ch.q[row[info.i]];}
 function lifeLeft(info,item){var who=info.mode===1?String(info.i%info.t):'all',max=info.mode===1?1:2,u={};try{u=JSON.parse(localStorage.getItem('aa.life.'+info.id)||'{}');}catch(e){}return max-((u[who]&&u[who][item])||0);}
 function lifeUse(info,item){var who=info.mode===1?String(info.i%info.t):'all',u={};try{u=JSON.parse(localStorage.getItem('aa.life.'+info.id)||'{}');}catch(e){}u[who]=u[who]||{};u[who][item]=(u[who][item]||0)+1;try{set.call(localStorage,'aa.life.'+info.id,JSON.stringify(u));}catch(e){}}
 function powList(info){
  var practice=info.mode===0,l=[];
  if(practice&&ME!=='student'&&ME!=='admin')return [];
  if(!practice&&!CAN_CLASS)return [];
  var items=practice?['fifty','remove1','hint','peek','stop','time','retry']:['fifty','hint','stop'];
  items.forEach(function(it){
   if((it==='stop'||it==='time')&&(!info.timer||info.feedback||info.stopped))return;
   if(it==='retry'&&!(info.feedback&&info.last>=1&&info.last<=3&&info.i<info.total-1))return;
   if((it==='fifty'||it==='remove1'||it==='hint'||it==='peek')&&info.feedback)return;
   l.push(it);
  });
  return l;
 }
 function powHtml(){
  var P=window.QuizVoltPower,info=P&&P.info();if(!info||info.overlay)return '';
  var k=info.id+':'+info.i;if(usedQ.k!==k){usedQ={k:k,items:{}};hintText='';}
  var l=powList(info);if(!l.length&&!(info.mode===0&&ME==='student'))return '';
  var practice=info.mode===0,h='<div id="aaPow" role="group" aria-label="Power-ups"><span class="aaPowT">'+(practice?'⚡ Power-ups':info.mode===1?'🛟 Team '+'ABCDEFGH'.charAt(info.i%info.t)+' lifelines':'🛟 Class lifelines')+'</span>';
  l.forEach(function(it){var n=practice?((home&&home.inv&&home.inv[it])||0):lifeLeft(info,it);h+='<button type="button" data-aapow="'+it+'"'+(n<=0||usedQ.items[it]?' disabled':'')+' title="'+POW[it][1]+'">'+POW[it][0]+' '+POW[it][1]+'<b>'+n+'</b></button>';});
  if(hintText)h+='<div class="aaHint">'+hintText+'</div>';
  return h+'</div>';
 }
 function paintPow(){var a=$('main.arena');if(!a)return;var old=$('#aaPow'),html=powHtml();if(!html){if(old)old.remove();return;}var d=document.createElement('div');d.innerHTML=html;var n=d.firstChild;if(old)old.replaceWith(n);else{var ans=a.querySelector('.answers');if(ans&&ans.nextSibling)a.insertBefore(n,ans.nextSibling);else a.appendChild(n);}}
 function applyPow(it,info){
  var P=window.QuizVoltPower;
  if(it==='stop')return P.stopTime();
  if(it==='time')return P.addTime(15);
  if(it==='retry')return P.retry();
  return bank().then(function(b){var q=b&&qOf(b,info);if(!q)return false;
   if(it==='hint'){var ch=b.chapters[info.ch];hintText='💡 Topic: <b>'+esc(q[5]||ch.title)+'</b> · '+esc(b.subjects[ch.subject]);return true;}
   if(it==='peek'){var C=b.chapters[info.ch],qid=C.v[info.n%C.v.length][info.i];return fetch('/__api/qstats?ch='+info.ch).then(function(r){return r.json();}).then(function(st){var e=st&&st[qid];hintText=e&&e[1]?'👀 The class got this right <b>'+Math.round(e[0]/e[1]*100)+'%</b> of the time ('+e[1]+' tries).':'👀 Nobody in the class has tried this question yet.';return true;});}
   var wrong=[].filter.call(document.querySelectorAll('main.arena .answer'),function(btn){var t=btn.querySelector('.answerText');return t&&t.textContent!==q[2][0]&&!btn.disabled;});
   wrong.sort(function(){return Math.random()-.5;}).slice(0,it==='remove1'?1:2).forEach(function(btn){btn.classList.add('aaGone');btn.disabled=true;});return true;});
 }
 function usePow(it){
  var P=window.QuizVoltPower,info=P&&P.info();if(!info||usedQ.items[it])return;
  usedQ.items[it]=1;
  if(info.mode!==0){lifeUse(info,it);Promise.resolve(applyPow(it,info)).then(paintPow);return;}
  fetch('/__api/power',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({item:it})}).then(function(r){return r.json().then(function(j){return [r.ok,j];});})
   .then(function(x){if(!x[0]){usedQ.items[it]=0;toast(x[1].error||'Could not use it.');return;}home.inv=x[1].inv;Promise.resolve(applyPow(it,info)).then(function(){if(it!=='retry')paintPow();});})
   .catch(function(){usedQ.items[it]=0;toast('Could not reach the server.');});
 }
 // ---- shop (students only; opens once as a 30-second break halfway through a practice test) ----
 var shopTimer=0;
 var KIND={q:'Use during a question',use:'Switch on for your next test',auto:'Works by itself',bank:'Save coins',box:'Surprise',live:'Live Quiz only'};
 function shopBody(w){
  var S=w.shop||(home&&home.shop)||{},on=w.on||{},h='',groups={};
  Object.keys(S).forEach(function(k){(groups[S[k].kind]=groups[S[k].kind]||[]).push(k);});
  var act=[];if(on.double)act.push('✖️2 Double');if(on.triple)act.push('🔥 Triple');if(on.chapter)act.push('📚 Chapter master ('+esc(on.chapter.name)+')');if(on.booster)act.push('💰 Coin booster');if(on.slow)act.push('⏳ Slow motion');if(on.autoretry)act.push('🔁 Auto second chance');if(w.boostToday)act.push('🔥 Streak boost today');
  h+='<div class="aaTop2" style="margin:10px 0"><span>'+(act.length?'<b>On for your next test:</b> '+act.join(' · '):'Spend coins on power-ups. Your points never go down.')+'</span>'+(w.spunToday?'<span style="opacity:.7">🎟️ Spun today</span>':'<button type="button" data-aaspin="1" style="font:700 .9rem Rubik,system-ui,sans-serif;padding:8px 14px;border-radius:10px;border:0;background:#4ade80;color:#0b2b1c;cursor:pointer">🎟️ Free daily spin</button>')+'</div>';
  if(w.bank&&w.bank.length)h+='<p style="opacity:.85">🏦 Saved: '+w.bank.map(function(d){return d.amt+' coins on '+d.due.slice(0,10);}).join(', ')+'</p>';
  ['q','use','auto','bank','box','live'].forEach(function(kind){if(!groups[kind])return;h+='<h3 style="margin:14px 0 4px">'+KIND[kind]+'</h3><div class="aaGrid">';
   groups[kind].forEach(function(k){var it=S[k],own=(w.inv&&w.inv[k])||0,isOn=k==='streak'?w.boostToday:!!on[k];
    h+='<div class="aaItem"><b>'+it.icon+' '+esc(it.name)+'</b> <span style="float:right">🪙 '+it.price+'</span><br><span style="opacity:.8">'+esc(it.about)+'</span>'+(kind==='bank'||kind==='box'?'':'<br><span style="opacity:.8">You have: <b>'+own+'</b></span>')+'<button type="button" data-aabuy="'+k+'"'+(w.coins<it.price?' disabled':'')+'>'+(kind==='box'?'Open':kind==='bank'?'Save 50':'Buy')+'</button>'+(kind==='use'&&own>0&&!isOn?'<button type="button" data-aause="'+k+'" style="background:#4ade80">'+(k==='streak'?'Use today':'Turn on')+'</button>':'')+(kind==='use'&&isOn?'<div style="margin-top:6px;color:#4ade80;font-weight:700">✓ On</div>':'')+'</div>';});
   h+='</div>';});
  return h;
 }
 function applyWallet(w){if(!home)return;home.coins=w.coins;home.inv=w.inv;home.on=w.on||{};home.doubleNext=w.doubleNext;paintCoins();if(!$('#aaShop').hidden){$('#aaShopBody').innerHTML=shopBody(w);$('#aaShopInfo').innerHTML='<b>🪙 '+w.coins+'</b> coins';}}
 function openShop(isBreak){
  if(ME!=='student')return;
  var P=window.QuizVoltPower;if(P)P.pause();
  $('#aaShop').hidden=false;$('#aaShopBody').innerHTML='<p>Loading…</p>';$('#aaShopT').textContent=isBreak?'⚡ Power-up break!':'⚡ Power-up shop';
  fetch('/__api/wallet').then(function(r){return r.json();}).then(applyWallet);
  clearInterval(shopTimer);
  if(isBreak){var left=30;$('#aaShopClose').textContent='Back to quiz ('+left+')';shopTimer=setInterval(function(){left--;if(left<=0){closeShop();return;}$('#aaShopClose').textContent='Back to quiz ('+left+')';},1000);}
  else $('#aaShopClose').textContent='Close';
 }
 function closeShop(){clearInterval(shopTimer);$('#aaShop').hidden=true;var P=window.QuizVoltPower;if(P)P.resume();paintPow();}
 function buy(item,use,spin){
  fetch(spin?'/__api/spin':use?'/__api/power':'/__api/shop',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({item:item})}).then(function(r){return r.json().then(function(j){return [r.ok,j];});})
   .then(function(x){if(!x[0]){toast(x[1].error||'Could not do that.');return;}applyWallet(x[1]);var S=(home&&home.shop)||{};
    toast(spin?'🎟️ You won '+x[1].text+'!':x[1].got?x[1].got:x[1].text?x[1].text:use?(S[item]?S[item].icon+' '+S[item].name+' is on!':'On!'):'Bought! Use it from the ⚡ Power-ups bar.');})
   .catch(function(){toast('Could not reach the server.');});
 }
 function activeEffects(){
  var P=window.QuizVoltPower,info=P&&P.info();if(!info||info.mode!==0||ME!=='student'||!home||!home.on)return;
  var k=info.id+':'+info.i;
  if(home.on.slow&&info.timer&&!info.feedback&&!slowDone[k]){slowDone[k]=1;if(P.addTime(Math.round(info.timer*0.5)))toast('⏳ Slow motion: +'+Math.round(info.timer*0.5)+' s');}
  if(home.on.autoretry&&info.feedback&&info.last>=1&&info.last<=3&&info.i<info.total-1){var n=autoUsed[info.id]||0;if(n<3&&!autoUsed[k]){autoUsed[k]=1;autoUsed[info.id]=n+1;toast('🔁 Auto second chance ('+(n+1)+'/3): try again!');setTimeout(function(){P.retry();},1100);}}
 }
 function checkBreak(){
  var P=window.QuizVoltPower,info=P&&P.info();if(!info||info.mode!==0||ME!=='student'||!info.feedback||info.total<6)return;
  if(info.i+1!==Math.floor(info.total/2))return;
  var key='aa.break.'+info.id;try{if(localStorage.getItem(key))return;set.call(localStorage,key,'1');}catch(e){return;}
  setTimeout(function(){openShop(true);},600);
 }
 function decorate(){
  if(decorating)return;decorating=true;
  try{
   var lobby=document.body.className==='lobby'&&$('main.lobbyBody');
   if(lobby&&home&&!$('#aaTop')){var t=topHtml();if(t){var d=document.createElement('div');d.id='aaTop';d.innerHTML=t;lobby.parentNode.insertBefore(d,lobby);}}
   if(document.body.className==='playing'&&$('main.arena')&&!$('#aaPow'))paintPow();
   if(document.body.className==='playing'){checkBreak();activeEffects();}
   var res=$('main.page.results');
   if(!CAN_CLASS){var act=$('.mode.active[data-i="3"]'),pr=$('.mode[data-i="0"]');if(act&&pr)setTimeout(function(){pr.click();},0);}
   if(res&&CAN_CLASS&&!$('#aaReview')&&!res.dataset.aaRv){res.dataset.aaRv='1';
    bank().then(function(b){var g=b&&runOnScreen(b);if(!g||$('#aaReview')||!document.contains(res))return;var html=reviewHtml(g,b);if(!html)return;var d=document.createElement('div');d.innerHTML=html;var before=res.querySelector('.revisionBoard');res.insertBefore(d.firstChild,before||null);reviewRun=g;});}
   if(res&&boardFor&&!$('#aaBoard')){var marker=document.createElement('div');marker.id='aaBoard';res.appendChild(marker);boardFor=null;
    fetch('/__api/leaderboard',{credentials:'same-origin'}).then(function(r){return r.json();}).then(function(d){boardData=d;var m=$('#aaBoard');if(!m)return;var html=boardHtml(d);if(html)m.outerHTML=html;else m.remove();}).catch(function(){});}
  }finally{decorating=false;}
 }
 // ---- report a question / suggestion box ----
 var ctx=null,kind='question';
 function openModal(k){
  kind=k;var q=$('.question h1'),opts=[].map.call(document.querySelectorAll('.answer .answerText'),function(e){return e.textContent.trim();});
  ctx=k==='question'?{subject:lastSubject,chapter:head(),question:q?q.textContent.trim():'',options:opts,where:'Quiz'}:{where:'Suggestion box'};
  $('#aaMT').textContent=k==='question'?'⚠️ Report this question':'💡 Suggestion box';
  $('#aaMQ').textContent=k==='question'?(ctx.question||''):'Ideas or problems with the website? Tell the admin here.';
  $('#aaReason').style.display=$('#aaRL').style.display=k==='question'?'':'none';
  $('#aaNL').textContent=k==='question'?'Anything to add? (optional)':'Your suggestion';
  $('#aaNote').value='';$('#aaMsg').textContent='';$('#aaSend').disabled=false;$('#aaModal').hidden=false;$('#aaNote').focus();
 }
 function closeModal(){$('#aaModal').hidden=true;}
 function send(){
  var note=$('#aaNote').value.trim();if(kind==='suggestion'&&!note){$('#aaMsg').textContent='Type your suggestion first.';return;}
  $('#aaSend').disabled=true;$('#aaMsg').textContent='Sending…';
  fetch('/__api/report',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({kind:kind,reason:kind==='question'?$('#aaReason').value:'',note:note,ctx:ctx})})
   .then(function(r){if(!r.ok)throw 0;$('#aaMsg').textContent='Thank you! The admin will see it.';setTimeout(closeModal,1200);})
   .catch(function(){$('#aaMsg').textContent='Could not send. Please try again.';$('#aaSend').disabled=false;});
 }
 document.addEventListener('click',function(e){
  var t=e.target.closest&&e.target.closest('button');if(!t)return;
  if(t.dataset.aapow){usePow(t.dataset.aapow);return;}
  if(t.dataset.aabuy){buy(t.dataset.aabuy,false);return;}
  if(t.dataset.aause){buy(t.dataset.aause,true);return;}
  if(t.dataset.aaspin){buy('',false,true);return;}
  if(t.id==='aaShopClose'){closeShop();return;}
  if(t.dataset.aaq!=null){answerQotd(+t.dataset.aaq);return;}
  if(t.dataset.aaqs!=null){qSub=+t.dataset.aaqs;paintQ();return;}
  if(t.dataset.aab){boardTab=t.dataset.aab;var m=$('#aaBoard');if(m&&boardData)m.outerHTML=boardHtml(boardData);return;}
  if(t.dataset.aarv==='print'){window.print();return;}
  if(t.dataset.aarv==='replay'){if(reviewRun)bank().then(function(b){replayWrong(reviewRun,b);});return;}
  if(t.id==='aaReportBtn')openModal('question');else if(t.id==='aaSuggest')openModal('suggestion');
  else if(t.id==='aaCancel')closeModal();else if(t.id==='aaSend')send();
  else if(t.id==='aaProjBtn'){var on=document.documentElement.classList.toggle('aaProj');try{if(on&&document.documentElement.requestFullscreen)document.documentElement.requestFullscreen();else if(!on&&document.fullscreenElement)document.exitFullscreen();}catch(err){}}
 },true);
 document.addEventListener('keydown',function(e){if($('#aaShop')&&!$('#aaShop').hidden){e.stopPropagation();if(e.key==='Escape')closeShop();return;}if($('#aaModal').hidden)return;e.stopPropagation();if(e.key==='Escape')closeModal();},true);
 try{new MutationObserver(watch).observe(document.body,{childList:true,subtree:true});}catch(e){}
 watch();loadHome();
 for(var k=0;k<localStorage.length;k++){
   var storedKey=localStorage.key(k);
   if(storedKey.indexOf(P)===0){
     try { report(JSON.parse(localStorage.getItem(storedKey))); }catch(e){}
   }
 }
})();</script>`;
}

// ---------- main ----------
// ---------- Live Quiz (host shows questions on the projector; players join with a 6-digit code) ----------
// Players read the public game state straight from the database (function public.live_get), which costs nothing.
// Only joining, answering, power-ups and the host's own screen go through this server.
let BANK = null, BANK_AT = 0;
async function getBank() {
  if (BANK && Date.now() - BANK_AT < 3600e3) return BANK;
  const r = await fetch(globalThis.AA_BANK_URL || "https://schoolabhyaas.github.io/bank.json?v=2");
  if (!r.ok) throw new Error("bank");
  BANK = await r.json(); BANK_AT = Date.now(); return BANK;
}
const LIVE_POWERS = { fifty: "50:50", remove1: "Remove one", hint: "Hint", time: "+15 s", stop: "Stop time", double: "Double points", shield: "Shield", speed: "Speed boost", hide: "Hide my score" };
const rid = n => { const b = new Uint8Array(n); crypto.getRandomValues(b); return hex(b); };
function shuffled(a) { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
async function livePlayers(store, code) {
  const { blobs } = await store.list({ prefix: "live/" + code + "/p/" });
  const keys = blobs.map(b => b.key), out = [];
  if (!keys.length) return out;
  const got = store.getMany ? await store.getMany(keys) : Object.fromEntries(await Promise.all(keys.map(async k => [k, await store.get(k)])));
  for (const k of keys) { try { out.push(JSON.parse(got[k])); } catch (e) {} }
  return out.sort((a, b) => (a.joined < b.joined ? -1 : 1));
}
async function liveAnswers(store, code, qi) {
  const pre = "live/" + code + "/a/" + qi + "/";
  const { blobs } = await store.list({ prefix: pre });
  const keys = blobs.map(b => b.key), out = {};
  if (!keys.length) return out;
  const got = store.getMany ? await store.getMany(keys) : Object.fromEntries(await Promise.all(keys.map(async k => [k, await store.get(k)])));
  for (const k of keys) { try { out[k.slice(pre.length)] = JSON.parse(got[k]); } catch (e) {} }
  return out;
}
function livePublic(m, players, answered) {
  const inP = players.filter(p => p.status === "in");
  const ranked = inP.map(p => ({ pid: p.pid, name: p.hidden && m.phase !== "end" ? "🤫 Hidden player" : p.name, score: (m.scores || {})[p.pid] || 0 })).sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
  ranked.forEach((p, i) => { p.rank = i && p.score === ranked[i - 1].score ? ranked[i - 1].rank : i + 1; });
  const q = m.qi >= 0 && m.qi < m.qs.length ? m.qs[m.qi] : null;
  return {
    code: m.code, v: Date.now(), now: Date.now(), phase: m.phase, qi: m.qi, total: m.qs.length, secs: m.secs, testMode: !!m.testMode,
    host: m.hostName, subject: m.subject, chapter: m.chapter,
    q: q && m.phase !== "lobby" ? { prompt: q.prompt, opts: q.opts } : null,
    deadline: m.deadline || 0, answered: answered || 0, count: inP.length,
    players: ranked, pend: players.filter(p => p.status === "pending").map(p => p.pid), denied: players.filter(p => p.status === "denied").map(p => p.pid),
    reveal: m.phase === "reveal" || m.phase === "end" ? (q ? { correct: q.correct, counts: m.counts || [0, 0, 0, 0], why: q.why || "" } : null) : null,
    last: m.phase === "reveal" || m.phase === "end" ? (m.last || {}) : {},
  };
}
async function liveReveal(store, m, players) {
  const q = m.qs[m.qi], ans = await liveAnswers(store, m.code, m.qi), counts = [0, 0, 0, 0], last = {};
  m.scores = m.scores || {}; m.right = m.right || {};
  for (const p of players) if (p.status === "in") {
    const a = ans[p.pid];
    if (!a) { last[p.pid] = { ok: false, pts: 0, c: -1 }; continue; }
    counts[a.c]++;
    const ok = a.c === q.correct, limit = m.secs * 1000 + (a.ext || 0);
    const pts = ok ? Math.round((500 + 500 * Math.max(0, 1 - a.t / limit) * (a.speed ? 2 : 1)) * (a.x2 ? 2 : 1)) : (a.shield ? 200 : 0);
    m.scores[p.pid] = (m.scores[p.pid] || 0) + pts;
    if (ok) m.right[p.pid] = (m.right[p.pid] || 0) + 1;
    last[p.pid] = { ok, pts, c: a.c };
  }
  m.counts = counts; m.last = last; m.phase = "reveal";
}
async function liveSaveResults(store, m, players) {
  for (const p of players) if (p.status === "in" && p.kind === "student" && p.user) {
    const key = "results/" + p.user, list = await getJSON(store, key, []);
    if (list.some(r => r.runId === "live-" + m.code)) continue;
    const right = (m.right || {})[p.pid] || 0;
    list.push({ time: new Date().toISOString(), source: "Live", runId: "live-" + m.code, subject: m.subject, chapter: m.chapter, ch: m.ch, test: m.test || null, mode: "Live quiz" + (m.testMode ? " (test mode)" : ""),
      score: right, total: m.qs.length, answered: m.qs.length, wrong: m.qs.length - right, skipped: 0, timeout: 0, qn: 0 });
    await store.setJSON(key, list.slice(-MAX_RESULTS));
  }
}
async function liveSave(store, m, players, answered) {
  await store.setJSON("live/" + m.code + "/meta", m);
  await store.setJSON("livepub/" + m.code, livePublic(m, players, answered));
}
async function liveApi(request, store, url, path) {
  const sessionId = await readSession(request);
  const users = await loadUsers(store);
  const me = sessionId && users[sessionId] && !users[sessionId].blocked ? { id: sessionId, ...users[sessionId] } : null;
  let b = {};
  if (request.method === "POST") { try { b = await request.json(); } catch (e) { return json({ error: "Bad data." }, 400); } }
  const code = String(b.code || url.searchParams.get("code") || "").replace(/\D/g, "").slice(0, 6);
  const room = code.length === 6 ? await getJSON(store, "live/" + code + "/meta", null) : null;
  const meta = room?.expires && room.expires <= Date.now() ? null : room;
  const signedHost = me && canHost(me);
  const selectedTeacher = url.searchParams.get("quizView") === "teacher";
  const hostToken = request.headers.get("x-aa-room-host") || "";
  const hostAction = ["/__live/create", "/__live/host", "/__live/act"].includes(path);
  const guestHost = hostAction && /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(hostToken)
    ? "browser:" + hex(await crypto.subtle.digest("SHA-256", enc.encode(hostToken))) : "";
  const isHost = m => !!m && (m.host === guestHost || !!me && (m.host === me.id || me.role === "admin"));

  if (path === "/__live/bank") return json({ ok: true });
  if (path === "/__live/create" && request.method === "POST") {
    if (!signedHost && (!selectedTeacher || !guestHost || users[sessionId]?.blocked)) {
      return json({ error: "Choose Teacher to host a Live Quiz." }, 403);
    }
    let bank; try { bank = await getBank(); } catch (e) { return json({ error: "Could not load the questions. Try again." }, 503); }
    const ch = Math.trunc(Number(b.ch)), C = bank.chapters[ch];
    if (!C || !C.number) return json({ error: "Choose a chapter." }, 400);
    const count = Math.max(3, Math.min(30, Math.trunc(Number(b.count) || 10))), secs = Math.max(10, Math.min(90, Math.trunc(Number(b.secs) || 20)));
    const test = Math.trunc(Number(b.test)) || 0;
    const pool = test > 0 ? C.v[(test - 1) % C.v.length] : shuffled(C.q.map((_, i) => i));
    const ids = []; for (const i of pool) { if (ids.length >= count) break; if (C.q[i] && !C.q[i][4] && !ids.includes(i)) ids.push(i); }
    const qs = ids.map(i => { const r = C.q[i], order = shuffled([0, 1, 2, 3]); return { id: i, prompt: r[1], opts: order.map(o => r[2][o]), correct: order.indexOf(0), why: r[3] || "", topic: r[5] || C.title }; });
    let c = "";
    for (let k = 0; k < 20; k++) {
      const candidate = String(100000 + crypto.getRandomValues(new Uint32Array(1))[0] % 900000);
      if (!(await getJSON(store, "live/" + candidate + "/meta", null))) {
        c = candidate;
        break;
      }
    }
    if (!c) return json({ error: "Please try creating another room." }, 503);
    const m = { code: c, host: signedHost ? me.id : guestHost, hostName: me?.name || clip(b.name, 24) || "Teacher", created: new Date().toISOString(), ch, chapter: C.title, subject: bank.subjects[C.subject], test: test || null,
      secs, testMode: !!b.testMode, qs, phase: "lobby", qi: -1, scores: {}, right: {} };
    if (!signedHost) m.expires = Date.now() + 10800000;
    await liveSave(store, m, [], 0);
    return json({ code: c });
  }
  if (path === "/__live/host") {
    if (!meta) return json({ error: "No quiz with that code." }, 404);
    if (!isHost(meta)) return json({ error: "Only the host can open this screen." }, 403);
    const players = await livePlayers(store, code);
    let answered = 0;
    if (meta.phase === "question") {
      const ans = await liveAnswers(store, code, meta.qi), inP = players.filter(p => p.status === "in");
      answered = inP.filter(p => ans[p.pid]).length;
      const pre = "live/" + code + "/w/" + meta.qi + "/", wk = (await store.list({ prefix: pre })).blobs.map(x => x.key);
      const wv = wk.length ? (store.getMany ? await store.getMany(wk) : {}) : {};
      const maxExt = Math.max(0, ...Object.values(wv).map(v => { try { return JSON.parse(v).ext || 0; } catch (e) { return 0; } }));
      if ((inP.length && answered >= inP.length) || Date.now() > meta.deadline + maxExt + 1000) await liveReveal(store, meta, players);
    }
    await liveSave(store, meta, players, answered);
    const view = livePublic(meta, players, answered);
    view.pending = players.filter(p => p.status === "pending").map(p => ({ pid: p.pid, name: p.name }));
    view.q = meta.qi >= 0 && meta.qs[meta.qi] ? { prompt: meta.qs[meta.qi].prompt, opts: meta.qs[meta.qi].opts } : null;
    return json(view);
  }
  if (path === "/__live/act" && request.method === "POST") {
    if (!meta) return json({ error: "No quiz with that code." }, 404);
    if (!isHost(meta)) return json({ error: "Only the host can do that." }, 403);
    const act = String(b.act || ""), players = await livePlayers(store, code);
    if (act === "approve" || act === "deny" || act === "kick") {
      const p = players.find(x => x.pid === b.pid); if (!p) return json({ error: "That player left." }, 404);
      p.status = act === "approve" ? "in" : "denied";
      await store.setJSON("live/" + code + "/p/" + p.pid, p);
    } else if (act === "start" || act === "next") {
      if (meta.phase === "question") await liveReveal(store, meta, players);
      if (meta.qi + 1 >= meta.qs.length) { meta.phase = "end"; await liveSaveResults(store, meta, players); }
      else { meta.qi++; meta.phase = "question"; meta.qStart = Date.now(); meta.deadline = meta.qStart + meta.secs * 1000 + 1500; meta.counts = null; meta.last = {}; }
    } else if (act === "reveal") {
      if (meta.phase === "question") await liveReveal(store, meta, players);
    } else if (act === "end") {
      if (meta.phase === "question") await liveReveal(store, meta, players);
      meta.phase = "end"; await liveSaveResults(store, meta, players);
    } else return json({ error: "Unknown action." }, 400);
    await liveSave(store, meta, players, 0);
    return json({ ok: true });
  }
  if (path === "/__live/join" && request.method === "POST") {
    if (!meta) return json({ error: "No quiz with that code. Check the code on the screen." }, 404);
    if (meta.phase === "end") return json({ error: "This quiz has already finished." }, 410);
    let p;
    if (me && me.role !== "class") {
      const pid = "u-" + me.id, had = await getJSON(store, "live/" + code + "/p/" + pid, null);
      p = had || { pid, name: me.name, kind: me.role === "student" ? "student" : "staff", user: me.id, status: me.pending ? "pending" : "in", secret: rid(12), joined: new Date().toISOString() };
      if (p.status === "denied") return json({ error: "The host removed you from this quiz." }, 403);
    } else {
      const name = String(b.name || "").trim().replace(/\s+/g, " ").slice(0, 24);
      if (name.length < 2) return json({ error: "Type your name (at least 2 letters)." }, 400);
      p = { pid: "g-" + rid(5), name: name + " (guest)", kind: "guest", status: "pending", secret: rid(12), joined: new Date().toISOString() };
    }
    await store.setJSON("live/" + code + "/p/" + p.pid, p);
    return json({ pid: p.pid, secret: p.secret, status: p.status, name: p.name, kind: p.kind, testMode: !!meta.testMode });
  }
  // a player's own actions: checked with the secret given at join
  const p = meta && b.pid ? await getJSON(store, "live/" + code + "/p/" + String(b.pid).slice(0, 40), null) : null;
  if (!meta || !p || p.secret !== b.secret) return json({ error: "Please join the quiz again." }, 403);
  if (p.status !== "in") return json({ error: p.status === "pending" ? "Wait for the host to let you in." : "The host removed you from this quiz." }, 403);
  const qi = Math.trunc(Number(b.qi)), q = meta.qs[qi];
  if (meta.phase !== "question" || qi !== meta.qi || !q) return json({ error: "That question is closed." }, 409);
  const pwKey = "live/" + code + "/w/" + qi + "/" + p.pid, pw = await getJSON(store, pwKey, {});
  if (path === "/__live/answer" && request.method === "POST") {
    const c = Math.trunc(Number(b.c));
    if (!(c >= 0 && c <= 3)) return json({ error: "Bad answer." }, 400);
    const aKey = "live/" + code + "/a/" + qi + "/" + p.pid;
    if (await getJSON(store, aKey, null)) return json({ error: "You already answered." }, 409);
    const t = Date.now() - meta.qStart;
    if (Date.now() > meta.deadline + (pw.ext || 0)) return json({ error: "Time is up for this question." }, 409);
    await store.setJSON(aKey, { c, t: Math.max(0, t), ext: pw.ext || 0, x2: !!pw.x2, shield: !!pw.shield, speed: !!pw.speed });
    return json({ ok: true });
  }
  if (path === "/__live/power" && request.method === "POST") {
    const item = String(b.item || "");
    if (meta.testMode) return json({ error: "Power-ups are off: the host is running this quiz in Test mode." }, 403);
    if (!LIVE_POWERS[item]) return json({ error: "That power-up can't be used here." }, 400);
    if (p.kind !== "student") return json({ error: "Power-ups are for signed-in students." }, 403);
    if ((pw.used || {})[item]) return json({ error: "Already used on this question." }, 409);
    const w = await getWallet(store, p.user);
    if (!(w.inv[item] > 0)) return json({ error: `You have no ${LIVE_POWERS[item]} left. Buy more in the shop.` }, 400);
    w.inv[item]--; await store.setJSON("wallet/" + p.user, w);
    pw.used = { ...(pw.used || {}), [item]: 1 };
    const out = { ok: true, inv: w.inv };
    if (item === "fifty" || item === "remove1") { const gone = (pw.gone || []); const wrong = shuffled([0, 1, 2, 3].filter(i => i !== q.correct && !gone.includes(i))).slice(0, item === "fifty" ? 2 : 1); pw.gone = gone.concat(wrong); out.hide = pw.gone; }
    if (item === "shield") pw.shield = true;
    if (item === "speed") pw.speed = true;
    if (item === "hide") { p.hidden = true; await store.setJSON("live/" + code + "/p/" + p.pid, p); out.text = "🤫 Your name is hidden until the end."; }
    if (item === "hint") out.hint = "Topic: " + q.topic;
    if (item === "time" || item === "stop") { pw.ext = (pw.ext || 0) + (item === "time" ? 15000 : 30000); out.deadline = meta.deadline + pw.ext; }
    if (item === "double") pw.x2 = true;
    await store.setJSON(pwKey, pw);
    return json(out);
  }
  return json({ error: "Not found." }, 404);
}

export async function handle(request, store) {
  STORE = store;
  const url = new URL(request.url);
  const path = url.pathname.replace(/^\/(functions\/v1\/)?api(?=\/|$)/, "") || "/";

  if (path === "/__login") {
    if (request.method === "POST") {
      const f = await request.formData().catch(() => new FormData());
      const typed = String(f.get("username") || "").trim();
      const id = normal(typed);
      const next = safeNext(String(f.get("next") || ""));
      const users = await loadUsers(store);
      const account = users[id];
      if (account && passwordMatches(id, account, String(f.get("password") || ""))) {
        if (account.blocked) {
          await logSignIn(store, id, "blocked", request);
          return loginPage(next, "This account is blocked. Please ask the admin.", 403, typed);
        }
        await logSignIn(store, id, "ok", request);
        return redirect(next, { "x-aa-token": cookie(await makeToken(id)) });
      }
      await logSignIn(store, id, "wrong", request);
      return loginPage(next, "That username or password is not right. Please try again.", 401, typed);
    }
    if (await readSession(request)) return redirect(safeNext(url.searchParams.get("next")));
    return loginPage(safeNext(url.searchParams.get("next")), "");
  }
  if (path === "/__api/google-admin" && request.method === "POST") {
    const token = request.headers.get("x-aa-token") || "";
    if (token.length > 8192 || !token.startsWith("eyJ")) return json({ error: "Google sign-in required." }, 403);
    if (Number(request.headers.get("content-length")) > 8192) return json({ error: "Invalid request." }, 400);
    const raw = await request.text();
    if (raw.length > 8192) return json({ error: "Invalid request." }, 400);
    let googleToken;
    try { ({ googleToken } = JSON.parse(raw)); } catch { return json({ error: "Invalid request." }, 400); }
    if (typeof googleToken !== "string" || !googleToken) return json({ error: "Google sign-in required." }, 403);
    const verified = await fetch("https://schoolabhyaas.in/auth/verify-pages-google-admin", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ supabaseToken: token, googleToken }),
      redirect: "error", signal: AbortSignal.timeout(7000)
    }).catch(() => null);
    if (!verified?.ok || !(await verified.json().catch(() => null))?.authorized) {
      return json({ error: "Google account is not assigned to the school admin." }, 403);
    }
    const admin = (await loadUsers(store)).admin;
    if (admin?.role !== "admin" || admin.blocked) return json({ error: "School admin is unavailable." }, 403);
    await logSignIn(store, "admin", "ok", request);
    return new Response(null, { status: 204, headers: { "x-aa-token": await makeToken("admin"), "Cache-Control": "no-store" } });
  }
  if (path === "/__logout") return redirect("/__login", { "x-aa-token": cookie("", true) });

  // Live Quiz: guests may join without an account, so it checks sign-ins itself.
  if (path.startsWith("/__live/")) return liveApi(request, store, url, path);

  // Everything else needs a valid sign-in to an account that still exists and is not blocked.
  const sessionId = await readSession(request);
  const users = sessionId ? await loadUsers(store) : null;
  const account = sessionId ? users[sessionId] : null;
  if (!account || account.blocked) {
    const wantsPage = request.method === "GET" && (request.headers.get("accept") || "").includes("text/html");
    if (wantsPage) return redirect("/__login" + (path !== "/" ? "?next=" + encodeURIComponent(path + url.search) : ""), account?.blocked ? { "x-aa-token": cookie("", true) } : {});
    if (account?.blocked) return new Response(JSON.stringify({ error: "This account is blocked. Please ask the admin." }), { status: 403, headers: { "Content-Type": "application/json", "x-aa-token": "clear" } });
    return json({ error: "Please sign in." }, 401);
  }
  const id = sessionId;
  const requestedView = url.searchParams.get("quizView");
  const quizRole = ["student", "teacher", "class"].includes(requestedView) ? requestedView : account.role;

  if (path === "/__hub") return hubPage(id, account);
  if (path === "/__account") return accountPage(id, account);

  if (path === "/__api/signin" && request.method === "POST") { if (account.sso) await logSignIn(store, id, "ok", request); return json({ id, name: account.name, role: account.role, pending: !!account.pending }); }
  if (path === "/__api/me") return json({ id, userId: display(id), name: account.name, role: quizRole, pending: !!account.pending });

  if (path === "/__api/result" && request.method === "POST") {
    if (!store) return json({ error: "Saving is not available." }, 503);
    let r; try { r = await request.json(); } catch (e) { return json({ error: "Bad data." }, 400); }
    const clean = s => String(s ?? "").slice(0, 120);
    const num = (v, max) => { const n = Math.round(Number(v)); return Number.isFinite(n) && n >= 0 && n <= max ? n : null; };
    const total = num(r.total, 1000), score = num(r.score, 1000);
    if (total === null || score === null || score > total || !["Quiz", "Practice"].includes(r.source)) return json({ error: "Bad data." }, 400);
    const row = { time: new Date().toISOString(), source: r.source, runId: clean(r.runId), subject: clean(r.subject), chapter: clean(r.chapter), test: num(r.test, 100000), mode: clean(r.mode), score, total, answered: num(r.answered, 1000) ?? total, ended: !!r.ended };
    const ch = num(r.ch, 99); if (ch !== null) row.ch = ch;
    for (const k of ["wrong", "skipped", "timeout"]) { const v = num(r[k], 1000); if (v !== null) row[k] = v; }
    if (r.difficulty) row.difficulty = clean(r.difficulty).slice(0, 12);
    const key = "results/" + id;
    let list = [];
    try { list = (await store.get(key, { type: "json" })) || []; } catch (e) {}
    const earlier = row.runId ? list.find(x => x.runId === row.runId) : null;   // an ended test that is later finished counts once
    if (earlier) list = list.filter(x => x !== earlier);
    const qa = Array.isArray(r.qa) ? r.qa : [];
    row.qn = qa.length;
    try { await applyAnswers(store, id, qa.slice(earlier?.qn || 0)); } catch (e) {}
    const isPractice = row.source === "Practice" || (row.source === "Quiz" && (row.mode || "Practice") === "Practice");
    if (earlier) { for (const k of ["x2", "x3", "c2"]) if (earlier[k]) row[k] = true; }
    else if (isPractice) {
      const w = await getWallet(store, id), on = w.on; let changed = false;
      if (on.triple) { row.x3 = true; delete on.triple; changed = true; }
      else if (on.double) { row.x2 = true; delete on.double; changed = true; }
      if (on.chapter && on.chapter.ch === row.ch) { if (!row.x3) row.x2 = true; delete on.chapter; changed = true; }
      if (on.booster) { row.c2 = true; delete on.booster; changed = true; }
      if (on.slow) { delete on.slow; changed = true; }
      if (on.autoretry) { delete on.autoretry; changed = true; }
      if (changed) await store.setJSON("wallet/" + id, w);
    }
    list.push(row);
    if (list.length > MAX_RESULTS) list = list.slice(-MAX_RESULTS);
    await store.setJSON(key, list);
    return json({ saved: true, x2: !!row.x2, x3: !!row.x3, c2: !!row.c2 });
  }
  if (path === "/__api/my-results") {
    let list = [];
    try { list = (store && (await store.get("results/" + id, { type: "json" }))) || []; } catch (e) {}
    const source = url.searchParams.get("source");
    return json(list.filter(r => !source || r.source === source).reverse().slice(0, 100));
  }


  if (path === "/__api/wallet") {
    const c = await coinsOf(store, id), w = c.wallet;
    return json(walletView(c, w));
  }
  if ((path === "/__api/shop" || path === "/__api/spin") && request.method === "POST") {
    if (account.role !== "student" && account.role !== "admin") return json({ error: "Only students collect coins." }, 403);
    let b = {}; try { b = await request.json(); } catch (e) {}
    const c = await coinsOf(store, id), w = c.wallet;
    if (path === "/__api/spin") {
      const today = dayKey(Date.now());
      if (w.spin === today) return json({ error: "You already spun today. Come back tomorrow!" }, 409);
      w.spin = today;
      const prize = pickWeighted(SPIN); let text;
      if (prize[0] === "c") { const n = +prize.slice(1); w.spent -= n; text = "🪙 " + n + " coins"; }
      else { w.inv[prize] = (w.inv[prize] || 0) + 1; text = SHOP[prize].icon + " 1 free " + SHOP[prize].name; }
      await store.setJSON("wallet/" + id, w);
      return json({ ok: true, prize, text, ...walletView(await coinsOf(store, id), w) });
    }
    const item = String(b.item || ""), qty = Math.max(1, Math.min(10, Math.trunc(Number(b.qty) || 1)));
    if (!SHOP[item]) return json({ error: "That power-up does not exist." }, 400);
    const cost = SHOP[item].price * qty;
    if (item === "freeze" && (w.inv.freeze || 0) + qty > 3) return json({ error: "You can hold at most 3 streak freezes." }, 400);
    if (c.coins < cost) return json({ error: `You need ${cost} coins but have ${c.coins}.`, coins: c.coins }, 400);
    w.spent += cost;
    let got = null;
    if (item === "bank") { for (let i = 0; i < qty; i++) w.bank = (w.bank || []).concat({ due: new Date(Date.now() + 3 * 86400e3).toISOString(), amt: 60 }); got = "🏦 60 coins come back on " + dayKey(Date.now() + 3 * 86400e3); }
    else if (item === "mystery") { const g = []; for (let i = 0; i < qty; i++) { const x = pickWeighted(BOX); w.inv[x] = (w.inv[x] || 0) + 1; g.push(SHOP[x].icon + " " + SHOP[x].name); } got = "🎁 You got: " + g.join(", "); }
    else w.inv[item] = (w.inv[item] || 0) + qty;
    await store.setJSON("wallet/" + id, w);
    return json({ ok: true, got, ...walletView(await coinsOf(store, id), w) });
  }
  if (path === "/__api/power" && request.method === "POST") {
    let b; try { b = await request.json(); } catch (e) { return json({ error: "Bad data." }, 400); }
    const item = String(b.item || ""), S = SHOP[item];
    if (!S || !(S.kind === "q" || S.kind === "use")) return json({ error: S && S.kind === "live" ? "That power-up only works in a Live Quiz." : "That power-up can't be used like this." }, 400);
    const w = await getWallet(store, id);
    if (!(w.inv[item] > 0)) return json({ error: `You have no ${S.name} left. Buy more in the shop.` }, 400);
    const out = { ok: true };
    if (S.kind === "use") {
      if (item === "streak") {
        const today = dayKey(Date.now());
        if ((w.boosted || []).includes(today)) return json({ error: "Streak boost is already on for today." }, 400);
        w.boosted = (w.boosted || []).concat(today).slice(-60);
      } else {
        if (w.on[item]) return json({ error: `${S.name} is already on for your next practice test.` }, 400);
        if (item === "chapter") {
          const sm = summarize(await getJSON(store, "results/" + id, []));
          const weakest = sm.weak[0] || sm.chapters.find(x => x.ch != null);
          if (!weakest || weakest.ch == null) return json({ error: "Finish a few tests first, so we know your weakest chapter." }, 400);
          w.on.chapter = { ch: weakest.ch, name: weakest.chapter, subject: weakest.subject };
          out.text = "📚 Chapter master is on for " + weakest.chapter + " (" + weakest.subject + ")";
        } else w.on[item] = true;
      }
    }
    w.inv[item]--;
    await store.setJSON("wallet/" + id, w);
    return json({ ...out, ...walletView(await coinsOf(store, id), w) });
  }
  if (path === "/__api/summary") {
    const want = url.searchParams.get("id");
    const target = account.role === "admin" && want ? normal(want) : id;
    const [rows, w] = await Promise.all([getJSON(store, "results/" + target, []), getWallet(store, target)]);
    return json({ ...summarize(rows, w.frozen, w.boosted), rows: rows.slice(-300).reverse() });
  }
  if (path === "/__api/mistakes") {
    const m = await getJSON(store, "mistakes/" + id, {});
    return json(Object.values(m).sort((a, b) => (a.t < b.t ? 1 : -1)));
  }
  if (path === "/__api/qstats") {
    const c = Math.trunc(Number(url.searchParams.get("ch")));
    if (!(c >= 0 && c < 100)) return json({});
    return json(await getJSON(store, "qstats/" + c, {}));
  }
  if (path === "/__api/leaderboard") {
    const st = await getJSON(store, "settings", {});
    if ((!st.leaderboard || account.pending) && account.role !== "admin") return json({ enabled: false, pending: !!account.pending });
    return json({ enabled: !!st.leaderboard, ...(await leaderboard(store, users, id)) });
  }
  if (path === "/__api/home") {
    const st = await getJSON(store, "settings", {});
    const today = dayKey(Date.now());
    const ann = st.announcement && st.announcement.text && (!st.announcement.until || st.announcement.until >= today) ? st.announcement : null;
    const [assigns, rows] = await Promise.all([getJSON(store, "assignments", []), getJSON(store, "results/" + id, [])]);
    const list = assigns.filter(a => !a.due || a.due >= dayKey(Date.now() - 7 * 86400e3)).map(a => {
      const done = rows.filter(r => r.source === "Quiz" && r.ch === a.ch && r.test === a.test && r.time >= a.created);
      return { ...a, done: done.length > 0, score: done.length ? done[done.length - 1].score + "/" + done[done.length - 1].total : null };
    });
    const role = account.role;
    const classruns = role === "student" ? [] : await getJSON(store, "classruns", []);
    const mineList = list.filter(a => role === "admin" || (role === "class" ? a.for === "class" : a.for !== "class")).map(a => {
      if (a.for !== "class") return a;
      const run = classruns.find(c => c.ch === a.ch && c.test === a.test && c.time >= a.created);
      return { ...a, done: !!run, score: run ? run.score + "/" + run.answered : null };
    });
    let star = null;
    if (st.leaderboard && !account.pending) {
      const since = weekStart();
      const cached = await getJSON(store, "star", null);
      if (cached && cached.week === since) star = cached.star;
      else { star = (await leaderboard(store, users, id)).star; try { await store.setJSON("star", { week: since, star }); } catch (e) {} }
    }
    let qotd = null;   // questions of the day are switched off
    if (false) {
      const [day, hard] = await Promise.all([getJSON(store, "qotd2/" + today + "/" + id, {}), hardList(store, today)]);
      const set = (st.qotd2 && st.qotd2[today]) || {}, picks = {};
      for (const k of Object.keys(set)) picks[k] = { ch: set[k].ch, q: set[k].q };
      qotd = { date: today, picks, mine: day, hard };
    }
    const w = await getWallet(store, id);
    const froze = useFreezes(rows, w);
    if (froze) await store.setJSON("wallet/" + id, w);
    const coins = Math.max(0, earnedOf(rows.map(r => ({ ...r, user: id }))) - spentOf(w));
    return json({ announcement: ann, assignments: mineList, streak: summarize(rows, w.frozen, w.boosted).streak, leaderboard: !!st.leaderboard, name: account.name, role, star, qotd, today,
      coins, inv: w.inv, on: w.on, doubleNext: !!w.on.double, froze, canHost: quizRole === "teacher" || canHost(account), shop: SHOP });
  }
  if (path === "/__api/qotd" && request.method === "POST") return json({ error: "Questions of the day are switched off." }, 410);
  if (false) {
    if (!store) return json({ error: "Saving is not available." }, 503);
    if (account.role === "class") return json({ error: "Not for the class account." }, 403);
    let b; try { b = await request.json(); } catch (e) { return json({ error: "Bad data." }, 400); }
    const today = dayKey(Date.now());
    const sub = Math.trunc(Number(b.s)), ch = Math.trunc(Number(b.ch)), q = Math.trunc(Number(b.q)), v = Math.trunc(Number(b.v));
    if (b.date !== today || !(sub >= 0 && sub < 10) || !(ch >= 0 && ch < 100) || !(q >= 0 && q < 100000) || !(v >= 0 && v <= 3)) return json({ error: "Bad data." }, 400);
    const st = await getJSON(store, "settings", {});
    const set = st.qotd2 && st.qotd2[today] && st.qotd2[today][sub];
    if (set && (set.ch !== ch || set.q !== q)) return json({ error: "That is not today's question." }, 400);
    const key = "qotd2/" + today + "/" + id, mine = await getJSON(store, key, {});
    if (mine[sub]) return json({ error: "You already answered this one today.", mine }, 409);
    mine[sub] = { ch, q, v, time: new Date().toISOString() };
    await store.setJSON(key, mine);
    const rkey = "results/" + id, list = await getJSON(store, rkey, []);
    list.push({ time: mine[sub].time, source: "QOTD", runId: "qotd-" + today + "-" + sub, subject: clip(b.subject, 40), chapter: clip(b.chapter, 120), ch, mode: "Question of the day", score: v === 0 ? 1 : 0, total: 1, answered: 1, wrong: v === 0 ? 0 : 1, skipped: 0, timeout: 0, qn: 1 });
    await store.setJSON(rkey, list.slice(-MAX_RESULTS));
    try { await applyAnswers(store, id, [[ch, q, v]]); } catch (e) {}
    return json({ saved: true, mine });
  }
  const staffClassHistory = ["class", "admin", "teacher"].includes(account.role);
  const classHistoryKey = staffClassHistory ? "classruns" : "classruns/" + id;
  if (path === "/__api/classrun" && request.method === "POST") {
    if (!store) return json({ error: "Saving is not available." }, 503);
    if (!staffClassHistory && quizRole !== "class") return json({ error: "Switch to Class Quiz to save this result." }, 403);
    let b; try { b = await request.json(); } catch (e) { return json({ error: "Bad data." }, 400); }
    const n = (v, max) => { const x = Math.trunc(Number(v)); return Number.isFinite(x) && x >= 0 && x <= max ? x : null; };
    const ch = n(b.ch, 99), answers = Array.isArray(b.answers) ? b.answers.slice(0, 200).map(x => n(x, 5)) : [];
    const qids = Array.isArray(b.qids) ? b.qids.slice(0, 200).map(x => n(x, 99999)) : [];
    if (ch === null || !answers.length || answers.includes(null) || qids.length !== answers.length || qids.includes(null)) return json({ error: "Bad data." }, 400);
    const score = answers.filter(v => v === 0).length, skipped = answers.filter(v => v >= 4).length;
    const mode = clip(b.mode, 30);
    // The history payload uses teams for the number of turn positions in either mode.
    const groupLimit = mode === "Roll no. wise" ? Number.MAX_SAFE_INTEGER : 30;
    const run = { runId: clip(b.runId, 60), time: new Date().toISOString(), by: id, ch, chapter: clip(b.chapter, 120), subject: clip(b.subject, 40), test: n(b.test, 100000),
      mode, teams: n(b.teams, groupLimit) || 1, total: n(b.total, 200) || answers.length, answered: answers.length, score, wrong: answers.length - score - skipped, skipped,
      ended: !!b.ended, winner: clip(b.winner, 80), deductions: Array.isArray(b.deductions) ? b.deductions.slice(0, 30).map(x => n(x, 999) || 0) : [], answers, qids };
    let list = await getJSON(store, classHistoryKey, []);
    list = list.filter(x => x.runId !== run.runId);
    list.unshift(run);
    await store.setJSON(classHistoryKey, list.slice(0, 80));
    return json({ saved: true });
  }
  if (path === "/__api/classruns") {
    if (!staffClassHistory && quizRole !== "class") return json([]);
    return json(await getJSON(store, classHistoryKey, []));
  }
  if (path === "/__api/report" && request.method === "POST") {
    if (!store) return json({ error: "Saving is not available." }, 503);
    let b; try { b = await request.json(); } catch (e) { return json({ error: "Bad data." }, 400); }
    const kind = b.kind === "suggestion" ? "suggestion" : "question";
    const note = clip(b.note, 600), reason = clip(b.reason, 60);
    if (kind === "suggestion" && !note) return json({ error: "Please type your suggestion." }, 400);
    const c = b.ctx && typeof b.ctx === "object" ? b.ctx : {};
    const ctx = { subject: clip(c.subject, 40), chapter: clip(c.chapter, 120), test: clip(c.test, 10), question: clip(c.question, 400),
      options: Array.isArray(c.options) ? c.options.slice(0, 4).map(o => clip(o, 160)) : [], where: clip(c.where, 40) };
    const list = await getJSON(store, "reports", []);
    list.push({ rid: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), time: new Date().toISOString(), user: id, kind, reason, note, ctx, fixed: false });
    await store.setJSON("reports", list.slice(-500));
    return json({ saved: true });
  }

  if (path === "/__admin/student") {
    if (account.role !== "admin") return redirect("/");
    const sid = normal(url.searchParams.get("id"));
    if (!users[sid]) return redirect("/__admin");
    const [rows, mistakes, log] = await Promise.all([getJSON(store, "results/" + sid, []), getJSON(store, "mistakes/" + sid, {}), readLog(store)]);
    return reportCardPage(sid, users[sid], rows, Object.keys(mistakes).length, log.find(e => e.id === sid && e.status === "ok"));
  }
  if (path === "/__admin/scores.csv" || path === "/__admin/backup.json") {
    if (account.role !== "admin") return redirect("/");
    const stamp = dayKey(Date.now());
    if (path.endsWith(".csv")) {
      const rows = (await readResults(store, Object.keys(users))).slice().reverse();
      const cell = v => { const t = String(v ?? ""); return /[",\n]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t; };
      const head = ["Date (India time)", "User ID", "Name", "Where", "Mode", "Subject", "Chapter", "Test", "Correct", "Questions", "Percent", "Wrong", "Skipped", "Time over"];
      const lines = rows.map(r => [new Date(Date.parse(r.time) + 5.5 * 3600e3).toISOString().slice(0, 16).replace("T", " "), display(r.user), users[r.user]?.name || "", r.source === "Quiz" ? "Quiz" : r.source === "Live" ? "Live Quiz" : r.source === "QOTD" ? "Question of the day" : "Practice page",
        r.mode || "", r.subject || "", r.chapter || "", r.test ?? "", r.score, r.total, pct(r) + "%", r.wrong ?? "", r.skipped ?? "", r.timeout ?? ""].map(cell).join(","));
      return new Response("\ufeff" + [head.join(","), ...lines].join("\r\n"), { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="Abhyaas-scores-${stamp}.csv"`, "Cache-Control": "no-store" } });
    }
    const data = { made: new Date().toISOString(), users, settings: await getJSON(store, "settings", {}), assignments: await getJSON(store, "assignments", []),
      reports: await getJSON(store, "reports", []), classruns: await getJSON(store, "classruns", []), results: {}, mistakes: {}, qotd: {} };
    await Promise.all(Object.keys(users).map(async u => { data.results[u] = await getJSON(store, "results/" + u, []); data.mistakes[u] = await getJSON(store, "mistakes/" + u, {}); }));
    for (let i = 0; i < 31; i++) { const d = dayKey(Date.now() - i * 86400e3), a = await dayAnswers(store, d); if (Object.keys(a).length) data.qotd[d] = a; }
    return new Response(JSON.stringify(data, null, 1), { headers: { "Content-Type": "application/json; charset=utf-8", "Content-Disposition": `attachment; filename="Abhyaas-backup-${stamp}.json"`, "Cache-Control": "no-store" } });
  }
  if (path === "/__admin") {
    if (account.role !== "admin") return redirect("/");
    let message = "", isError = false;
    if (request.method === "POST") {
      if (!store) { message = "Saving is not available right now."; isError = true; }
      else {
        const f = await request.formData().catch(() => new FormData());
        try { [message, isError] = await adminAction(store, users, id, f); } catch (e) { message = "That did not work. Please try again."; isError = true; }
      }
    }
    const [log, results, settings, assignments, reports, classruns, qotdToday] = await Promise.all([readLog(store), readResults(store, Object.keys(users)),
      getJSON(store, "settings", {}), getJSON(store, "assignments", []), getJSON(store, "reports", []), getJSON(store, "classruns", []), dayAnswers(store, dayKey(Date.now()))]);
    const coins = await coinsMap(store, Object.keys(users).filter(k => users[k].role === "student"));
    return adminPage(id, users, log, results, message, isError, adminExtras(users, results, settings, assignments, reports, classruns, qotdToday), coins);
  }
  // The quiz page asks for its extra parts (bar, banner, leaderboard, class review ...) here.
  if (path === "/__extras") return new Response(quizExtras(id, account, quizRole), { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });
  if (path.startsWith("/__")) return redirect("/");
  return json({ error: "Not found." }, 404);
}
