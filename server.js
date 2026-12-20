"use strict";

const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const zlib = require("node:zlib");
const { DatabaseSync } = require("node:sqlite");

const root = __dirname;
const envFile = path.join(root, ".env");
if (fs.existsSync(envFile)) process.loadEnvFile(envFile);

const port = Number(process.env.PORT || 4173);
const isProduction = process.env.NODE_ENV === "production";
const host = process.env.HOST || (isProduction ? "0.0.0.0" : "127.0.0.1");
const configuredSessionSecret = process.env.SESSION_SECRET || "";
const sessionSecret = configuredSessionSecret || crypto.randomBytes(32).toString("hex");
const adminEmail = process.env.ADMIN_EMAIL || "";
const adminPassword = process.env.ADMIN_PASSWORD || "";
const googleClientId = process.env.GOOGLE_CLIENT_ID || "";
const googleClientSecret = process.env.GOOGLE_CLIENT_SECRET || "";
const googleRedirectUri = process.env.GOOGLE_REDIRECT_URI || "";
const publicSiteUrl = process.env.PUBLIC_SITE_URL || "";
const dbPath = path.resolve(process.env.BRIGHTPATH_DB_PATH || path.join(root, "brightpath.db"));

if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error("PORT must be an integer between 1 and 65535");
}

if (isProduction) {
  if (configuredSessionSecret.length < 32 || configuredSessionSecret.startsWith("replace-")) {
    throw new Error("Set SESSION_SECRET to a unique random value of at least 32 characters");
  }
  if (!adminEmail || !adminPassword || /@example\.(com|net|org|example)$/i.test(adminEmail) || adminPassword.length < 12 || adminPassword.startsWith("replace-")) {
    throw new Error("Set ADMIN_EMAIL and a unique ADMIN_PASSWORD of at least 12 characters");
  }
  if (!publicSiteUrl) {
    throw new Error("Set PUBLIC_SITE_URL to the production HTTPS origin");
  }

  let productionOrigin;
  try {
    const parsedSiteUrl = new URL(publicSiteUrl);
    if (parsedSiteUrl.protocol !== "https:" || !parsedSiteUrl.hostname || parsedSiteUrl.hostname.endsWith(".example") || parsedSiteUrl.hostname.startsWith("your-domain.") || parsedSiteUrl.username || parsedSiteUrl.password || parsedSiteUrl.pathname !== "/" || parsedSiteUrl.search || parsedSiteUrl.hash) {
      throw new Error();
    }
    productionOrigin = parsedSiteUrl.origin;
  } catch {
    throw new Error("PUBLIC_SITE_URL must be an HTTPS origin without a path, query, or credentials");
  }

  const hasGoogleConfiguration = Boolean(googleClientId || googleClientSecret || googleRedirectUri);
  if (hasGoogleConfiguration) {
    if (!googleClientId || !googleClientSecret || !googleRedirectUri) {
      throw new Error("Set GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, and GOOGLE_REDIRECT_URI together");
    }
    try {
      const redirectUrl = new URL(googleRedirectUri);
      if (redirectUrl.protocol !== "https:" || redirectUrl.origin !== productionOrigin || redirectUrl.pathname !== "/api/auth/google/callback" || redirectUrl.search || redirectUrl.hash) {
        throw new Error();
      }
    } catch {
      throw new Error("GOOGLE_REDIRECT_URI must be the production callback URL on PUBLIC_SITE_URL");
    }
  }
}

const db = new DatabaseSync(dbPath);

db.exec(`
  PRAGMA foreign_keys = ON;
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'customer',
    email_verified INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS services (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    price_note TEXT,
    available INTEGER NOT NULL DEFAULT 1
  );
  CREATE TABLE IF NOT EXISTS orders (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    service_id INTEGER,
    details TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'Request received',
    payment_status TEXT NOT NULL DEFAULT 'Pending',
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY(user_id) REFERENCES users(id),
    FOREIGN KEY(service_id) REFERENCES services(id)
  );
  CREATE TABLE IF NOT EXISTS notifications (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    title TEXT NOT NULL,
    body TEXT NOT NULL,
    read INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY(user_id) REFERENCES users(id)
  );
  CREATE TABLE IF NOT EXISTS support_tickets (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    name TEXT NOT NULL,
    email TEXT NOT NULL,
    subject TEXT NOT NULL,
    message TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'Open',
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY(user_id) REFERENCES users(id)
  );
  CREATE TABLE IF NOT EXISTS messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ticket_id INTEGER,
    sender_role TEXT NOT NULL,
    sender_name TEXT NOT NULL,
    body TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY(ticket_id) REFERENCES support_tickets(id)
  );
  CREATE TABLE IF NOT EXISTS activity_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    account_id INTEGER,
    action TEXT NOT NULL,
    details TEXT,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS projects (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_id INTEGER,
    user_id INTEGER NOT NULL,
    title TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'Request received',
    progress INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY(order_id) REFERENCES orders(id),
    FOREIGN KEY(user_id) REFERENCES users(id)
  );
  CREATE TABLE IF NOT EXISTS reviews (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    service_id INTEGER,
    order_id INTEGER,
    rating INTEGER NOT NULL CHECK(rating BETWEEN 1 AND 5),
    comment TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'Pending',
    admin_response TEXT,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY(user_id) REFERENCES users(id),
    FOREIGN KEY(service_id) REFERENCES services(id),
    FOREIGN KEY(order_id) REFERENCES orders(id)
  );
  CREATE TABLE IF NOT EXISTS announcements (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    body TEXT NOT NULL,
    published INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS blog_posts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    slug TEXT NOT NULL UNIQUE,
    excerpt TEXT NOT NULL DEFAULT '',
    body TEXT NOT NULL DEFAULT '',
    published INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS user_profiles (
    user_id INTEGER PRIMARY KEY,
    headline TEXT NOT NULL DEFAULT '',
    bio TEXT NOT NULL DEFAULT '',
    location TEXT NOT NULL DEFAULT '',
    skills TEXT NOT NULL DEFAULT '',
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY(user_id) REFERENCES users(id)
  );
  CREATE TABLE IF NOT EXISTS portfolio_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    project_url TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY(user_id) REFERENCES users(id)
  );
  CREATE TABLE IF NOT EXISTS marketplace_jobs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    client_id INTEGER NOT NULL,
    title TEXT NOT NULL,
    description TEXT NOT NULL,
    category TEXT NOT NULL,
    skills TEXT NOT NULL DEFAULT '',
    budget_minor INTEGER,
    deadline TEXT,
    status TEXT NOT NULL DEFAULT 'Open',
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY(client_id) REFERENCES users(id)
  );
  CREATE TABLE IF NOT EXISTS job_applications (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    job_id INTEGER NOT NULL,
    freelancer_id INTEGER NOT NULL,
    proposal TEXT NOT NULL,
    proposed_budget_minor INTEGER,
    delivery_days INTEGER,
    status TEXT NOT NULL DEFAULT 'Pending',
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(job_id, freelancer_id),
    FOREIGN KEY(job_id) REFERENCES marketplace_jobs(id),
    FOREIGN KEY(freelancer_id) REFERENCES users(id)
  );
  CREATE TABLE IF NOT EXISTS transactions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_id INTEGER,
    user_id INTEGER,
    provider TEXT,
    provider_reference TEXT UNIQUE,
    amount_minor INTEGER,
    currency TEXT,
    status TEXT NOT NULL DEFAULT 'Pending verification',
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY(order_id) REFERENCES orders(id),
    FOREIGN KEY(user_id) REFERENCES users(id)
  );
  CREATE TABLE IF NOT EXISTS invoices (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_id INTEGER,
    user_id INTEGER NOT NULL,
    invoice_number TEXT NOT NULL UNIQUE,
    amount_minor INTEGER NOT NULL,
    currency TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'Draft',
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY(order_id) REFERENCES orders(id),
    FOREIGN KEY(user_id) REFERENCES users(id)
  );
  CREATE TABLE IF NOT EXISTS automation_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    event_key TEXT NOT NULL,
    status TEXT NOT NULL,
    details TEXT,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS analytics_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    event_name TEXT NOT NULL,
    path TEXT,
    visitor_key TEXT,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
`);

const blogColumns = db.prepare("PRAGMA table_info(blog_posts)").all();
if (!blogColumns.some(column => column.name === "category")) db.exec("ALTER TABLE blog_posts ADD COLUMN category TEXT NOT NULL DEFAULT 'Digital Insights'");
if (!blogColumns.some(column => column.name === "featured")) db.exec("ALTER TABLE blog_posts ADD COLUMN featured INTEGER NOT NULL DEFAULT 0");
if (!blogColumns.some(column => column.name === "views")) db.exec("ALTER TABLE blog_posts ADD COLUMN views INTEGER NOT NULL DEFAULT 0");
if (!blogColumns.some(column => column.name === "updated_at")) db.exec("ALTER TABLE blog_posts ADD COLUMN updated_at TEXT");
if (!blogColumns.some(column => column.name === "author_id")) db.exec("ALTER TABLE blog_posts ADD COLUMN author_id INTEGER");
if (!blogColumns.some(column => column.name === "moderation_status")) db.exec("ALTER TABLE blog_posts ADD COLUMN moderation_status TEXT NOT NULL DEFAULT 'Approved'");

const userColumns = db.prepare("PRAGMA table_info(users)").all();
if (!userColumns.some(column => column.name === "google_subject")) {
  db.exec("ALTER TABLE users ADD COLUMN google_subject TEXT");
}
if (!userColumns.some(column => column.name === "account_type")) {
  db.exec("ALTER TABLE users ADD COLUMN account_type TEXT NOT NULL DEFAULT 'client'");
}
db.prepare("INSERT OR IGNORE INTO user_profiles(user_id) SELECT id FROM users").run();
db.exec("CREATE UNIQUE INDEX IF NOT EXISTS users_google_subject_unique ON users(google_subject) WHERE google_subject IS NOT NULL");

const serviceCount = db.prepare("SELECT COUNT(*) AS count FROM services").get().count;
if (!serviceCount) {
  const insertService = db.prepare("INSERT INTO services(name, description, price_note, available) VALUES (?, ?, NULL, 1)");
  insertService.run("Website development", "Responsive business websites and landing pages.");
  insertService.run("Brand identity & graphic design", "Brand concepts, visual identities and promotional graphics.");
  insertService.run("Digital marketing", "Social content and online promotional campaign support.");
  insertService.run("Content creation", "Articles, digital content and business communication.");
  insertService.run("Digital consultation", "Guidance on digital tools, online presence and technology planning.");
}

const blogCount = db.prepare("SELECT COUNT(*) AS count FROM blog_posts").get().count;
if (!blogCount) {
  db.prepare("INSERT INTO blog_posts(title,slug,excerpt,body,category,published) VALUES(?,?,?,?,?,1)").run(
    "A stronger digital first impression",
    "a-stronger-digital-first-impression",
    "A practical guide to making your website clearer, faster and more useful for the people you want to reach.",
    "A strong website should not just look professional. It should help visitors understand what you do, why it matters and what to do next.\n\nStart with one clear goal for each page. Keep your navigation simple, put essential information near the top and make contact or project actions easy to find.\n\nFor BrightPath, good digital work combines clear communication, thoughtful design and practical delivery. The best next step is to improve the foundation before adding unnecessary features.",
    "Websites"
  );
}
db.prepare("UPDATE blog_posts SET category='Websites' WHERE slug='a-stronger-digital-first-impression' AND (category IS NULL OR category='' OR category='Digital Insights')").run();

const mime = {
  ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8", ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml", ".xml": "application/xml; charset=utf-8",
  ".txt": "text/plain; charset=utf-8"
};
const sseClients = new Map();
const marketplaceCategories = [
  "Website Development", "Mobile App Development", "Graphic Design", "Logo and Brand Identity",
  "Video Editing", "Animation and Motion Graphics", "Content Writing", "Copywriting",
  "Digital Marketing", "Social Media Management", "SEO Optimization", "UI/UX Design",
  "Data Entry", "Virtual Assistance", "Programming", "Software Development",
  "Business Consulting", "Presentation Design", "E-commerce Development", "Other Digital Services"
];

function json(res, status, value) {
  res.writeHead(status, {
    "Content-Type": "application/json",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff"
  });
  res.end(JSON.stringify(value));
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    let body = "";
    req.on("data", chunk => {
      body += chunk;
      if (body.length > 1_000_000) req.destroy();
    });
    req.on("end", () => {
      try { resolve(body ? JSON.parse(body) : {}); }
      catch { reject(new Error("Invalid JSON")); }
    });
  });
}

function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(password, salt, 64);
  return "scrypt:" + salt.toString("hex") + ":" + hash.toString("hex");
}

function verifyPassword(password, stored) {
  const parts = stored.split(":");
  if (parts.length !== 3 || parts[0] !== "scrypt") return false;
  const hash = Buffer.from(parts[2], "hex");
  return crypto.timingSafeEqual(hash, crypto.scryptSync(password, Buffer.from(parts[1], "hex"), 64));
}

function sign(value) {
  return value + "." + crypto.createHmac("sha256", sessionSecret).update(value).digest("base64url");
}

function verify(value) {
  const dot = value.lastIndexOf(".");
  if (dot < 1) return null;
  const payload = value.slice(0, dot);
  const supplied = value.slice(dot + 1);
  const expected = crypto.createHmac("sha256", sessionSecret).update(payload).digest("base64url");
  if (Buffer.byteLength(supplied) !== Buffer.byteLength(expected)) return null;
  const ok = crypto.timingSafeEqual(Buffer.from(supplied), Buffer.from(expected));
  return ok ? payload : null;
}

function cookies(req) {
  const result = {};
  for (const part of (req.headers.cookie || "").split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key) result[key] = decodeURIComponent(rest.join("="));
  }
  return result;
}

function currentUser(req) {
  const token = cookies(req).brightpath_session;
  if (!token) return null;
  const id = verify(token);
  if (!id) return null;
  return db.prepare("SELECT id, name, email, role, account_type, email_verified, created_at FROM users WHERE id = ?").get(Number(id));
}

function requireUser(req, res) {
  const user = currentUser(req);
  if (!user) { json(res, 401, { error: "Authentication required" }); return null; }
  return user;
}

function requireAdmin(req, res) {
  const user = requireUser(req, res);
  if (!user) return null;
  if (!["super_administrator", "administrator", "project_manager", "customer_support", "finance_manager"].includes(user.role)) {
    json(res, 403, { error: "Administrator access required" });
    return null;
  }
  return user;
}

function requireAccountType(req, res, accountType) {
  const user = requireUser(req, res);
  if (!user) return null;
  if (user.role !== "customer" || user.account_type !== accountType) {
    json(res, 403, { error: "This action requires a " + accountType + " account" });
    return null;
  }
  return user;
}

function broadcast(type, payload) {
  const frame = "event: " + type + "\ndata: " + JSON.stringify(payload) + "\n\n";
  for (const [client, meta] of sseClients) {
    if (meta.role !== "customer" || !payload.userId || Number(payload.userId) === meta.userId) {
      client.write(frame);
    }
  }
}

function logActivity(accountId, action, details) {
  db.prepare("INSERT INTO activity_logs(account_id, action, details) VALUES (?, ?, ?)").run(accountId || null, action, details || "");
}

const requestBuckets = new Map();
function isRateLimited(req) {
  const ip = req.headers["x-forwarded-for"]?.split(",")[0].trim() || req.socket.remoteAddress || "local";
  const now = Date.now();
  const bucket = requestBuckets.get(ip) || { count: 0, reset: now + 60_000 };
  if (now > bucket.reset) {
    bucket.count = 0;
    bucket.reset = now + 60_000;
  }
  bucket.count++;
  requestBuckets.set(ip, bucket);
  return bucket.count > 120;
}

function hasSafeOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return true;
  const host = req.headers.host;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

function buildGoogleRedirectUri(req) {
  const protocol = req.headers["x-forwarded-proto"] || (process.env.NODE_ENV === "production" ? "https" : "http");
  const host = req.headers["x-forwarded-host"] || req.headers.host;
  return protocol + "://" + host + "/api/auth/google/callback";
}

function googleErrorRedirect(res, error, returnTo) {
  const destination = ["/auth.html", "/portal.html", "/admin.html"].includes(returnTo) ? returnTo : "/auth.html";
  const secure = isProduction ? "; Secure" : "";
  res.writeHead(302, {
    "Set-Cookie": [
      "google_oauth_state=; HttpOnly; Path=/; Max-Age=0; SameSite=Lax" + secure,
      "google_oauth_next=; HttpOnly; Path=/; Max-Age=0; SameSite=Lax" + secure,
      "google_oauth_return_to=; HttpOnly; Path=/; Max-Age=0; SameSite=Lax" + secure,
      "google_oauth_account_type=; HttpOnly; Path=/; Max-Age=0; SameSite=Lax" + secure
    ],
    Location: destination + "?google_error=" + encodeURIComponent(error)
  });
  return res.end();
}

async function handleApi(req, res, url) {
  const route = url.pathname;
  const method = req.method;

  if (route === "/api/health") return json(res, 200, { status: "ok", database: "connected" });

  if (route === "/api/auth/google/start" && method === "GET") {
    const requestedReturnTo = url.searchParams.get("return_to") || "";
    const returnTo = ["/auth.html", "/portal.html", "/admin.html"].includes(requestedReturnTo) ? requestedReturnTo : "/auth.html";
    if (!googleClientId || !googleClientSecret) {
      return googleErrorRedirect(res, "not_configured", returnTo);
    }
    const state = crypto.randomBytes(32).toString("base64url");
    const requestedNext = url.searchParams.get("next") || "/portal.html";
    const next = requestedNext === "/admin.html" ? "/admin.html" : "/portal.html";
    const accountType = url.searchParams.get("account_type") === "freelancer" ? "freelancer" : "client";
    const secure = isProduction ? "; Secure" : "";
    const redirectUri = googleRedirectUri || buildGoogleRedirectUri(req);
    res.writeHead(302, {
      "Set-Cookie": [
        "google_oauth_state=" + state + "; HttpOnly; Path=/; Max-Age=600; SameSite=Lax" + secure,
        "google_oauth_next=" + encodeURIComponent(next) + "; HttpOnly; Path=/; Max-Age=600; SameSite=Lax" + secure,
        "google_oauth_return_to=" + encodeURIComponent(returnTo) + "; HttpOnly; Path=/; Max-Age=600; SameSite=Lax" + secure,
        "google_oauth_account_type=" + accountType + "; HttpOnly; Path=/; Max-Age=600; SameSite=Lax" + secure
      ],
      Location: "https://accounts.google.com/o/oauth2/v2/auth?" + new URLSearchParams({
        client_id: googleClientId,
        redirect_uri: redirectUri,
        response_type: "code",
        scope: "openid email profile",
        state,
        prompt: "select_account"
      }).toString()
    });
    return res.end();
  }

  if (route === "/api/auth/google/callback" && method === "GET") {
    const oauthCookies = cookies(req);
    const returnTo = oauthCookies.google_oauth_return_to || "/auth.html";
    const error = url.searchParams.get("error");
    if (error) return googleErrorRedirect(res, error, returnTo);
    if (!googleClientId || !googleClientSecret) {
      return googleErrorRedirect(res, "not_configured", returnTo);
    }
    const returnedState = url.searchParams.get("state") || "";
    const suppliedState = oauthCookies.google_oauth_state || "";
    if (!returnedState || !suppliedState || returnedState !== suppliedState) {
      return googleErrorRedirect(res, "invalid_state", returnTo);
    }
    const code = url.searchParams.get("code");
    if (!code) {
      return googleErrorRedirect(res, "missing_code", returnTo);
    }
    const redirectUri = googleRedirectUri || buildGoogleRedirectUri(req);
    const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: googleClientId,
        client_secret: googleClientSecret,
        redirect_uri: redirectUri,
        grant_type: "authorization_code"
      })
    });
    const tokenData = await tokenResponse.json();
    if (!tokenResponse.ok || !tokenData.access_token) {
      return googleErrorRedirect(res, "token_exchange_failed", returnTo);
    }
    const profileResponse = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
      headers: { Authorization: "Bearer " + tokenData.access_token }
    });
    const profile = await profileResponse.json();
    if (!profileResponse.ok || profile.email_verified !== true || !profile.email || !profile.sub) {
      return googleErrorRedirect(res, "email_not_verified", returnTo);
    }
    const email = String(profile.email).trim().toLowerCase();
    let user = db.prepare("SELECT id,name,email,role,email_verified,google_subject FROM users WHERE google_subject=?").get(profile.sub);
    if (!user) {
      user = db.prepare("SELECT id,name,email,role,email_verified,google_subject FROM users WHERE email=?").get(email);
      if (user) {
        db.prepare("UPDATE users SET google_subject=?, email_verified=1 WHERE id=?").run(profile.sub, user.id);
      } else {
        const randomPassword = crypto.randomBytes(32).toString("hex");
        const accountType = oauthCookies.google_oauth_account_type === "freelancer" ? "freelancer" : "client";
        const result = db.prepare("INSERT INTO users(name,email,password_hash,role,email_verified,google_subject,account_type) VALUES(?,?,?,?,1,?,?)")
          .run(String(profile.name || email.split("@")[0]).trim(), email, hashPassword(randomPassword), "customer", profile.sub, accountType);
        user = db.prepare("SELECT id,name,email,role,email_verified,google_subject FROM users WHERE id=?").get(result.lastInsertRowid);
        logActivity(user.id, "customer_registered_google", email);
        broadcast("registration", { id: user.id, name: user.name });
      }
    }
    const token = sign(String(user.id));
    const secure = isProduction ? "; Secure" : "";
    const next = oauthCookies.google_oauth_next === "/admin.html" ? "/admin.html" : "/portal.html";
    logActivity(user.id, "google_login", email);
    res.writeHead(302, {
      "Set-Cookie": [
        "brightpath_session=" + encodeURIComponent(token) + "; HttpOnly; Path=/; SameSite=Lax" + secure,
        "google_oauth_state=; HttpOnly; Path=/; Max-Age=0; SameSite=Lax" + secure,
        "google_oauth_next=; HttpOnly; Path=/; Max-Age=0; SameSite=Lax" + secure,
        "google_oauth_return_to=; HttpOnly; Path=/; Max-Age=0; SameSite=Lax" + secure,
        "google_oauth_account_type=; HttpOnly; Path=/; Max-Age=0; SameSite=Lax" + secure
      ],
      Location: next
    });
    return res.end();
  }

  if (route === "/api/services" && method === "GET") {
    return json(res, 200, db.prepare("SELECT id, name, description, price_note, available FROM services WHERE available = 1").all());
  }

  if (route === "/api/admin/services" && method === "GET") {
    if (!requireAdmin(req, res)) return;
    return json(res, 200, db.prepare("SELECT id,name,description,price_note,available FROM services ORDER BY id").all());
  }

  if (route === "/api/register" && method === "POST") {
    const body = await readJson(req);
    const name = String(body.name || "").trim();
    const email = String(body.email || "").trim().toLowerCase();
    const password = String(body.password || "");
    const accountType = String(body.accountType || "client");
    if (name.length < 2 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || password.length < 10) {
      return json(res, 400, { error: "Provide a name, valid email and password of at least 10 characters" });
    }
    if (!["client", "freelancer"].includes(accountType)) return json(res, 400, { error: "Choose a client or freelancer account" });
    if (db.prepare("SELECT id FROM users WHERE email = ?").get(email)) return json(res, 409, { error: "An account already uses this email" });
    const result = db.prepare("INSERT INTO users(name, email, password_hash, account_type) VALUES (?, ?, ?, ?)").run(name, email, hashPassword(password), accountType);
    db.prepare("INSERT INTO user_profiles(user_id) VALUES (?)").run(result.lastInsertRowid);
    logActivity(result.lastInsertRowid, "customer_registered", email);
    broadcast("registration", { id: result.lastInsertRowid, name, accountType });
    return json(res, 201, { id: result.lastInsertRowid, name, email, accountType });
  }

  if (route === "/api/login" && method === "POST") {
    const body = await readJson(req);
    const email = String(body.email || "").trim().toLowerCase();
    const password = String(body.password || "");
    const user = db.prepare("SELECT * FROM users WHERE email = ?").get(email);
    if (!user || !verifyPassword(password, user.password_hash)) return json(res, 401, { error: "Invalid email or password" });
    const token = sign(String(user.id));
    res.writeHead(200, {
      "Set-Cookie": "brightpath_session=" + encodeURIComponent(token) + "; HttpOnly; Path=/; SameSite=Lax" + (process.env.NODE_ENV === "production" ? "; Secure" : ""),
      "Content-Type": "application/json",
      "Cache-Control": "no-store"
    });
    logActivity(user.id, "login", email);
    return res.end(JSON.stringify({ id: user.id, name: user.name, email: user.email, role: user.role, account_type: user.account_type }));
  }

  if (route === "/api/logout" && method === "POST") {
    const user = currentUser(req);
    if (user) logActivity(user.id, "logout", "");
    res.writeHead(200, { "Set-Cookie": "brightpath_session=; HttpOnly; Path=/; Max-Age=0; SameSite=Lax", "Content-Type": "application/json" });
    return res.end(JSON.stringify({ ok: true }));
  }

  if (route === "/api/me" && method === "GET") {
    const user = requireUser(req, res);
    if (user) return json(res, 200, user);
  }

  if (route === "/api/orders" && method === "POST") {
    const user = requireUser(req, res);
    if (!user) return;
    const body = await readJson(req);
    const details = String(body.details || "").trim();
    if (details.length < 10) return json(res, 400, { error: "Describe the requested service with at least 10 characters" });
    const serviceId = body.serviceId ? Number(body.serviceId) : null;
    const result = db.prepare("INSERT INTO orders(user_id, service_id, details) VALUES (?, ?, ?)").run(user.id, serviceId, details);
    db.prepare("INSERT INTO notifications(user_id, title, body) VALUES (?, ?, ?)").run(user.id, "Service request received", "Your request has been recorded.");
    logActivity(user.id, "order_created", "Order " + result.lastInsertRowid);
    broadcast("order", { id: result.lastInsertRowid, status: "Request received", userId: user.id });
    return json(res, 201, { id: result.lastInsertRowid, status: "Request received" });
  }

  if (route === "/api/orders" && method === "GET") {
    const user = requireUser(req, res);
    if (!user) return;
    const rows = db.prepare("SELECT id, details, status, payment_status, created_at, updated_at FROM orders WHERE user_id = ? ORDER BY id DESC").all(user.id);
    return json(res, 200, rows);
  }

  if (route === "/api/support/tickets" && method === "POST") {
    const user = currentUser(req);
    const body = await readJson(req);
    const name = String(body.name || user?.name || "").trim();
    const email = String(body.email || user?.email || "").trim();
    const subject = String(body.subject || "").trim();
    const message = String(body.message || "").trim();
    if (name.length < 2 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || subject.length < 3 || message.length < 10) {
      return json(res, 400, { error: "Complete all ticket fields with valid information" });
    }
    const result = db.prepare("INSERT INTO support_tickets(user_id, name, email, subject, message) VALUES (?, ?, ?, ?, ?)").run(user?.id || null, name, email, subject, message);
    broadcast("support", { id: result.lastInsertRowid, subject });
    return json(res, 201, { id: result.lastInsertRowid, status: "Open" });
  }

  if (route === "/api/contact" && method === "POST") {
    const body = await readJson(req);
    const name = String(body.name || "").trim();
    const email = String(body.email || "").trim();
    const service = String(body.service || "").trim();
    const message = String(body.message || "").trim();
    if (name.length < 2 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !service || message.length < 10) {
      return json(res, 400, { error: "Complete all enquiry fields with valid information" });
    }
    const subject = "Website enquiry: " + service.slice(0, 120);
    const result = db.prepare("INSERT INTO support_tickets(name,email,subject,message) VALUES(?,?,?,?)")
      .run(name, email, subject, message);
    broadcast("support", { id: result.lastInsertRowid, subject });
    logActivity(null, "contact_enquiry_created", "Ticket " + result.lastInsertRowid);
    return json(res, 201, { id: result.lastInsertRowid, status: "Open" });
  }

  if (route === "/api/blog/posts" && method === "GET") {
    const slug = url.searchParams.get("slug");
    const query = url.searchParams.get("q")?.trim().toLowerCase();
    const category = url.searchParams.get("category")?.trim();
    if (slug) {
      const post = db.prepare("SELECT b.id,b.title,b.slug,b.excerpt,b.body,b.category,b.featured,b.views,b.created_at,b.updated_at,u.name AS author_name FROM blog_posts b LEFT JOIN users u ON u.id=b.author_id WHERE b.slug=? AND b.published=1 AND b.moderation_status='Approved'").get(slug);
      if (!post) return json(res, 404, { error: "Blog post not found" });
      db.prepare("UPDATE blog_posts SET views=views+1 WHERE id=?").run(post.id);
      post.views++;
      return json(res, 200, post);
    }
    const posts = db.prepare("SELECT b.id,b.title,b.slug,b.excerpt,b.body,b.category,b.featured,b.views,b.created_at,b.updated_at,u.name AS author_name FROM blog_posts b LEFT JOIN users u ON u.id=b.author_id WHERE b.published=1 AND b.moderation_status='Approved' ORDER BY b.featured DESC, b.created_at DESC, b.id DESC").all();
    const filtered = posts.filter(post => {
      const matchesCategory = !category || category === "All" || post.category === category;
      const haystack = (post.title + " " + post.excerpt + " " + post.category + " " + post.body).toLowerCase();
      return matchesCategory && (!query || haystack.includes(query));
    });
    return json(res, 200, filtered);
  }

  if (route === "/api/blog/contribute" && method === "POST") {
    const user = requireUser(req, res);
    if (!user) return;
    const body = await readJson(req);
    const title = String(body.title || "").trim();
    const excerpt = String(body.excerpt || "").trim();
    const postBody = String(body.body || "").trim();
    const category = String(body.category || "Community").trim().slice(0, 80);
    const slug = (String(body.slug || "").trim() || title).toLowerCase()
      .normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 160);
    if (title.length < 3 || excerpt.length < 10 || postBody.length < 20 || !slug) {
      return json(res, 400, { error: "Provide a title, excerpt and story of at least 20 characters" });
    }
    try {
      const result = db.prepare("INSERT INTO blog_posts(title,slug,excerpt,body,category,featured,published,author_id,moderation_status,updated_at) VALUES(?,?,?,?,?,?,0,?,?,CURRENT_TIMESTAMP)")
        .run(title, slug, excerpt, postBody, category, 0, user.id, "Pending");
      db.prepare("INSERT INTO notifications(user_id,title,body) VALUES(?,?,?)")
        .run(user.id, "Story submitted", "Your story is awaiting BrightPath review.");
      broadcast("blog", { id: result.lastInsertRowid, pending: true });
      logActivity(user.id, "blog_post_submitted", "Post " + result.lastInsertRowid);
      return json(res, 201, { id: result.lastInsertRowid, slug, status: "Pending" });
    } catch (error) {
      if (String(error.message).includes("UNIQUE")) return json(res, 409, { error: "That story URL slug is already in use" });
      throw error;
    }
  }

  if (route === "/api/blog/mine" && method === "GET") {
    const user = requireUser(req, res);
    if (!user) return;
    return json(res, 200, db.prepare("SELECT id,title,slug,excerpt,body,category,featured,views,published,moderation_status,created_at,updated_at FROM blog_posts WHERE author_id=? ORDER BY id DESC").all(user.id));
  }

  if (route === "/api/blog/posts" && method === "POST") {
    const admin = requireAdmin(req, res);
    if (!admin) return;
    const body = await readJson(req);
    const title = String(body.title || "").trim();
    const excerpt = String(body.excerpt || "").trim();
    const postBody = String(body.body || "").trim();
    const published = body.published !== false;
    const category = String(body.category || "Digital Insights").trim().slice(0, 80);
    const featured = body.featured === true;
    const requestedSlug = String(body.slug || "").trim();
    const slug = (requestedSlug || title).toLowerCase()
      .normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 160);
    if (title.length < 3 || excerpt.length < 10 || postBody.length < 20 || !slug) {
      return json(res, 400, { error: "Provide a title, excerpt and post body" });
    }
    try {
      const result = db.prepare("INSERT INTO blog_posts(title,slug,excerpt,body,category,featured,published,updated_at) VALUES(?,?,?,?,?,?,?,CURRENT_TIMESTAMP)")
        .run(title, slug, excerpt, postBody, category, featured ? 1 : 0, published ? 1 : 0);
      logActivity(admin.id, "blog_post_created", "Post " + result.lastInsertRowid);
      broadcast("blog", { id: result.lastInsertRowid, slug, title, published });
      return json(res, 201, { id: result.lastInsertRowid, slug });
    } catch (error) {
      if (String(error.message).includes("UNIQUE")) return json(res, 409, { error: "That blog URL slug is already in use" });
      throw error;
    }
  }

  if (route === "/api/blog/posts" && method === "PUT") {
    const admin = requireAdmin(req, res);
    if (!admin) return;
    const body = await readJson(req);
    const id = Number(body.id);
    const title = String(body.title || "").trim();
    const excerpt = String(body.excerpt || "").trim();
    const postBody = String(body.body || "").trim();
    const published = body.published !== false;
    const category = String(body.category || "Digital Insights").trim().slice(0, 80);
    const featured = body.featured === true;
    const requestedSlug = String(body.slug || "").trim();
    const slug = (requestedSlug || title).toLowerCase()
      .normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 160);
    if (!id || title.length < 3 || excerpt.length < 10 || postBody.length < 20 || !slug) {
      return json(res, 400, { error: "Valid post fields are required" });
    }
    try {
      const result = db.prepare("UPDATE blog_posts SET title=?,slug=?,excerpt=?,body=?,category=?,featured=?,published=?,updated_at=CURRENT_TIMESTAMP WHERE id=?")
        .run(title, slug, excerpt, postBody, category, featured ? 1 : 0, published ? 1 : 0, id);
      if (!result.changes) return json(res, 404, { error: "Blog post not found" });
      logActivity(admin.id, "blog_post_updated", "Post " + id);
      broadcast("blog", { id, slug, title, published });
      return json(res, 200, { id, slug });
    } catch (error) {
      if (String(error.message).includes("UNIQUE")) return json(res, 409, { error: "That blog URL slug is already in use" });
      throw error;
    }
  }

  if (route === "/api/blog/posts" && method === "DELETE") {
    const admin = requireAdmin(req, res);
    if (!admin) return;
    const body = await readJson(req);
    const id = Number(body.id);
    if (!id) return json(res, 400, { error: "Post ID is required" });
    const result = db.prepare("DELETE FROM blog_posts WHERE id=?").run(id);
    if (!result.changes) return json(res, 404, { error: "Blog post not found" });
    logActivity(admin.id, "blog_post_deleted", "Post " + id);
    broadcast("blog", { id, deleted: true });
    return json(res, 200, { id, deleted: true });
  }

  if (route === "/api/admin/blog/posts" && method === "GET") {
    if (!requireAdmin(req, res)) return;
    return json(res, 200, db.prepare("SELECT b.id,b.title,b.slug,b.excerpt,b.body,b.category,b.featured,b.views,b.published,b.moderation_status,b.created_at,b.updated_at,b.author_id,u.name AS author_name,u.email AS author_email FROM blog_posts b LEFT JOIN users u ON u.id=b.author_id ORDER BY b.id DESC").all());
  }

  if (route === "/api/admin/blog/moderate" && method === "POST") {
    const admin = requireAdmin(req, res);
    if (!admin) return;
    const body = await readJson(req);
    const id = Number(body.id);
    const decision = String(body.decision || "");
    if (!id || !["Approved", "Rejected", "Pending"].includes(decision)) {
      return json(res, 400, { error: "Valid post ID and moderation decision are required" });
    }
    const post = db.prepare("SELECT author_id,title FROM blog_posts WHERE id=?").get(id);
    if (!post) return json(res, 404, { error: "Blog post not found" });
    const approved = decision === "Approved";
    db.prepare("UPDATE blog_posts SET moderation_status=?,published=?,updated_at=CURRENT_TIMESTAMP WHERE id=?")
      .run(decision, approved ? 1 : 0, id);
    if (post.author_id) {
      db.prepare("INSERT INTO notifications(user_id,title,body) VALUES(?,?,?)").run(
        post.author_id,
        "Story review updated",
        decision === "Approved" ? "Your story has been published." : "Your story was " + decision.toLowerCase()
      );
    }
    logActivity(admin.id, "blog_post_moderated", "Post " + id + ": " + decision);
    broadcast("blog", { id, decision, published: approved });
    return json(res, 200, { id, decision, published: approved });
  }

  if (route === "/api/notifications" && method === "GET") {
    const user = requireUser(req, res);
    if (!user) return;
    return json(res, 200, db.prepare("SELECT id, title, body, read, created_at FROM notifications WHERE user_id = ? OR user_id IS NULL ORDER BY id DESC LIMIT 100").all(user.id));
  }

  if (route === "/api/notifications/read" && method === "POST") {
    const user = requireUser(req, res);
    if (!user) return;
    db.prepare("UPDATE notifications SET read=1 WHERE user_id=? OR user_id IS NULL").run(user.id);
    logActivity(user.id, "notifications_read", "");
    return json(res, 200, { ok: true });
  }

  if (route === "/api/marketplace/profiles" && method === "GET") {
    const accountType = url.searchParams.get("type");
    const query = (url.searchParams.get("q") || "").trim().toLowerCase();
    const allowedTypes = ["client", "freelancer"];
    if (accountType && !allowedTypes.includes(accountType)) return json(res, 400, { error: "Invalid profile type" });
    const profiles = db.prepare(`
      SELECT u.id,u.name,u.account_type,p.headline,p.bio,p.location,p.skills,p.updated_at,
        (SELECT COUNT(*) FROM portfolio_items i WHERE i.user_id=u.id) AS portfolio_count
      FROM users u JOIN user_profiles p ON p.user_id=u.id
      WHERE u.role='customer' AND u.account_type IN ('client','freelancer') AND (?='' OR u.account_type=?)
      ORDER BY p.updated_at DESC, u.name COLLATE NOCASE
    `).all(accountType || "", accountType || "");
    const filtered = profiles.filter(profile => !query ||
      (profile.name + " " + profile.headline + " " + profile.bio + " " + profile.location + " " + profile.skills).toLowerCase().includes(query));
    return json(res, 200, filtered);
  }

  const publicProfileRoute = route.match(/^\/api\/marketplace\/profiles\/(\d+)$/);
  if (publicProfileRoute && method === "GET") {
    const profileId = Number(publicProfileRoute[1]);
    const profile = db.prepare(`
      SELECT u.id,u.name,u.account_type,p.headline,p.bio,p.location,p.skills,p.updated_at
      FROM users u JOIN user_profiles p ON p.user_id=u.id
      WHERE u.id=? AND u.role='customer' AND u.account_type IN ('client','freelancer')
    `).get(profileId);
    if (!profile) return json(res, 404, { error: "Profile not found" });
    profile.portfolio = db.prepare("SELECT id,title,description,project_url,created_at FROM portfolio_items WHERE user_id=? ORDER BY id DESC").all(profileId);
    return json(res, 200, profile);
  }

  if (route === "/api/profile" && method === "GET") {
    const user = requireUser(req, res);
    if (!user) return;
    const profile = db.prepare("SELECT headline,bio,location,skills FROM user_profiles WHERE user_id=?").get(user.id) || {};
    return json(res, 200, Object.assign({}, user, profile));
  }

  if (route === "/api/profile" && method === "PUT") {
    const user = requireUser(req, res);
    if (!user) return;
    const body = await readJson(req);
    const name = String(body.name || "").trim();
    const headline = String(body.headline || "").trim();
    const bio = String(body.bio || "").trim();
    const location = String(body.location || "").trim();
    const skills = String(body.skills || "").trim();
    if (name.length < 2 || headline.length > 120 || bio.length > 1500 || location.length > 120 || skills.length > 500) {
      return json(res, 400, { error: "Check your name and keep profile fields within their character limits" });
    }
    db.prepare("UPDATE users SET name=? WHERE id=?").run(name, user.id);
    db.prepare("INSERT INTO user_profiles(user_id,headline,bio,location,skills,updated_at) VALUES(?,?,?,?,?,CURRENT_TIMESTAMP) ON CONFLICT(user_id) DO UPDATE SET headline=excluded.headline,bio=excluded.bio,location=excluded.location,skills=excluded.skills,updated_at=CURRENT_TIMESTAMP")
      .run(user.id, headline, bio, location, skills);
    logActivity(user.id, "profile_updated", "");
    broadcast("profile", { userId: user.id });
    return json(res, 200, { id: user.id, name, email: user.email, role: user.role, account_type: user.account_type, headline, bio, location, skills });
  }

  if (route === "/api/portfolio" && method === "GET") {
    const user = requireUser(req, res);
    if (!user) return;
    return json(res, 200, db.prepare("SELECT id,title,description,project_url,created_at FROM portfolio_items WHERE user_id=? ORDER BY id DESC").all(user.id));
  }

  if (route === "/api/portfolio" && method === "POST") {
    const user = requireUser(req, res);
    if (!user) return;
    const body = await readJson(req);
    const title = String(body.title || "").trim();
    const description = String(body.description || "").trim();
    const projectUrl = String(body.projectUrl || "").trim();
    if (title.length < 2 || title.length > 120 || description.length > 1000) {
      return json(res, 400, { error: "Enter a portfolio title and keep it within the character limits" });
    }
    if (projectUrl) {
      try {
        const parsed = new URL(projectUrl);
        if (!["http:", "https:"].includes(parsed.protocol)) throw new Error("Invalid URL protocol");
      } catch {
        return json(res, 400, { error: "Portfolio links must be valid HTTP or HTTPS URLs" });
      }
    }
    const count = db.prepare("SELECT COUNT(*) AS count FROM portfolio_items WHERE user_id=?").get(user.id).count;
    if (count >= 20) return json(res, 409, { error: "A portfolio can contain up to 20 items" });
    const result = db.prepare("INSERT INTO portfolio_items(user_id,title,description,project_url) VALUES(?,?,?,?)")
      .run(user.id, title, description, projectUrl);
    logActivity(user.id, "portfolio_item_created", "Portfolio item " + result.lastInsertRowid);
    broadcast("profile", { userId: user.id });
    return json(res, 201, { id: result.lastInsertRowid, title, description, project_url: projectUrl });
  }

  if (route === "/api/portfolio" && method === "DELETE") {
    const user = requireUser(req, res);
    if (!user) return;
    const body = await readJson(req);
    const id = Number(body.id);
    if (!Number.isInteger(id) || id < 1) return json(res, 400, { error: "A valid portfolio item ID is required" });
    const result = db.prepare("DELETE FROM portfolio_items WHERE id=? AND user_id=?").run(id, user.id);
    if (!result.changes) return json(res, 404, { error: "Portfolio item not found" });
    logActivity(user.id, "portfolio_item_deleted", "Portfolio item " + id);
    broadcast("profile", { userId: user.id });
    return json(res, 200, { id, deleted: true });
  }

  if (route === "/api/jobs" && method === "GET") {
    const query = (url.searchParams.get("q") || "").trim().toLowerCase();
    const category = (url.searchParams.get("category") || "").trim();
    const user = currentUser(req);
    const jobs = db.prepare(`
      SELECT j.id,j.title,j.description,j.category,j.skills,j.budget_minor,j.deadline,j.status,j.created_at,
        u.name AS client_name,
        (SELECT COUNT(*) FROM job_applications a WHERE a.job_id=j.id) AS application_count,
        (SELECT a.status FROM job_applications a WHERE a.job_id=j.id AND a.freelancer_id=?) AS my_application_status
      FROM marketplace_jobs j JOIN users u ON u.id=j.client_id
      WHERE j.status='Open'
      ORDER BY j.created_at DESC,j.id DESC
    `).all(user?.id || 0);
    const filtered = jobs.filter(job =>
      (!category || category === "All" || job.category === category) &&
      (!query || (job.title + " " + job.description + " " + job.category + " " + job.skills).toLowerCase().includes(query)));
    return json(res, 200, filtered);
  }

  if (route === "/api/jobs/mine" && method === "GET") {
    const user = requireUser(req, res);
    if (!user) return;
    if (user.account_type === "client") {
      return json(res, 200, db.prepare(`
        SELECT j.id,j.title,j.category,j.budget_minor,j.deadline,j.status,j.created_at,
          (SELECT COUNT(*) FROM job_applications a WHERE a.job_id=j.id) AS application_count
        FROM marketplace_jobs j WHERE j.client_id=? ORDER BY j.id DESC
      `).all(user.id));
    }
    return json(res, 200, db.prepare(`
      SELECT a.id AS application_id,a.proposal,a.proposed_budget_minor,a.delivery_days,a.status AS application_status,
        a.created_at,j.id AS job_id,j.title,j.category,j.status AS job_status
      FROM job_applications a JOIN marketplace_jobs j ON j.id=a.job_id
      WHERE a.freelancer_id=? ORDER BY a.id DESC
    `).all(user.id));
  }

  if (route === "/api/jobs" && method === "POST") {
    const user = requireAccountType(req, res, "client");
    if (!user) return;
    const body = await readJson(req);
    const title = String(body.title || "").trim();
    const description = String(body.description || "").trim();
    const category = String(body.category || "").trim().slice(0, 80);
    const skills = String(body.skills || "").trim().slice(0, 500);
    const budget = body.budget === "" || body.budget == null ? null : Number(body.budget);
    const deadline = String(body.deadline || "").trim() || null;
    if (title.length < 5 || title.length > 160 || description.length < 20 || description.length > 5000 || !marketplaceCategories.includes(category)) {
      return json(res, 400, { error: "Provide a title, category and project description within the stated limits" });
    }
    if (budget !== null && (!Number.isFinite(budget) || budget <= 0 || budget > 1000000000)) {
      return json(res, 400, { error: "Budget must be a positive amount in naira" });
    }
    if (deadline && (!/^\d{4}-\d{2}-\d{2}$/.test(deadline) || Number.isNaN(Date.parse(deadline)) || new Date(deadline + "T00:00:00Z").toISOString().slice(0, 10) !== deadline)) {
      return json(res, 400, { error: "Deadline must be a valid date" });
    }
    const result = db.prepare("INSERT INTO marketplace_jobs(client_id,title,description,category,skills,budget_minor,deadline) VALUES(?,?,?,?,?,?,?)")
      .run(user.id, title, description, category, skills, budget === null ? null : Math.round(budget * 100), deadline);
    logActivity(user.id, "marketplace_job_created", "Job " + result.lastInsertRowid);
    broadcast("job", { id: result.lastInsertRowid, status: "Open" });
    return json(res, 201, { id: result.lastInsertRowid, status: "Open" });
  }

  const jobApplicationRoute = route.match(/^\/api\/jobs\/(\d+)\/applications$/);
  if (jobApplicationRoute && method === "POST") {
    const user = requireAccountType(req, res, "freelancer");
    if (!user) return;
    const jobId = Number(jobApplicationRoute[1]);
    const body = await readJson(req);
    const proposal = String(body.proposal || "").trim();
    const budget = Number(body.budget);
    const deliveryDays = Number(body.deliveryDays);
    if (proposal.length < 20 || proposal.length > 4000 || !Number.isFinite(budget) || budget <= 0 || budget > 1000000000 || !Number.isInteger(deliveryDays) || deliveryDays < 1 || deliveryDays > 3650) {
      return json(res, 400, { error: "Provide a proposal, positive proposed budget in naira and delivery time in days" });
    }
    let result;
    let job;
    db.exec("BEGIN IMMEDIATE");
    try {
      job = db.prepare("SELECT id,status,client_id,title FROM marketplace_jobs WHERE id=?").get(jobId);
      if (!job || job.status !== "Open") {
        db.exec("ROLLBACK");
        return json(res, 404, { error: "This job is no longer accepting applications" });
      }
      if (job.client_id === user.id) {
        db.exec("ROLLBACK");
        return json(res, 403, { error: "You cannot apply to your own job" });
      }
      result = db.prepare("INSERT INTO job_applications(job_id,freelancer_id,proposal,proposed_budget_minor,delivery_days) VALUES(?,?,?,?,?)")
        .run(jobId, user.id, proposal, Math.round(budget * 100), deliveryDays);
      db.prepare("INSERT INTO notifications(user_id,title,body) VALUES(?,?,?)").run(job.client_id, "New job application", "A freelancer applied to: " + job.title);
      logActivity(user.id, "marketplace_job_applied", "Job " + jobId);
      db.exec("COMMIT");
    } catch (error) {
      db.exec("ROLLBACK");
      if (String(error.message).includes("UNIQUE")) return json(res, 409, { error: "You have already applied to this job" });
      throw error;
    }
    broadcast("job", { id: jobId, applicationId: result.lastInsertRowid });
    return json(res, 201, { id: result.lastInsertRowid, status: "Pending" });
  }

  const jobApplicationsRoute = route.match(/^\/api\/jobs\/(\d+)\/applications$/);
  if (jobApplicationsRoute && method === "GET") {
    const user = requireAccountType(req, res, "client");
    if (!user) return;
    const jobId = Number(jobApplicationsRoute[1]);
    const job = db.prepare("SELECT id FROM marketplace_jobs WHERE id=? AND client_id=?").get(jobId, user.id);
    if (!job) return json(res, 404, { error: "Job not found" });
    return json(res, 200, db.prepare(`
      SELECT a.id,a.proposal,a.proposed_budget_minor,a.delivery_days,a.status,a.created_at,u.id AS freelancer_id,u.name AS freelancer_name,
      p.headline,p.skills
      FROM job_applications a JOIN users u ON u.id=a.freelancer_id LEFT JOIN user_profiles p ON p.user_id=u.id
      WHERE a.job_id=? ORDER BY a.id DESC
    `).all(jobId));
  }

  const awardJobRoute = route.match(/^\/api\/jobs\/(\d+)\/award$/);
  if (awardJobRoute && method === "POST") {
    const user = requireAccountType(req, res, "client");
    if (!user) return;
    const jobId = Number(awardJobRoute[1]);
    const body = await readJson(req);
    const applicationId = Number(body.applicationId);
    db.exec("BEGIN IMMEDIATE");
    try {
      const job = db.prepare("SELECT id,title FROM marketplace_jobs WHERE id=? AND client_id=? AND status='Open'").get(jobId, user.id);
      const application = db.prepare("SELECT id,freelancer_id FROM job_applications WHERE id=? AND job_id=? AND status='Pending'").get(applicationId, jobId);
      if (!job || !application) {
        db.exec("ROLLBACK");
        return json(res, 409, { error: "Job or application is no longer available for award" });
      }
      db.prepare("UPDATE marketplace_jobs SET status='Awarded',updated_at=CURRENT_TIMESTAMP WHERE id=?").run(jobId);
      db.prepare("UPDATE job_applications SET status=CASE WHEN id=? THEN 'Awarded' ELSE 'Declined' END WHERE job_id=?").run(applicationId, jobId);
      db.prepare("INSERT INTO notifications(user_id,title,body) VALUES(?,?,?)").run(application.freelancer_id, "You were awarded a job", "The client selected your proposal for: " + job.title);
      logActivity(user.id, "marketplace_job_awarded", "Job " + jobId + " application " + applicationId);
      db.exec("COMMIT");
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
    broadcast("job", { id: jobId, status: "Awarded" });
    return json(res, 200, { id: jobId, status: "Awarded" });
  }

  if (route === "/api/events" && method === "GET") {
    const user = currentUser(req);
    res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-cache", "Connection": "keep-alive" });
    res.write(": connected\n\n");
    sseClients.set(res, { userId: user?.id || null, role: user ? (user.role === "customer" ? "customer" : "admin") : "visitor" });
    const heartbeat = setInterval(() => {
      if (res.writableEnded) {
        clearInterval(heartbeat);
        sseClients.delete(res);
        return;
      }
      res.write(": heartbeat\n\n");
    }, 20_000);
    req.on("close", () => {
      clearInterval(heartbeat);
      sseClients.delete(res);
    });
    return;
  }

  if (route === "/api/admin/orders" && method === "GET") {
    if (!requireAdmin(req, res)) return;
    return json(res, 200, db.prepare("SELECT o.*, u.name AS customer_name, u.email AS customer_email FROM orders o JOIN users u ON u.id=o.user_id ORDER BY o.id DESC").all());
  }

  if (route === "/api/admin/orders/status" && method === "POST") {
    const admin = requireAdmin(req, res);
    if (!admin) return;
    const body = await readJson(req);
    const id = Number(body.id);
    const status = String(body.status || "").trim();
    const allowedStatus = ["Request received","Awaiting review","Quotation sent","Payment pending","Payment confirmed","Project in progress","Under review","Revision requested","Completed","Cancelled"];
    if (!id || !allowedStatus.includes(status)) return json(res, 400, { error: "Valid order ID and status are required" });
    db.prepare("UPDATE orders SET status=?, updated_at=CURRENT_TIMESTAMP WHERE id=?").run(status, id);
    const order = db.prepare("SELECT user_id FROM orders WHERE id=?").get(id);
    if (order) db.prepare("INSERT INTO notifications(user_id,title,body) VALUES(?,?,?)").run(order.user_id, "Project status updated", "The status is now: " + status);
    logActivity(admin.id, "order_status_updated", "Order " + id + ": " + status);
    broadcast("order", { id, status });
    return json(res, 200, { id, status });
  }

  if (route === "/api/admin/dashboard" && method === "GET") {
    const admin = requireAdmin(req, res);
    if (!admin) return;
    const stats = {
      customers: db.prepare("SELECT COUNT(*) AS count FROM users WHERE role='customer'").get().count,
      services: db.prepare("SELECT COUNT(*) AS count FROM services").get().count,
      orders: db.prepare("SELECT COUNT(*) AS count FROM orders").get().count,
      pendingOrders: db.prepare("SELECT COUNT(*) AS count FROM orders WHERE status NOT IN ('Completed','Cancelled')").get().count,
      openTickets: db.prepare("SELECT COUNT(*) AS count FROM support_tickets WHERE status='Open'").get().count,
      recentOrders: db.prepare("SELECT o.id,o.status,o.payment_status,o.created_at,u.name AS customer_name FROM orders o JOIN users u ON u.id=o.user_id ORDER BY o.id DESC LIMIT 10").all(),
      recentRegistrations: db.prepare("SELECT id,name,email,created_at FROM users WHERE role='customer' ORDER BY id DESC LIMIT 10").all()
    };
    return json(res, 200, stats);
  }

  if (route === "/api/admin/services" && method === "PUT") {
    const admin = requireAdmin(req, res);
    if (!admin) return;
    const body = await readJson(req);
    const id = Number(body.id);
    const name = String(body.name || "").trim();
    const description = String(body.description || "").trim();
    if (!id || name.length < 2) return json(res, 400, { error: "Service ID and name are required" });
    db.prepare("UPDATE services SET name=?, description=?, price_note=?, available=? WHERE id=?").run(name, description, body.priceNote || null, body.available === false ? 0 : 1, id);
    logActivity(admin.id, "service_updated", "Service " + id);
    broadcast("service", { id, name });
    return json(res, 200, { id, name, description });
  }

  if (route === "/api/admin/services" && method === "POST") {
    const admin = requireAdmin(req, res);
    if (!admin) return;
    const body = await readJson(req);
    const name = String(body.name || "").trim();
    const description = String(body.description || "").trim();
    if (name.length < 2) return json(res, 400, { error: "Service name is required" });
    const result = db.prepare("INSERT INTO services(name, description, price_note, available) VALUES(?,?,NULL,?)")
      .run(name, description, body.available === false ? 0 : 1);
    logActivity(admin.id, "service_created", "Service " + result.lastInsertRowid);
    broadcast("service", { id: result.lastInsertRowid, name });
    return json(res, 201, { id: result.lastInsertRowid, name, description });
  }

  if (route === "/api/admin/services" && method === "DELETE") {
    const admin = requireAdmin(req, res);
    if (!admin) return;
    const body = await readJson(req);
    const id = Number(body.id);
    if (!id) return json(res, 400, { error: "Service ID is required" });
    const referenced = db.prepare("SELECT COUNT(*) AS count FROM orders WHERE service_id=?").get(id).count;
    if (referenced) return json(res, 409, { error: "Service has existing requests and cannot be deleted; mark it unavailable instead" });
    db.prepare("DELETE FROM services WHERE id=?").run(id);
    logActivity(admin.id, "service_deleted", "Service " + id);
    broadcast("service", { id, deleted: true });
    return json(res, 200, { id, deleted: true });
  }

  if (route === "/api/admin/tickets" && method === "GET") {
    if (!requireAdmin(req, res)) return;
    return json(res, 200, db.prepare("SELECT id,user_id,name,email,subject,message,status,created_at FROM support_tickets ORDER BY id DESC").all());
  }

  if (route === "/api/admin/tickets/status" && method === "POST") {
    const admin = requireAdmin(req, res);
    if (!admin) return;
    const body = await readJson(req);
    const id = Number(body.id);
    const status = String(body.status || "").trim();
    if (!id || !["Open", "In progress", "Resolved", "Closed"].includes(status)) return json(res, 400, { error: "Valid ticket ID and status are required" });
    db.prepare("UPDATE support_tickets SET status=? WHERE id=?").run(status, id);
    logActivity(admin.id, "ticket_status_updated", "Ticket " + id + ": " + status);
    broadcast("support", { id, status });
    return json(res, 200, { id, status });
  }

  if (route === "/api/announcements" && method === "GET") {
    return json(res, 200, db.prepare("SELECT id,title,body,created_at FROM announcements WHERE published=1 ORDER BY id DESC").all());
  }

  if (route === "/api/reviews" && method === "GET") {
    return json(res, 200, db.prepare("SELECT r.id,r.rating,r.comment,r.admin_response,r.created_at,u.name AS customer_name,s.name AS service_name FROM reviews r JOIN users u ON u.id=r.user_id LEFT JOIN services s ON s.id=r.service_id WHERE r.status='Approved' ORDER BY r.id DESC").all());
  }

  if (route === "/api/reviews" && method === "POST") {
    const user = requireUser(req, res);
    if (!user) return;
    const body = await readJson(req);
    const rating = Number(body.rating);
    const comment = String(body.comment || "").trim();
    const orderId = body.orderId ? Number(body.orderId) : null;
    if (!Number.isInteger(rating) || rating < 1 || rating > 5 || comment.length < 10) {
      return json(res, 400, { error: "Provide a rating from 1 to 5 and a comment of at least 10 characters" });
    }
    if (orderId) {
      const completed = db.prepare("SELECT id FROM orders WHERE id=? AND user_id=? AND status='Completed'").get(orderId, user.id);
      if (!completed) return json(res, 403, { error: "Reviews require a completed order" });
      const duplicate = db.prepare("SELECT id FROM reviews WHERE order_id=? AND user_id=?").get(orderId, user.id);
      if (duplicate) return json(res, 409, { error: "A review has already been submitted for this order" });
    }
    const result = db.prepare("INSERT INTO reviews(user_id, service_id, order_id, rating, comment) VALUES(?,?,?,?,?)")
      .run(user.id, body.serviceId ? Number(body.serviceId) : null, orderId, rating, comment);
    logActivity(user.id, "review_submitted", "Review " + result.lastInsertRowid);
    broadcast("review", { id: result.lastInsertRowid, status: "Pending" });
    return json(res, 201, { id: result.lastInsertRowid, status: "Pending" });
  }

  if (route === "/api/admin/reviews" && method === "GET") {
    if (!requireAdmin(req, res)) return;
    return json(res, 200, db.prepare("SELECT r.*,u.name AS customer_name,u.email AS customer_email FROM reviews r JOIN users u ON u.id=r.user_id ORDER BY r.id DESC").all());
  }

  if (route === "/api/admin/reviews/moderate" && method === "POST") {
    const admin = requireAdmin(req, res);
    if (!admin) return;
    const body = await readJson(req);
    const id = Number(body.id);
    const status = String(body.status || "");
    if (!id || !["Pending", "Approved", "Rejected"].includes(status)) return json(res, 400, { error: "Valid review ID and status are required" });
    db.prepare("UPDATE reviews SET status=? WHERE id=?").run(status, id);
    logActivity(admin.id, "review_moderated", "Review " + id + ": " + status);
    broadcast("review", { id, status });
    return json(res, 200, { id, status });
  }

  if (route === "/api/admin/announcements" && method === "POST") {
    const admin = requireAdmin(req, res);
    if (!admin) return;
    const body = await readJson(req);
    const title = String(body.title || "").trim();
    const text = String(body.body || "").trim();
    if (title.length < 3 || text.length < 10) return json(res, 400, { error: "Announcement title and body are required" });
    const result = db.prepare("INSERT INTO announcements(title,body,published) VALUES(?,?,1)").run(title, text);
    logActivity(admin.id, "announcement_published", "Announcement " + result.lastInsertRowid);
    broadcast("announcement", { id: result.lastInsertRowid, title });
    return json(res, 201, { id: result.lastInsertRowid, title });
  }

  if (route === "/api/projects" && method === "GET") {
    const user = requireUser(req, res);
    if (!user) return;
    return json(res, 200, db.prepare("SELECT id,order_id,title,status,progress,updated_at FROM projects WHERE user_id=? ORDER BY id DESC").all(user.id));
  }

  if (route === "/api/admin/projects/status" && method === "POST") {
    const admin = requireAdmin(req, res);
    if (!admin) return;
    const body = await readJson(req);
    const id = Number(body.id);
    const status = String(body.status || "").trim();
    const progress = Number(body.progress);
    if (!id || status.length < 2 || !Number.isInteger(progress) || progress < 0 || progress > 100) return json(res, 400, { error: "Valid project ID, status and progress are required" });
    const project = db.prepare("SELECT user_id FROM projects WHERE id=?").get(id);
    if (!project) return json(res, 404, { error: "Project not found" });
    db.prepare("UPDATE projects SET status=?,progress=?,updated_at=CURRENT_TIMESTAMP WHERE id=?").run(status, progress, id);
    db.prepare("INSERT INTO notifications(user_id,title,body) VALUES(?,?,?)").run(project.user_id, "Project progress updated", "The project status is now: " + status);
    logActivity(admin.id, "project_status_updated", "Project " + id + ": " + status);
    broadcast("project", { id, status, progress, userId: project.user_id });
    return json(res, 200, { id, status, progress });
  }

  if (route === "/api/password/reset/request" && method === "POST") {
    if (!process.env.SMTP_HOST || !process.env.SMTP_USER || !process.env.SMTP_PASSWORD) {
      return json(res, 503, { error: "Password-reset email is not configured" });
    }
    return json(res, 202, { status: "If the account exists, password-reset instructions will be sent" });
  }

  if (route === "/api/analytics/event" && method === "POST") {
    const body = await readJson(req);
    const eventName = String(body.eventName || "").trim().slice(0, 80);
    const pagePath = String(body.path || "").trim().slice(0, 255);
    if (!eventName) return json(res, 400, { error: "Event name is required" });
    db.prepare("INSERT INTO analytics_events(event_name,path,visitor_key) VALUES(?,?,?)").run(eventName, pagePath, crypto.randomBytes(16).toString("hex"));
    return json(res, 201, { accepted: true });
  }

  if (route === "/api/admin/customers" && method === "GET") {
    if (!requireAdmin(req, res)) return;
    return json(res, 200, db.prepare("SELECT id,name,email,role,email_verified,created_at FROM users ORDER BY id DESC").all());
  }

  if (route === "/api/admin/activity" && method === "GET") {
    if (!requireAdmin(req, res)) return;
    return json(res, 200, db.prepare("SELECT id,account_id,action,details,created_at FROM activity_logs ORDER BY id DESC LIMIT 500").all());
  }

  if (route === "/api/admin/backup" && method === "POST") {
    const admin = requireAdmin(req, res);
    if (!admin) return;
    const backupName = "brightpath-" + new Date().toISOString().replace(/[:.]/g, "-") + ".db";
    const backupPath = path.join(root, "backups", backupName);
    fs.mkdirSync(path.dirname(backupPath), { recursive: true });
    fs.copyFileSync(dbPath, backupPath);
    logActivity(admin.id, "database_backup_created", backupName);
    return json(res, 201, { backup: backupName });
  }

  json(res, 404, { error: "API route not found" });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://" + (req.headers.host || "localhost"));
  if (url.pathname.startsWith("/api/")) {
    if (isRateLimited(req)) return json(res, 429, { error: "Too many requests. Please wait before retrying." });
    if (["POST", "PUT", "PATCH", "DELETE"].includes(req.method) && !hasSafeOrigin(req)) {
      return json(res, 403, { error: "Request origin not allowed" });
    }
    try {
      await handleApi(req, res, url);
    } catch (error) {
      console.error(error);
      if (!res.headersSent) json(res, 400, { error: error.message === "Invalid JSON" ? "Invalid JSON" : "Request could not be processed" });
      else res.end();
    }
    return;
  }

  if (url.pathname === "/robots.txt" || url.pathname === "/sitemap.xml") {
    let origin;
    try {
      const protocol = process.env.NODE_ENV === "production" || req.socket.encrypted ? "https:" : "http:";
      const siteUrl = new URL(process.env.PUBLIC_SITE_URL || protocol + "//" + (req.headers.host || "localhost"));
      if (!["http:", "https:"].includes(siteUrl.protocol) || siteUrl.username || siteUrl.password) throw new Error("Invalid public site URL");
      origin = siteUrl.origin;
    } catch {
      res.writeHead(400, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" });
      res.end("A valid host or PUBLIC_SITE_URL is required");
      return;
    }

    if (url.pathname === "/robots.txt") {
      const robots = [
        "User-agent: *",
        "Allow: /",
        "Disallow: /admin.html",
        "Disallow: /portal.html",
        "Disallow: /auth.html",
        "Sitemap: " + origin + "/sitemap.xml",
        ""
      ].join("\n");
      res.writeHead(200, {
        "Content-Type": "text/plain; charset=utf-8",
        "Cache-Control": "public, max-age=3600, must-revalidate",
        "X-Content-Type-Options": "nosniff"
      });
      res.end(robots);
      return;
    }

    const sitemapPages = [
      ["/index.html", "1.0"], ["/about.html", "0.8"], ["/services.html", "0.9"],
      ["/portfolio.html", "0.7"], ["/contact.html", "0.8"], ["/payment.html", "0.5"],
      ["/support.html", "0.5"], ["/privacy.html", "0.3"], ["/terms.html", "0.3"],
      ["/blog.html", "0.7"], ["/marketplace.html", "0.7"]
    ];
    const sitemap = '<?xml version="1.0" encoding="UTF-8"?>\n' +
      '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
      sitemapPages.map(([page, priority]) => "  <url><loc>" + origin + page + "</loc><priority>" + priority + "</priority></url>").join("\n") +
      "\n</urlset>\n";
    res.writeHead(200, {
      "Content-Type": "application/xml; charset=utf-8",
      "Cache-Control": "public, max-age=3600, must-revalidate",
      "X-Content-Type-Options": "nosniff"
    });
    res.end(sitemap);
    return;
  }

  let relative = decodeURIComponent(url.pathname === "/" ? "/index.html" : url.pathname);
  relative = relative.replace(/^\/+/, "");
  const file = path.resolve(root, relative);
  if (!file.startsWith(root + path.sep)) return json(res, 403, { error: "Forbidden" });
  const publicFiles = new Set([
    "index.html", "about.html", "services.html", "portfolio.html", "contact.html",
    "payment.html", "support.html", "auth.html", "portal.html", "admin.html",
    "blog.html", "marketplace.html", "privacy.html", "terms.html", "thank-you.html", "404.html",
    "robots.txt", "sitemap.xml"
  ]);
  const publicDirectories = ["assets"];
  const relativeNormalized = relative.replace(/\\/g, "/");
  const isPublicFile = publicFiles.has(relativeNormalized);
  const isPublicAsset = publicDirectories.some(directory => relativeNormalized.startsWith(directory + "/"));
  if (!isPublicFile && !isPublicAsset) {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" });
    res.end("Not Found");
    return;
  }
  fs.readFile(file, (error, data) => {
    if (error) {
      fs.readFile(path.join(root, "404.html"), (notFoundError, notFound) => {
        res.writeHead(notFoundError ? 404 : 404, { "Content-Type": "text/html; charset=utf-8" });
        res.end(notFoundError ? "Not Found" : notFound);
      });
      return;
    }
    const extension = path.extname(file).toLowerCase();
    const headers = {
      "Content-Type": mime[path.extname(file).toLowerCase()] || "application/octet-stream",
      "X-Content-Type-Options": "nosniff",
      "X-Frame-Options": "SAMEORIGIN",
      "Referrer-Policy": "strict-origin-when-cross-origin",
      "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=()",
      "Content-Security-Policy": "default-src 'self'; base-uri 'self'; object-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data: https:; font-src 'self' data:; connect-src 'self'; frame-src https://www.google.com https://maps.google.com; frame-ancestors 'self'; form-action 'self'",
      "Cache-Control": extension === ".html" ? "no-cache" : "public, max-age=3600, must-revalidate"
    };
    if (isProduction || req.socket.encrypted) headers["Strict-Transport-Security"] = "max-age=31536000";
    const compressible = [".html", ".css", ".js", ".svg", ".txt", ".xml", ".json"];
    if (compressible.includes(extension) && /\b(?:gzip)\b/i.test(req.headers["accept-encoding"] || "")) {
      headers["Content-Encoding"] = "gzip";
      headers["Vary"] = "Accept-Encoding";
      res.writeHead(relativeNormalized === "404.html" ? 404 : 200, headers);
      res.end(zlib.gzipSync(data));
      return;
    }
    res.writeHead(relativeNormalized === "404.html" ? 404 : 200, headers);
    res.end(data);
  });
});

if (adminEmail && adminPassword) {
  const existing = db.prepare("SELECT id FROM users WHERE email=?").get(adminEmail.toLowerCase());
  if (!existing) {
    const result = db.prepare("INSERT INTO users(name,email,password_hash,role,email_verified) VALUES(?,?,?,?,1)").run("BrightPath Administrator", adminEmail.toLowerCase(), hashPassword(adminPassword), "super_administrator");
    logActivity(result.lastInsertRowid, "administrator_bootstrapped", adminEmail.toLowerCase());
  }
}

server.listen(port, host, () => {
  console.log("BrightPath platform listening on " + host + ":" + port);
});
