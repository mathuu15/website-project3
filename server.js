const express = require('express');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');

const app = express();
const PORT = process.env.PORT || 3000;
const publicDir = path.join(__dirname, 'public');
const uploadDir = path.join(publicDir, 'uploads');
const dataFile = path.join(__dirname, 'products.json');
const NETLIFY_HOSTED = process.env.NETLIFY_HOSTED === 'true';
const envFile = path.join(__dirname, '.env');
if (fs.existsSync(envFile)) {
  fs.readFileSync(envFile, 'utf8').split(/\r?\n/).forEach(line => {
    const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (match && process.env[match[1]] === undefined) process.env[match[1]] = match[2].replace(/^(['"])(.*)\1$/, '$2');
  });
}
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || '';
const ADMIN_READY = ADMIN_PASSWORD.length >=11;
const ADMIN_COOKIE = 'myhardware_admin';
const ADMIN_SESSION_MS = 8 * 60 * 60 * 1000;
const loginAttempts = new Map();
if (!NETLIFY_HOSTED) fs.mkdirSync(uploadDir, { recursive: true });

const starterProducts = [
  { id: '1', name: 'Quantum NVMe M.2 SSD 2TB', category: 'Storage', price: 149.99, stock: 24, image: 'https://images.unsplash.com/photo-1597872200969-2b65d56bd16b?w=600&auto=format&fit=crop&q=80', description: 'Blazing fast PCIe Gen4 NVMe solid state drive with up to 7,000 MB/s read speeds.' },
  { id: '2', name: 'Apex RTX 4070 Ti Super OC', category: 'Graphics Cards', price: 799.99, stock: 8, image: 'https://images.unsplash.com/photo-1587202372775-e229f172b9d7?w=600&auto=format&fit=crop&q=80', description: 'High-refresh-rate gaming and ray tracing performance with 16GB VRAM.' },
  { id: '3', name: 'Titanium 850W Fully Modular PSU', category: 'Power Supplies', price: 139.99, stock: 15, image: 'https://images.unsplash.com/photo-1587202372634-32705e3bf49c?w=600&auto=format&fit=crop&q=80', description: '80+ Gold certified silent power supply with braided cables.' },
  { id: '4', name: 'Apex Z790 DDR5 Motherboard', category: 'Motherboards', price: 289.99, stock: 12, image: 'https://images.unsplash.com/photo-1518770660439-4636190af475?w=600&auto=format&fit=crop&q=80', description: 'Robust power delivery, Wi-Fi 6E, PCIe 5.0 slot, and custom RGB heatsinks.' }
];
let blobStorePromise;
function getBlobStore() {
  if (!blobStorePromise) blobStorePromise = import('@netlify/blobs').then(({ getStore }) => getStore({ name: 'my-hardware' }));
  return blobStorePromise;
}
async function loadProducts() {
  if (NETLIFY_HOSTED) {
    const store = await getBlobStore();
    const saved = await store.get('products', { type: 'json' });
    if (Array.isArray(saved)) return saved;
    await store.setJSON('products', starterProducts);
    return starterProducts;
  }
  try {
    const saved = JSON.parse(fs.readFileSync(dataFile, 'utf8'));
    if (Array.isArray(saved)) return saved;
  } catch { /* Seed the local JSON file below. */ }
  await saveProducts(starterProducts);
  return starterProducts;
}
async function saveProducts(products) {
  if (NETLIFY_HOSTED) {
    const store = await getBlobStore();
    await store.setJSON('products', products);
    return;
  }
  const tempFile = `${dataFile}.tmp`;
  fs.writeFileSync(tempFile, JSON.stringify(products, null, 2));
  fs.renameSync(tempFile, dataFile);
}
async function saveUploadedImage(file) {
  const filename = `prod-${Date.now()}-${Math.round(Math.random() * 1e9)}${path.extname(file.originalname).toLowerCase()}`;
  if (NETLIFY_HOSTED) {
    const store = await getBlobStore();
    await store.set(`images/${filename}`, file.buffer, { metadata: { contentType: file.mimetype } });
    return `/api/images/${filename}`;
  }
  fs.writeFileSync(path.join(uploadDir, filename), file.buffer);
  return `/uploads/${filename}`;
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const allowed = { 'image/jpeg': ['.jpg', '.jpeg'], 'image/png': ['.png'], 'image/webp': ['.webp'], 'image/gif': ['.gif'] };
    const extensions = allowed[file.mimetype];
    if (extensions && extensions.includes(path.extname(file.originalname).toLowerCase())) return cb(null, true);
    cb(new Error('Upload a JPG, PNG, WEBP, or GIF image.'));
  }
});
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.static(publicDir));

app.get('/api/images/:filename', async (req, res, next) => {
  if (!NETLIFY_HOSTED) return res.sendStatus(404);
  try {
    const filename = path.basename(req.params.filename);
    const store = await getBlobStore();
    const image = await store.get(`images/${filename}`, { type: 'arrayBuffer' });
    if (!image) return res.sendStatus(404);
    const mime = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.gif': 'image/gif' }[path.extname(filename).toLowerCase()] || 'application/octet-stream';
    res.setHeader('Content-Type', mime);
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.send(Buffer.from(image));
  } catch (error) { next(error); }
});

function sessionSignature(expiresAt) {
  return crypto.createHmac('sha256', ADMIN_PASSWORD).update(String(expiresAt)).digest('hex');
}
function hasAdminSession(req) {
  if (!ADMIN_READY) return false;
  const cookieHeader = req.headers.cookie || '';
  const cookie = cookieHeader.split(';').map(part => part.trim()).find(part => part.startsWith(`${ADMIN_COOKIE}=`));
  if (!cookie) return false;
  const [expiresAt, signature] = decodeURIComponent(cookie.slice(ADMIN_COOKIE.length + 1)).split('.');
  if (!expiresAt || !signature || Number(expiresAt) < Date.now()) return false;
  const expected = sessionSignature(expiresAt);
  const suppliedBuffer = Buffer.from(signature);
  const expectedBuffer = Buffer.from(expected);
  return suppliedBuffer.length === expectedBuffer.length && crypto.timingSafeEqual(suppliedBuffer, expectedBuffer);
}
function requireAdmin(req, res, next) {
  if (!hasAdminSession(req)) return res.status(401).json({ error: 'Sign in as the administrator to manage products.' });
  next();
}
function constantTimeEqual(first, second) {
  const firstBuffer = Buffer.from(first);
  const secondBuffer = Buffer.from(second);
  return firstBuffer.length === secondBuffer.length && crypto.timingSafeEqual(firstBuffer, secondBuffer);
}

app.get('/api/auth/status', (req, res) => res.json({ authenticated: hasAdminSession(req), configured: ADMIN_READY }));
app.post('/api/auth/login', (req, res) => {
  if (!ADMIN_READY) return res.status(503).json({ error: 'Set ADMIN_PASSWORD to at least 12 characters in the project .env file, then restart the server.' });
  const ip = req.ip || req.socket.remoteAddress || 'unknown';
  const now = Date.now();
  const attempt = loginAttempts.get(ip);
  if (attempt && attempt.resetAt > now && attempt.count >= 5) return res.status(429).json({ error: 'Too many sign-in attempts. Wait 15 minutes and try again.' });
  const password = typeof req.body.password === 'string' ? req.body.password : '';
  if (!constantTimeEqual(password, ADMIN_PASSWORD)) {
    const current = attempt && attempt.resetAt > now ? attempt : { count: 0, resetAt: now + 15 * 60 * 1000 };
    current.count += 1;
    loginAttempts.set(ip, current);
    return res.status(401).json({ error: 'That password did not match.' });
  }
  loginAttempts.delete(ip);
  const expiresAt = String(Date.now() + ADMIN_SESSION_MS);
  const signature = sessionSignature(expiresAt);
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  res.setHeader('Set-Cookie', `${ADMIN_COOKIE}=${encodeURIComponent(`${expiresAt}.${signature}`)}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${ADMIN_SESSION_MS / 1000}${secure}`);
  res.json({ authenticated: true });
});
app.post('/api/auth/logout', (req, res) => {
  res.setHeader('Set-Cookie', `${ADMIN_COOKIE}=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0`);
  res.json({ authenticated: false });
});

function parseProductFields(body) {
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  const category = typeof body.category === 'string' && body.category.trim() ? body.category.trim() : 'General';
  const price = Number(body.price);
  const stock = Number(body.stock);
  if (!name || name.length > 120) return { error: 'Enter a product name (up to 120 characters).' };
  if (body.price === undefined || !Number.isFinite(price) || price < 0) return { error: 'Enter a valid price of zero or more.' };
  if (body.stock === undefined || !Number.isInteger(stock) || stock < 0) return { error: 'Enter a whole-number stock quantity of zero or more.' };
  return { product: { name, category: category.slice(0, 60), price, stock, description: typeof body.description === 'string' ? body.description.trim().slice(0, 1000) : '' } };
}
app.get('/api/products', async (_req, res, next) => {
  try { res.json(await loadProducts()); } catch (error) { next(error); }
});
app.post('/api/products', requireAdmin, upload.single('imageFile'), async (req, res, next) => {
  try {
    const parsed = parseProductFields(req.body);
    if (parsed.error) return res.status(400).json({ error: parsed.error });
    const image = req.file ? await saveUploadedImage(req.file) : (req.body.imageUrl || '');
    const products = await loadProducts();
    const product = { id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, ...parsed.product, image };
    products.unshift(product);
    await saveProducts(products);
    res.status(201).json(product);
  } catch (error) { next(error); }
});
app.put('/api/products/:id', requireAdmin, upload.single('imageFile'), async (req, res, next) => {
  try {
    const products = await loadProducts();
    const index = products.findIndex(product => product.id === req.params.id);
    if (index < 0) return res.status(404).json({ error: 'Product not found.' });
    const parsed = parseProductFields(req.body);
    if (parsed.error) return res.status(400).json({ error: parsed.error });
    const image = req.file ? await saveUploadedImage(req.file) : (req.body.imageUrl || products[index].image);
    products[index] = { ...products[index], ...parsed.product, image };
    await saveProducts(products);
    res.json(products[index]);
  } catch (error) { next(error); }
});
app.delete('/api/products/:id', requireAdmin, async (req, res, next) => {
  try {
    const products = await loadProducts();
    const index = products.findIndex(product => product.id === req.params.id);
    if (index < 0) return res.status(404).json({ error: 'Product not found.' });
    const [removed] = products.splice(index, 1);
    if (removed.image && NETLIFY_HOSTED && removed.image.startsWith('/api/images/')) {
      const store = await getBlobStore();
      await store.delete(`images/${path.basename(removed.image)}`);
    } else if (removed.image && removed.image.startsWith('/uploads/')) {
      await fs.promises.rm(path.join(uploadDir, path.basename(removed.image)), { force: true });
    }
    await saveProducts(products);
    res.json({ success: true });
  } catch (error) { next(error); }
});
app.use((err, _req, res, _next) => {
  const status = err instanceof multer.MulterError ? (err.code === 'LIMIT_FILE_SIZE' ? 400 : 400) : 400;
  res.status(status).json({ error: err.message || 'Request could not be completed.' });
});
if (require.main === module) app.listen(PORT, () => console.log(`MY HARDWARE is running at http://localhost:${PORT}`));
module.exports = app;
