/* DailyTrolly — Complete Grocery Shopping & Delivery SPA */
(function () {
  "use strict";

  // ---------- Safe Utilities ----------
  const esc = (str) =>
    String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");

  const money = (v) => {
    const n = Number(v || 0);
    return Number.isInteger(n) ? `₹${n}` : `₹${n.toFixed(2)}`;
  };

  const formatDate = (iso) => {
    if (!iso) return "";
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleString("en-IN", {
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
    });
  };

  const formatDeliveryTime = (iso) => {
    const placedAt = new Date(iso);
    if (Number.isNaN(placedAt.getTime())) return "within 45 minutes";
    return new Date(placedAt.getTime() + 45 * 60 * 1000).toLocaleTimeString("en-IN", {
      hour: "numeric",
      minute: "2-digit",
    });
  };

  // ---------- Crisp SVG Icons ----------
  const ICONS = {
    home: '<path d="M3 10.5L12 3l9 7.5V20a1 1 0 01-1 1h-5v-6H9v6H4a1 1 0 01-1-1z"/>',
    grid: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
    tag: '<path d="M20.59 13.41l-7.17 7.17a2 2 0 01-2.83 0L2 12V2h10l8.59 8.59a2 2 0 010 2.82z"/><circle cx="7" cy="7" r="1.5" fill="currentColor" stroke="none"/>',
    orders: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6M9 16h4"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0116 0"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.35-4.35"/>',
    trolley: '<path d="M3 4h2l2.2 10.5a1 1 0 001 .8h9.6a1 1 0 001-.8L21 7H6.2"/><circle cx="9.5" cy="19.5" r="1.5"/><circle cx="17.5" cy="19.5" r="1.5"/>',
    bell: '<path d="M6 9a6 6 0 0112 0c0 6 2 7 2 7H4s2-1 2-7"/><path d="M10 20a2 2 0 004 0"/>',
    pin: '<path d="M12 21s7-6 7-11a7 7 0 10-14 0c0 5 7 11 7 11z"/><circle cx="12" cy="10" r="2.5"/>',
    back: '<path d="M15 5l-7 7 7 7"/>',
    chev: '<path d="M9 5l7 7-7 7"/>',
    chevDown: '<path d="M6 9l6 6 6-6"/>',
    check: '<path d="M5 12l5 5 9-10"/>',
    trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
    phone: '<path d="M22 16.92v3a2 2 0 01-2.18 2 19.86 19.86 0 01-8.63-3.07 19.5 19.5 0 01-6-6A19.86 19.86 0 012.12 4.18 2 2 0 014.11 2h3a2 2 0 012 1.72 12.84 12.84 0 00.7 2.81 2 2 0 01-.45 2.11L8.09 9.91a16 16 0 006 6l1.27-1.27a2 2 0 012.11-.45 12.84 12.84 0 002.81.7A2 2 0 0122 16.92z"/>',
    shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>',
    logout: '<path d="M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4"/><path d="M16 17l5-5-5-5M21 12H9"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 013 3L7 19l-4 1 1-4z"/>',
  };

  const icon = (name, size = 20) =>
    `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ""}</svg>`;

  const brandLogo = (large = false) =>
    `<div class="brand-mark" data-action="go-home" role="button" tabindex="0" aria-label="DailyTrolly Home">
      <div class="brand-icon${large ? " lg" : ""}">${icon("trolley", large ? 30 : 20)}</div>
      <span class="brand-name${large ? " lg" : ""}">DailyTrolly</span>
    </div>`;

  // ---------- Application State ----------
  const S = {
    config: {
      dev_test_auth_mode: true,
      support_phone: "",
      free_delivery_threshold: 199,
      delivery_fee: 0,
      handling_fee: 0,
      otp_resend_seconds: 30,
    },
    user: null,
    guest: false,
    authReturnRoute: "home",
    authLoaded: false,
    authStep: "phone", // phone | otp
    authMobile: "",
    authDevOtp: "",
    authError: "",
    authLoading: false,
    otpDigits: ["", "", "", "", "", ""],
    otpCountdown: 0,
    otpTimer: null,

    route: "home", // home | categories | deals | meat-store | listing | product | trolley | addresses | checkout | confirm | orders | order-detail | profile | admin
    activeStore: "groceries", // groceries | meat
    routeParams: {},
    historyStack: [],

    categories: [],
    deals: [],
    products: [],
    listingTitle: "All Groceries",
    listingCategory: "all",
    listingSort: "featured",
    listingDealOnly: false,
    loadingProducts: false,
    cardVariants: {},

    searchQuery: "",
    searchSuggestions: [],
    showSuggestions: false,
    suggestTimer: null,

    selectedProduct: null,
    selectedVariantId: null,

    trolley: {
      items: [],
      item_count: 0,
      unique_count: 0,
      has_unavailable: false,
      bill: {
        total_mrp: 0,
        subtotal_selling: 0,
        product_discount: 0,
        delivery_fee: 0,
        free_delivery_threshold: 199,
        free_delivery_left: 0,
        handling_fee: 0,
        final_amount: 0,
        total_savings: 0,
      },
    },
    addresses: [],
    editingAddressId: null,
    addressFormOpen: false,
    addressError: "",

    orders: [],
    selectedOrder: null,
    confirmedOrder: null,
    placingOrder: false,
    checkoutError: "",

    notifications: [],
    sheet: null, // null | notifications | terms | privacy | admin-product
    adminTab: "products", // products | orders
    adminOverview: null,
    adminProducts: [],
    adminOrders: [],
    editingProduct: null,
    adminUploadedImage: "",
  };

  // ---------- API Client ----------
  async function api(path, options = {}) {
    return window.DailyTrollyApi.request(path, options);
  }

  // ---------- Toast ----------
  function showToast(msg) {
    const root = document.getElementById("toast-root");
    if (!root) return;
    const el = document.createElement("div");
    el.className = "toast";
    el.textContent = msg;
    root.appendChild(el);
    setTimeout(() => {
      el.style.opacity = "0";
      setTimeout(() => el.remove(), 220);
    }, 2400);
  }

  // ---------- Lightweight Snowy Winter Animation ----------
  function initSnowfall() {
    const layer = document.getElementById("snow-layer");
    if (!layer) return;
    const glyphs = ["❄", "❅", "❆", "·"];
    const frag = document.createDocumentFragment();

    // Soft floating snowflakes
    for (let i = 0; i < 16; i++) {
      const el = document.createElement("span");
      el.className = "snowflake";
      el.textContent = glyphs[i % glyphs.length];
      el.style.left = `${(i * 6.5 + Math.random() * 4) % 98}%`;
      el.style.fontSize = `${10 + Math.random() * 12}px`;
      el.style.animationDuration = `${14 + Math.random() * 14}s`;
      el.style.animationDelay = `${-Math.random() * 20}s`;
      el.style.setProperty("--sf-drift", `${(Math.random() * 34 - 17).toFixed(1)}px`);
      el.style.setProperty("--sf-opacity", (0.28 + Math.random() * 0.35).toFixed(2));
      frag.appendChild(el);
    }

    // Small glowing snow particles
    for (let i = 0; i < 20; i++) {
      const el = document.createElement("span");
      el.className = "snow-dot";
      const sz = 4 + Math.random() * 5;
      el.style.width = `${sz}px`;
      el.style.height = `${sz}px`;
      el.style.left = `${Math.random() * 99}%`;
      el.style.animationDuration = `${11 + Math.random() * 14}s`;
      el.style.animationDelay = `${-Math.random() * 18}s`;
      el.style.setProperty("--sf-drift", `${(Math.random() * 26 - 13).toFixed(1)}px`);
      el.style.setProperty("--sf-opacity", (0.4 + Math.random() * 0.45).toFixed(2));
      frag.appendChild(el);
    }

    // Occasional soft sparkles
    for (let i = 0; i < 8; i++) {
      const el = document.createElement("span");
      el.className = "snow-sparkle";
      const sz = 3 + Math.random() * 4;
      el.style.width = `${sz}px`;
      el.style.height = `${sz}px`;
      el.style.left = `${8 + Math.random() * 84}%`;
      el.style.top = `${8 + Math.random() * 80}%`;
      el.style.animationDuration = `${3.5 + Math.random() * 3}s`;
      el.style.animationDelay = `${Math.random() * 5}s`;
      frag.appendChild(el);
    }

    layer.appendChild(frag);
  }

  // ---------- Navigation ----------
  function navigate(route, params = {}, replace = false) {
    if (!replace && S.route !== route) {
      S.historyStack.push({ route: S.route, params: { ...S.routeParams } });
    }
    S.route = route;
    S.routeParams = params;
    S.showSuggestions = false;
    window.scrollTo({ top: 0, behavior: "instant" });
    render();
    loadRouteData(route, params);
  }

  function goBack() {
    if (S.historyStack.length) {
      const prev = S.historyStack.pop();
      S.route = prev.route;
      S.routeParams = prev.params;
      window.scrollTo({ top: 0, behavior: "instant" });
      render();
      loadRouteData(prev.route, prev.params);
    } else {
      navigate("home", {}, true);
    }
  }

  async function loadRouteData(route, params) {
    try {
      if (route === "home") {
        await Promise.all([fetchCategories(), fetchDeals(), fetchProducts({ category: "all", sort: "featured" }), fetchTrolley()]);
      } else if (route === "categories") {
        await fetchCategories();
      } else if (route === "deals") {
        S.listingDealOnly = false;
        S.listingCategory = "all";
        S.listingTitle = "All Groceries";
        await fetchProducts({ category: "all", sort: S.listingSort });
      } else if (route === "meat-store") {
        S.listingCategory = "meat-store";
        S.listingDealOnly = false;
        S.listingTitle = "Fresh Meat Store";
        await fetchProducts({ category: "meat-store", sort: S.listingSort });
      } else if (route === "listing") {
        const cat = params.category || S.listingCategory || "all";
        const q = params.q !== undefined ? params.q : "";
        const deal = params.deal ? "1" : "";
        S.listingCategory = cat;
        S.listingDealOnly = Boolean(deal);
        if (q) {
          S.listingTitle = `Results for "${q}"`;
          S.searchQuery = q;
        } else if (deal) {
          S.listingTitle = "Today's Deals";
        } else if (cat !== "all") {
          const found = S.categories.find((c) => c.slug === cat);
          S.listingTitle = found ? found.name : "Groceries";
        } else {
          S.listingTitle = "All Groceries";
        }
        await fetchProducts({ category: cat, q, deal, sort: S.listingSort });
      } else if (route === "product" && params.id) {
        const data = await api(`/api/products/${params.id}`);
        S.selectedProduct = data.product;
        const defVar = (data.product.variants || []).find((v) => v.is_default) || (data.product.variants || [])[0];
        S.selectedVariantId = defVar ? defVar.id : null;
        render();
      } else if (route === "trolley") {
        await fetchTrolley();
      } else if (route === "addresses") {
        await fetchAddresses();
      } else if (route === "checkout") {
        await Promise.all([fetchTrolley(), fetchAddresses()]);
        S.checkoutError = "";
        render();
      } else if (route === "orders") {
        await fetchOrders();
      } else if (route === "order-detail" && params.id) {
        const data = await api(`/api/orders/${params.id}`);
        S.selectedOrder = data.order;
        render();
      } else if (route === "admin") {
        if (!S.user || S.user.role !== "admin") {
          showToast("Administrator access required.");
          navigate("home", {}, true);
          return;
        }
        await fetchAdminData();
      }
    } catch (err) {
      if (err.status === 401) {
        S.user = null;
        render();
      } else {
        showToast(err.message);
      }
    }
  }

  // ---------- Data Fetchers ----------
  async function fetchCategories() {
    const d = await api("/api/categories");
    S.categories = d.categories || [];
    render();
  }

  async function fetchDeals() {
    const d = await api("/api/products?deal=1");
    S.deals = d.products || [];
    render();
  }

  async function fetchProducts(filters = {}) {
    S.loadingProducts = true;
    render();
    try {
      const qs = new URLSearchParams();
      if (filters.category && filters.category !== "all") qs.set("category", filters.category);
      if (filters.deal) qs.set("deal", "1");
      if (filters.q) qs.set("q", filters.q);
      if (filters.sort) qs.set("sort", filters.sort);
      const d = await api(`/api/products?${qs.toString()}`);
      S.products = d.products || [];
    } finally {
      S.loadingProducts = false;
      render();
    }
  }

  async function fetchTrolley() {
    const d = await api("/api/trolley");
    S.trolley = d;
    render();
  }

  async function fetchAddresses() {
    if (!S.user) return;
    const d = await api("/api/addresses");
    S.addresses = d.addresses || [];
    const active = S.addresses.find((a) => a.id === d.active_address_id) || S.addresses[0] || null;
    if (S.user) {
      S.user.active_address = active;
      S.user.active_address_id = active ? active.id : null;
    }
    render();
  }

  async function fetchOrders() {
    if (!S.user) return;
    const d = await api("/api/orders");
    S.orders = d.orders || [];
    render();
  }

  async function fetchNotifications() {
    if (!S.user) return;
    const d = await api("/api/notifications");
    S.notifications = d.notifications || [];
    renderSheet();
  }

  async function fetchAdminData() {
    const [ov, pr, or] = await Promise.all([
      api("/api/admin/overview"),
      api("/api/admin/products"),
      api("/api/admin/orders"),
    ]);
    S.adminOverview = ov;
    S.adminProducts = pr.products || [];
    S.adminOrders = or.orders || [];
    render();
  }

  // ---------- Trolley Helpers ----------
  function getQtyInTrolley(productId, variantId = null) {
    const item = S.trolley.items.find(
      (i) => i.product_id === productId && (variantId === null || i.variant_id === variantId)
    );
    return item ? item.quantity : 0;
  }

  function getTrolleyItem(productId, variantId = null) {
    return S.trolley.items.find(
      (i) => i.product_id === productId && (variantId === null || i.variant_id === variantId)
    );
  }

  async function updateTrolleyQty(productId, delta, variantId = null) {
    try {
      const d = await api("/api/trolley/items", {
        method: "POST",
        body: {
          product_id: productId,
          variant_id: variantId,
          delta,
        },
      });
      S.trolley = d;
      if (delta > 0) showToast("Added to your trolley");
      render();
    } catch (err) {
      showToast(err.message);
    }
  }

  async function removeTrolleyItem(trolleyItemId) {
    try {
      await api(`/api/trolley/items/${trolleyItemId}`, { method: "DELETE" });
      await fetchTrolley();
      showToast("Item removed from trolley");
    } catch (err) {
      showToast(err.message);
    }
  }

  async function clearTrolley() {
    try {
      const d = await api("/api/trolley", { method: "DELETE" });
      S.trolley = d;
      showToast("Trolley cleared");
      render();
    } catch (err) {
      showToast(err.message);
    }
  }

  // ---------- Auth Actions ----------
  function startOtpTimer(seconds) {
    if (S.otpTimer) clearInterval(S.otpTimer);
    S.otpCountdown = seconds;
    S.otpTimer = setInterval(() => {
      S.otpCountdown = Math.max(0, S.otpCountdown - 1);
      const btn = document.getElementById("resend-otp-btn");
      if (btn) {
        if (S.otpCountdown > 0) {
          btn.disabled = true;
          btn.textContent = `Resend OTP in ${S.otpCountdown}s`;
        } else {
          btn.disabled = false;
          btn.textContent = "Resend OTP";
        }
      }
      if (S.otpCountdown <= 0) clearInterval(S.otpTimer);
    }, 1000);
  }

  async function requestOtp(mobile) {
    S.authError = "";
    S.authLoading = true;
    render();
    try {
      const d = await api("/api/auth/request-otp", {
        method: "POST",
        body: { mobile },
      });
      S.authMobile = d.mobile;
      S.authStep = "otp";
      S.authDevOtp = d.dev_otp || "";
      S.otpDigits = ["", "", "", "", "", ""];
      startOtpTimer(d.resend_in || 30);
      showToast(d.dev_test_auth_mode ? "Test OTP generated" : "OTP sent successfully");
    } catch (err) {
      S.authError = err.message;
    } finally {
      S.authLoading = false;
      render();
      setTimeout(() => {
        const first = document.querySelector(".otp-box");
        if (first) first.focus();
      }, 60);
    }
  }

  async function verifyOtp() {
    const code = S.otpDigits.join("");
    if (code.length !== 6) {
      S.authError = "Please enter the complete 6-digit OTP.";
      render();
      return;
    }
    S.authError = "";
    S.authLoading = true;
    render();
    try {
      const d = await api("/api/auth/verify-otp", {
        method: "POST",
        body: { mobile: S.authMobile, otp: code },
      });
      if (S.otpTimer) clearInterval(S.otpTimer);
      S.user = d.user;
      S.guest = false;
      S.authStep = "phone";
      S.authDevOtp = "";
      S.otpDigits = ["", "", "", "", "", ""];
      S.route = S.authReturnRoute || "home";
      S.historyStack = [];
      showToast("Welcome to DailyTrolly!");
      await loadRouteData(S.route, {});
    } catch (err) {
      S.authError = err.message;
      S.authLoading = false;
      render();
    } finally {
      S.authLoading = false;
    }
  }

  function continueAsGuest() {
    S.guest = true;
    S.authReturnRoute = "home";
    S.authStep = "phone";
    S.authError = "";
    S.authLoading = false;
    S.route = "home";
    S.historyStack = [];
    render();
    loadRouteData("home", {});
  }

  function startLogin(returnRoute = "home") {
    S.authReturnRoute = returnRoute;
    S.guest = false;
    S.authStep = "phone";
    S.authError = "";
    render();
  }

  async function logout() {
    try {
      await api("/api/auth/logout", { method: "POST" });
    } catch (_) {}
    S.user = null;
    S.guest = true;
    S.trolley = { items: [], item_count: 0, unique_count: 0, bill: { total_mrp: 0, subtotal_selling: 0, product_discount: 0, delivery_fee: 0, handling_fee: 0, final_amount: 0, total_savings: 0 } };
    S.historyStack = [];
    S.route = "home";
    S.sheet = null;
    render();
    renderSheet();
    showToast("Signed out successfully");
  }

  // ---------- Product Card Component ----------
  function renderProductCard(p) {
    const weightVariants = (p.variants || []).filter((variant) => {
      const match = String(variant.unit_label || "").trim().match(/^(\d+(?:\.\d+)?)\s*(g|gm|gms|kg|kgs)$/i);
      return Boolean(match);
    });
    const selectedVariant = weightVariants.find(
      (variant) => variant.id === Number(S.cardVariants[p.id])
    ) || weightVariants.find((variant) => variant.is_default) || weightVariants[0] || null;
    const cardProduct = selectedVariant
      ? { ...p, ...selectedVariant, unit: selectedVariant.unit_label }
      : p;
    const qty = getQtyInTrolley(p.id, selectedVariant ? selectedVariant.id : null);
    const mediaHtml = p.image_url
      ? `<img src="${esc(p.image_url)}" alt="${esc(p.name)}" loading="lazy">`
      : `<span class="prod-emoji" role="img" aria-label="${esc(p.name)}">${esc(p.emoji)}</span>`;
    const discBadge = cardProduct.discount_percent > 0
      ? `<span class="prod-disc-badge">${cardProduct.discount_percent}% OFF</span>`
      : "";
    const saveTag = cardProduct.savings > 0
      ? `<span class="prod-save-tag">SAVE ${money(cardProduct.savings)} TODAY</span>`
      : "";
    const stockTracked = cardProduct.stock !== null && cardProduct.stock !== undefined && Number.isFinite(Number(cardProduct.stock));
    const actionHtml = stockTracked && cardProduct.stock <= 0
      ? `<span class="badge-green badge-soft">Out of stock</span>`
      : qty > 0
        ? `<div class="qty-control" aria-label="Quantity for ${esc(p.name)}">
             <button type="button" data-action="qty-dec" data-pid="${p.id}" data-vid="${selectedVariant ? selectedVariant.id : ""}" aria-label="Decrease quantity">−</button>
             <span>${qty}</span>
             <button type="button" data-action="qty-inc" data-pid="${p.id}" data-vid="${selectedVariant ? selectedVariant.id : ""}" aria-label="Increase quantity">+</button>
           </div>`
        : `<button type="button" class="add-btn" data-action="qty-add" data-pid="${p.id}" data-vid="${selectedVariant ? selectedVariant.id : ""}" aria-label="Add ${esc(p.name)} to trolley">+ ADD</button>`;
    const weightPicker = weightVariants.length
      ? `<label class="prod-weight-picker">
           <span>Pack size</span>
           <select data-card-variant data-pid="${p.id}" aria-label="Pack size for ${esc(p.name)}">
             ${weightVariants.map((variant) => `<option value="${variant.id}" ${selectedVariant && variant.id === selectedVariant.id ? "selected" : ""}>${esc(variant.unit_label)} · ${money(variant.selling_price)}</option>`).join("")}
           </select>
         </label>`
      : `<div class="prod-unit">${esc(p.unit)}</div>`;

    return `
      <article class="prod-card">
        <div class="prod-media" data-action="open-product" data-pid="${p.id}">
          ${discBadge}
          ${mediaHtml}
        </div>
        <div class="prod-body">
          ${p.brand ? `<div class="prod-brand">${esc(p.brand)}</div>` : ""}
          <div class="prod-name" data-action="open-product" data-pid="${p.id}">${esc(p.name)}</div>
          ${weightPicker}
          ${saveTag}
          <div class="prod-footer">
            <div class="price-stack">
              <span class="price-now">${money(cardProduct.selling_price)}</span>
              ${cardProduct.mrp > cardProduct.selling_price ? `<span class="price-mrp">${money(cardProduct.mrp)}</span>` : ""}
            </div>
            ${actionHtml}
          </div>
        </div>
      </article>
    `;
  }

  // ---------- Header & Navigation ----------
  function renderHeader() {
    const addr = S.user && S.user.active_address;
    const addrLabel = addr ? addr.label : "Select Address";
    const addrText = addr ? `${addr.house_no}, ${addr.city}` : "Add delivery address";
    const unread = (S.user && S.user.unread_notifications) || 0;
    const initials = S.user && S.user.name
      ? S.user.name.trim().split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase()
      : "DT";

    return `
      <header class="app-header">
        <div class="header-inner">
          <div class="header-left">
            ${brandLogo(false)}
            <button type="button" class="header-address-btn" data-action="go-addresses" aria-label="Change delivery address">
              <span class="header-address-label">${icon("pin", 12)} ${esc(addrLabel)} ${icon("chevDown", 12)}</span>
              <span class="header-address-text">${esc(addrText)}</span>
            </button>
          </div>
          <div class="header-actions">
            ${S.user ? `<button type="button" class="icon-btn" data-action="open-notifications" aria-label="Notifications">
              ${icon("bell", 19)}
              ${unread > 0 ? `<span class="icon-badge">${unread > 9 ? "9+" : unread}</span>` : ""}
            </button>` : ""}
            <button type="button" class="icon-btn" data-action="go-trolley" aria-label="View Trolley">
              ${icon("trolley", 19)}
              ${S.trolley.item_count > 0 ? `<span class="icon-badge">${S.trolley.item_count}</span>` : ""}
            </button>
            <button type="button" class="icon-btn" data-action="go-profile" aria-label="Profile">
              <span style="font-size:0.78rem;font-weight:800;">${esc(initials)}</span>
            </button>
          </div>
        </div>
      </header>
    `;
  }

  function renderSubHeader(title, rightHtml = "") {
    return `
      <header class="subpage-header">
        <button type="button" class="icon-btn" data-action="go-back" aria-label="Back">${icon("back", 20)}</button>
        <h1>${esc(title)}</h1>
        ${rightHtml}
      </header>
    `;
  }

  function renderBottomNav() {
    const items = [
      { id: "home", label: "Home", ic: "home" },
      { id: "categories", label: "Categories", ic: "grid" },
      { id: "listing", label: "Shop", ic: "tag" },
      { id: "orders", label: "Orders", ic: "orders" },
      { id: "profile", label: "Profile", ic: "user" },
    ];
    return `
      <nav class="bottom-nav" aria-label="Main navigation">
        <div class="bottom-nav-inner">
          ${items.map((it) => `
            <button type="button" class="nav-item ${S.route === it.id ? "active" : ""}" data-action="nav" data-route="${it.id}">
              ${icon(it.ic, 21)}
              <span>${esc(it.label)}</span>
            </button>
          `).join("")}
        </div>
      </nav>
    `;
  }

  function renderFloatingTrolley() {
    const hiddenRoutes = new Set(["home", "trolley", "addresses", "checkout", "confirm", "admin"]);
    if ((!S.user && !S.guest) || S.trolley.item_count <= 0 || hiddenRoutes.has(S.route)) return "";
    const b = S.trolley.bill;
    return `
      <div class="trolley-float-wrap">
        <div class="trolley-float" role="button" tabindex="0" data-action="go-trolley" aria-label="View Trolley">
          <div class="trolley-float-main">
            <span class="trolley-float-title">${S.trolley.item_count} ${S.trolley.item_count === 1 ? "Item" : "Items"} · ${money(b.subtotal_selling)}</span>
            <span class="trolley-float-sub">${b.product_discount > 0 ? `You are saving ${money(b.product_discount)}` : "Cash on Delivery available"}</span>
          </div>
          <span class="trolley-float-cta">VIEW TROLLEY →</span>
        </div>
      </div>
    `;
  }

  // ---------- Views ----------
  function renderAuthScreen() {
    const phoneStep = `
      <div class="text-center">
        <div style="display:flex;justify-content:center;">${brandLogo(true)}</div>
        <p class="muted mt-1">Log in or sign up with your mobile number, or browse first and decide later.</p>
      </div>
      <div class="auth-hero-strip" aria-hidden="true">
        <span>🥛</span><span>🥬</span><span>🍎</span><span>🍞</span><span>❄️</span>
      </div>
      ${S.authError ? `<div class="error-box" role="alert">${esc(S.authError)}</div>` : ""}
      <form id="phone-login-form">
        <div class="field">
          <label for="mobile-input">Enter your mobile number</label>
          <div class="phone-group">
            <span class="phone-prefix">+91</span>
            <input id="mobile-input" type="tel" inputmode="numeric" maxlength="10" placeholder="9876543210" value="${esc(S.authMobile)}" required autocomplete="tel-national">
          </div>
        </div>
        <button type="submit" class="btn btn-block btn-lg" ${S.authLoading ? "disabled" : ""}>
          ${S.authLoading ? "Sending OTP…" : "Continue"}
        </button>
      </form>
      <button type="button" class="btn btn-soft btn-block mt-2" data-action="continue-as-guest">Continue as guest</button>
      ${S.config.dev_test_auth_mode ? `
        <div class="dev-banner">
          <strong>Development Test Mode:</strong> SMS gateway is not connected in local mode. OTPs are displayed after you tap Continue.${S.config.dev_admin_hint ? `<br>Admin test mobile: <strong>${esc(S.config.dev_admin_hint)}</strong>` : ""}
        </div>
      ` : ""}
      <p class="small muted text-center mt-2">
        By continuing, you agree to our
        <a href="#" data-action="open-terms">Terms</a> &amp;
        <a href="#" data-action="open-privacy">Privacy Policy</a>.
      </p>
    `;

    const otpStep = `
      <div class="text-center">
        <div style="display:flex;justify-content:center;">${brandLogo(false)}</div>
        <h2 class="deep mt-2" style="font-size:1.3rem;">Verify Mobile Number</h2>
        <p class="muted mt-1">Enter the 6-digit OTP sent to <strong>+91 ${esc(S.authMobile)}</strong></p>
        <button type="button" class="link-btn" data-action="edit-mobile">Edit mobile number</button>
      </div>
      ${S.config.dev_test_auth_mode && S.authDevOtp ? `
        <div class="dev-banner text-center">
          <strong>Test Auth Mode OTP:</strong> <span style="font-size:1.1rem;letter-spacing:0.15em;font-weight:800;">${esc(S.authDevOtp)}</span>
        </div>
      ` : ""}
      ${S.authError ? `<div class="error-box" role="alert">${esc(S.authError)}</div>` : ""}
      <form id="otp-verify-form">
        <div class="otp-inputs">
          ${S.otpDigits.map((d, i) => `
            <input type="text" inputmode="numeric" maxlength="1" class="otp-box" data-otp-idx="${i}" value="${esc(d)}" aria-label="OTP digit ${i + 1}">
          `).join("")}
        </div>
        <button type="submit" class="btn btn-block btn-lg" ${S.authLoading ? "disabled" : ""}>
          ${S.authLoading ? "Verifying…" : "Verify & Sign In"}
        </button>
      </form>
      <div class="text-center mt-2">
        <button type="button" id="resend-otp-btn" class="link-btn" data-action="resend-otp" ${S.otpCountdown > 0 ? "disabled" : ""}>
          ${S.otpCountdown > 0 ? `Resend OTP in ${S.otpCountdown}s` : "Resend OTP"}
        </button>
        <button type="button" class="link-btn" data-action="continue-as-guest">Back to guest shopping</button>
      </div>
    `;

    return `<main class="auth-screen"><section class="auth-card">${S.authStep === "otp" ? otpStep : phoneStep}</section></main>`;
  }

  function renderStoreSwitcher() {
    const active = S.route === "meat-store" ? "meat" : S.activeStore;
    return `
      <div class="store-switcher-wrap" role="tablist" aria-label="Switch store section">
        <div class="store-switcher">
          <button type="button" role="tab" aria-selected="${active === "groceries"}" class="store-tab ${active === "groceries" ? "active" : ""}" data-action="switch-store" data-store="groceries">
            <span class="store-tab-icon"><img src="static/assets/images/milk.jpg" alt=""></span>
            <span class="store-tab-copy">
              <span class="store-tab-title">Groceries</span>
              <span class="store-tab-badge">Fresh Daily</span>
            </span>
          </button>
          <button type="button" role="tab" aria-selected="${active === "meat"}" class="store-tab ${active === "meat" ? "active" : ""}" data-action="switch-store" data-store="meat">
            <span class="store-tab-icon"><img src="static/assets/images/chicken_drumsticks.jpg" alt=""></span>
            <span class="store-tab-copy">
              <span class="store-tab-title">Meat Store</span>
              <span class="store-tab-badge">14 Chicken Cuts</span>
            </span>
          </button>
        </div>
      </div>
    `;
  }

  function renderHome() {
    const shortcuts = [
      { label: "All Groceries", cat: "all", deal: "" },
      ...S.categories.map((category) => ({ label: category.name, cat: category.slug, deal: "" })),
    ];
    const groceryProducts = S.products.filter((p) => p.category_slug !== "meat-store");
    const groceryCategories = S.categories.filter((c) => c.slug !== "meat-store");
    const categoryProducts = groceryCategories
      .map((category) => groceryProducts.find((product) => product.category_slug === category.slug))
      .filter(Boolean);
    const popularProducts = categoryProducts.slice(0, 8);
    const everydayProducts = categoryProducts.slice(8, 16);

    const suggestHtml = S.showSuggestions && S.searchQuery.trim()
      ? `<div class="search-suggest">
          ${S.searchSuggestions.length
            ? S.searchSuggestions.map((p) => `
              <div class="suggest-item" data-action="open-product" data-pid="${p.id}">
                <span style="font-size:1.35rem;">${esc(p.emoji)}</span>
                <div style="flex:1;min-width:0;">
                  <div class="bold small">${esc(p.name)}</div>
                  <div class="small muted">${esc(p.unit)} · ${money(p.selling_price)}</div>
                </div>
                <span class="badge-green">View</span>
              </div>
            `).join("")
            : `<div class="suggest-item muted small">No matching groceries found.</div>`}
        </div>`
      : "";

    return `
      ${renderHeader()}
      <main class="page-container">
        <div class="search-wrap">
          <form id="home-search-form" class="search-box">
            ${icon("search", 19)}
            <input id="global-search-input" type="search" placeholder="Search rice, atta, dal, snacks..." value="${esc(S.searchQuery)}" autocomplete="off" aria-label="Search groceries">
            ${S.searchQuery ? `<button type="button" class="small muted" data-action="clear-search">Clear</button>` : ""}
          </form>
          ${suggestHtml}
        </div>

        <div class="shortcut-row" aria-label="Quick category navigation">
          ${shortcuts.map((s) => `
            <button type="button" class="shortcut-pill" data-action="open-shortcut" data-cat="${esc(s.cat)}" data-deal="${esc(s.deal)}">
              ${esc(s.label)}
            </button>
          `).join("")}
        </div>

        <section class="hero-banner">
          <div class="hero-copy">
            <span class="hero-eyebrow">🎄 Christmas · 🪁 Sankranthi</span>
            <h1 class="hero-title">Festive feasts start fresh.</h1>
            <p class="hero-sub">Fresh groceries and festive favourites, all in one trolley.</p>
            <div class="hero-cta-row">
              <button type="button" class="hero-btn" data-action="open-shortcut" data-cat="all" data-deal="">Shop All Groceries</button>
              <button type="button" class="hero-btn" style="background:rgba(255,255,255,0.18);color:#fff;border:1px solid rgba(255,255,255,0.3);" data-action="nav" data-route="categories">Browse Categories</button>
            </div>
          </div>
          <div class="hero-art" aria-hidden="true">
            <div class="hero-art-tile">🥛</div>
            <div class="hero-art-tile">🪁</div>
            <div class="hero-art-tile">🍚</div>
            <div class="hero-art-tile">🎋</div>
            <div class="hero-art-tile">🪔</div>
            <div class="hero-art-tile">🍞</div>
          </div>
        </section>

        <div class="section-head">
          <div>
            <h2 class="section-title">Popular Groceries</h2>
            <p class="section-sub">Swipe sideways to browse items from your catalog.</p>
          </div>
          <button type="button" class="link-btn" data-action="open-shortcut" data-cat="all" data-deal="">Browse All →</button>
        </div>
        <div class="product-grid product-slider" role="region" aria-label="Popular groceries, swipe horizontally" tabindex="0">
          ${popularProducts.length
            ? popularProducts.map(renderProductCard).join("")
            : [1, 2, 3, 4].map(() => `<div class="skeleton"></div>`).join("")}
        </div>

        <div class="section-head">
          <div>
            <h2 class="section-title">Shop by Category</h2>
            <p class="section-sub">Everything your kitchen and home need.</p>
          </div>
          <button type="button" class="link-btn" data-action="nav" data-route="categories">View All →</button>
        </div>
        <div class="cat-grid">
          ${groceryCategories.map((c) => `
            <div class="cat-card" role="button" tabindex="0" data-action="open-shortcut" data-cat="${esc(c.slug)}" data-deal="">
              <div class="cat-icon-box" style="background:${esc(c.accent)}">${esc(c.icon)}</div>
              <div class="cat-label">${esc(c.name)}</div>
            </div>
          `).join("")}
        </div>

        <div class="section-head">
          <div>
            <h2 class="section-title">Everyday Essentials</h2>
            <p class="section-sub">Swipe sideways to browse everyday staples.</p>
          </div>
          <button type="button" class="link-btn" data-action="open-shortcut" data-cat="all" data-deal="">Browse All →</button>
        </div>
        <div class="product-grid product-slider" role="region" aria-label="Everyday essentials, swipe horizontally" tabindex="0">
          ${everydayProducts.map(renderProductCard).join("")}
        </div>
      </main>
    `;
  }

  function renderCategoriesPage() {
    return `
      ${renderSubHeader("Shop by Category")}
      <main class="page-container ${S.trolley.item_count > 0 ? "has-trolley-bar" : ""}">
        <p class="muted mb-2">Pick a category to explore fresh groceries and everyday essentials.</p>
        <div class="cat-grid">
          ${S.categories.map((c) => `
            <div class="cat-card" role="button" tabindex="0" data-action="open-shortcut" data-cat="${esc(c.slug)}" data-deal="">
              <div class="cat-icon-box" style="background:${esc(c.accent)}">${esc(c.icon)}</div>
              <div class="cat-label">${esc(c.name)}</div>
            </div>
          `).join("")}
        </div>
      </main>
    `;
  }

  function renderMeatStorePage() {
    return `
      ${renderHeader()}
      ${renderStoreSwitcher()}
      <main class="page-container ${S.trolley.item_count > 0 ? "has-trolley-bar" : ""}">
        <section class="meat-hero">
          <span class="hero-eyebrow">🍗 Hygienic Daily Cuts</span>
          <h1 style="font-size:1.65rem;font-weight:800;line-height:1.15;">Fresh Meat Store</h1>
          <p class="hero-sub" style="font-weight:700;">Fresh cuts, your way.</p>
          <p class="small" style="color:rgba(255,255,255,0.9);margin-top:6px;">Choose your meat. Customize your cut. Get it delivered.</p>
        </section>

        <div class="row-between row-wrap mb-2">
          <div>
            <h2 class="section-title" style="font-size:1.15rem;">A. Chicken</h2>
            <p class="section-sub">${S.products.length} fresh cuts available</p>
          </div>
          <select id="listing-sort-select" class="select" style="width:auto;min-height:38px;padding:4px 10px;font-size:0.84rem;" aria-label="Sort chicken cuts">
            <option value="featured" ${S.listingSort === "featured" ? "selected" : ""}>Featured</option>
            <option value="discount" ${S.listingSort === "discount" ? "selected" : ""}>Biggest Discount</option>
            <option value="price_asc" ${S.listingSort === "price_asc" ? "selected" : ""}>Price: Low to High</option>
            <option value="price_desc" ${S.listingSort === "price_desc" ? "selected" : ""}>Price: High to Low</option>
            <option value="name" ${S.listingSort === "name" ? "selected" : ""}>Name A–Z</option>
          </select>
        </div>

        ${S.loadingProducts
          ? `<div class="product-grid">${[1, 2, 3, 4].map(() => `<div class="skeleton"></div>`).join("")}</div>`
          : S.products.length
            ? `<div class="product-grid">${S.products.map(renderProductCard).join("")}</div>`
            : `<div class="empty-state">
                <div class="empty-icon">🍗</div>
                <h2>Fresh cuts are being stocked</h2>
                <p>Please check back shortly or browse everyday groceries.</p>
                <button type="button" class="btn" data-action="go-home">Back to Home</button>
              </div>`}
      </main>
    `;
  }

  function renderListingPage(titleOverride = null) {
    const title = titleOverride || S.listingTitle;
    return `
      ${renderSubHeader(title)}
      <main class="page-container ${S.trolley.item_count > 0 ? "has-trolley-bar" : ""}">
        <div class="row-between row-wrap mb-2">
          <div class="muted">${S.products.length} item${S.products.length === 1 ? "" : "s"}</div>
          <select id="listing-sort-select" class="select" style="width:auto;min-height:38px;padding:4px 10px;font-size:0.84rem;" aria-label="Sort products">
            <option value="featured" ${S.listingSort === "featured" ? "selected" : ""}>Featured</option>
            <option value="discount" ${S.listingSort === "discount" ? "selected" : ""}>Biggest Discount</option>
            <option value="price_asc" ${S.listingSort === "price_asc" ? "selected" : ""}>Price: Low to High</option>
            <option value="price_desc" ${S.listingSort === "price_desc" ? "selected" : ""}>Price: High to Low</option>
            <option value="name" ${S.listingSort === "name" ? "selected" : ""}>Name A–Z</option>
          </select>
        </div>
        ${S.loadingProducts
          ? `<div class="product-grid">${[1, 2, 3, 4].map(() => `<div class="skeleton"></div>`).join("")}</div>`
          : S.products.length
            ? `<div class="product-grid">${S.products.map(renderProductCard).join("")}</div>`
            : `<div class="empty-state">
                <div class="empty-icon">🔍</div>
                <h2>No groceries found</h2>
                <p>Try searching for milk, bread, onions, rice, or browse another category.</p>
                <button type="button" class="btn" data-action="go-home">Back to Home</button>
              </div>`}
      </main>
    `;
  }

  function renderProductDetail() {
    const p = S.selectedProduct;
    if (!p) {
      return `${renderSubHeader("Product Details")}<main class="page-container"><div class="skeleton"></div></main>`;
    }
    const variants = p.variants || [];
    const activeVar = variants.find((v) => v.id === S.selectedVariantId) || variants[0] || null;
    const price = activeVar ? activeVar.selling_price : p.selling_price;
    const mrp = activeVar ? activeVar.mrp : p.mrp;
    const savings = Math.max(0, mrp - price);
    const pct = mrp > 0 ? Math.round((savings / mrp) * 100) : 0;
    const stock = activeVar ? activeVar.stock : p.stock;
    const stockTracked = stock !== null && stock !== undefined && Number.isFinite(Number(stock));
    const vid = activeVar ? activeVar.id : null;
    const qty = getQtyInTrolley(p.id, vid);

    return `
      ${renderSubHeader(p.name)}
      <main class="page-container ${S.trolley.item_count > 0 ? "has-trolley-bar" : ""}">
        <div class="card detail-layout">
          <div class="detail-media">
            ${pct > 0 ? `<span class="prod-disc-badge" style="font-size:0.78rem;padding:5px 10px;">${pct}% OFF</span>` : ""}
            ${p.image_url ? `<img src="${esc(p.image_url)}" alt="${esc(p.name)}">` : `<span class="prod-emoji">${esc(p.emoji)}</span>`}
          </div>
          <div>
            ${p.brand ? `<span class="badge-green">${esc(p.brand)}</span>` : ""}
            <h1 class="deep mt-1" style="font-size:1.55rem;line-height:1.2;">${esc(p.name)}</h1>
            <p class="muted mt-1">${esc(p.description || "Freshly stocked everyday grocery essential.")}</p>

            ${variants.length ? `
              <div class="mt-2">
                <div class="small bold deep">Available Quantities</div>
                <div class="variant-row">
                  ${variants.map((v) => `
                    <button type="button" class="variant-chip ${activeVar && activeVar.id === v.id ? "active" : ""}" data-action="select-variant" data-vid="${v.id}">
                      <span class="bold small">${esc(v.unit_label)}</span>
                      <span class="deep bold">${money(v.selling_price)}</span>
                    </button>
                  `).join("")}
                </div>
              </div>
            ` : `<div class="muted mt-2">Quantity: <strong>${esc(p.unit)}</strong></div>`}

            <div class="row mt-3" style="align-items:baseline;gap:12px;">
              <span class="deep" style="font-size:1.75rem;font-weight:800;">${money(price)}</span>
              ${mrp > price ? `<span class="muted" style="text-decoration:line-through;font-size:1.05rem;">${money(mrp)}</span>` : ""}
              ${savings > 0 ? `<span class="badge-green">SAVE ${money(savings)}</span>` : ""}
            </div>

            <div class="small mt-1 ${!stockTracked || stock > 0 ? "deep" : "muted"} bold">
              ${!stockTracked ? "Stock availability is not tracked in this demo" : stock > 10 ? "In stock & ready to pack" : stock > 0 ? `Only ${stock} left in stock` : "Currently out of stock"}
            </div>

            <div class="mt-3">
              ${stockTracked && stock <= 0
                ? `<button type="button" class="btn btn-block btn-lg" disabled>Out of Stock</button>`
                : qty > 0
                  ? `<div class="row">
                      <div class="qty-control lg">
                        <button type="button" data-action="qty-dec" data-pid="${p.id}" data-vid="${vid ?? ""}">−</button>
                        <span>${qty}</span>
                        <button type="button" data-action="qty-inc" data-pid="${p.id}" data-vid="${vid ?? ""}">+</button>
                      </div>
                      <button type="button" class="btn btn-lg" style="flex:1;" data-action="go-trolley">View Trolley →</button>
                    </div>`
                  : `<button type="button" class="btn btn-block btn-lg" data-action="qty-add" data-pid="${p.id}" data-vid="${vid ?? ""}">Add to Trolley</button>`}
            </div>
          </div>
        </div>

        ${(p.related && p.related.length) ? `
          <div class="section-head"><h2 class="section-title">More in ${esc(p.category_name || "this aisle")}</h2></div>
          <div class="product-grid">${p.related.map(renderProductCard).join("")}</div>
        ` : ""}
      </main>
    `;
  }

  function renderTrolleyPage() {
    const tr = S.trolley;
    const b = tr.bill;
    if (!tr.items.length) {
      return `
        ${renderSubHeader("My Trolley")}
        <main class="page-container page-narrow">
          <div class="empty-state">
            <div class="empty-icon">🛒</div>
            <h2>Your trolley is empty</h2>
            <p>Browse the grocery categories to add items to your trolley.</p>
            <button type="button" class="btn" data-action="go-home">Start Shopping</button>
          </div>
        </main>
      `;
    }

    return `
      ${renderSubHeader(`My Trolley (${tr.item_count})`, `<button type="button" class="link-btn" data-action="clear-trolley">Clear</button>`)}
      <main class="page-container">
        <div class="two-col">
          <div class="stack-md">
            <div class="card">
              <h2 class="deep mb-1" style="font-size:1rem;">Trolley Items</h2>
              ${tr.items.map((it) => `
                <div class="trolley-item">
                  <div class="item-thumb">
                    ${it.image_url ? `<img src="${esc(it.image_url)}" alt="${esc(it.name)}">` : esc(it.emoji)}
                  </div>
                  <div style="flex:1;min-width:0;">
                    <div class="bold small">${esc(it.name)}</div>
                    <div class="small muted">${esc(it.unit)}</div>
                    <div class="row mt-1" style="gap:6px;">
                      <span class="bold deep">${money(it.line_total)}</span>
                      ${it.line_mrp > it.line_total ? `<span class="small muted" style="text-decoration:line-through;">${money(it.line_mrp)}</span>` : ""}
                    </div>
                    ${!it.available ? `<div class="small" style="color:var(--dt-err-text);font-weight:700;">Only ${it.stock} available — please adjust</div>` : ""}
                  </div>
                  <div class="stack-sm" style="align-items:flex-end;">
                    <div class="qty-control">
                      <button type="button" data-action="trolley-dec" data-tid="${it.id}" data-qty="${it.quantity}">−</button>
                      <span>${it.quantity}</span>
                      <button type="button" data-action="trolley-inc" data-tid="${it.id}" data-qty="${it.quantity}">+</button>
                    </div>
                    <button type="button" class="small muted" data-action="trolley-remove" data-tid="${it.id}" aria-label="Remove item">Remove</button>
                  </div>
                </div>
              `).join("")}
            </div>

            <button type="button" class="btn btn-outline btn-block" data-action="go-home">+ Add More Groceries</button>
          </div>

          <div class="stack-md sticky-col">
            <!-- Bill Summary -->
            <div class="card">
              <h2 class="deep mb-1" style="font-size:1rem;">Bill Summary</h2>
              <div class="bill-row"><span>Items subtotal</span><strong>${money(b.subtotal_selling)}</strong></div>
              ${b.product_discount > 0 ? `<div class="bill-row green"><span>Product Discounts</span><strong>− ${money(b.product_discount)}</strong></div>` : ""}
              <div class="bill-row bill-total"><span>${S.guest ? "Items total" : "To Pay (COD)"}</span><span>${money(b.final_amount)}</span></div>
              ${b.total_savings > 0 ? `<div class="savings-banner">You are saving ${money(b.total_savings)} on this trolley!</div>` : ""}
              <button type="button" class="btn btn-block btn-lg mt-2" data-action="${S.guest ? "start-checkout-login" : "go-checkout"}" ${tr.has_unavailable ? "disabled" : ""}>
                ${S.guest ? "Log in or Sign up to continue →" : "Proceed to Checkout →"}
              </button>
              ${S.guest ? `<p class="small muted text-center mt-1">Your trolley will be saved when you sign in.</p>` : ""}
            </div>
          </div>
        </div>
      </main>
    `;
  }

  function renderAddressesPage() {
    const editing = S.addresses.find((a) => a.id === S.editingAddressId) || null;
    const formOpen = S.addressFormOpen || S.addresses.length === 0;
    const curLabel = editing ? editing.label : "Home";

    const formHtml = `
      <div class="card">
        <div class="row-between mb-2">
          <h2 class="deep" style="font-size:1.05rem;">${editing ? "Edit Delivery Address" : "Add New Address"}</h2>
          ${S.addresses.length ? `<button type="button" class="link-btn" data-action="close-addr-form">Cancel</button>` : ""}
        </div>
        ${S.addressError ? `<div class="error-box">${esc(S.addressError)}</div>` : ""}
        <form id="address-form">
          <div class="field">
            <label>Address Type</label>
            <div class="type-pills">
              ${["Home", "Work", "Other"].map((t) => `
                <button type="button" class="type-pill ${curLabel === t ? "active" : ""}" data-addr-type="${t}">${t}</button>
              `).join("")}
            </div>
            <input type="hidden" id="addr-label" value="${esc(curLabel)}">
          </div>
          <div class="form-grid-2">
            <div class="field">
              <label for="addr-name">Full Name *</label>
              <input id="addr-name" class="input" required value="${esc(editing ? editing.full_name : (S.user?.name || ""))}">
            </div>
            <div class="field">
              <label for="addr-mobile">Mobile Number *</label>
              <input id="addr-mobile" class="input" type="tel" maxlength="10" required value="${esc(editing ? editing.mobile : (S.user?.mobile || ""))}">
            </div>
          </div>
          <div class="form-grid-2">
            <div class="field">
              <label for="addr-house">House / Flat No. *</label>
              <input id="addr-house" class="input" required placeholder="Flat 302" value="${esc(editing ? editing.house_no : "")}">
            </div>
            <div class="field">
              <label for="addr-building">Building / Apartment</label>
              <input id="addr-building" class="input" placeholder="Green Meadows Residency" value="${esc(editing ? editing.building : "")}">
            </div>
          </div>
          <div class="field">
            <label for="addr-street">Street / Locality *</label>
            <input id="addr-street" class="input" required placeholder="Madhapur Main Road" value="${esc(editing ? editing.street : "")}">
          </div>
          <div class="form-grid-2">
            <div class="field">
              <label for="addr-city">City *</label>
              <input id="addr-city" class="input" required placeholder="Hyderabad" value="${esc(editing ? editing.city : "")}">
            </div>
            <div class="field">
              <label for="addr-state">State *</label>
              <input id="addr-state" class="input" required placeholder="Telangana" value="${esc(editing ? editing.state : "")}">
            </div>
          </div>
          <div class="form-grid-2">
            <div class="field">
              <label for="addr-pin">PIN Code *</label>
              <input id="addr-pin" class="input" inputmode="numeric" maxlength="6" required placeholder="500081" value="${esc(editing ? editing.pincode : "")}">
            </div>
            <div class="field">
              <label style="display:flex;align-items:center;gap:8px;margin-top:26px;">
                <input type="checkbox" id="addr-default" ${editing ? (editing.is_default ? "checked" : "") : "checked"}>
                Set as default address
              </label>
            </div>
          </div>
          <div class="field">
            <label for="addr-inst">Additional Delivery Instructions</label>
            <textarea id="addr-inst" class="textarea" placeholder="Call on arrival, leave with security desk, etc.">${esc(editing ? editing.instructions : "")}</textarea>
          </div>
          <button type="submit" class="btn btn-block">${editing ? "Save Changes" : "Save Address"}</button>
        </form>
      </div>
    `;

    return `
      ${renderSubHeader("Delivery Addresses", `<button type="button" class="btn btn-sm" data-action="open-addr-form">+ Add New</button>`)}
      <main class="page-container page-narrow stack-md">
        ${formOpen ? formHtml : ""}
        ${S.addresses.map((a) => {
          const isActive = S.user && S.user.active_address_id === a.id;
          return `
            <div class="card ${isActive ? "selected-card" : ""}">
              <div class="row-between">
                <div class="row-wrap">
                  <span class="badge-green">${esc(a.label)}</span>
                  ${a.is_default ? `<span class="badge-green badge-soft">Default</span>` : ""}
                  ${isActive ? `<span class="badge-green badge-solid">Selected</span>` : ""}
                </div>
                <button type="button" class="small deep bold" data-action="edit-addr" data-aid="${a.id}">Edit</button>
              </div>
              <div class="bold mt-1">${esc(a.full_name)} · +91 ${esc(a.mobile)}</div>
              <p class="muted small mt-1">
                ${esc(a.house_no)}${a.building ? ", " + esc(a.building) : ""}, ${esc(a.street)}, ${esc(a.city)}, ${esc(a.state)} - ${esc(a.pincode)}
              </p>
              ${a.instructions ? `<p class="small muted mt-1">Note: ${esc(a.instructions)}</p>` : ""}
              <div class="row-wrap mt-2">
                ${!isActive ? `<button type="button" class="btn btn-sm" data-action="select-addr" data-aid="${a.id}">Deliver Here</button>` : ""}
                ${!a.is_default ? `<button type="button" class="btn btn-sm btn-outline" data-action="default-addr" data-aid="${a.id}">Set Default</button>` : ""}
                <button type="button" class="btn btn-sm btn-danger-soft" data-action="delete-addr" data-aid="${a.id}">Delete</button>
              </div>
            </div>
          `;
        }).join("")}
      </main>
    `;
  }

  function renderCheckoutPage() {
    const tr = S.trolley;
    const b = tr.bill;
    const addr = S.user && S.user.active_address;

    return `
      ${renderSubHeader("Checkout")}
      <main class="page-container">
        <div class="two-col">
          <div class="stack-md">
            <div class="card">
              <div class="row-between">
                <h2 class="deep" style="font-size:1rem;">Delivery Address</h2>
                <button type="button" class="link-btn" data-action="go-addresses">${addr ? "Change" : "+ Add Address"}</button>
              </div>
              ${addr ? `
                <div class="mt-1">
                  <span class="badge-green">${esc(addr.label)}</span>
                  <div class="bold mt-1">${esc(addr.full_name)} · +91 ${esc(addr.mobile)}</div>
                  <p class="muted small">${esc(addr.house_no)}${addr.building ? ", " + esc(addr.building) : ""}, ${esc(addr.street)}, ${esc(addr.city)}, ${esc(addr.state)} - ${esc(addr.pincode)}</p>
                </div>
              ` : `<div class="error-box mt-1">Please add or select a delivery address to place your order.</div>`}
            </div>

            <div class="card">
              <h2 class="deep mb-1" style="font-size:1rem;">Order Items (${tr.item_count})</h2>
              ${tr.items.map((it) => `
                <div class="row-between small" style="padding:6px 0;border-bottom:1px solid var(--dt-mint-soft);">
                  <span>${esc(it.emoji)} <strong>${esc(it.name)}</strong> (${esc(it.unit)}) × ${it.quantity}</span>
                  <strong>${money(it.line_total)}</strong>
                </div>
              `).join("")}
            </div>

            <div class="card selected-card">
              <h2 class="deep mb-1" style="font-size:1rem;">Payment Method</h2>
              <div class="row-between">
                <div>
                  <div class="bold deep">Cash on Delivery</div>
                  <div class="small muted">Pay cash when your order is delivered to your doorstep.</div>
                </div>
                <span class="badge-green badge-solid">${icon("check", 14)} Selected</span>
              </div>
            </div>
          </div>

          <div class="card sticky-col">
            <h2 class="deep mb-1" style="font-size:1rem;">Order Summary</h2>
            <div class="bill-row"><span>Subtotal (${tr.item_count} items)</span><strong>${money(b.subtotal_selling)}</strong></div>
            ${b.product_discount > 0 ? `<div class="bill-row green"><span>Product Discounts</span><strong>− ${money(b.product_discount)}</strong></div>` : ""}
            <div class="bill-row bill-total"><span>Total Payable (COD)</span><span>${money(b.final_amount)}</span></div>
            ${S.checkoutError ? `<div class="error-box">${esc(S.checkoutError)}</div>` : ""}
            <button type="button" class="btn btn-block btn-lg mt-2" data-action="place-order" ${S.placingOrder || !addr || !tr.items.length ? "disabled" : ""}>
              ${S.placingOrder ? "Placing Order…" : "PLACE ORDER"}
            </button>
          </div>
        </div>
      </main>
    `;
  }

  function renderConfirmPage() {
    const o = S.confirmedOrder;
    if (!o) return `${renderSubHeader("Order Confirmation")}<main class="page-container page-narrow"><button class="btn" data-action="go-home">Back to Home</button></main>`;
    const support = S.config.support_phone;
    return `
      <main class="page-container page-narrow" style="padding-top:34px;">
        <div class="card text-center" style="padding:28px 20px;">
          <div class="confirm-check">${icon("check", 42)}</div>
          <h1 class="deep" style="font-size:1.55rem;">Order Confirmed!</h1>
          <p class="muted mt-1">Your groceries are on their way!</p>
          <div class="mt-2"><span class="badge-green" style="font-size:0.86rem;padding:6px 12px;">Order ID: ${esc(o.order_number)}</span></div>
          <div class="small muted mt-1">${formatDate(o.created_at)}</div>
          <div class="delivery-estimate mt-2" role="status">
            <span class="delivery-estimate-icon" aria-hidden="true">🎄</span>
            <span><strong>Sit back and relax!</strong><br>Your order should arrive in 45 minutes, by <strong>${formatDeliveryTime(o.created_at)}</strong>.</span>
          </div>

          <div class="mt-3" style="text-align:left;background:var(--dt-mint-soft);padding:14px;border-radius:14px;border:1px solid var(--dt-border);">
            <div class="row-between small"><span>Payment Method</span><strong class="deep">Cash on Delivery</strong></div>
            <div class="row-between small mt-1"><span>Total Payable</span><strong class="deep" style="font-size:1.05rem;">${money(o.final_amount)}</strong></div>
            <div class="small mt-2">
              <strong>Delivery Address:</strong><br>
              <span class="muted">${esc(o.address.full_name)} — ${esc(o.address.house_no)}, ${esc(o.address.street)}, ${esc(o.address.city)} - ${esc(o.address.pincode)}</span>
            </div>
            <div class="small mt-2">
              <strong>Items (${o.items.reduce((s, i) => s + i.quantity, 0)}):</strong>
              ${o.items.map((i) => `<div class="row-between muted mt-1"><span>${esc(i.product_name)} × ${i.quantity}</span><span>${money(i.line_total)}</span></div>`).join("")}
            </div>
          </div>

          <div class="stack-sm mt-3">
            <button type="button" class="btn btn-block" data-action="open-order" data-oid="${o.id}">View Order Details</button>
            ${support ? `<a class="btn btn-outline btn-block" href="tel:${esc(support)}">${icon("phone", 16)} Call for Assistance</a>` : ""}
            <button type="button" class="btn btn-soft btn-block" data-action="go-home">Back to Home</button>
          </div>
        </div>
      </main>
    `;
  }

  function renderOrdersPage() {
    return `
      ${renderSubHeader("Order History")}
      <main class="page-container page-narrow stack-md ${S.trolley.item_count > 0 ? "has-trolley-bar" : ""}">
        ${S.orders.length
          ? S.orders.map((o) => {
            const qty = o.items.reduce((s, i) => s + i.quantity, 0);
            return `
              <div class="card card-clickable" data-action="open-order" data-oid="${o.id}">
                <div class="row-between">
                  <strong class="deep">${esc(o.order_number)}</strong>
                  <span class="status-badge status-${esc(o.status)}">${esc(o.status)}</span>
                </div>
                <div class="small muted mt-1">${formatDate(o.created_at)}</div>
                <div class="row-between mt-2">
                  <span class="small">${qty} item${qty === 1 ? "" : "s"} · Cash on Delivery</span>
                  <strong class="deep">${money(o.final_amount)}</strong>
                </div>
              </div>
            `;
          }).join("")
          : `<div class="empty-state">
              <div class="empty-icon">📦</div>
              <h2>No orders yet</h2>
              <p>Your completed grocery orders will appear here.</p>
              <button type="button" class="btn" data-action="go-home">Browse Groceries</button>
            </div>`}
      </main>
    `;
  }

  function renderOrderDetailPage() {
    const o = S.selectedOrder;
    if (!o) return `${renderSubHeader("Order Details")}<main class="page-container page-narrow"><div class="skeleton"></div></main>`;
    const steps = ["Order Placed", "Confirmed", "Preparing", "Out for Delivery", "Delivered"];
    const stepIdx = steps.indexOf(o.status);
    const support = S.config.support_phone;

    return `
      ${renderSubHeader(`Order ${o.order_number}`)}
      <main class="page-container page-narrow stack-md ${S.trolley.item_count > 0 ? "has-trolley-bar" : ""}">
        <div class="card">
          <div class="row-between">
            <div>
              <div class="bold deep">${esc(o.order_number)}</div>
              <div class="small muted">${formatDate(o.created_at)}</div>
            </div>
            <span class="status-badge status-${esc(o.status)}">${esc(o.status)}</span>
          </div>
          ${o.status !== "Cancelled" ? `
            <div class="timeline">
              ${steps.map((s, idx) => `
                <div class="tl-step ${idx <= stepIdx ? "done" : ""}">
                  <div class="tl-dot">${idx <= stepIdx ? "✓" : idx + 1}</div>
                  <span>${esc(s)}</span>
                </div>
              `).join("")}
            </div>
          ` : `<div class="error-box mt-2">This order was cancelled.</div>`}
          <div class="row-wrap mt-2">
            ${o.delivery_person_phone ? `<a class="btn btn-sm" href="tel:${esc(o.delivery_person_phone)}">${icon("phone", 14)} Call Delivery Person${o.delivery_person_name ? " (" + esc(o.delivery_person_name) + ")" : ""}</a>` : ""}
            ${support ? `<a class="btn btn-sm btn-outline" href="tel:${esc(support)}">${icon("phone", 14)} Contact Support</a>` : ""}
            <button type="button" class="btn btn-sm btn-soft" data-action="reorder" data-oid="${o.id}">Reorder Available Items</button>
          </div>
        </div>

        <div class="card">
          <h2 class="deep mb-1" style="font-size:1rem;">Delivery Address</h2>
          <div class="bold small">${esc(o.address.full_name)} · +91 ${esc(o.address.mobile)}</div>
          <p class="muted small">${esc(o.address.house_no)}${o.address.building ? ", " + esc(o.address.building) : ""}, ${esc(o.address.street)}, ${esc(o.address.city)}, ${esc(o.address.state)} - ${esc(o.address.pincode)}</p>
        </div>

        <div class="card">
          <h2 class="deep mb-1" style="font-size:1rem;">Ordered Items</h2>
          ${o.items.map((it) => `
            <div class="row-between small" style="padding:7px 0;border-bottom:1px solid var(--dt-mint-soft);">
              <span>${esc(it.emoji)} <strong>${esc(it.product_name)}</strong> (${esc(it.unit)}) × ${it.quantity}</span>
              <strong>${money(it.line_total)}</strong>
            </div>
          `).join("")}
          <div class="bill-row mt-2"><span>Payment Method</span><strong>Cash on Delivery</strong></div>
          <div class="bill-row bill-total"><span>Total Payable</span><span>${money(o.final_amount)}</span></div>
        </div>
      </main>
    `;
  }

  function renderProfilePage() {
    const u = S.user;
    const support = S.config.support_phone;
    return `
      ${renderSubHeader("My Profile")}
      <main class="page-container page-narrow stack-md ${S.trolley.item_count > 0 ? "has-trolley-bar" : ""}">
        <div class="card">
          <div class="row">
            <div class="brand-icon" style="width:52px;height:52px;font-size:1.2rem;font-weight:800;">
              ${esc((u.name || "DT").trim().slice(0, 2).toUpperCase())}
            </div>
            <div style="flex:1;">
              <div class="bold deep" style="font-size:1.05rem;">${esc(u.name || "DailyTrolly Shopper")}</div>
              <div class="small muted">+91 ${esc(u.mobile)}</div>
            </div>
          </div>
          <form id="profile-update-form" class="row mt-2" style="gap:8px;">
            <input id="profile-name-input" class="input" placeholder="Update your full name" value="${esc(u.name || "")}" required>
            <button type="submit" class="btn btn-sm" style="min-height:44px;">Save</button>
          </form>
        </div>

        <div class="menu-list">
          <button type="button" class="menu-row" data-action="go-addresses"><span>Saved Addresses</span>${icon("chev", 16)}</button>
          <button type="button" class="menu-row" data-action="nav" data-route="orders"><span>Order History</span>${icon("chev", 16)}</button>
          <button type="button" class="menu-row" data-action="go-trolley"><span>My Trolley (${S.trolley.item_count})</span>${icon("chev", 16)}</button>
          ${support ? `<a class="menu-row" href="tel:${esc(support)}"><span>Contact Support (${esc(support)})</span>${icon("phone", 16)}</a>` : `<div class="menu-row" style="cursor:default;"><span class="muted">Support line not configured yet</span></div>`}
          <button type="button" class="menu-row" data-action="open-terms"><span>Terms &amp; Conditions</span>${icon("chev", 16)}</button>
          <button type="button" class="menu-row" data-action="open-privacy"><span>Privacy Policy</span>${icon("chev", 16)}</button>
          ${u.role === "admin" ? `<button type="button" class="menu-row" style="background:var(--dt-mint);border-color:var(--dt-primary);" data-action="nav" data-route="admin"><span class="bold deep">${icon("shield", 16)} Admin Dashboard</span>${icon("chev", 16)}</button>` : ""}
          <button type="button" class="menu-row" data-action="logout"><span class="bold" style="color:var(--dt-err-text);">${icon("logout", 16)} Logout</span></button>
        </div>
      </main>
    `;
  }

  function renderAdminPage() {
    const ov = S.adminOverview || { products_total: 0, active_deals: 0, orders_total: 0, revenue_cod: 0 };
    return `
      ${renderSubHeader("DailyTrolly Admin", `<button type="button" class="btn btn-sm" data-action="admin-new-product">+ Add Product</button>`)}
      <main class="page-container">
        <div class="stat-grid">
          <div class="stat-card"><div class="stat-label">Total Products</div><div class="stat-value">${ov.products_total}</div></div>
          <div class="stat-card"><div class="stat-label">Active Deals</div><div class="stat-value">${ov.active_deals}</div></div>
          <div class="stat-card"><div class="stat-label">Orders</div><div class="stat-value">${ov.orders_total}</div></div>
          <div class="stat-card"><div class="stat-label">COD Value</div><div class="stat-value">${money(ov.revenue_cod)}</div></div>
        </div>
        <div class="admin-tabs">
          <button type="button" class="shortcut-pill ${S.adminTab === "products" ? "active" : ""}" data-action="admin-tab" data-tab="products">Products (${S.adminProducts.length})</button>
          <button type="button" class="shortcut-pill ${S.adminTab === "orders" ? "active" : ""}" data-action="admin-tab" data-tab="orders">Orders (${S.adminOrders.length})</button>
        </div>
        ${S.adminTab === "products" ? `
          <div class="stack-sm">
            ${S.adminProducts.map((p) => `
              <div class="card row-between row-wrap">
                <div class="row" style="min-width:200px;">
                  <div class="item-thumb" style="width:46px;height:46px;font-size:1.4rem;">
                    ${p.image_url ? `<img src="${esc(p.image_url)}" alt="">` : esc(p.emoji)}
                  </div>
                  <div>
                    <div class="bold small">${esc(p.name)} ${p.is_deal ? '<span class="badge-green">Deal</span>' : ""} ${!p.is_active ? '<span class="badge-green badge-soft">Disabled</span>' : ""}</div>
                    <div class="small muted">${esc(p.section || p.unit)} · ${money(p.selling_price)} · ${p.stock == null ? "Stock not tracked" : `Stock: ${p.stock}`}</div>
                  </div>
                </div>
                <button type="button" class="btn btn-sm btn-outline" data-action="admin-edit-product" data-pid="${p.id}">Edit</button>
              </div>
            `).join("")}
          </div>
        ` : `
          <div class="stack-sm">
            ${S.adminOrders.length ? S.adminOrders.map((o) => `
              <div class="card">
                <div class="row-between row-wrap">
                  <div>
                    <strong class="deep">${esc(o.order_number)}</strong> · <span class="small muted">${esc(o.customer_name)} (+91 ${esc(o.customer_mobile)})</span>
                    <div class="small muted">${money(o.final_amount)} COD · ${formatDate(o.created_at)}</div>
                  </div>
                  <span class="status-badge status-${esc(o.status)}">${esc(o.status)}</span>
                </div>
                <form class="admin-order-form form-grid-2 mt-2" data-oid="${o.id}">
                  <select name="status" class="select">
                    ${["Order Placed", "Confirmed", "Preparing", "Out for Delivery", "Delivered", "Cancelled"].map((st) => `<option value="${st}" ${o.status === st ? "selected" : ""}>${st}</option>`).join("")}
                  </select>
                  <div class="row" style="gap:6px;">
                    <input name="delivery_person_phone" class="input" placeholder="Delivery phone (optional)" value="${esc(o.delivery_person_phone || "")}">
                    <button type="submit" class="btn btn-sm" style="min-height:44px;">Update</button>
                  </div>
                </form>
              </div>
            `).join("") : `<div class="empty-state"><p>No customer orders yet.</p></div>`}
          </div>
        `}
      </main>
    `;
  }

  // ---------- Sheets ----------
  function renderSheet() {
    const root = document.getElementById("sheet-root");
    if (!root) return;
    if (!S.sheet) {
      root.innerHTML = "";
      return;
    }

    let inner = "";
    if (S.sheet === "notifications") {
      inner = `
        <div class="row-between mb-2">
          <h2 class="deep">Notifications</h2>
          <button type="button" class="link-btn" data-action="close-sheet">Close</button>
        </div>
        ${S.notifications.length
          ? S.notifications.map((n) => `
            <div class="card mb-1" style="background:${n.is_read ? "#fff" : "var(--dt-mint-soft)"};">
              <div class="bold small deep">${esc(n.title)}</div>
              <div class="small muted mt-1">${esc(n.message)}</div>
              <div class="small muted mt-1" style="font-size:0.7rem;">${formatDate(n.created_at)}</div>
            </div>
          `).join("")
          : `<p class="muted text-center">No notifications right now.</p>`}
      `;
    } else if (S.sheet === "terms") {
      inner = `
        <div class="row-between mb-2"><h2 class="deep">Terms &amp; Conditions</h2><button type="button" class="link-btn" data-action="close-sheet">Close</button></div>
        <p class="small muted">Welcome to DailyTrolly. All grocery prices, stock availability, and discounts are verified by our server before order confirmation. Orders are placed strictly using Cash on Delivery (COD). Please ensure your delivery address and phone number are accurate.</p>
      `;
    } else if (S.sheet === "privacy") {
      inner = `
        <div class="row-between mb-2"><h2 class="deep">Privacy Policy</h2><button type="button" class="link-btn" data-action="close-sheet">Close</button></div>
        <p class="small muted">DailyTrolly stores only your mobile number, optional profile name, saved delivery addresses, trolley selections, and order history to fulfil your grocery deliveries securely. We never share your account data with other shoppers.</p>
      `;
    } else if (S.sheet === "admin-product") {
      const p = S.editingProduct;
      inner = `
        <div class="row-between mb-2">
          <h2 class="deep">${p ? "Edit Product" : "Add Product"}</h2>
          <button type="button" class="link-btn" data-action="close-sheet">Close</button>
        </div>
        <form id="admin-product-form">
          <div class="field"><label>Name *</label><input name="name" class="input" required value="${esc(p ? p.name : "")}"></div>
          <div class="form-grid-2">
            <div class="field"><label>Brand</label><input name="brand" class="input" value="${esc(p ? p.brand : "")}"></div>
            <div class="field"><label>Category *</label>
              <select name="category_slug" class="select">
                ${S.categories.map((c) => `<option value="${esc(c.slug)}" ${p && p.category_slug === c.slug ? "selected" : ""}>${esc(c.name)}</option>`).join("")}
              </select>
            </div>
          </div>
          <div class="form-grid-2">
            <div class="field"><label>Unit (e.g. 500 ml) *</label><input name="unit" class="input" required value="${esc(p ? p.unit : "")}"></div>
            <div class="field"><label>Emoji Icon</label><input name="emoji" class="input" value="${esc(p ? p.emoji : "🛒")}"></div>
          </div>
          <div class="form-grid-2">
            <div class="field"><label>MRP (₹) *</label><input name="mrp" type="number" step="0.01" class="input" required value="${esc(p ? p.mrp : "")}"></div>
            <div class="field"><label>Selling Price (₹) *</label><input name="selling_price" type="number" step="0.01" class="input" required value="${esc(p ? p.selling_price : "")}"></div>
          </div>
          <div class="field"><label>Stock *</label><input name="stock" type="number" class="input" required value="${esc(p ? p.stock : 50)}"></div>
          <div class="field"><label>Description</label><textarea name="description" class="textarea">${esc(p ? p.description : "")}</textarea></div>
          <div class="field">
            <label>Upload Product Image (optional)</label>
            <input id="admin-image-file" type="file" accept="image/png,image/jpeg,image/webp,image/gif" class="input">
            ${S.adminUploadedImage || (p && p.image_url) ? `<div class="small deep mt-1">Image ready: ${esc(S.adminUploadedImage || p.image_url)}</div>` : ""}
          </div>
          <div class="row-wrap mb-2">
            <label class="row small"><input type="checkbox" name="is_deal" ${p && p.is_deal ? "checked" : ""}> Today's Deal</label>
            <label class="row small"><input type="checkbox" name="is_active" ${!p || p.is_active ? "checked" : ""}> Active</label>
          </div>
          <button type="submit" class="btn btn-block">${p ? "Update Product" : "Create Product"}</button>
        </form>
      `;
    }

    root.innerHTML = `<div class="sheet-backdrop" data-action="close-sheet"><div class="sheet-panel" data-stop="true">${inner}</div></div>`;
  }

  // ---------- Main Render ----------
  function render() {
    const app = document.getElementById("app");
    if (!app) return;

    if (!S.authLoaded) {
      app.innerHTML = `<div class="auth-screen"><div class="card text-center">${brandLogo(true)}<p class="muted mt-2">Loading DailyTrolly…</p></div></div>`;
      return;
    }

    if (!S.user && !S.guest) {
      app.innerHTML = renderAuthScreen();
      renderSheet();
      return;
    }

    let html = "";
    switch (S.route) {
      case "home": html = renderHome(); break;
      case "categories": html = renderCategoriesPage(); break;
      case "deals": html = renderListingPage("All Groceries"); break;
      case "meat-store": html = renderMeatStorePage(); break;
      case "listing": html = renderListingPage(); break;
      case "product": html = renderProductDetail(); break;
      case "trolley": html = renderTrolleyPage(); break;
      case "addresses": html = renderAddressesPage(); break;
      case "checkout": html = renderCheckoutPage(); break;
      case "confirm": html = renderConfirmPage(); break;
      case "orders": html = renderOrdersPage(); break;
      case "order-detail": html = renderOrderDetailPage(); break;
      case "profile": html = renderProfilePage(); break;
      case "admin": html = renderAdminPage(); break;
      default: html = renderHome();
    }

    const showNav = !["checkout", "confirm", "admin"].includes(S.route);
    app.innerHTML = html + renderFloatingTrolley() + (showNav ? renderBottomNav() : "");
    renderSheet();
  }

  // ---------- Global Event Delegation ----------
  document.addEventListener("click", async (e) => {
    const stop = e.target.closest("[data-stop]");
    if (stop && e.target.closest("[data-action]") === null) return;

    const addrTypeBtn = e.target.closest("[data-addr-type]");
    if (addrTypeBtn) {
      document.querySelectorAll("[data-addr-type]").forEach((b) => b.classList.remove("active"));
      addrTypeBtn.classList.add("active");
      const hidden = document.getElementById("addr-label");
      if (hidden) hidden.value = addrTypeBtn.dataset.addrType;
      return;
    }

    const el = e.target.closest("[data-action]");
    if (!el) return;
    if (el.classList.contains("sheet-backdrop") && e.target !== el) return;

    const action = el.dataset.action;
    if (action === "open-terms" || action === "open-privacy") e.preventDefault();

    try {
      switch (action) {
        case "go-home": navigate("home"); break;
        case "go-back": goBack(); break;
        case "nav":
          if (S.guest && ["orders", "profile"].includes(el.dataset.route)) startLogin(el.dataset.route);
          else if (el.dataset.route === "listing") navigate("listing", { category: "all" });
          else navigate(el.dataset.route);
          break;
        case "go-trolley": navigate("trolley"); break;
        case "go-addresses":
          if (S.guest) startLogin("addresses");
          else navigate("addresses");
          break;
        case "go-profile":
          if (S.guest) startLogin("profile");
          else navigate("profile");
          break;
        case "go-checkout":
          if (S.guest) startLogin("checkout");
          else navigate("checkout");
          break;
        case "start-checkout-login":
          startLogin("checkout");
          break;
        case "continue-as-guest":
          continueAsGuest();
          break;
        case "open-product": navigate("product", { id: Number(el.dataset.pid) }); break;
        case "open-order": navigate("order-detail", { id: Number(el.dataset.oid) }); break;
        case "switch-store":
          if (el.dataset.store === "meat") {
            S.activeStore = "meat";
            navigate("meat-store", {}, true);
          } else {
            S.activeStore = "groceries";
            navigate("home", {}, true);
          }
          break;
        case "open-shortcut":
          if (el.dataset.cat === "meat-store") {
            navigate("meat-store");
          } else {
            navigate("listing", { category: el.dataset.cat, deal: Boolean(el.dataset.deal), q: "" });
          }
          break;
        case "clear-search":
          S.searchQuery = "";
          S.searchSuggestions = [];
          S.showSuggestions = false;
          render();
          break;
        case "select-variant":
          S.selectedVariantId = Number(el.dataset.vid);
          render();
          break;
        case "qty-add":
        case "qty-inc":
          await updateTrolleyQty(Number(el.dataset.pid), 1, el.dataset.vid ? Number(el.dataset.vid) : null);
          break;
        case "qty-dec":
          await updateTrolleyQty(Number(el.dataset.pid), -1, el.dataset.vid ? Number(el.dataset.vid) : null);
          break;
        case "trolley-inc": {
          const d = await api(`/api/trolley/items/${el.dataset.tid}`, {
            method: "PATCH",
            body: { quantity: Number(el.dataset.qty) + 1 },
          });
          S.trolley = d;
          render();
          break;
        }
        case "trolley-dec": {
          const d = await api(`/api/trolley/items/${el.dataset.tid}`, {
            method: "PATCH",
            body: { quantity: Number(el.dataset.qty) - 1 },
          });
          S.trolley = d;
          render();
          break;
        }
        case "trolley-remove":
          await removeTrolleyItem(Number(el.dataset.tid));
          break;
        case "clear-trolley":
          await clearTrolley();
          break;
        case "open-addr-form":
          S.editingAddressId = null;
          S.addressFormOpen = true;
          S.addressError = "";
          render();
          break;
        case "close-addr-form":
          S.editingAddressId = null;
          S.addressFormOpen = false;
          render();
          break;
        case "edit-addr":
          S.editingAddressId = Number(el.dataset.aid);
          S.addressFormOpen = true;
          S.addressError = "";
          render();
          break;
        case "select-addr": {
          const d = await api(`/api/addresses/${el.dataset.aid}/select`, { method: "POST" });
          if (S.user) {
            S.user.active_address_id = Number(el.dataset.aid);
            S.user.active_address = d.active_address;
          }
          showToast("Delivery address selected");
          render();
          break;
        }
        case "default-addr":
          await api(`/api/addresses/${el.dataset.aid}/default`, { method: "POST" });
          await fetchAddresses();
          showToast("Default address updated");
          break;
        case "delete-addr":
          await api(`/api/addresses/${el.dataset.aid}`, { method: "DELETE" });
          await fetchAddresses();
          showToast("Address deleted");
          break;
        case "place-order":
          await placeOrder();
          break;
        case "reorder": {
          const d = await api(`/api/orders/${el.dataset.oid}/reorder`, { method: "POST" });
          S.trolley = d;
          if (d.unavailable_items && d.unavailable_items.length) {
            showToast(`Added available items. Unavailable: ${d.unavailable_items.join(", ")}`);
          } else {
            showToast("Items added to your trolley!");
          }
          navigate("trolley");
          break;
        }
        case "edit-mobile":
          S.authStep = "phone";
          S.authError = "";
          render();
          break;
        case "resend-otp":
          if (S.authCountdown <= 0) await requestOtp(S.authMobile);
          break;
        case "logout":
          await logout();
          break;
        case "open-notifications":
          S.sheet = "notifications";
          await fetchNotifications();
          await api("/api/notifications/read-all", { method: "POST" });
          if (S.user) S.user.unread_notifications = 0;
          render();
          break;
        case "open-terms":
          S.sheet = "terms";
          renderSheet();
          break;
        case "open-privacy":
          S.sheet = "privacy";
          renderSheet();
          break;
        case "close-sheet":
          S.sheet = null;
          S.editingProduct = null;
          S.adminUploadedImage = "";
          renderSheet();
          break;
        case "admin-tab":
          S.adminTab = el.dataset.tab;
          render();
          break;
        case "admin-new-product":
          S.editingProduct = null;
          S.adminUploadedImage = "";
          S.sheet = "admin-product";
          renderSheet();
          break;
        case "admin-edit-product":
          S.editingProduct = S.adminProducts.find((p) => p.id === Number(el.dataset.pid)) || null;
          S.adminUploadedImage = "";
          S.sheet = "admin-product";
          renderSheet();
          break;
      }
    } catch (err) {
      showToast(err.message);
    }
  });

  async function placeOrder() {
    S.placingOrder = true;
    S.checkoutError = "";
    render();
    try {
      const d = await api("/api/orders", {
        method: "POST",
        body: {
          address_id: S.user.active_address_id,
          payment_method: "COD",
        },
      });
      S.confirmedOrder = d.order;
      S.trolley = { items: [], item_count: 0, unique_count: 0, bill: { total_mrp: 0, subtotal_selling: 0, product_discount: 0, delivery_fee: 0, handling_fee: 0, final_amount: 0, total_savings: 0 } };
      navigate("confirm", {}, true);
    } catch (err) {
      S.checkoutError = err.message;
    } finally {
      S.placingOrder = false;
      render();
    }
  }

  // ---------- Form Submissions ----------
  document.addEventListener("submit", async (e) => {
    const form = e.target;
    if (form.id === "phone-login-form") {
      e.preventDefault();
      const val = document.getElementById("mobile-input").value.trim();
      await requestOtp(val);
    } else if (form.id === "otp-verify-form") {
      e.preventDefault();
      await verifyOtp();
    } else if (form.id === "home-search-form") {
      e.preventDefault();
      const val = document.getElementById("global-search-input").value.trim();
      S.searchQuery = val;
      S.showSuggestions = false;
      navigate("listing", { category: "all", q: val, deal: false });
    } else if (form.id === "address-form") {
      e.preventDefault();
      const body = {
        label: document.getElementById("addr-label").value,
        full_name: document.getElementById("addr-name").value.trim(),
        mobile: document.getElementById("addr-mobile").value.trim(),
        house_no: document.getElementById("addr-house").value.trim(),
        building: document.getElementById("addr-building").value.trim(),
        street: document.getElementById("addr-street").value.trim(),
        city: document.getElementById("addr-city").value.trim(),
        state: document.getElementById("addr-state").value.trim(),
        pincode: document.getElementById("addr-pin").value.trim(),
        instructions: document.getElementById("addr-inst").value.trim(),
        is_default: document.getElementById("addr-default").checked,
      };
      try {
        if (S.editingAddressId) {
          await api(`/api/addresses/${S.editingAddressId}`, { method: "PUT", body });
          showToast("Address updated");
        } else {
          await api("/api/addresses", { method: "POST", body });
          showToast("Address saved");
        }
        S.editingAddressId = null;
        S.addressFormOpen = false;
        S.addressError = "";
        await fetchAddresses();
      } catch (err) {
        S.addressError = err.message;
        render();
      }
    } else if (form.id === "profile-update-form") {
      e.preventDefault();
      const name = document.getElementById("profile-name-input").value.trim();
      try {
        const d = await api("/api/profile", { method: "PATCH", body: { name } });
        S.user = d.user;
        showToast("Profile updated");
        render();
      } catch (err) {
        showToast(err.message);
      }
    } else if (form.id === "admin-product-form") {
      e.preventDefault();
      const fd = new FormData(form);
      const body = {
        name: fd.get("name"),
        brand: fd.get("brand"),
        category_slug: fd.get("category_slug"),
        unit: fd.get("unit"),
        emoji: fd.get("emoji") || "🛒",
        mrp: Number(fd.get("mrp")),
        selling_price: Number(fd.get("selling_price")),
        stock: Number(fd.get("stock")),
        description: fd.get("description"),
        image_url: S.adminUploadedImage || (S.editingProduct ? S.editingProduct.image_url : ""),
        is_deal: fd.get("is_deal") === "on",
        is_active: fd.get("is_active") === "on",
      };
      try {
        if (S.editingProduct) {
          await api(`/api/admin/products/${S.editingProduct.id}`, { method: "PUT", body });
          showToast("Product updated");
        } else {
          await api("/api/admin/products", { method: "POST", body });
          showToast("Product created");
        }
        S.sheet = null;
        S.editingProduct = null;
        S.adminUploadedImage = "";
        await fetchAdminData();
        renderSheet();
      } catch (err) {
        showToast(err.message);
      }
    } else if (form.classList.contains("admin-order-form")) {
      e.preventDefault();
      const oid = form.dataset.oid;
      const status = form.querySelector("[name='status']").value;
      const delivery_person_phone = form.querySelector("[name='delivery_person_phone']").value.trim();
      try {
        await api(`/api/admin/orders/${oid}`, {
          method: "PATCH",
          body: { status, delivery_person_phone },
        });
        showToast("Order updated");
        await fetchAdminData();
      } catch (err) {
        showToast(err.message);
      }
    }
  });

  // ---------- Input Handlers (Search, OTP, Sort, Image Upload) ----------
  document.addEventListener("input", (e) => {
    const t = e.target;
    if (t.id === "global-search-input") {
      S.searchQuery = t.value;
      clearTimeout(S.suggestTimer);
      if (!t.value.trim()) {
        S.searchSuggestions = [];
        S.showSuggestions = false;
        const box = document.querySelector(".search-suggest");
        if (box) box.remove();
        return;
      }
      S.suggestTimer = setTimeout(async () => {
        try {
          const d = await api(`/api/products/suggest?q=${encodeURIComponent(t.value.trim())}`);
          S.searchSuggestions = d.products || [];
          S.showSuggestions = true;
          const wrap = document.querySelector(".search-wrap");
          if (wrap) {
            const old = wrap.querySelector(".search-suggest");
            if (old) old.remove();
            const div = document.createElement("div");
            div.className = "search-suggest";
            div.innerHTML = S.searchSuggestions.length
              ? S.searchSuggestions.map((p) => `
                <div class="suggest-item" data-action="open-product" data-pid="${p.id}">
                  <span style="font-size:1.35rem;">${esc(p.emoji)}</span>
                  <div style="flex:1;min-width:0;">
                    <div class="bold small">${esc(p.name)}</div>
                    <div class="small muted">${esc(p.unit)} · ${money(p.selling_price)}</div>
                  </div>
                  <span class="badge-green">View</span>
                </div>
              `).join("")
              : `<div class="suggest-item muted small">No matching groceries found.</div>`;
            wrap.appendChild(div);
          }
        } catch (_) {}
      }, 220);
    } else if (t.classList.contains("otp-box")) {
      const idx = Number(t.dataset.otpIdx);
      const digit = t.value.replace(/\D/g, "").slice(-1);
      t.value = digit;
      S.otpDigits[idx] = digit;
      if (digit && idx < 5) {
        const next = document.querySelector(`.otp-box[data-otp-idx="${idx + 1}"]`);
        if (next) next.focus();
      }
    }
  });

  document.addEventListener("change", async (e) => {
    const t = e.target;
    if (t.matches("[data-card-variant]")) {
      S.cardVariants[t.dataset.pid] = Number(t.value);
      render();
    } else if (t.id === "listing-sort-select") {
      S.listingSort = t.value;
      await fetchProducts({
        category: S.listingCategory,
        deal: S.listingDealOnly ? "1" : "",
        q: S.routeParams.q || "",
        sort: S.listingSort,
      });
    } else if (t.id === "admin-image-file" && t.files && t.files[0]) {
      const file = t.files[0];
      const reader = new FileReader();
      reader.onload = async () => {
        try {
          const d = await api("/api/admin/upload", {
            method: "POST",
            body: { filename: file.name, data_url: reader.result },
          });
          S.adminUploadedImage = d.image_url;
          showToast("Image uploaded");
          renderSheet();
        } catch (err) {
          showToast(err.message);
        }
      };
      reader.readAsDataURL(file);
    }
  });

  document.addEventListener("keydown", (e) => {
    const t = e.target;
    if (t.classList && t.classList.contains("otp-box") && e.key === "Backspace" && !t.value) {
      const idx = Number(t.dataset.otpIdx);
      if (idx > 0) {
        const prev = document.querySelector(`.otp-box[data-otp-idx="${idx - 1}"]`);
        if (prev) prev.focus();
      }
    }
  });

  // ---------- Bootstrap ----------
  async function init() {
    initSnowfall();
    try {
      const [cfg, me] = await Promise.all([api("/api/config"), api("/api/auth/me")]);
      S.config = cfg;
      S.user = me.authenticated ? me.user : null;
    } catch (_) {}
    S.authLoaded = true;
    render();
    if (S.user) {
      await loadRouteData("home", {});
    }
  }

  init();
})();
