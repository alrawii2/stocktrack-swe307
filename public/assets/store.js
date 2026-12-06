/* StockTrack storefront: rendering, bag, account, motion. Data lives in data.js (ST). */
(() => {
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const { esc, money, asset } = ST;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const pad2 = n => String(n).padStart(2, '0');
  const state = { cat: 'All', q: '', auth: 'in', pendingCheckout: false, lastOrder: null, quick: null, quickQty: 1, open: null };
  let prevStock = {}, lenis = null;

  gsap.registerPlugin(ScrollTrigger);
  gsap.defaults({ ease: 'expo.out', duration: 1 });

  /* ---------- small pieces ---------- */
  const thumb = (p, cls = '') => p.img ? `<img class="${cls}" src="${esc(asset(p.img))}" alt="${esc(p.name)}" loading="lazy">` : `<span class="ph ${cls}">${icon('package', 28, 1.2)}</span>`;
  function meter(p) {
    const cap = Math.max(p.min * 3, p.stock, 1);
    return `<div class="meter ${ST.isLow(p) ? 'low' : ''}"><i style="width:${(p.stock / cap * 100).toFixed(1)}%"></i><b style="left:${(p.min / cap * 100).toFixed(1)}%"></b></div>`;
  }
  function stockLine(p) {
    const s = ST.stockState(p);
    const text = s === 'out' ? 'Sold out' : s === 'low' ? `Only ${p.stock} left` : `${p.stock} in stock`;
    return `<p class="stockline label ${s !== 'ok' ? 'low' : ''}"><span class="dot ${s}"></span><span data-stock="${p.id}">${text}</span></p>`;
  }
  let toastTween;
  function toast(msg, ok = true) {
    const t = $('#toast'); t.className = 'toast glass' + (ok ? '' : ' bad');
    t.innerHTML = icon(ok ? 'circle-check' : 'circle-alert', 18) + `<span>${esc(msg)}</span>`;
    toastTween?.kill();
    toastTween = gsap.timeline().to(t, { y: 0, duration: .7 }).to(t, { y: 90, duration: .5, ease: 'expo.in' }, '+=2.2');
  }

  /* ---------- hero + ticker ---------- */
  function renderLive() {
    const k = ST.kpis(); $('#heroUnits').textContent = k.units;
    const list = [...ST.db.products].sort((a, b) => (a.stock - a.min) - (b.stock - b.min)).slice(0, 4);
    $('#liveList').innerHTML = list.map(p => `<li>${thumb(p)}<div><b>${esc(p.name)}</b><small>${esc(p.sku)}</small></div><span class="n"><span class="${prevStock[p.id] !== undefined && prevStock[p.id] !== p.stock ? 'flash' : ''}">${pad2(p.stock)}</span><span class="dot ${ST.stockState(p)}"></span></span></li>`).join('');
  }
  function renderTicker() {
    const row = ST.db.products.map(p => `<span class="${ST.isLow(p) ? 'low' : ''}"><span class="dot ${ST.stockState(p)}"></span>${esc(p.sku)} <b>${esc(p.name)}</b> ${pad2(p.stock)} / min ${pad2(p.min)}</span>`).join('');
    $('#ticker').innerHTML = row + row + row + row;
  }

  /* ---------- shelf ---------- */
  function filtered() {
    const q = state.q.trim().toLowerCase();
    return ST.db.products.filter(p => (state.cat === 'All' || (state.cat === 'Saved' ? ST.db.favorites.includes(p.id) : p.category === state.cat)) && (!q || (p.name + ' ' + p.sku + ' ' + p.category + ' ' + p.description).toLowerCase().includes(q)));
  }
  function renderChips() {
    const cats = ['All', ...new Set(ST.db.products.map(p => p.category))];
    const count = c => c === 'All' ? ST.db.products.length : ST.db.products.filter(p => p.category === c).length;
    $('#chips').innerHTML = cats.map(c => `<button class="chip ${state.cat === c ? 'on' : ''}" role="tab" aria-selected="${state.cat === c}" data-act="cat" data-v="${esc(c)}">${esc(c)}<span class="mono">${pad2(count(c))}</span></button>`).join('')
      + `<button class="chip ${state.cat === 'Saved' ? 'on' : ''}" role="tab" aria-selected="${state.cat === 'Saved'}" data-act="cat" data-v="Saved">${icon('heart', 15)}<span class="mono">${pad2(ST.db.favorites.length)}</span></button>`;
  }
  function renderGrid(animate) {
    const list = filtered();
    $('#shelfCount').textContent = pad2(list.length);
    $('#shelfEmpty').hidden = list.length > 0;
    $('#grid').innerHTML = list.map(p => {
      const s = ST.stockState(p), fav = ST.db.favorites.includes(p.id);
      return `<article class="card ${s}" data-id="${p.id}">
        <div class="shot"><div class="tile" data-act="quick" data-v="${p.id}" role="button" tabindex="0" aria-label="View ${esc(p.name)}">
          ${thumb(p)}
          <span class="sku mono">${esc(p.sku)}</span>
          ${s === 'low' ? `<span class="flag">Only ${p.stock} left</span>` : s === 'out' ? '<span class="flag out">Sold out</span>' : ''}
        </div>
        <button class="fav ${fav ? 'on' : ''}" data-act="fav" data-v="${p.id}" aria-label="${fav ? 'Remove from saved' : 'Save'}" aria-pressed="${fav}">${icon('heart', 18)}</button>
        <button class="add" data-act="add" data-v="${p.id}" ${s === 'out' ? 'disabled' : ''} aria-label="Add ${esc(p.name)} to bag">${icon('plus', 18, 2)}<span>Add to bag</span></button></div>
        <div class="info"><h3>${esc(p.name)}</h3><span class="mono price">${money(p.price)}</span></div>
        ${meter(p)}${stockLine(p)}
      </article>`;
    }).join('');
    if (animate && !reduced) gsap.from('#grid .card', { opacity: 0, y: 28, filter: 'blur(10px)', duration: .8, stagger: .045, clearProps: 'all' });
  }

  /* ---------- bag ---------- */
  function renderBag() {
    const n = ST.cartCount(), badge = $('#bagCount');
    if (badge.textContent !== String(n) && n > 0 && !reduced) gsap.fromTo(badge, { scale: 1.7 }, { scale: 1, duration: .6, ease: 'back.out(3)' });
    badge.textContent = n; badge.hidden = n === 0;
    const body = $('#bagBody'), foot = $('#bagFoot'), lines = ST.cartLines();
    if (state.lastOrder && !lines.length) {
      body.innerHTML = `<div class="blank"><span class="done-mark">${icon('check', 38, 2.2)}</span><h3>Order placed</h3><p class="mono">${esc(state.lastOrder.id.slice(-7).toUpperCase())} · ${money(state.lastOrder.total)}</p><p>The stock count just dropped.<br>The admin sees it now.</p></div>`;
      foot.innerHTML = `<button class="btn btn-solid btn-wide" data-act="orders">Track order</button>`;
      if (!reduced) gsap.from('.done-mark', { scale: 0, rotate: -90, duration: .9, ease: 'back.out(2)' });
      return;
    }
    if (!lines.length) { body.innerHTML = `<div class="blank">${icon('shopping-bag', 44, 1)}<h3>Nothing here yet</h3><button class="link" data-close>Back to the shelf</button></div>`; foot.innerHTML = ''; return; }
    body.innerHTML = lines.map(l => `<div class="line">${thumb(l.product)}<div><b>${esc(l.product.name)}</b><small>${money(l.product.price)}</small><br><span class="qty"><button data-act="qty" data-v="${l.id}" data-d="-1" aria-label="Less">${icon('minus', 14, 2)}</button><span>${l.qty}</span><button data-act="qty" data-v="${l.id}" data-d="1" aria-label="More" ${l.qty >= l.product.stock ? 'disabled' : ''}>${icon('plus', 14, 2)}</button></span></div><span class="tot">${money(l.qty * l.product.price)}</span></div>`).join('');
    const user = ST.currentUser('store');
    foot.innerHTML = `<div class="sum"><span class="label">Total · shipping free</span><b>${money(ST.cartTotal())}</b></div><button class="btn btn-buoy btn-wide" data-act="checkout" style="justify-content:space-between"><span>${user ? 'Place order' : 'Sign in to order'}</span><i>${icon('arrow-right', 18)}</i></button>`;
  }
  function checkout() {
    const user = ST.currentUser('store');
    if (!user) { state.pendingCheckout = true; state.auth = 'in'; return openPanel('account'); }
    const r = ST.placeOrder(user);
    if (!r.ok) return toast(r.msg, false);
    state.lastOrder = r.order; renderBag();
  }

  /* ---------- account ---------- */
  function renderAccount() {
    const user = ST.currentUser('store'), body = $('#accountBody');
    $('#openAccount').classList.toggle('signed', !!user);
    if (!user) {
      $('#accountTitle').textContent = state.auth === 'in' ? 'Sign in' : 'Join';
      body.innerHTML = `<div class="tabs"><button class="${state.auth === 'in' ? 'on' : ''}" data-act="auth" data-v="in">Sign in</button><button class="${state.auth === 'up' ? 'on' : ''}" data-act="auth" data-v="up">Create account</button></div>
        <form id="authForm" novalidate>
          ${state.auth === 'up' ? `<label class="field"><span class="label">Name</span><input name="name" autocomplete="name" required></label>` : ''}
          <label class="field"><span class="label">Email</span><input name="email" type="email" autocomplete="email" required></label>
          <label class="field"><span class="label">Password</span><input name="password" type="password" autocomplete="${state.auth === 'in' ? 'current-password' : 'new-password'}" minlength="6" required></label>
          <p class="form-msg" id="authMsg" role="alert"></p>
          ${state.auth === 'up' ? '<p class="label" style="margin:-4px 0 12px">Demo store. Don\'t reuse a real password.</p>' : ''}
          <button class="btn btn-solid btn-wide">${state.auth === 'in' ? 'Sign in' : 'Create account'}</button>
        </form>
        <div class="or">or</div>
        <button class="btn btn-line btn-wide" data-act="demo">Continue as demo customer</button>`;
      return;
    }
    $('#accountTitle').textContent = 'Account';
    const orders = ST.db.orders.filter(o => o.customerId === user.id).reverse();
    const step = s => ({ Pending: 1, Processing: 2, Shipped: 3, Delivered: 4 }[s] || 0);
    body.innerHTML = `<div class="who"><span class="avatar">${esc(user.name.charAt(0).toUpperCase())}</span><div><b>${esc(user.name)}</b><small>${esc(user.email)}</small></div></div>
      <form id="nameForm" style="display:flex;gap:8px;margin-bottom:26px"><label class="field" style="flex:1;margin:0"><span class="sr-only">Display name</span><input name="name" value="${esc(user.name)}" aria-label="Display name" required></label><button class="btn btn-line" style="height:50px">Save</button></form>
      <p class="label sec-title">Orders · ${pad2(orders.length)}</p>
      ${orders.length ? orders.map(o => `<div class="order"><div class="order-top"><b>${esc(o.id.slice(-7).toUpperCase())}</b><span class="pill ${o.status}">${o.status}</span></div><p>${o.items.map(i => `${i.qty} × ${esc(i.name)}`).join(', ')}</p>${o.status !== 'Cancelled' ? `<div class="track">${[1, 2, 3, 4].map(i => `<i class="${i <= step(o.status) ? 'on' : ''}"></i>`).join('')}</div>` : ''}<div class="order-bot"><span>${new Date(o.date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}</span><b>${money(o.total)}</b></div></div>`).join('') : '<p class="empty">No orders yet.</p>'}
      <p style="margin-top:26px"><button class="link" data-act="signout">Sign out</button></p>`;
  }
  function afterAuth(r) {
    if (!r.ok) { const m = $('#authMsg'); if (m) { m.textContent = r.msg; if (!reduced) gsap.fromTo('#authForm', { x: -8 }, { x: 0, duration: .5, ease: 'elastic.out(1,.35)' }); } else toast(r.msg, false); return; }
    toast(`Welcome, ${r.user.name.split(' ')[0]}.`); renderAccount(); renderBag();
    if (state.pendingCheckout) { state.pendingCheckout = false; openPanel('bag'); checkout(); }
  }

  /* ---------- quick view ---------- */
  function renderQuick() {
    const p = ST.product(state.quick); if (!p) return closePanel();
    const s = ST.stockState(p); state.quickQty = Math.max(1, Math.min(state.quickQty, p.stock || 1));
    $('#quickCard').innerHTML = `<button class="icon-btn q-close" data-close aria-label="Close">${icon('x', 20)}</button>
      <div class="q-img">${thumb(p)}</div>
      <div class="q-body"><p class="label">${esc(p.sku)} · ${esc(p.category)}</p><h2 class="display">${esc(p.name)}</h2><p class="desc">${esc(p.description)}</p><p class="q-price">${money(p.price)}</p>
        <div class="q-stock">${meter(p)}${stockLine(p)}</div>
        <div class="q-buy"><span class="qty"><button data-act="qq" data-d="-1" aria-label="Less">${icon('minus', 16, 2)}</button><span>${state.quickQty}</span><button data-act="qq" data-d="1" aria-label="More">${icon('plus', 16, 2)}</button></span>
        <button class="btn btn-buoy" data-act="qadd" ${s === 'out' ? 'disabled' : ''} style="justify-content:space-between"><span>${s === 'out' ? 'Sold out' : 'Add to bag'}</span><i>${icon('arrow-right', 18)}</i></button></div>
      </div>`;
  }

  /* ---------- overlays ---------- */
  function openPanel(id) {
    if (state.open === id) return;
    if (state.open) hide(state.open, true);
    state.open = id; lenis?.stop();
    const el = $('#' + id), scrim = $('#scrim'); scrim.hidden = false; el.setAttribute('aria-hidden', 'false');
    if (id === 'bag') renderBag(); if (id === 'account') renderAccount(); if (id === 'quick') renderQuick();
    gsap.to(scrim, { opacity: 1, duration: .5 });
    if (id === 'quick') gsap.fromTo('#quickCard', { opacity: 0, scale: .94, y: 30, filter: 'blur(12px)' }, { opacity: 1, scale: 1, y: 0, filter: 'blur(0px)', duration: reduced ? 0 : .7, onStart: () => el.style.visibility = 'visible' });
    else gsap.fromTo(el, { x: '105%' }, { x: '0%', duration: reduced ? 0 : .8, onStart: () => el.style.visibility = 'visible' });
    setTimeout(() => (el.querySelector('input, [data-close]') || el).focus({ preventScroll: true }), 60);
  }
  function hide(id, swap) {
    const el = $('#' + id); el.setAttribute('aria-hidden', 'true');
    const done = () => { el.style.visibility = 'hidden'; };
    if (id === 'quick') gsap.to('#quickCard', { opacity: 0, scale: .96, y: 20, duration: reduced ? 0 : .3, ease: 'power2.in', onComplete: done });
    else gsap.to(el, { x: '105%', duration: reduced ? 0 : .5, ease: 'expo.inOut', onComplete: done });
    if (id === 'bag' && state.lastOrder && !swap) state.lastOrder = null;
  }
  function closePanel() {
    if (!state.open) return;
    hide(state.open); state.open = null; state.pendingCheckout = false; lenis?.start();
    gsap.to('#scrim', { opacity: 0, duration: .4, onComplete: () => { if (!state.open) $('#scrim').hidden = true; } });
  }

  /* ---------- micro: fly to bag ---------- */
  function fly(fromEl) {
    if (reduced || !fromEl) return;
    const a = fromEl.getBoundingClientRect(), b = $('#openBag').getBoundingClientRect();
    const c = fromEl.cloneNode(); Object.assign(c.style, { position: 'fixed', left: a.left + 'px', top: a.top + 'px', width: a.width + 'px', height: a.height + 'px', borderRadius: '28px', zIndex: 80, pointerEvents: 'none', objectFit: 'cover' });
    document.body.appendChild(c);
    gsap.to(c, { x: b.left + b.width / 2 - (a.left + a.width / 2), y: b.top + b.height / 2 - (a.top + a.height / 2), scale: .06, opacity: .2, filter: 'blur(6px)', duration: .85, ease: 'power3.inOut', onComplete: () => c.remove() });
  }
  function add(id, qty, from) {
    const r = ST.addToCart(id, qty); toast(r.msg, r.ok);
    if (r.ok) fly(from);
    return r.ok;
  }

  /* ---------- events ---------- */
  document.addEventListener('click', e => {
    if (e.target.closest('[data-close]') || e.target.id === 'scrim' || e.target.id === 'quick') return closePanel();
    const a = e.target.closest('a[href^="#"]');
    if (a) { const t = $(a.getAttribute('href')); if (t) { e.preventDefault(); lenis ? lenis.scrollTo(t, { duration: 1.4 }) : t.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth' }); } return; }
    const el = e.target.closest('[data-act]'); if (!el) return;
    const v = el.dataset.v;
    switch (el.dataset.act) {
      case 'cat': state.cat = v; renderChips(); renderGrid(true); ScrollTrigger.refresh(); break;
      case 'quick': state.quick = v; state.quickQty = 1; openPanel('quick'); break;
      case 'fav': { const on = ST.toggleFavorite(v); const b = $(`.card[data-id="${v}"] .fav`); b?.classList.add('pop'); toast(on ? 'Saved.' : 'Removed from saved.'); break; }
      case 'add': if (add(v, 1, el.closest('.card').querySelector('.tile img'))) { const b = $(`.card[data-id="${v}"] .add`); if (b) { b.classList.add('done'); b.innerHTML = icon('check', 18, 2) + '<span>Added</span>'; } } break;
      case 'qty': ST.setCartQty(v, (ST.db.cart.find(x => x.id === v)?.qty || 0) + Number(el.dataset.d)); break;
      case 'qq': { const p = ST.product(state.quick); state.quickQty = Math.max(1, Math.min(p.stock || 1, state.quickQty + Number(el.dataset.d))); renderQuick(); break; }
      case 'qadd': if (add(state.quick, state.quickQty, $('#quickCard .q-img img'))) closePanel(); break;
      case 'checkout': checkout(); break;
      case 'orders': state.lastOrder = null; openPanel('account'); break;
      case 'auth': state.auth = v; renderAccount(); break;
      case 'demo': afterAuth(ST.signIn('store', ST.DEMO.customer.email, ST.DEMO.customer.password)); break;
      case 'signout': ST.signOut('store'); renderAccount(); renderBag(); toast('Signed out.'); break;
    }
  });
  document.addEventListener('submit', e => {
    e.preventDefault(); const f = new FormData(e.target);
    if (e.target.id === 'authForm') afterAuth(state.auth === 'in' ? ST.signIn('store', f.get('email'), f.get('password')) : ST.register('store', f.get('name') || '', f.get('email'), f.get('password') || ''));
    if (e.target.id === 'nameForm') { ST.renameUser(ST.currentUser('store').id, f.get('name')); toast('Saved.'); }
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') closePanel();
    if ((e.key === 'Enter' || e.key === ' ') && e.target.matches?.('.tile')) { e.preventDefault(); e.target.click(); }
  });
  $('#openBag').addEventListener('click', () => openPanel('bag'));
  $('#openAccount').addEventListener('click', () => openPanel('account'));
  $('#search').addEventListener('input', e => { state.q = e.target.value; renderGrid(false); });

  /* ---------- render on every data change (also from the admin tab) ---------- */
  function renderAll() {
    renderLive(); renderTicker(); renderChips(); renderGrid(false); renderBag();
    if (state.open === 'account') renderAccount();
    if (state.open === 'quick') renderQuick();
    prevStock = Object.fromEntries(ST.db.products.map(p => [p.id, p.stock]));
  }
  hydrateIcons(); renderAll(); renderAccount();
  ST.subscribe(renderAll);

  /* ---------- motion ---------- */
  function splitWords(el) {
    [...el.childNodes].forEach(n => {
      if (n.nodeType === 3) { const frag = document.createDocumentFragment(); n.textContent.split(/(\s+)/).forEach(t => { if (!t.trim()) frag.append(t); else { const s = document.createElement('span'); s.className = 'w'; s.textContent = t; frag.append(s); } }); n.replaceWith(frag); }
      else if (n.nodeType === 1 && n.tagName !== 'SUP') n.classList.add('w');
    });
    return $$('.w', el);
  }
  function countUp(el) {
    const end = +el.dataset.count, dec = +el.dataset.decimals || 0, o = { v: 0 };
    const put = () => el.textContent = (el.dataset.prefix || '') + o.v.toLocaleString('en-US', { minimumFractionDigits: dec, maximumFractionDigits: dec }) + (el.dataset.suffix || '');
    if (reduced) { o.v = end; return put(); }
    gsap.to(o, { v: end, duration: 2.2, ease: 'expo.out', onUpdate: put, scrollTrigger: { trigger: el, start: 'top 88%', once: true } });
  }
  function cashChart() {
    const data = [-18000, 42600, 42060, 41466], base = 212, k = 200 / 42600, w = 1200 / 4;
    $('#cashChart').innerHTML = `<line class="base" x1="0" x2="1200" y1="${base}" y2="${base}"/>` + data.map((v, i) => { const h = Math.abs(v) * k; return `<rect class="bar ${v < 0 ? 'neg' : ''}" x="${i * w}" y="${v < 0 ? base : base - h}" width="${w - 14}" height="${h}"/>`; }).join('');
    if (!reduced) $$('#cashChart .bar').forEach((b, i) => gsap.from(b, { scaleY: 0, transformOrigin: i === 0 ? '50% 0%' : '50% 100%', duration: 1.4, delay: i * .12, scrollTrigger: { trigger: '#cashChart', start: 'top 85%', once: true } }));
  }
  function setFlow(step) {
    const S = [{ n: 9, low: 0, t: 'In stock' }, { n: 8, low: 0, t: 'In stock' }, { n: 8, low: 1, t: 'Reorder' }, { n: 8, low: 1, t: 'Order drafted · 8' }, { n: 16, low: 0, t: 'In stock' }][step];
    if (setFlow.cur === step) return; setFlow.cur = step;
    $$('#flowSteps li').forEach((li, i) => { li.classList.toggle('on', i <= step); li.classList.toggle('now', i === step); li.classList.toggle('sig', i === 2 && step >= 2 && step < 4); });
    const num = $('#flowNum');
    if (num.textContent !== pad2(S.n)) { num.textContent = pad2(S.n); if (!reduced) gsap.fromTo(num, { yPercent: step === 4 ? 30 : -30, opacity: 0, filter: 'blur(14px)' }, { yPercent: 0, opacity: 1, filter: 'blur(0px)', duration: .7 }); }
    $('#flowFill').style.width = (S.n / 16 * 100) + '%';
    $('.meter-lg').classList.toggle('low', !!S.low); $('.flow-count').classList.toggle('low', !!S.low);
    $('#flowBadge').classList.toggle('low', !!S.low); $('#flowDot').className = 'dot' + (S.low ? ' low' : ''); $('#flowBadgeText').textContent = S.t;
  }
  function setTier(i) {
    if (setTier.cur === i) return; setTier.cur = i;
    $$('#tierList li').forEach((li, k) => li.classList.toggle('on', k === i));
    $$('#stack .plate').forEach(p => p.classList.toggle('on', +p.dataset.i === i));
  }

  cashChart(); $$('[data-count]').forEach(countUp);
  $$('#tierList li').forEach((li, i) => li.addEventListener('mouseenter', () => setTier(i)));

  if (reduced) { setFlow(4); $('#flowRail').style.transform = 'none'; setTier(0); return; }

  lenis = new Lenis({ duration: 1.15, smoothWheel: true });
  lenis.on('scroll', ScrollTrigger.update);
  gsap.ticker.add(t => lenis.raf(t * 1000)); gsap.ticker.lagSmoothing(0);

  // intro
  const intro = gsap.timeline({ delay: .15 });
  intro.from('#heroImg', { scale: 1.25, filter: 'blur(24px)', duration: 2.2, ease: 'expo.out' }, 0)
    .from('.hero-title .w', { yPercent: 60, opacity: 0, filter: 'blur(26px)', rotate: 3, duration: 1.5, stagger: .12 }, .15)
    .from('.hero-label, .hero-foot > *', { y: 24, opacity: 0, filter: 'blur(10px)', duration: 1.1, stagger: .09 }, .7)
    .from('#nav', { y: -90, opacity: 0, duration: 1.1 }, .5)
    .from('#liveCard', { x: 60, opacity: 0, filter: 'blur(16px)', duration: 1.3 }, .9)
    .from('#liveList li', { opacity: 0, x: 18, duration: .8, stagger: .07 }, 1.1);

  // hero parallax
  gsap.to('#heroImg', { yPercent: 9, scale: 1.08, ease: 'none', scrollTrigger: { trigger: '#hero', start: 'top top', end: 'bottom top', scrub: true } });
  gsap.to('.hero-inner', { yPercent: -10, opacity: .2, ease: 'none', scrollTrigger: { trigger: '#hero', start: '45% top', end: 'bottom top', scrub: true } });
  gsap.to('#liveCard', { yPercent: -40, ease: 'none', scrollTrigger: { trigger: '#hero', start: 'top top', end: 'bottom top', scrub: true } });

  // headings
  $$('.reveal-words').forEach(h => gsap.from(splitWords(h), { yPercent: 55, opacity: 0, filter: 'blur(18px)', duration: 1.3, stagger: .09, scrollTrigger: { trigger: h, start: 'top 86%', once: true } }));
  gsap.from('.reveal-line', { yPercent: 70, opacity: 0, filter: 'blur(22px)', duration: 1.4, stagger: .14, scrollTrigger: { trigger: '#backroom', start: 'top 70%', once: true } });
  gsap.from('.shelf-tools > *, .sec-head > .label', { opacity: 0, y: 16, duration: 1, stagger: .08, scrollTrigger: { trigger: '.shelf .sec-head', start: 'top 86%', once: true } });
  ScrollTrigger.batch('#grid .card', { start: 'top 92%', once: true, onEnter: els => gsap.from(els, { opacity: 0, y: 60, filter: 'blur(12px)', duration: 1.2, stagger: .08, clearProps: 'filter' }) });
  gsap.from('.stat', { opacity: 0, y: 40, filter: 'blur(12px)', duration: 1.2, stagger: .12, scrollTrigger: { trigger: '.stats', start: 'top 85%', once: true } });
  gsap.from('.cash-legend span', { opacity: 0, y: 14, duration: .9, stagger: .1, scrollTrigger: { trigger: '.cash-legend', start: 'top 94%', once: true } });

  // flow: pinned, scrubbed
  setFlow(0);
  gsap.from('.flow-product', { scale: .8, opacity: 0, filter: 'blur(20px)', duration: 1.4, scrollTrigger: { trigger: '#flow', start: 'top 60%', once: true } });
  ScrollTrigger.create({
    trigger: '.flow-pin', start: 'top top', end: '+=260%', pin: true, scrub: true,
    onUpdate: self => { gsap.set('#flowRail', { scaleX: self.progress }); setFlow(Math.min(4, Math.floor(self.progress * 5))); }
  });
  gsap.to('.flow-product img', { scale: 1.12, ease: 'none', scrollTrigger: { trigger: '.flow-pin', start: 'top top', end: '+=260%', scrub: true } });

  // system: plates open up
  gsap.from('#stack .plate', { y: i => [150, 50, -50, -150][3 - i] * -1, ease: 'none', scrollTrigger: { trigger: '.tiers', start: 'top 85%', end: 'top 25%', scrub: 1 } });
  gsap.from('#tierList li', { opacity: 0, x: 40, duration: 1.1, stagger: .1, scrollTrigger: { trigger: '#tierList', start: 'top 80%', once: true } });
  ScrollTrigger.create({ trigger: '.tiers', start: 'top 45%', end: 'bottom 55%', onUpdate: self => setTier(Math.min(3, Math.floor(self.progress * 4))) });

  // footer wordmark
  gsap.from('.foot-word', { yPercent: 40, ease: 'none', scrollTrigger: { trigger: '.foot', start: 'top bottom', end: 'bottom bottom', scrub: true } });

  // nav: hide on scroll down, mark the active section
  ScrollTrigger.create({ start: 300, end: 'max', onUpdate: self => $('#nav').classList.toggle('hide', self.direction === 1 && !state.open) });
  $$('.nav-links a').forEach(a => ScrollTrigger.create({ trigger: a.getAttribute('href'), start: 'top 50%', end: 'bottom 50%', onToggle: self => a.classList.toggle('on', self.isActive) }));

  // magnetic buttons
  if (matchMedia('(hover: hover)').matches) $$('.magnetic').forEach(b => {
    const xTo = gsap.quickTo(b, 'x', { duration: .6, ease: 'power3' }), yTo = gsap.quickTo(b, 'y', { duration: .6, ease: 'power3' });
    b.addEventListener('mousemove', e => { const r = b.getBoundingClientRect(); xTo((e.clientX - r.left - r.width / 2) * .3); yTo((e.clientY - r.top - r.height / 2) * .4); });
    b.addEventListener('mouseleave', () => { xTo(0); yTo(0); });
  });

  addEventListener('load', () => ScrollTrigger.refresh());
})();
