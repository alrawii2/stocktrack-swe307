/* StockTrack shared data layer (repository over browser storage).
   Both the storefront and the admin panel read and write through this file,
   so a change in one tab shows up live in the other (storage event). */
const ST = (() => {
  /* A test page (tests/run-tests.html) sets window.STOCKTRACK_TEST = true before loading this file.
     It then works on its own copy: separate storage keys and no cloud sync, so running the
     tests can never touch the real shop data. */
  const TEST = window.STOCKTRACK_TEST === true;
  const KEY = TEST ? 'stocktrack-test' : 'stocktrack-v2';
  const ROOT = new URL('..', document.currentScript.src).href; // site root, works at any deploy path
  const STATUSES = ['Pending', 'Processing', 'Shipped', 'Delivered', 'Cancelled'];
  /* Store and admin live on sibling addresses once deployed (x.pages.dev and admin.x.pages.dev).
     Rewrite the cross links so each one opens the other site; locally they stay relative. */
  const HOST = location.hostname, ON_ADMIN_HOST = /^admin\./.test(HOST), PAGES = /\.pages\.dev$/.test(HOST);
  const LINKS = PAGES ? {
    store: 'https://' + HOST.replace(/^admin\./, '') + '/',
    admin: ON_ADMIN_HOST ? '/admin/' : 'https://admin.' + HOST + '/'
  } : null;
  if (LINKS) document.addEventListener('DOMContentLoaded', () => {
    document.querySelectorAll('a[href="../index.html"]').forEach(a => a.href = LINKS.store);
    document.querySelectorAll('a[href="admin/index.html"]').forEach(a => a.href = LINKS.admin);
  });
  const DEMO = { admin: { email: 'admin@stocktrack.demo', password: 'admin123' }, customer: { email: 'customer@stocktrack.demo', password: 'demo123' } };
  /* Passwords are never stored as typed: only a salted hash goes to storage and to the shared cloud copy.
     (cyrb53: fast, synchronous, works on file:// too. Fine for a demo, not a production password hash.) */
  function hash(str) {
    let h1 = 0xdeadbeef, h2 = 0x41c6ce57; str = 'stocktrack:' + str;
    for (let i = 0, ch; i < str.length; i++) { ch = str.charCodeAt(i); h1 = Math.imul(h1 ^ ch, 2654435761); h2 = Math.imul(h2 ^ ch, 1597334677); }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0');
  }

  const seedProducts = [
    { id: 'p1', name: 'Ceramic Mug', sku: 'CM-101', category: 'Home & Living', price: 89.9, cost: 42, stock: 32, min: 8, img: 'assets/img/mug.webp', supplierId: 's1', description: 'Minimal ceramic mug for everyday coffee.' },
    { id: 'p2', name: 'Canvas Tote Bag', sku: 'CT-205', category: 'Accessories', price: 129, cost: 65, stock: 7, min: 10, img: 'assets/img/tote.webp', supplierId: 's2', description: 'Reusable cotton canvas tote bag.' },
    { id: 'p3', name: 'Notebook Set', sku: 'NS-330', category: 'Stationery', price: 74.5, cost: 31, stock: 18, min: 6, img: 'assets/img/notebooks.webp', supplierId: 's2', description: 'Premium notebook set for notes and ideas.' },
    { id: 'p4', name: 'Water Bottle', sku: 'WB-410', category: 'Sports', price: 159, cost: 88, stock: 4, min: 8, img: 'assets/img/bottle.webp', supplierId: 's1', description: 'Reusable insulated water bottle.' },
    { id: 'p5', name: 'Desk Lamp', sku: 'DL-520', category: 'Home & Living', price: 249, cost: 130, stock: 21, min: 5, img: 'assets/img/lamp.webp', supplierId: 's1', description: 'Modern LED desk lamp.' },
    { id: 'p6', name: 'Wireless Headphones', sku: 'WH-610', category: 'Electronics', price: 599, cost: 350, stock: 13, min: 4, img: 'assets/img/headphones.webp', supplierId: 's1', description: 'Comfortable wireless headphones.' },
    { id: 'p7', name: 'Travel Backpack', sku: 'TB-710', category: 'Accessories', price: 389, cost: 210, stock: 9, min: 5, img: 'assets/img/backpack.webp', supplierId: 's2', description: 'Lightweight everyday travel backpack.' },
    { id: 'p8', name: 'Plant Pot', sku: 'PP-810', category: 'Home & Living', price: 99, cost: 45, stock: 26, min: 7, img: 'assets/img/plant.webp', supplierId: 's2', description: 'Contemporary ceramic plant pot.' }
  ];

  function buildSeed() {
    const day = 864e5, now = Date.now();
    // Small deterministic generator so the demo history is the same on every reset.
    let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
    const sales = [];
    for (let d = 29; d >= 1; d--) {
      const n = 1 + Math.floor(rnd() * 3 + (d < 10 ? 1 : 0));
      for (let i = 0; i < n; i++) {
        const p = seedProducts[Math.floor(rnd() * seedProducts.length)];
        const qty = 1 + Math.floor(rnd() * 3);
        sales.push({ id: 'sale-d' + d + i, productId: p.id, productName: p.name, qty, price: p.price, total: +(qty * p.price).toFixed(2), date: new Date(now - d * day + i * 36e5).toISOString(), demo: true });
      }
    }
    const mk = (id, daysAgo, status, lines) => {
      const items = lines.map(([pid, qty]) => { const p = seedProducts.find(x => x.id === pid); return { productId: pid, name: p.name, qty, price: p.price }; });
      return { id, customerId: 'u-customer', customerName: 'Demo Customer', items, total: +items.reduce((a, x) => a + x.qty * x.price, 0).toFixed(2), status, date: new Date(now - daysAgo * day).toISOString(), saleRecorded: status === 'Delivered', demo: true };
    };
    return {
      users: [
        { id: 'u-admin', name: 'Store Admin', email: DEMO.admin.email, pass: hash(DEMO.admin.password), role: 'admin', joined: new Date(now - 60 * day).toISOString() },
        { id: 'u-customer', name: 'Demo Customer', email: DEMO.customer.email, pass: hash(DEMO.customer.password), role: 'customer', joined: new Date(now - 21 * day).toISOString() }
      ],
      products: structuredClone(seedProducts),
      suppliers: [
        { id: 's1', name: 'Istanbul Wholesale Co.', email: 'sales@istanbulwholesale.test', phone: '+90 212 555 0140' },
        { id: 's2', name: 'Anatolia Supplies', email: 'hello@anatoliasupplies.test', phone: '+90 212 555 0182' }
      ],
      orders: [
        mk('ord-k7m2x4a', 6, 'Delivered', [['p1', 2], ['p3', 1]]),
        mk('ord-p3w9t6c', 2, 'Shipped', [['p6', 1]]),
        mk('ord-h5r1n8e', 0.2, 'Pending', [['p5', 1], ['p8', 2]])
      ],
      sales, purchases: [], cart: [], favorites: []
    };
  }

  let db = load();
  const listeners = new Set();

  function load() {
    try { const raw = JSON.parse(localStorage.getItem(KEY) || 'null'); if (raw && raw.products) return migrate({ ...buildSeed(), ...raw }); } catch (e) { /* fall through to seed */ }
    const fresh = buildSeed();
    try { localStorage.setItem(KEY, JSON.stringify(fresh)); } catch (e) { /* storage unavailable */ }
    return fresh;
  }
  function migrate(d) { (d.users || []).forEach(u => { if (u.password != null) { u.pass = hash(u.password); delete u.password; } }); return d; }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(db)); } catch (e) { /* storage unavailable */ } emit(); push(); }

  /* ---------- cloud sync (Cloudflare Pages Function + D1 at /api/state) ----------
     The store and the admin live on different addresses, so browser storage alone cannot share data.
     Shared records go to one cloud copy; the bag and saved items stay in this browser.
     Last write wins, which is fine for a demo. With no API (file:// or a plain local server) it stays local. */
  const SHARED = ['users', 'products', 'suppliers', 'orders', 'sales', 'purchases'];
  const API = !TEST && /^https?:$/.test(location.protocol) ? ROOT + 'api/state' : null;
  let rev = Number(localStorage.getItem(KEY + '-rev')) || 0, apiOk = !!API, pushTimer = 0, pulling = false, lastSave = 0;
  const pick = d => Object.fromEntries(SHARED.map(k => [k, d[k]]));
  function push() {
    lastSave = Date.now(); if (!apiOk) return; clearTimeout(pushTimer);
    pushTimer = setTimeout(async () => {
      try {
        const r = await fetch(API, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(pick(db)) });
        if (!r.ok) throw new Error(r.status);
        rev = (await r.json()).rev; localStorage.setItem(KEY + '-rev', rev);
      } catch (e) { /* offline: keep working locally, next save retries */ }
    }, 250);
  }
  async function pull() {
    if (!apiOk || pulling || document.hidden) return; pulling = true;
    try {
      const r = await fetch(API, { cache: 'no-store' });
      if (r.status === 404) { apiOk = false; return; } // no API here (local preview)
      const remote = await r.json();
      if (!remote || !remote.data) { push(); return; } // first visitor seeds the cloud copy
      if (remote.rev > rev && Date.now() - lastSave > 1500) { // never overwrite an edit that is still being sent
        rev = remote.rev; localStorage.setItem(KEY + '-rev', rev);
        SHARED.forEach(k => { if (Array.isArray(remote.data[k])) db[k] = remote.data[k]; });
        db.cart = db.cart.filter(x => db.products.some(p => p.id === x.id));
        try { localStorage.setItem(KEY, JSON.stringify(db)); } catch (e) { /* storage unavailable */ }
        emit();
      }
    } catch (e) { /* offline */ } finally { pulling = false; }
  }
  if (API) { pull(); setInterval(pull, 4000); document.addEventListener('visibilitychange', pull); }
  function emit() { listeners.forEach(fn => fn(db)); }
  window.addEventListener('storage', e => { if (e.key === KEY) { db = load(); emit(); } });

  /* ---------- helpers ---------- */
  const uid = (p = 'x') => p + '-' + Math.random().toString(36).slice(2, 9);
  const fmt = new Intl.NumberFormat('tr-TR', { style: 'currency', currency: 'TRY', maximumFractionDigits: 2 });
  const money = n => fmt.format(Number(n) || 0);
  const esc = (s = '') => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const asset = path => !path ? '' : /^(https?:|data:)/.test(path) ? path : ROOT + path;
  const product = id => db.products.find(p => p.id === id);
  const isLow = p => p.stock <= p.min;
  const stockState = p => p.stock <= 0 ? 'out' : isLow(p) ? 'low' : 'ok';
  const reorderQty = p => Math.max(p.min * 2 - p.stock, 1); // report formula: max(min × 2 − stock, 1)
  const lowStock = () => db.products.filter(isLow);

  function kpis() {
    const sales = db.sales;
    return {
      products: db.products.length,
      units: db.products.reduce((a, p) => a + p.stock, 0),
      low: lowStock().length,
      value: db.products.reduce((a, p) => a + p.stock * p.cost, 0),
      retail: db.products.reduce((a, p) => a + p.stock * p.price, 0),
      revenue: sales.reduce((a, s) => a + s.total, 0),
      unitsSold: sales.reduce((a, s) => a + s.qty, 0),
      orders: db.orders.length,
      pending: db.orders.filter(o => o.status === 'Pending').length,
      customers: db.users.filter(u => u.role === 'customer').length
    };
  }
  /* Revenue per day for the last n days, oldest first. */
  function salesByDay(n = 14) {
    const out = [], day = 864e5, start = new Date(); start.setHours(0, 0, 0, 0);
    for (let i = n - 1; i >= 0; i--) { const t = start.getTime() - i * day; out.push({ t, label: new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }), total: 0, qty: 0 }); }
    db.sales.forEach(s => { const t = new Date(s.date); t.setHours(0, 0, 0, 0); const b = out.find(o => o.t === t.getTime()); if (b) { b.total += s.total; b.qty += s.qty; } });
    return out;
  }
  function topProducts(n = 5) {
    const m = {}; db.sales.forEach(s => { (m[s.productId] ||= { id: s.productId, name: s.productName, qty: 0, total: 0 }); m[s.productId].qty += s.qty; m[s.productId].total += s.total; });
    return Object.values(m).sort((a, b) => b.total - a.total).slice(0, n);
  }

  /* ---------- sessions (kept per site, outside the shared state) ---------- */
  const sessionKey = scope => (TEST ? 'stocktrack-test-session-' : 'stocktrack-session-') + scope;
  function currentUser(scope) { const id = localStorage.getItem(sessionKey(scope)); return db.users.find(u => u.id === id) || null; }
  function signIn(scope, email, password) {
    const u = db.users.find(x => x.email.toLowerCase() === String(email).trim().toLowerCase() && x.pass === hash(password));
    if (!u) return { ok: false, msg: 'Email or password is incorrect.' };
    if (scope === 'admin' && u.role !== 'admin') return { ok: false, msg: 'This account has no admin access.' };
    localStorage.setItem(sessionKey(scope), u.id); return { ok: true, user: u };
  }
  function register(scope, name, email, password) {
    email = String(email).trim().toLowerCase();
    if (!name.trim() || !email || password.length < 6) return { ok: false, msg: 'Fill in every field (password: 6+ characters).' };
    if (db.users.some(x => x.email.toLowerCase() === email)) return { ok: false, msg: 'An account with this email already exists.' };
    const u = { id: uid('u'), name: name.trim(), email, pass: hash(password), role: 'customer', joined: new Date().toISOString() };
    db.users.push(u); save(); localStorage.setItem(sessionKey(scope), u.id); return { ok: true, user: u };
  }
  function signOut(scope) { localStorage.removeItem(sessionKey(scope)); }
  function renameUser(id, name) { const u = db.users.find(x => x.id === id); if (u && name.trim()) { u.name = name.trim(); save(); } }

  /* ---------- storefront actions ---------- */
  function addToCart(id, qty = 1) {
    const p = product(id); if (!p || p.stock <= 0) return { ok: false, msg: 'This product is out of stock.' };
    const line = db.cart.find(x => x.id === id);
    if ((line?.qty || 0) + qty > p.stock) return { ok: false, msg: `Only ${p.stock} in stock.` };
    line ? line.qty += qty : db.cart.push({ id, qty }); save(); return { ok: true, msg: `${p.name} added to bag.` };
  }
  function setCartQty(id, qty) {
    const p = product(id), line = db.cart.find(x => x.id === id); if (!line) return;
    line.qty = Math.max(0, Math.min(p ? p.stock : 0, qty)); db.cart = db.cart.filter(x => x.qty > 0); save();
  }
  const cartLines = () => db.cart.map(x => ({ ...x, product: product(x.id) })).filter(x => x.product);
  const cartCount = () => db.cart.reduce((a, x) => a + x.qty, 0);
  const cartTotal = () => cartLines().reduce((a, x) => a + x.qty * x.product.price, 0);
  function toggleFavorite(id) { db.favorites.includes(id) ? db.favorites = db.favorites.filter(x => x !== id) : db.favorites.push(id); save(); return db.favorites.includes(id); }
  function placeOrder(user) {
    const lines = cartLines(); if (!lines.length) return { ok: false, msg: 'Your bag is empty.' };
    for (const l of lines) if (l.qty > l.product.stock) return { ok: false, msg: `Stock changed for ${l.product.name}. Review your bag.` };
    const o = { id: uid('ord'), customerId: user.id, customerName: user.name, items: lines.map(l => ({ productId: l.id, name: l.product.name, qty: l.qty, price: l.product.price })), total: +cartTotal().toFixed(2), status: 'Pending', date: new Date().toISOString() };
    lines.forEach(l => l.product.stock -= l.qty); db.orders.push(o); db.cart = []; save();
    return { ok: true, order: o, msg: 'Order placed.' };
  }

  /* ---------- admin actions ---------- */
  function saveProduct(data) {
    const sku = String(data.sku || '').trim();
    if (!data.name?.trim() || !sku) return { ok: false, msg: 'Name and SKU are required.' };
    if (db.products.some(x => x.sku.toLowerCase() === sku.toLowerCase() && x.id !== data.id)) return { ok: false, msg: 'SKU already exists.' };
    const nums = ['price', 'cost', 'stock', 'min'].map(k => Number(data[k]));
    if (nums.some(n => !Number.isFinite(n) || n < 0)) return { ok: false, msg: 'Numbers cannot be negative.' };
    const obj = { name: data.name.trim(), sku, category: (data.category || 'General').trim(), price: nums[0], cost: nums[1], stock: Math.floor(nums[2]), min: Math.floor(nums[3]), img: (data.img || '').trim(), supplierId: data.supplierId || '', description: (data.description || '').trim() };
    const old = product(data.id);
    if (old) Object.assign(old, obj); else db.products.push({ id: uid('p'), ...obj });
    save(); return { ok: true, msg: old ? 'Product updated.' : 'Product added.' };
  }
  function deleteProduct(id) { db.products = db.products.filter(p => p.id !== id); db.cart = db.cart.filter(x => x.id !== id); save(); }
  /* FR03 / FR04: record a counter sale, blocked when quantity exceeds stock. */
  function recordSale(productId, qty) {
    const p = product(productId); qty = Math.floor(Number(qty));
    if (!p || !(qty >= 1)) return { ok: false, msg: 'Choose a product and a quantity of at least 1.' };
    if (qty > p.stock) return { ok: false, msg: 'Sale could not be recorded: insufficient stock.' };
    p.stock -= qty;
    db.sales.push({ id: uid('sale'), productId, productName: p.name, qty, price: p.price, total: +(qty * p.price).toFixed(2), date: new Date().toISOString() });
    save(); return { ok: true, msg: `Sale recorded: ${qty} × ${p.name}.` };
  }
  function setOrderStatus(id, next) {
    const o = db.orders.find(x => x.id === id); if (!o || o.status === next) return;
    if (next === 'Cancelled' && !o.stockRestored) { o.items.forEach(it => { const p = product(it.productId); if (p) p.stock += it.qty; }); o.stockRestored = true; }
    if (next === 'Delivered' && !o.saleRecorded) { o.items.forEach(it => db.sales.push({ id: uid('sale'), productId: it.productId, productName: it.name, qty: it.qty, price: it.price, total: +(it.qty * it.price).toFixed(2), date: new Date().toISOString() })); o.saleRecorded = true; }
    o.status = next; save();
  }
  function saveSupplier(data) { if (!data.name?.trim()) return { ok: false, msg: 'Supplier name is required.' }; db.suppliers.push({ id: uid('s'), name: data.name.trim(), email: (data.email || '').trim(), phone: (data.phone || '').trim() }); save(); return { ok: true, msg: 'Supplier added.' }; }
  function deleteSupplier(id) { db.suppliers = db.suppliers.filter(s => s.id !== id); save(); }
  function addPurchase(productId, supplierId, qty, cost) {
    const p = product(productId), s = db.suppliers.find(x => x.id === supplierId); qty = Math.floor(Number(qty));
    if (!p || !s || !(qty >= 1)) return { ok: false, msg: 'Choose a supplier, a product and a quantity.' };
    db.purchases.push({ id: uid('po'), supplierId: s.id, supplierName: s.name, productId: p.id, productName: p.name, qty, cost: Number(cost) || p.cost, status: 'Pending', date: new Date().toISOString() });
    save(); return { ok: true, msg: 'Purchase order created.' };
  }
  /* FR06: one draft purchase order per low-stock product that has none open. */
  function createDraftOrders() {
    const open = new Set(db.purchases.filter(o => o.status === 'Pending').map(o => o.productId));
    const todo = lowStock().filter(p => !open.has(p.id));
    if (!lowStock().length) return { ok: false, msg: 'No reorder suggestions. Inventory levels are healthy.' };
    if (!db.suppliers.length) return { ok: false, msg: 'Add a supplier first.' };
    todo.forEach(p => { const s = db.suppliers.find(x => x.id === p.supplierId) || db.suppliers[0]; db.purchases.push({ id: uid('po'), supplierId: s.id, supplierName: s.name, productId: p.id, productName: p.name, qty: reorderQty(p), cost: p.cost, status: 'Pending', date: new Date().toISOString() }); });
    save(); return { ok: true, count: todo.length, msg: 'Draft supplier order prepared for low-stock items.' };
  }
  function receivePurchase(id) { const o = db.purchases.find(x => x.id === id); if (!o || o.status !== 'Pending') return; o.status = 'Received'; const p = product(o.productId); if (p) p.stock += o.qty; save(); }
  function reset() { db = buildSeed(); save(); return { ok: true, msg: 'Demo data restored.' }; }
  function salesCSV() {
    const rows = [['Sale ID', 'Product', 'Quantity', 'Unit price', 'Total', 'Date'], ...db.sales.map(s => [s.id, s.productName, s.qty, s.price, s.total, s.date])];
    return rows.map(r => r.map(x => '"' + String(x).replace(/"/g, '""') + '"').join(',')).join('\n');
  }

  return {
    get db() { return db; }, STATUSES, ROOT, DEMO,
    subscribe: fn => { listeners.add(fn); return () => listeners.delete(fn); },
    uid, money, esc, asset, product, isLow, stockState, reorderQty, lowStock, kpis, salesByDay, topProducts,
    currentUser, signIn, register, signOut, renameUser,
    addToCart, setCartQty, cartLines, cartCount, cartTotal, toggleFavorite, placeOrder,
    saveProduct, deleteProduct, recordSale, setOrderStatus, saveSupplier, deleteSupplier, addPurchase, createDraftOrders, receivePurchase, reset, salesCSV
  };
})();
