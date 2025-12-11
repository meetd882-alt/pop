require('dotenv').config();
const express = require("express");
const multer = require("multer");
const cors = require("cors");
const fs = require("fs");
const path = require("path");
const jwt = require("jsonwebtoken");

const app = express();
app.use(cors());
app.use(express.json());

const UPLOAD_DIR = path.join(__dirname, "uploads");
if (!fs.existsSync(UPLOAD_DIR)) fs.mkdirSync(UPLOAD_DIR);

// serve uploads publicly
app.use("/uploads", express.static(UPLOAD_DIR));

// small JSON file for metadata (hero filename). Stored server-side.
const META_FILE = path.join(__dirname, "meta.json");
function readMeta() {
  if (!fs.existsSync(META_FILE)) return {};
  return JSON.parse(fs.readFileSync(META_FILE, "utf8") || "{}");
}
function writeMeta(obj) { fs.writeFileSync(META_FILE, JSON.stringify(obj, null, 2)); }

// JWT helpers
const JWT_SECRET = process.env.JWT_SECRET || "change_this_secret";
function signToken() {
  return jwt.sign({ admin: true }, JWT_SECRET, { expiresIn: "12h" });
}
function verifyToken(token) {
  try {
    return jwt.verify(token, JWT_SECRET);
  } catch (e) {
    return null;
  }
}

// multer storage
const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, UPLOAD_DIR),
  filename: (req, file, cb) => cb(null, Date.now() + "-" + file.originalname.replace(/\s+/g,'_'))
});
const upload = multer({ storage });

// PUBLIC gallery listing
app.get("/public/list", (req, res) => {
  const files = fs.readdirSync(UPLOAD_DIR).filter(f => !f.startsWith('.'));
  res.send(files);
});

// ADMIN login
app.post("/admin/login", (req, res) => {
  const pwd = req.body.password;
  if (!pwd) return res.status(400).send("Password required");
  const adminPwd = process.env.ADMIN_PASSWORD;
  if (!adminPwd) return res.status(500).send("Admin password not configured on server");
  if (pwd !== adminPwd) return res.status(401).send("Invalid password");
  const token = signToken();
  res.send({ token });
});

// middleware for admin routes
function requireAuth(req, res, next) {
  const auth = req.headers['authorization'];
  if (!auth) return res.status(401).send("No authorization header");
  const parts = auth.split(' ');
  if (parts.length !== 2) return res.status(401).send("Malformed authorization");
  const payload = verifyToken(parts[1]);
  if (!payload || !payload.admin) return res.status(401).send("Invalid token");
  next();
}

// ADMIN endpoints
app.post("/admin/upload", requireAuth, upload.single("image"), (req, res) => {
  if (!req.file) return res.status(400).send("No file uploaded");
  res.send({ message: "Upload successful", filename: req.file.filename, url: `/uploads/${req.file.filename}` });
});

app.get("/admin/list", requireAuth, (req, res) => {
  const files = fs.readdirSync(UPLOAD_DIR).filter(f => !f.startsWith('.'));
  res.send(files);
});

app.post("/admin/delete", requireAuth, (req, res) => {
  const name = req.body.filename;
  const file = path.join(UPLOAD_DIR, name);
  if (fs.existsSync(file)) {
    fs.unlinkSync(file);
    return res.send("Deleted");
  } else {
    return res.status(404).send("Not found");
  }
});

app.post("/admin/set-hero", requireAuth, (req, res) => {
  const name = req.body.filename;
  const file = path.join(UPLOAD_DIR, name);
  if (!fs.existsSync(file)) return res.status(404).send("File not found");
  const meta = readMeta();
  meta.hero = name;
  writeMeta(meta);
  return res.send("Hero set");
});

// optionally provide meta to front-end (hero filename)
app.get("/meta", (req, res) => {
  const meta = readMeta();
  res.send(meta);
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log("Backend running on port " + PORT));
