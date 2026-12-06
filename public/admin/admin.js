/* StockTrack Admin — hash-routed views rendered from the shared ST repository.
   Every mutation goes through ST.*, which emits to ST.subscribe, so the panel
   also updates live when the storefront (another tab) changes the data. */
(() => {
  'use strict';
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const E = ST.esc, M = ST.money;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const G = (typeof gsap !== 'undefined' && !reduce) ? gsap : null;

  const gate = $('#gate'), app = $('#app'), viewEl = $('#view'), ov = $('#overlay'), toasts = $('#toasts');
  const sidebar = $('#sidebar'), bellMenu = $('#bellMenu'), bellBtn = $('#bellBtn');
  const state = { view: 'overview', q: '', filter: 'all', saleId: null, saleQty: 1, saleMsg: null, reorderMsg: null, openOrder: null };
  const prev = { stock: {}, count: {} };
  let shellBuilt = false, gateShown = false, chart = null;

  const NAV = [
    ['Store', [['overview', 'layout-dashboard', 'Overview'], ['products', 'boxes', 'Products'], ['sell', 'scan-barcode', 'Sell'], ['reorder', 'refresh-cw', 'Reorder']]],
    ['Operations', [['orders', 'receipt', 'Orders'], ['purchases', 'clipboard-list', 'Purchase orders'], ['suppliers', 'truck', 'Suppliers']]],
    ['Insight', [['sales', 'chart-column', 'Sales & reports'], ['customers', 'users', 'Customers']]],
    ['System', [['settings', 'settings', 'Settings']]]
  ];
  const TITLES = Object.fromEntries(NAV.flatMap(g => g[1].map(([id, , label]) => [id, label])));

  /* ---------- small helpers ---------- */
  const fmtDate = d => new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  const fmtTime = d => new Date(d).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  const shortId = id => E(String(id).slice(-7).toUpperCase());
  const FMT = { int: n => Math.round(n).toLocaleString('tr-TR'), money: n => M(n) };
  const count = (key, value, fmt = 'int') => `<span data-count="${value}" data-key="${key}" data-fmt="${fmt}">${FMT[fmt](value)}</span>`;
  const thumb = (p, cls = '') => `<span class="thumb ${cls}">${p && p.img ? `<img src="${E(ST.asset(p.img))}" alt="" loading="lazy">` : icon('package', cls ? 34 : 18)}</span>`;
  const empty = (ic, text) => `<div class="empty">${icon(ic, 22)}<span>${E(text)}</span></div>`;
  const stockPill = p => { const s = ST.stockState(p); return `<span class="pill ${s === 'ok' ? 'ok' : 'low'}"><i class="dot ${s === 'ok' ? '' : s}"></i>${s === 'ok' ? 'In stock' : s === 'low' ? 'Reorder' : 'Out of stock'}</span>`; };
  const orderPill = s => `<span class="pill ${s === 'Delivered' ? 'ok' : ''}">${E(s)}</span>`;
  const stockBar = (p, mini) => { const scale = Math.max(p.stock, p.min * 2, 1); return `<span class="bar ${mini ? 'mini' : ''} ${ST.isLow(p) ? 'low' : ''}"><i style="width:${(p.stock / scale * 100).toFixed(1)}%"></i><em style="left:${(p.min / scale * 100).toFixed(1)}%"></em></span>`; };
  const options = (list, val, label) => list.map(x => `<option value="${E(x.id)}" ${x.id === val ? 'selected' : ''}>${E(label(x))}</option>`).join('');
  const head = (title, sub, actions = '') => `<div class="view-head"><div><h2>${title}</h2>${sub ? `<p>${E(sub)}</p>` : ''}</div><div class="head-actions">${actions}</div></div>`;
  const kpi = (label, ic, numHtml, note, signal) => `<div class="panel kpi ${signal ? 'signal' : ''}"><div class="kpi-top"><span class="label">${label}</span>${icon(ic, 17)}</div><div class="kpi-num">${numHtml}</div><small>${E(note)}</small></div>`;
  const supplierName = id => (ST.db.suppliers.find(s => s.id === id) || {}).name || '—';

  /* ---------- toast ---------- */
  function toast(msg, ok = true) {
    const el = document.createElement('div');
    el.className = 'toast' + (ok ? '' : ' bad');
    el.innerHTML = icon(ok ? 'circle-check' : 'circle-alert', 18) + `<span>${E(msg)}</span>`;
    toasts.append(el);
    if (G) { G.from(el, { x: 40, opacity: 0, duration: .45, ease: 'expo.out' }); G.to(el, { x: 40, opacity: 0, duration: .3, delay: 3, ease: 'power2.in', onComplete: () => el.remove() }); }
    else setTimeout(() => el.remove(), 3200);
  }

  /* ---------- overlay (modal / drawer) ---------- */
  let lastFocus = null;
  function openSheet(html, side) {
    lastFocus = document.activeElement;
    ov.className = 'overlay' + (side ? ' side' : '');
    ov.innerHTML = html; ov.hidden = false;
    const panel = ov.firstElementChild;
    if (G) { G.fromTo(ov, { opacity: 0 }, { opacity: 1, duration: .25 }); G.from(panel, side ? { x: 70, duration: .55, ease: 'expo.out' } : { y: 18, scale: .97, duration: .4, ease: 'expo.out' }); }
    const first = panel.querySelector('input:not([type=hidden]), select, textarea') || panel.querySelector('button');
    if (first) first.focus();
  }
  function closeSheet() {
    if (ov.hidden) return;
    ov.hidden = true; ov.innerHTML = '';
    if (lastFocus && document.contains(lastFocus)) lastFocus.focus();
  }
  const sheetHead = title => `<div class="sheet-head"><h3>${E(title)}</h3><button type="button" class="icon-btn" data-act="close" aria-label="Close">${icon('x', 18)}</button></div>`;
  function confirmBox(title, text, cta, act, id = '') {
    openSheet(`<div class="modal" role="dialog" aria-modal="true" aria-label="${E(title)}">${sheetHead(title)}<p>${E(text)}</p><div class="sheet-actions"><button class="btn" data-act="close">Cancel</button><button class="btn primary" data-act="${act}" data-id="${E(id)}">${E(cta)}</button></div></div>`);
  }
  function productDrawer(p = {}) {
    const v = k => E(p[k] ?? '');
    openSheet(`<form class="drawer" data-form="product" role="dialog" aria-modal="true" aria-label="${p.id ? 'Edit product' : 'Add product'}" novalidate>
      ${sheetHead(p.id ? 'Edit product' : 'Add product')}
      <input type="hidden" name="id" value="${v('id')}">
      <div class="form-grid">
        <label class="field span2"><span>Name</span><input name="name" value="${v('name')}" required></label>
        <label class="field"><span>SKU</span><input name="sku" value="${v('sku')}" required></label>
        <label class="field"><span>Category</span><input name="category" value="${E(p.category || 'General')}"></label>
        <label class="field"><span>Price (TRY)</span><input name="price" type="number" min="0" step="0.01" value="${v('price')}" required></label>
        <label class="field"><span>Unit cost (TRY)</span><input name="cost" type="number" min="0" step="0.01" value="${v('cost')}" required></label>
        <label class="field"><span>Stock</span><input name="stock" type="number" min="0" step="1" value="${E(p.stock ?? 0)}" required></label>
        <label class="field"><span>Minimum</span><input name="min" type="number" min="0" step="1" value="${E(p.min ?? 5)}" required></label>
        <label class="field span2"><span>Supplier</span><select name="supplierId"><option value="">None</option>${options(ST.db.suppliers, p.supplierId, s => s.name)}</select></label>
        <label class="field span2"><span>Image URL (optional)</span><input name="img" value="${v('img')}" placeholder="https://"></label>
        <label class="field span2"><span>Description</span><textarea name="description">${v('description')}</textarea></label>
      </div>
      <p class="form-msg" role="alert" hidden></p>
      <div class="sheet-actions"><button type="button" class="btn" data-act="close">Cancel</button><button class="btn primary" type="submit">${p.id ? 'Save changes' : 'Add product'}</button></div>
    </form>`, true);
  }
  function purchaseModal() {
    if (!ST.db.suppliers.length) return toast('Add a supplier first.', false);
    if (!ST.db.products.length) return toast('Add a product first.', false);
    openSheet(`<form class="modal" data-form="purchase" role="dialog" aria-modal="true" aria-label="New purchase order" novalidate>
      ${sheetHead('New purchase order')}
      <label class="field"><span>Supplier</span><select name="supplierId">${options(ST.db.suppliers, '', s => s.name)}</select></label>
      <label class="field"><span>Product</span><select name="productId">${options(ST.db.products, '', p => `${p.name} · ${p.sku}`)}</select></label>
      <div class="form-grid">
        <label class="field"><span>Quantity</span><input name="qty" type="number" min="1" step="1" value="10" required></label>
        <label class="field"><span>Unit cost (TRY)</span><input name="cost" type="number" min="0" step="0.01" placeholder="Product cost"></label>
      </div>
      <p class="form-msg" role="alert" hidden></p>
      <div class="sheet-actions"><button type="button" class="btn" data-act="close">Cancel</button><button class="btn primary" type="submit">Create order</button></div>
    </form>`);
  }
  function supplierModal() {
    openSheet(`<form class="modal" data-form="supplier" role="dialog" aria-modal="true" aria-label="Add supplier" novalidate>
      ${sheetHead('Add supplier')}
      <label class="field"><span>Name</span><input name="name" required></label>
      <label class="field"><span>Email</span><input name="email" type="email"></label>
      <label class="field"><span>Phone</span><input name="phone"></label>
      <p class="form-msg" role="alert" hidden></p>
      <div class="sheet-actions"><button type="button" class="btn" data-act="close">Cancel</button><button class="btn primary" type="submit">Add supplier</button></div>
    </form>`);
  }

  /* ---------- charts ---------- */
  const CW = 720, CH = 240, PL = 10, PR = 10, PT = 18, PB = 30;
  function revenueChart() {
    const d = ST.salesByDay(14), max = Math.max(...d.map(x => x.total), 1);
    const x = i => PL + i * (CW - PL - PR) / (d.length - 1), y = v => PT + (1 - v / max) * (CH - PT - PB);
    const pts = d.map((p, i) => [x(i), y(p.total)]);
    const line = 'M' + pts.map(p => p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join(' L');
    const area = `${line} L${x(d.length - 1).toFixed(1)} ${CH - PB} L${x(0).toFixed(1)} ${CH - PB} Z`;
    chart = { d, pts };
    const grid = [0, .5, 1].map(f => `<line class="chart-grid" x1="${PL}" x2="${CW - PR}" y1="${y(max * f).toFixed(1)}" y2="${y(max * f).toFixed(1)}"/>`).join('');
    const labels = d.map((p, i) => i % 3 === 1 ? `<text class="chart-axis" x="${x(i).toFixed(1)}" y="${CH - 8}" text-anchor="middle">${E(p.label)}</text>` : '').join('');
    return `<div class="chart-wrap"><svg id="revChart" viewBox="0 0 ${CW} ${CH}" role="img" aria-label="Revenue per day, last 14 days">
      ${grid}<path class="chart-area" d="${area}"/><path class="chart-line" style="vector-effect:none" d="${line}"/>
      <line class="chart-guide" y1="${PT}" y2="${CH - PB}"/><circle class="chart-dot" r="4.5"/>${labels}</svg><div class="chart-tip"></div></div>`;
  }
  function bindChart() {
    const svg = $('#revChart'); if (!svg || !chart) return;
    const wrap = svg.parentElement, tip = $('.chart-tip', wrap), guide = $('.chart-guide', svg), dot = $('.chart-dot', svg), { d, pts } = chart;
    svg.addEventListener('pointermove', e => {
      const r = svg.getBoundingClientRect(), vx = (e.clientX - r.left) / r.width * CW;
      const i = Math.max(0, Math.min(d.length - 1, Math.round((vx - PL) / ((CW - PL - PR) / (d.length - 1)))));
      const [px, py] = pts[i];
      guide.setAttribute('x1', px); guide.setAttribute('x2', px); guide.style.opacity = 1;
      dot.setAttribute('cx', px); dot.setAttribute('cy', py); dot.style.opacity = 1;
      tip.innerHTML = `<b>${M(d[i].total)}</b><span>${E(d[i].label)} · ${d[i].qty} units</span>`;
      const sx = px / CW * r.width, sy = py / CH * r.height;
      tip.style.transform = `translate(${Math.max(0, Math.min(r.width - tip.offsetWidth, sx - tip.offsetWidth / 2)).toFixed(0)}px, ${Math.max(0, sy - tip.offsetHeight - 14).toFixed(0)}px)`;
      tip.style.opacity = 1;
    });
    svg.addEventListener('pointerleave', () => { guide.style.opacity = 0; dot.style.opacity = 0; tip.style.opacity = 0; });
  }
  function topBarsSvg() {
    const t = ST.topProducts(8); if (!t.length) return empty('chart-column', 'No sales recorded.');
    const W = 720, H = 230, pb = 26, pt = 22, max = Math.max(...t.map(x => x.total), 1), slot = W / t.length, bw = Math.min(54, slot * .55);
    return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Revenue by product" style="width:100%;height:auto">
      <line class="chart-grid" x1="0" x2="${W}" y1="${H - pb}" y2="${H - pb}"/>
      ${t.map((p, i) => { const h = Math.max(2, p.total / max * (H - pb - pt)), cx = slot * i + slot / 2; const nm = p.name.length > 13 ? p.name.slice(0, 12) + '…' : p.name;
        return `<rect class="vbar" x="${(cx - bw / 2).toFixed(1)}" y="${(H - pb - h).toFixed(1)}" width="${bw.toFixed(1)}" height="${h.toFixed(1)}" rx="4"/><text class="vbar-label" x="${cx.toFixed(1)}" y="${(H - pb - h - 7).toFixed(1)}" text-anchor="middle">${E(FMT.int(p.total))}</text><text class="chart-axis" x="${cx.toFixed(1)}" y="${H - 8}" text-anchor="middle">${E(nm)}</text>`; }).join('')}
    </svg>`;
  }

  /* ---------- view fragments ---------- */
  function orderRows(list) {
    return list.map(o => {
      const open = state.openOrder === o.id, n = o.items.reduce((a, x) => a + x.qty, 0);
      return `<tr class="clickable ${open ? 'open' : ''}" data-act="toggle-order" data-id="${E(o.id)}" tabindex="0" aria-expanded="${open}">
        <td><span class="cell"><span class="chev">${icon('chevron-right', 15)}</span><b class="num">${shortId(o.id)}</b></span></td>
        <td>${E(o.customerName)}</td><td class="num">${fmtDate(o.date)}</td><td class="num r">${n}</td><td class="num r">${M(o.total)}</td>
        <td>${orderPill(o.status)}</td>
        <td class="r"><select class="input" data-order-status="${E(o.id)}" aria-label="Order status">${ST.STATUSES.map(s => `<option ${o.status === s ? 'selected' : ''}>${s}</option>`).join('')}</select></td></tr>
        ${open ? `<tr class="detail"><td colspan="7"><div class="rows">${o.items.map(it => `<div class="row">${thumb(ST.product(it.productId))}<div class="row-main"><b>${E(it.name)}</b><small>${it.qty} × ${M(it.price)}</small></div><div class="row-end">${M(it.qty * it.price)}</div></div>`).join('')}</div></td></tr>` : ''}`;
    }).join('');
  }
  const orderTable = list => list.length ? `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Order</th><th>Customer</th><th>Date</th><th class="r">Items</th><th class="r">Total</th><th>Status</th><th class="r">Set status</th></tr></thead><tbody>${orderRows(list)}</tbody></table></div>` : empty('receipt', 'No orders yet.');

  function filteredProducts() {
    const q = state.q.trim().toLowerCase(), f = state.filter;
    return ST.db.products.filter(p => (!q || p.name.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q) || p.category.toLowerCase().includes(q)) && (f === 'all' || (f === 'low' ? ST.isLow(p) : !ST.isLow(p))));
  }
  function productRows() {
    const list = filteredProducts();
    if (!list.length) return `<tr><td colspan="6">${empty('boxes', ST.db.products.length ? 'No products match.' : 'No products yet.')}</td></tr>`;
    return list.map(p => `<tr data-pid="${E(p.id)}" data-stock="${p.stock}">
      <td><span class="cell">${thumb(p)}<span><b>${E(p.name)}</b><small>${E(p.sku)}</small></span></span></td>
      <td>${E(p.category)}</td><td class="num r">${M(p.price)}</td>
      <td class="num">${p.stock}<small style="color:var(--steel)"> / min ${p.min}</small>${stockBar(p, true)}</td>
      <td>${stockPill(p)}</td>
      <td><span class="acts"><button class="icon-btn" data-act="edit-product" data-id="${E(p.id)}" aria-label="Edit ${E(p.name)}">${icon('pencil', 16)}</button><button class="icon-btn danger" data-act="ask-del-product" data-id="${E(p.id)}" aria-label="Delete ${E(p.name)}">${icon('trash-2', 16)}</button></span></td></tr>`).join('');
  }
  function salePreview() {
    const p = ST.product(state.saleId); if (!p) return empty('package', 'Add a product first.');
    const qty = Math.max(0, Math.floor(Number(state.saleQty) || 0)), after = p.stock - qty, bad = after < 0;
    return `<div class="sell-product" data-pid="${E(p.id)}" data-stock="${p.stock}">${thumb(p, 'big')}<div><span class="label">${E(p.sku)}</span><h4>${E(p.name)}</h4>
      <div class="sell-flow"><div><b>${p.stock}</b><span class="label">In stock</span></div>${icon('arrow-right', 18)}<div class="after ${bad ? 'bad' : ''}"><b>${bad ? 'Short ' + (-after) : after}</b><span class="label">After sale</span></div></div>
      <p class="formula" style="margin-top:12px">${qty} × ${M(p.price)} = <code>${M(qty * p.price)}</code></p></div></div>`;
  }
  const lowRows = list => list.map(p => `<div class="row" data-pid="${E(p.id)}" data-stock="${p.stock}">${thumb(p)}<div class="row-main"><b>${E(p.name)}</b><small>${p.stock} left · min ${p.min}</small></div><div class="row-end" style="color:var(--buoy)">+${ST.reorderQty(p)}</div></div>`).join('');

  /* ---------- views ---------- */
  const VIEWS = {
    overview: {
      html() {
        const k = ST.kpis(), low = ST.lowStock(), d = ST.salesByDay(14), sum = d.reduce((a, x) => a + x.total, 0);
        const health = [...ST.db.products].sort((a, b) => (a.stock / Math.max(a.min, 1)) - (b.stock / Math.max(b.min, 1)));
        const top = ST.topProducts(5), tmax = Math.max(...top.map(t => t.total), 1);
        return `${head('Today&rsquo;s <span class="serif">stock.</span>', new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }), `<button class="btn" data-act="add-product">${icon('plus', 16)}Add product</button><a class="btn primary" href="#sell">${icon('scan-barcode', 16)}Record sale</a>`)}
        <div class="grid-kpi">
          ${kpi('Products', 'boxes', count('products', k.products), 'Active SKUs')}
          ${kpi('Units in stock', 'layers', count('units', k.units), 'Across all products')}
          ${kpi('Low-stock items', 'triangle-alert', count('low', k.low), 'At or below minimum', k.low > 0)}
          ${kpi('Inventory value', 'wallet', count('value', k.value, 'money'), 'At unit cost')}
        </div>
        <div class="grid-2 fill">
          <section class="panel"><div class="panel-head"><h3>Revenue</h3><span class="chart-total">14 days · ${M(sum)}</span></div><div class="panel-body">${revenueChart()}
            <div class="mini-stats">${(() => { const units = d.reduce((a, x) => a + x.qty, 0), best = d.reduce((m, x) => x.total > m.total ? x : m, d[0]), today = d[d.length - 1]; return [
              ['Today', M(today.total)], ['Per day', M(sum / d.length)], ['Units sold', units], ['Best day', `${M(best.total)}<small>${E(best.label)}</small>`]
            ].map(([l, v]) => `<div><span class="label">${l}</span><b>${v}</b></div>`).join(''); })()}</div></div></section>
          <section class="panel"><div class="panel-head"><h3>Stock health</h3><a class="link" href="#products">All products ${icon('chevron-right', 14)}</a></div><div class="panel-body health">
            ${health.length ? health.map(p => `<div class="health-row ${ST.isLow(p) ? 'low' : ''}" data-pid="${E(p.id)}" data-stock="${p.stock}"><span>${E(p.name)}</span><b>${p.stock}</b>${stockBar(p)}</div>`).join('') : empty('boxes', 'No products yet.')}</div></section>
        </div>
        <div class="grid-2 even fill">
          <section class="panel"><div class="panel-head"><h3>Low-stock signals</h3>${low.length ? `<button class="btn small" data-act="create-order">${icon('package-plus', 15)}Create order</button>` : ''}</div><div class="panel-body"><div class="rows">${low.length ? lowRows(low) : empty('circle-check', 'Inventory levels are healthy.')}</div>
            ${low.length ? `<div class="panel-foot"><div><span class="label">Units to reorder</span><b>${low.reduce((a, p) => a + ST.reorderQty(p), 0)}</b></div><div><span class="label">Est. cost</span><b>${M(low.reduce((a, p) => a + ST.reorderQty(p) * p.cost, 0))}</b></div><div><span class="label">Rule</span><b class="formula">max(min×2−stock, 1)</b></div></div>` : ''}</div></section>
          <section class="panel"><div class="panel-head"><h3>Top products</h3><a class="link" href="#sales">Reports ${icon('chevron-right', 14)}</a></div><div class="panel-body health">
            ${top.length ? top.map(t => `<div class="health-row"><span>${E(t.name)}</span><b style="width:auto">${t.qty}</b><span class="bar"><i style="width:${(t.total / tmax * 100).toFixed(1)}%"></i></span></div>`).join('') : empty('chart-column', 'No sales recorded.')}</div></section>
        </div>
        <section class="panel"><div class="panel-head" style="padding-bottom:12px"><h3>Recent orders</h3><a class="link" href="#orders">All orders ${icon('chevron-right', 14)}</a></div>${orderTable([...ST.db.orders].sort((a, b) => new Date(b.date) - new Date(a.date)).slice(0, 5))}</section>`;
      },
      after: bindChart
    },
    products: {
      html() {
        return `${head('Products', `${ST.db.products.length} in the catalogue`)}
        <section class="panel"><div class="toolbar">
          <input id="prodSearch" class="input" type="search" placeholder="Search name, SKU, category" value="${E(state.q)}" aria-label="Search products" autocomplete="off">
          <select id="stockFilter" class="input" aria-label="Stock filter">${[['all', 'All stock levels'], ['low', 'Low stock'], ['healthy', 'Healthy stock']].map(([v, l]) => `<option value="${v}" ${state.filter === v ? 'selected' : ''}>${l}</option>`).join('')}</select>
          <button class="btn primary" data-act="add-product">${icon('plus', 16)}Add product</button></div>
          <div class="tbl-wrap"><table class="tbl"><thead><tr><th>Product</th><th>Category</th><th class="r">Price</th><th>Stock</th><th>Status</th><th></th></tr></thead><tbody id="prodBody">${productRows()}</tbody></table></div></section>`;
      }
    },
    sell: {
      html() {
        const ps = ST.db.products; if (!ST.product(state.saleId)) state.saleId = ps[0] ? ps[0].id : null;
        const latest = [...ST.db.sales].sort((a, b) => new Date(b.date) - new Date(a.date)).slice(0, 8), m = state.saleMsg;
        return `${head('Record a <span class="serif">sale.</span>', 'Stock is checked before every sale')}
        <div class="grid-2 even">
          <section class="panel"><form class="panel-body sell" data-form="sale" novalidate>
            <div id="salePreview">${salePreview()}</div>
            <div class="form-grid">
              <label class="field"><span>Product</span><select id="saleProduct" name="productId">${options(ps, state.saleId, p => `${p.name} (${p.stock})`)}</select></label>
              <label class="field"><span>Quantity</span><input id="saleQty" name="qty" type="number" min="1" step="1" value="${E(state.saleQty)}" required></label>
            </div>
            <p id="saleMsg" class="form-msg ${m && m.ok ? 'ok' : ''}" role="status" ${m ? '' : 'hidden'}>${m ? E(m.msg) : ''}</p>
            <button class="btn primary" type="submit" ${ps.length ? '' : 'disabled'}>${icon('check', 16)}Record sale</button>
          </form></section>
          <section class="panel"><div class="panel-head"><h3>Latest sales</h3><a class="link" href="#sales">All sales ${icon('chevron-right', 14)}</a></div><div class="panel-body rows">
            ${latest.length ? latest.map(s => `<div class="row">${thumb(ST.product(s.productId))}<div class="row-main"><b>${s.qty} × ${E(s.productName)}</b><small>${fmtTime(s.date)}</small></div><div class="row-end">${M(s.total)}</div></div>`).join('') : empty('banknote', 'No sales recorded.')}</div></section>
        </div>`;
      }
    },
    reorder: {
      html() {
        const low = ST.lowStock(), open = new Set(ST.db.purchases.filter(o => o.status === 'Pending').map(o => o.productId)), m = state.reorderMsg;
        const total = low.reduce((a, p) => a + ST.reorderQty(p) * p.cost, 0);
        return `${head('Reorder', `${low.length} product${low.length === 1 ? '' : 's'} at or below minimum`, `<button class="btn primary" data-act="create-order">${icon('package-plus', 16)}Create order</button>`)}
        ${m ? `<p class="form-msg ${m.ok ? 'ok' : ''}" role="status">${E(m.msg)}</p>` : ''}
        <section class="panel">${low.length ? `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Product</th><th>Supplier</th><th class="r">Stock</th><th class="r">Minimum</th><th class="r">Suggested</th><th class="r">Est. cost</th><th>Order</th></tr></thead><tbody>
          ${low.map(p => `<tr data-pid="${E(p.id)}" data-stock="${p.stock}"><td><span class="cell">${thumb(p)}<span><b>${E(p.name)}</b><small>${E(p.sku)}</small></span></span></td><td>${E(supplierName(p.supplierId))}</td><td class="num r" style="color:var(--buoy)">${p.stock}</td><td class="num r">${p.min}</td><td class="num r"><b>${ST.reorderQty(p)}</b></td><td class="num r">${M(ST.reorderQty(p) * p.cost)}</td><td>${open.has(p.id) ? '<span class="pill ok">Order open</span>' : '<span class="pill low">Reorder</span>'}</td></tr>`).join('')}
          </tbody></table></div>` : empty('circle-check', 'No reorder suggestions. Inventory levels are healthy.')}</section>
        <p class="formula">Suggested quantity = <code>max(min × 2 − stock, 1)</code>${low.length ? ` · total ${M(total)}` : ''}</p>`;
      }
    },
    orders: {
      html() {
        const list = [...ST.db.orders].sort((a, b) => new Date(b.date) - new Date(a.date)), k = ST.kpis();
        return `${head('Orders', `${k.orders} total · ${k.pending} pending`)}<section class="panel">${orderTable(list)}</section>`;
      }
    },
    purchases: {
      html() {
        const list = [...ST.db.purchases].sort((a, b) => new Date(b.date) - new Date(a.date));
        return `${head('Purchase orders', `${list.filter(o => o.status === 'Pending').length} awaiting delivery`, `<button class="btn primary" data-act="new-po">${icon('plus', 16)}New purchase order</button>`)}
        <section class="panel">${list.length ? `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Reference</th><th>Supplier</th><th>Product</th><th class="r">Quantity</th><th class="r">Total cost</th><th>Status</th><th></th></tr></thead><tbody>
          ${list.map(o => `<tr><td class="num"><b>${shortId(o.id)}</b></td><td>${E(o.supplierName)}</td><td><span class="cell">${thumb(ST.product(o.productId))}<b>${E(o.productName)}</b></span></td><td class="num r">${o.qty}</td><td class="num r">${M(o.qty * o.cost)}</td><td><span class="pill ${o.status === 'Received' ? 'ok' : ''}">${E(o.status)}</span></td><td class="r">${o.status === 'Pending' ? `<button class="btn small" data-act="receive" data-id="${E(o.id)}">${icon('package-check', 15)}Receive</button>` : `<span class="num" style="color:var(--steel)">${fmtDate(o.date)}</span>`}</td></tr>`).join('')}
          </tbody></table></div>` : empty('clipboard-list', 'No purchase orders yet.')}</section>`;
      }
    },
    suppliers: {
      html() {
        const list = ST.db.suppliers;
        return `${head('Suppliers', `${list.length} partner${list.length === 1 ? '' : 's'}`, `<button class="btn primary" data-act="add-supplier">${icon('plus', 16)}Add supplier</button>`)}
        ${list.length ? `<div class="cards">${list.map(s => { const n = ST.db.products.filter(p => p.supplierId === s.id).length;
          return `<section class="panel card"><h4>${E(s.name)}</h4><div class="card-line">${icon('mail', 15)}${E(s.email || '—')}</div><div class="card-line">${icon('truck', 15)}${E(s.phone || '—')}</div><div class="card-foot"><span class="label">${n} product${n === 1 ? '' : 's'}</span><button class="icon-btn danger" data-act="ask-del-supplier" data-id="${E(s.id)}" aria-label="Delete ${E(s.name)}">${icon('trash-2', 16)}</button></div></section>`; }).join('')}</div>` : `<section class="panel">${empty('truck', 'No suppliers added.')}</section>`}`;
      }
    },
    sales: {
      html() {
        const s = ST.db.sales, k = ST.kpis(), list = [...s].sort((a, b) => new Date(b.date) - new Date(a.date));
        return `${head('Sales &amp; <span class="serif">reports.</span>', 'Every recorded transaction', `<button class="btn primary" data-act="export-csv">${icon('download', 16)}Export CSV</button>`)}
        <div class="grid-kpi">
          ${kpi('Transactions', 'receipt', count('tx', s.length), 'Recorded sales')}
          ${kpi('Revenue', 'banknote', count('rev', k.revenue, 'money'), 'Total sales value')}
          ${kpi('Units sold', 'package', count('sold', k.unitsSold), 'Total quantity')}
          ${kpi('Average sale', 'trending-up', count('avg', s.length ? k.revenue / s.length : 0, 'money'), 'Per transaction')}
        </div>
        <section class="panel"><div class="panel-head"><h3>Revenue by product</h3><span class="chart-total">TRY</span></div><div class="panel-body">${topBarsSvg()}</div></section>
        <section class="panel">${list.length ? `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Sale</th><th>Product</th><th class="r">Quantity</th><th class="r">Unit price</th><th class="r">Total</th><th>Date</th></tr></thead><tbody>
          ${list.map(x => `<tr><td class="num">${shortId(x.id)}</td><td><b style="font-weight:500">${E(x.productName)}</b></td><td class="num r">${x.qty}</td><td class="num r">${M(x.price)}</td><td class="num r">${M(x.total)}</td><td class="num">${fmtTime(x.date)}</td></tr>`).join('')}
          </tbody></table></div>` : empty('banknote', 'No sales recorded.')}</section>`;
      }
    },
    customers: {
      html() {
        const list = ST.db.users.filter(u => u.role === 'customer');
        return `${head('Customers', `${list.length} registered`)}
        <section class="panel">${list.length ? `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Customer</th><th>Email</th><th class="r">Orders</th><th class="r">Total spent</th><th>Joined</th></tr></thead><tbody>
          ${list.map(u => { const os = ST.db.orders.filter(o => o.customerId === u.id && o.status !== 'Cancelled');
            return `<tr><td><span class="cell"><span class="avatar">${E(u.name.charAt(0).toUpperCase())}</span><b>${E(u.name)}</b></span></td><td>${E(u.email)}</td><td class="num r">${os.length}</td><td class="num r">${M(os.reduce((a, o) => a + o.total, 0))}</td><td class="num">${u.joined ? fmtDate(u.joined) : '—'}</td></tr>`; }).join('')}
          </tbody></table></div>` : empty('users', 'No customers yet.')}</section>`;
      }
    },
    settings: {
      html() {
        return `${head('Settings', '')}
        <section class="panel"><div class="panel-body settings-row"><div><h3>Reset demo</h3><p>Restores the sample products, suppliers and history for everyone using the demo. Accounts, orders and sales created since then are removed.</p></div><button class="btn" data-act="ask-reset">${icon('rotate-ccw', 16)}Reset demo</button></div></section>
        <section class="panel"><div class="panel-head"><h3>About this build</h3></div><div class="panel-body info">
          <div>${icon('database', 16)}Data is kept in this browser and mirrored to a shared Cloudflare database on the live sites.</div>
          <div>${icon('monitor-smartphone', 16)}Storefront and admin share the same data and update each other live.</div>
          <div>${icon('lock', 16)}No real payments are collected. Demo accounts only.</div></div></section>`;
      }
    }
  };

  /* ---------- render pipeline ---------- */
  let raf = 0, animNext = false;
  function schedule(anim) { animNext = animNext || !!anim; if (raf) return; raf = requestAnimationFrame(() => { raf = 0; const a = animNext; animNext = false; render(a); }); }

  function render(anim) {
    const user = ST.currentUser('admin');
    if (!user) return showGate();
    if (!entering) gate.hidden = true; app.hidden = false; gateShown = false;
    if (!shellBuilt) buildShell();
    const v = VIEWS[state.view] || VIEWS.overview;
    const ae = document.activeElement, fid = ae && viewEl.contains(ae) && ae.id;
    let sel = null; try { if (fid && ae.selectionStart != null) sel = [ae.selectionStart, ae.selectionEnd]; } catch (e) { /* not a text field */ }
    viewEl.innerHTML = v.html();
    updateShell(user);
    if (fid) { const n = document.getElementById(fid); if (n) { n.focus(); try { if (sel) n.setSelectionRange(sel[0], sel[1]); } catch (e) { /* not a text field */ } } }
    if (v.after) v.after();
    animateCounts(anim); flashRows();
    if (anim) entrance();
  }

  function animateCounts(anim) {
    $$('[data-count]', viewEl).forEach(el => {
      const to = Number(el.dataset.count), key = state.view + ':' + el.dataset.key, f = FMT[el.dataset.fmt] || FMT.int;
      const from = anim ? 0 : (prev.count[key] ?? to); prev.count[key] = to;
      if (!G || from === to) return;
      const o = { v: from };
      G.to(o, { v: to, duration: anim ? 1.1 : .6, ease: 'expo.out', onUpdate: () => { el.textContent = f(o.v); }, onComplete: () => { el.textContent = f(to); } });
    });
  }
  function flashRows() {
    if (G) $$('[data-pid][data-stock]', viewEl).forEach(el => {
      const was = prev.stock[el.dataset.pid];
      if (was !== undefined && was !== Number(el.dataset.stock)) G.fromTo(el, { backgroundColor: 'rgba(255,74,28,.24)' }, { backgroundColor: 'rgba(255,74,28,0)', duration: 1.4, ease: 'power2.out', clearProps: 'backgroundColor' });
    });
    prev.stock = Object.fromEntries(ST.db.products.map(p => [p.id, p.stock]));
  }
  function entrance() {
    if (!G) return;
    G.from(viewEl.children, { opacity: 0, y: 14, filter: 'blur(8px)', duration: .5, ease: 'expo.out', stagger: .05, clearProps: 'opacity,transform,filter' });
    const bars = $$('.bar i', viewEl); if (bars.length) G.from(bars, { scaleX: 0, duration: .9, ease: 'expo.out', stagger: .025, delay: .15, clearProps: 'transform' });
    const vb = $$('.vbar', viewEl); if (vb.length) G.from(vb, { scaleY: 0, transformOrigin: '50% 100%', duration: .8, ease: 'expo.out', stagger: .05, delay: .2 });
    const line = $('.chart-line', viewEl);
    if (line) { const len = line.getTotalLength(); G.fromTo(line, { strokeDasharray: len, strokeDashoffset: len }, { strokeDashoffset: 0, duration: 1.3, ease: 'power2.out', delay: .15, clearProps: 'strokeDasharray,strokeDashoffset' }); G.from('.chart-area', { opacity: 0, duration: .9, delay: .6 }); }
  }

  /* ---------- shell ---------- */
  function buildShell() {
    shellBuilt = true;
    const slots = { 'store-ic': ['store', 16], 'menu-ic': ['menu', 20], 'search-ic': ['search', 16], 'bell-ic': ['bell', 18], 'out-ic': ['log-out', 17] };
    $$('[data-slot]').forEach(el => { const s = slots[el.dataset.slot]; if (s) el.outerHTML = icon(s[0], s[1]); });
  }
  function updateShell(user) {
    const low = ST.lowStock().length, pending = ST.kpis().pending, openPo = ST.db.purchases.filter(o => o.status === 'Pending').length;
    const badge = { reorder: low ? `<span class="nav-badge signal">${low}</span>` : '', orders: pending ? `<span class="nav-badge">${pending}</span>` : '', purchases: openPo ? `<span class="nav-badge">${openPo}</span>` : '' };
    $('#nav').innerHTML = NAV.map(([g, items]) => `<div class="nav-group"><span class="label">${g}</span>${items.map(([id, ic, label]) => `<a class="nav-link ${state.view === id ? 'active' : ''}" href="#${id}" ${state.view === id ? 'aria-current="page"' : ''}>${icon(ic, 17)}${label}${badge[id] || ''}</a>`).join('')}</div>`).join('');
    $('#viewTitle').textContent = TITLES[state.view] || 'Overview';
    document.title = (TITLES[state.view] || 'Overview') + ' · StockTrack Admin';
    const bc = $('#bellCount'); bc.hidden = !low; bc.textContent = low;
    $('#userAvatar').textContent = user.name.charAt(0).toUpperCase(); $('#userName').textContent = user.name;
    if (!bellMenu.hidden) fillBell();
  }
  function fillBell() {
    const low = ST.lowStock();
    bellMenu.innerHTML = `<span class="label">Low-stock signals</span>${low.length ? low.map(p => `<a class="pop-row" href="#reorder"><i class="dot low"></i><b>${E(p.name)}</b><small>${p.stock} / ${p.min}</small></a>`).join('') : '<div class="pop-empty">Inventory levels are healthy.</div>'}`;
  }
  function closeBell() { if (bellMenu.hidden) return; bellMenu.hidden = true; bellBtn.setAttribute('aria-expanded', 'false'); }
  function closeSide() { sidebar.classList.remove('open'); }

  function showGate() {
    app.hidden = true; gate.hidden = false; closeSheet();
    const k = ST.kpis(); $('#gateUnits').textContent = k.units; $('#gateLow').textContent = k.low;
    if (gateShown) return; gateShown = true;
    gate.querySelectorAll('[data-slot]').forEach(el => { const s = { 'back-ic': ['arrow-left', 15], 'go-ic': ['arrow-right', 18] }[el.dataset.slot]; if (s) el.innerHTML = icon(s[0], s[1], 1.8); el.removeAttribute('data-slot'); });
    const tick = () => { if (gate.hidden) return; $('#gateClock').textContent = new Date().toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }); };
    tick(); setInterval(tick, 15000);
    if (G) {
      G.timeline({ defaults: { ease: 'expo.out' } })
        .from('.gate-bg', { scale: 1.18, filter: 'blur(30px)', duration: 2.4 }, 0)
        .from('.gate-title .gw', { yPercent: 70, opacity: 0, filter: 'blur(28px)', duration: 1.6, stagger: .1 }, .1)
        .from('.gate-card', { y: 50, opacity: 0, scale: .96, filter: 'blur(16px)', duration: 1.3, clearProps: 'transform,filter,opacity' }, .55)
        .from('.gate-card > *', { y: 12, opacity: 0, duration: .9, stagger: .05, clearProps: 'transform,opacity' }, .75)
        .from('.gate-top > *, .gate-foot > *', { opacity: 0, y: 10, duration: 1, stagger: .06, clearProps: 'transform,opacity' }, 1);
    }
  }

  /* Sign-in success: the button confirms, the dashboard is drawn underneath,
     and the login (pinned on top) cross-fades away, so there is never an empty frame. */
  let entering = false;
  function enterApp() {
    if (entering) return;
    const finish = () => { entering = false; gate.hidden = true; gate.classList.remove('leaving'); $('#loginForm').reset(); };
    if (!G || matchMedia('(prefers-reduced-motion: reduce)').matches) { route(); return finish(); }
    entering = true;
    const go = $('.gate-go'), text = $('.go-text'), ic = $('.go-ic');
    gate.classList.add('leaving'); go.classList.add('busy');
    G.timeline({ onComplete: () => {
      finish();
      G.set([gate, go, text, ic], { clearProps: 'all' });
      text.textContent = 'Sign in'; go.classList.remove('busy');
    } })
      .to(go, { backgroundColor: '#FF4A1C', color: '#ffffff', duration: .3, ease: 'power2.out' }, 0)
      .to([ic, text], { opacity: 0, duration: .15 }, 0)
      .add(() => { text.innerHTML = icon('check', 18, 2.4) + '<span>Welcome back</span>'; }, .15)
      .to(text, { opacity: 1, duration: .25, ease: 'power2.out' }, .17)
      .add(() => route(), .65)
      .to(gate, { opacity: 0, duration: .6, ease: 'power2.inOut' }, .8);
  }
  /* Older Safari (before 16) has no requestSubmit, so fall back to a submit event. */
  const submitForm = f => f.requestSubmit ? f.requestSubmit() : f.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  /* "Use demo admin" types the demo credentials in, then signs in like a person would. */
  function demoLogin() {
    if (entering) return;
    const u = ST.DEMO.admin;
    const em = $('#loginEmail'), pw = $('#loginPassword'), form = $('#loginForm');
    if (!G || matchMedia('(prefers-reduced-motion: reduce)').matches) { em.value = u.email; pw.value = u.password; return submitForm(form); }
    em.value = ''; pw.value = '';
    const tl = G.timeline();
    [[em, u.email, .028], [pw, u.password, .06]].forEach(([el, val, step]) => {
      tl.add(() => el.focus());
      [...val].forEach((ch, i) => tl.add(() => { el.value = val.slice(0, i + 1); }, `+=${step}`));
      tl.add(() => {}, '+=.15');
    });
    tl.add(() => submitForm(form), '+=.1');
  }

  function route() {
    const h = location.hash.slice(1);
    state.view = VIEWS[h] ? h : 'overview';
    state.saleMsg = null; state.reorderMsg = null;
    closeSide(); closeBell(); window.scrollTo(0, 0);
    schedule(true);
  }

  /* ---------- events ---------- */
  function showFormMsg(form, r) { const m = $('.form-msg', form); if (!m) return; m.hidden = false; m.textContent = r.msg; m.classList.toggle('ok', !!r.ok); if (G) G.fromTo(m, { x: -6 }, { x: 0, duration: .4, ease: 'elastic.out(1,.4)' }); }

  document.addEventListener('click', e => {
    if (!e.target.closest('.bell-wrap')) closeBell();
    if (e.target === ov) return closeSheet();
    const t = e.target.closest('[data-act]'); if (!t) return;
    const id = t.dataset.id, act = t.dataset.act;
    if (act === 'toggle-order') { if (e.target.closest('select, button, a')) return; state.openOrder = state.openOrder === id ? null : id; return schedule(); }
    if (act === 'close') return closeSheet();
    if (act === 'menu') return sidebar.classList.toggle('open');
    if (act === 'bell') { const open = bellMenu.hidden; bellMenu.hidden = !open; bellBtn.setAttribute('aria-expanded', String(open)); if (open) { fillBell(); if (G) G.from(bellMenu, { opacity: 0, y: -8, duration: .3, ease: 'expo.out' }); } return; }
    if (act === 'signout') { ST.signOut('admin'); shellBuilt = shellBuilt && true; return render(); }
    if (act === 'demo-login') { demoLogin(); return; }
    if (act === 'add-product') return productDrawer();
    if (act === 'edit-product') return productDrawer(ST.product(id));
    if (act === 'ask-del-product') { const p = ST.product(id); return p && confirmBox('Delete product', `${p.name} (${p.sku}) will be removed from the catalogue.`, 'Delete', 'del-product', id); }
    if (act === 'del-product') { ST.deleteProduct(id); closeSheet(); return toast('Product deleted.'); }
    if (act === 'create-order') { const r = ST.createDraftOrders(); state.reorderMsg = r; toast(r.msg, r.ok); return schedule(); }
    if (act === 'receive') { ST.receivePurchase(id); return toast('Stock quantity updated.'); }
    if (act === 'new-po') return purchaseModal();
    if (act === 'add-supplier') return supplierModal();
    if (act === 'ask-del-supplier') { const s = ST.db.suppliers.find(x => x.id === id); return s && confirmBox('Delete supplier', `${s.name} will be removed.`, 'Delete', 'del-supplier', id); }
    if (act === 'del-supplier') { ST.deleteSupplier(id); closeSheet(); return toast('Supplier deleted.'); }
    if (act === 'ask-reset') return confirmBox('Reset demo', 'All demo data returns to its original sample state.', 'Reset demo', 'reset');
    if (act === 'reset') { const r = ST.reset(); prev.stock = {}; closeSheet(); return toast(r.msg); }
    if (act === 'export-csv') {
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([ST.salesCSV()], { type: 'text/csv' })); a.download = 'stocktrack-sales.csv';
      document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); return toast('CSV exported.');
    }
  });

  document.addEventListener('submit', e => {
    const form = e.target; e.preventDefault();
    if (form.id === 'loginForm') {
      const r = ST.signIn('admin', $('#loginEmail').value, $('#loginPassword').value);
      if (!r.ok) { const m = $('#loginMsg'); m.hidden = false; m.textContent = r.msg; if (G) G.fromTo('.gate-card', { x: -10 }, { x: 0, duration: .6, ease: 'elastic.out(1, .3)' }); return; }
      $('#loginMsg').hidden = true; return enterApp();
    }
    const data = Object.fromEntries(new FormData(form)), kind = form.dataset.form;
    if (kind === 'sale') {
      state.saleId = data.productId; state.saleQty = data.qty;
      const r = ST.recordSale(data.productId, data.qty); state.saleMsg = r;
      if (r.ok) state.saleQty = 1;
      return schedule();
    }
    let r = null;
    if (kind === 'product') r = ST.saveProduct(data);
    if (kind === 'purchase') r = ST.addPurchase(data.productId, data.supplierId, data.qty, data.cost);
    if (kind === 'supplier') r = ST.saveSupplier(data);
    if (!r) return;
    if (!r.ok) return showFormMsg(form, r);
    closeSheet(); toast(r.msg);
  });

  document.addEventListener('change', e => {
    const t = e.target;
    if (t.dataset.orderStatus) { ST.setOrderStatus(t.dataset.orderStatus, t.value); return toast('Order status updated.'); }
    if (t.id === 'stockFilter') { state.filter = t.value; const b = $('#prodBody'); if (b) b.innerHTML = productRows(); return; }
    if (t.id === 'saleProduct') { state.saleId = t.value; state.saleMsg = null; const m = $('#saleMsg'); if (m) m.hidden = true; $('#salePreview').innerHTML = salePreview(); }
  });

  document.addEventListener('input', e => {
    const t = e.target;
    if (t.id === 'prodSearch' || t.id === 'topSearch') {
      state.q = t.value;
      const other = $(t.id === 'prodSearch' ? '#topSearch' : '#prodSearch'); if (other) other.value = t.value;
      if (state.view !== 'products') { location.hash = 'products'; return; }
      const b = $('#prodBody'); if (b) b.innerHTML = productRows();
      return;
    }
    if (t.id === 'saleQty') { state.saleQty = t.value; const pv = $('#salePreview'); if (pv) pv.innerHTML = salePreview(); }
  });

  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') { if (!ov.hidden) closeSheet(); else { closeBell(); closeSide(); } return; }
    if (e.key === 'Enter' && e.target.matches && e.target.matches('tr[data-act]')) { e.preventDefault(); e.target.click(); return; }
    if (e.key === 'Tab' && !ov.hidden) {
      const f = $$('button, input:not([type=hidden]), select, textarea, a[href]', ov).filter(x => !x.disabled);
      if (!f.length) return;
      const first = f[0], last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  });

  window.addEventListener('hashchange', route);
  ST.subscribe(() => schedule(false));

  /* ---------- boot ---------- */
  prev.stock = Object.fromEntries(ST.db.products.map(p => [p.id, p.stock]));
  const h0 = location.hash.slice(1); state.view = VIEWS[h0] ? h0 : 'overview';
  render(true);
})();
