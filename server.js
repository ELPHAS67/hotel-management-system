const express = require("express");
const session = require("express-session");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");
const Database = require("better-sqlite3");
const path = require("path");

const app = express();
const db = new Database(process.env.DB_PATH || path.join(__dirname, "hotel.db"));
const PORT = Number(process.env.PORT) || 3000;
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD;
const SESSION_SECRET = process.env.SESSION_SECRET;

if (process.env.NODE_ENV === "production" && (!ADMIN_PASSWORD || !SESSION_SECRET)) {
  throw new Error("Set ADMIN_PASSWORD and SESSION_SECRET before starting in production.");
}

db.pragma("journal_mode = WAL");
db.exec(`
  CREATE TABLE IF NOT EXISTS records (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    type TEXT NOT NULL,
    name TEXT NOT NULL,
    email TEXT NOT NULL,
    phone TEXT,
    details TEXT NOT NULL DEFAULT '{}',
    status TEXT NOT NULL DEFAULT 'new',
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS inventory (
    room_type TEXT PRIMARY KEY,
    total_rooms INTEGER NOT NULL DEFAULT 0
  );
`);
const addRoom = db.prepare("INSERT OR IGNORE INTO inventory (room_type, total_rooms) VALUES (?, 0)");
["standard", "deluxe", "family"].forEach(addRoom.run.bind(addRoom));

app.disable("x-powered-by");
app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.json({ limit: "20kb" }));
app.use(express.urlencoded({ extended: false, limit: "20kb" }));
app.use(session({
  name: "hotel.sid",
  secret: SESSION_SECRET || "development-only-change-this-secret",
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: 1000 * 60 * 60 * 8
  }
}));

const loginLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 10, standardHeaders: "draft-7", legacyHeaders: false });
const roomTypes = ["standard", "deluxe", "family"];
const statuses = ["new", "confirmed", "in_progress", "completed", "cancelled"];

function adminOnly(req, res, next) {
  if (!req.session.isAdmin) return res.status(401).json({ error: "Please sign in first." });
  next();
}
function clean(value, max = 500) {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}
function validDate(value) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value));
}

app.get("/api/health", (_req, res) => res.json({ status: "ok" }));

app.post("/api/records", (req, res) => {
  const body = req.body || {};
  const type = clean(body.type, 40);
  const name = clean(body.name, 120);
  const email = clean(body.email, 254).toLowerCase();
  const phone = clean(body.phone, 30);
  if (!["room_booking", "restaurant_reservation", "meal_order", "contact_message"].includes(type)) {
    return res.status(400).json({ error: "Please choose a valid request type." });
  }
  if (!name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ error: "Enter your name and a valid email address." });
  }

  const details = { ...body };
  delete details.type; delete details.name; delete details.email; delete details.phone;
  if (type === "room_booking") {
    if (!roomTypes.includes(details.roomType) || !validDate(details.checkIn) ||
        !validDate(details.checkOut) || details.checkOut <= details.checkIn) {
      return res.status(400).json({ error: "Choose a room and valid check-in and check-out dates." });
    }
    details.guests = Math.max(1, Math.min(8, Number(details.guests) || 1));
  }
  if (type === "contact_message" && !clean(details.message, 2000)) {
    return res.status(400).json({ error: "Please enter a message." });
  }

  const insert = db.prepare("INSERT INTO records (type, name, email, phone, details) VALUES (?, ?, ?, ?, ?)");
  const result = insert.run(type, name, email, phone, JSON.stringify(details));
  res.status(201).json({ message: "Your request has been received.", id: result.lastInsertRowid });
});

app.post("/api/availability", (req, res) => {
  const { roomType, checkIn, checkOut } = req.body || {};
  if (!roomTypes.includes(roomType) || !validDate(checkIn) || !validDate(checkOut) || checkOut <= checkIn) {
    return res.status(400).json({ error: "Enter a room type and valid dates." });
  }
  const inventory = db.prepare("SELECT total_rooms FROM inventory WHERE room_type = ?").get(roomType);
  if (!inventory || inventory.total_rooms < 1) {
    return res.json({ available: false, message: "Please contact the hotel to check this room type." });
  }
  const booked = db.prepare(`
    SELECT COUNT(*) AS total FROM records
    WHERE type = 'room_booking' AND status IN ('new', 'confirmed')
      AND json_extract(details, '$.roomType') = ?
      AND json_extract(details, '$.checkIn') < ?
      AND json_extract(details, '$.checkOut') > ?
  `).get(roomType, checkOut, checkIn).total;
  const available = booked < inventory.total_rooms;
  res.json({ available, message: available ? "Rooms appear to be available. Submit your request for confirmation." : "No rooms are available for those dates." });
});

app.post("/api/admin/login", loginLimiter, (req, res) => {
  if (!ADMIN_PASSWORD) return res.status(503).json({ error: "Set ADMIN_PASSWORD in the server environment before using the admin area." });
  if (clean(req.body?.password, 200) !== ADMIN_PASSWORD) {
    return res.status(401).json({ error: "The password is incorrect." });
  }
  req.session.regenerate((error) => {
    if (error) return res.status(500).json({ error: "Could not start your session." });
    req.session.isAdmin = true;
    res.json({ message: "Signed in." });
  });
});
app.get("/api/admin/me", (req, res) => res.status(req.session.isAdmin ? 200 : 401).json({ authenticated: !!req.session.isAdmin }));
app.post("/api/admin/logout", (req, res) => req.session.destroy(() => {
  res.clearCookie("hotel.sid");
  res.json({ message: "Signed out." });
}));
app.get("/api/admin/overview", adminOnly, (_req, res) => {
  const total = db.prepare("SELECT COUNT(*) AS n FROM records").get().n;
  const byType = Object.fromEntries(db.prepare("SELECT type, COUNT(*) AS n FROM records GROUP BY type").all().map(x => [x.type, x.n]));
  const byStatus = Object.fromEntries(db.prepare("SELECT status, COUNT(*) AS n FROM records GROUP BY status").all().map(x => [x.status, x.n]));
  res.json({ total, byType, byStatus });
});
app.get("/api/admin/inventory", adminOnly, (_req, res) => {
  res.json({ inventory: db.prepare("SELECT room_type AS roomType, total_rooms AS totalRooms FROM inventory ORDER BY room_type").all() });
});
app.put("/api/admin/inventory", adminOnly, (req, res) => {
  const update = db.prepare("UPDATE inventory SET total_rooms = ? WHERE room_type = ?");
  const save = db.transaction(() => roomTypes.forEach(type => {
    const count = Number(req.body?.[type]);
    if (!Number.isInteger(count) || count < 0 || count > 1000) throw new Error("Room counts must be whole numbers from 0 to 1000.");
    update.run(count, type);
  }));
  try { save(); res.json({ message: "Room inventory saved." }); }
  catch (error) { res.status(400).json({ error: error.message }); }
});
app.get("/api/admin/records", adminOnly, (req, res) => {
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 25));
  const offset = Math.max(0, Number(req.query.offset) || 0);
  const conditions = []; const values = [];
  if (req.query.type) { conditions.push("type = ?"); values.push(clean(req.query.type, 40)); }
  if (req.query.status) { conditions.push("status = ?"); values.push(clean(req.query.status, 30)); }
  const where = conditions.length ? "WHERE " + conditions.join(" AND ") : "";
  const total = db.prepare(`SELECT COUNT(*) AS n FROM records ${where}`).get(...values).n;
  const records = db.prepare(`SELECT * FROM records ${where} ORDER BY id DESC LIMIT ? OFFSET ?`).all(...values, limit, offset)
    .map(row => ({ ...row, details: JSON.parse(row.details) }));
  res.json({ total, records });
});
app.patch("/api/admin/records/:id", adminOnly, (req, res) => {
  const status = clean(req.body?.status, 30);
  if (!statuses.includes(status)) return res.status(400).json({ error: "Choose a valid status." });
  const result = db.prepare("UPDATE records SET status = ? WHERE id = ?").run(status, Number(req.params.id));
  if (!result.changes) return res.status(404).json({ error: "Record not found." });
  res.json({ message: "Record updated." });
});

app.use(express.static(path.join(__dirname, "public")));
app.get("/", (_req, res) => res.sendFile(path.join(__dirname, "public", "index.html")));
app.use((req, res) => res.status(404).json({ error: "Page not found." }));

app.listen(PORT, () => {
  console.log(`Hotel Godka is running on http://localhost:${PORT}`);
  if (!ADMIN_PASSWORD) console.warn("Set ADMIN_PASSWORD before using the admin dashboard.");
});