/**
 * Logika halaman katalog produk modern (docs/index.html).
 * Mendukung skeleton loading, cache localStorage, pagination "Muat Lebih Banyak",
 * optimasi URL gambar Cloudinary (WebP otomatis) + fallback placeholder,
 * chip kategori hybrid + Bottom Sheet, indikator keranjang, dan progress bar ongkir.
 */

let allProducts = [];
let activeCategory = "SEMUA";
let searchKeyword = "";
let categorySheetKeyword = "";
let activeSalesPhone = "";
let activeSalesName = "";

// Konfigurasi pagination & cache
// Catatan: Ubah ke 16 saat 100+ produk sudah masuk ke Google Sheets
const PRODUCTS_PER_PAGE = 12;
let visibleCount = PRODUCTS_PER_PAGE;
const PRODUCTS_CACHE_KEY = "sms_products_cache_v1";
const PRODUCTS_CACHE_TTL_MS = 15 * 60 * 1000; // 15 menit

// Gambar bawaan jika kolom foto_url kosong atau link gambar rusak.
// Bisa pakai file lokal ("assets/img/placeholder-produk.jpg") atau URL mentah Cloudinary.
const DEFAULT_PRODUCT_IMAGE =
  "https://res.cloudinary.com/dcwzi7qt/image/upload/v1796809997/default.jpg";

// Tombol "Kategori" muncul otomatis jika jumlah kategori lebih dari angka ini.
const CATEGORY_SHEET_THRESHOLD = 0;

const CartToast = Swal.mixin({
  toast: true,
  position: "top-end",
  showConfirmButton: false,
  timer: 1600,
  timerProgressBar: true,
});

document.addEventListener("DOMContentLoaded", initCatalogPage);

let placeholderKeywords = [
  "Cari life jacket SOLAS...",
  "Cari lifebuoy ring kapal...",
  "Cari tali tambang PP...",
  "Cari lampu suar / flare...",
  "Cari perlengkapan safety laut...",
];
let placeholderIndex = 0;
let placeholderInterval = null;

function formatPlaceholderLabel(productName) {
  const cleanName = (productName || "").trim();
  if (!cleanName) return "Cari perlengkapan kapal...";
  const shortName =
    cleanName.length > 28 ? `${cleanName.slice(0, 27).trim()}...` : cleanName;
  return `Cari ${shortName}...`;
}

function updateSearchPlaceholderFromProducts(products) {
  if (!Array.isArray(products) || products.length === 0) return;

  // Ambil maksimal 8 nama produk unik secara acak agar bervariasi
  const uniqueNames = [
    ...new Set(
      products
        .map((p) => (p.nama_produk || "").trim())
        .filter((name) => name.length > 0),
    ),
  ];

  if (uniqueNames.length === 0) return;

  const shuffled = uniqueNames.sort(() => Math.random() - 0.5).slice(0, 8);
  placeholderKeywords = shuffled.map(formatPlaceholderLabel);
  placeholderIndex = 0;

  const searchInput = document.getElementById("searchInput");
  if (
    searchInput &&
    document.activeElement !== searchInput &&
    !searchInput.value.trim()
  ) {
    searchInput.placeholder = placeholderKeywords[0];
  }
}

function startRotatingSearchPlaceholder() {
  const searchInput = document.getElementById("searchInput");
  if (!searchInput) return;

  if (placeholderInterval) clearInterval(placeholderInterval);

  placeholderInterval = setInterval(() => {
    // Jangan ganti teks jika user sedang fokus mengetik atau kolom sudah terisi
    if (
      document.activeElement === searchInput ||
      searchInput.value.trim().length > 0 ||
      placeholderKeywords.length <= 1
    ) {
      return;
    }

    searchInput.classList.add("placeholder-fade");

    setTimeout(() => {
      placeholderIndex = (placeholderIndex + 1) % placeholderKeywords.length;
      searchInput.placeholder = placeholderKeywords[placeholderIndex];
      searchInput.classList.remove("placeholder-fade");
    }, 240);
  }, 3200);
}

function initCatalogPage() {
  const brandEl = document.getElementById("brandName");
  if (brandEl) {
    brandEl.textContent = APP_SETTINGS.NAMA_TOKO;
  }

  const freeOngkirEl = document.getElementById("freeOngkirText");
  if (freeOngkirEl) {
    freeOngkirEl.textContent = formatRupiah(APP_SETTINGS.MIN_GRATIS_ONGKIR);
  }

  const activeRef = getActiveReferral();
  if (activeRef !== "ORGANIC") {
    loadActiveSalesContact(activeRef);

    const refBadge = document.getElementById("refBadge");
    if (refBadge) {
      refBadge.innerHTML = `<i class="bi bi-person-badge me-1"></i>${escapeHtml(activeRef)}`;
      refBadge.classList.remove("d-none");
    }
  }

  const searchInput = document.getElementById("searchInput");
  const searchIcon = document.getElementById("searchIcon");
  const searchSpinner = document.getElementById("searchSpinner");
  const btnClearSearch = document.getElementById("btnClearSearch");
  const btnResetSearchInline = document.getElementById("btnResetSearchInline");
  let searchDebounceTimer = null;

  function setSearchLoadingState(isLoading) {
    if (searchIcon) searchIcon.classList.toggle("d-none", isLoading);
    if (searchSpinner) searchSpinner.classList.toggle("d-none", !isLoading);
  }

  function renderSearchSkeleton() {
    const grid = document.getElementById("productGrid");
    if (!grid) return;
    grid.innerHTML = Array.from({ length: 4 })
      .map(
        () => `
        <div class="col-6 col-md-4 col-lg-3">
          <div class="card h-100 border-0 shadow-sm rounded-4 overflow-hidden">
            <div class="skeleton" style="aspect-ratio: 1 / 1;"></div>
            <div class="card-body p-2 p-sm-3">
              <div class="skeleton mb-2" style="height: 12px; width: 45%;"></div>
              <div class="skeleton mb-2" style="height: 16px; width: 90%;"></div>
              <div class="skeleton" style="height: 28px; width: 100%;"></div>
            </div>
          </div>
        </div>`,
      )
      .join("");
  }

  function scrollToCatalogIfNeeded() {
    const katalogEl = document.getElementById("katalogSection");
    if (!katalogEl) return;

    // Hanya scroll otomatis jika katalog masih berada di bawah pandangan layar (misal saat di atas Hero Banner)
    const rect = katalogEl.getBoundingClientRect();
    if (rect.top > 110 || rect.top < -200) {
      katalogEl.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }

  function executeProductSearch(shouldScroll = true) {
    clearTimeout(searchDebounceTimer);
    setSearchLoadingState(false);
    visibleCount = PRODUCTS_PER_PAGE;
    renderProducts(); // otomatis memperbarui banner hasil pencarian
    if (shouldScroll && searchKeyword) {
      scrollToCatalogIfNeeded();
    }
  }

  function resetProductSearch() {
    if (searchInput) searchInput.value = "";
    searchKeyword = "";
    if (btnClearSearch) btnClearSearch.classList.add("d-none");
    executeProductSearch(false);
  }

  if (searchInput) {
    searchInput.addEventListener("input", (e) => {
      const rawVal = e.target.value;
      searchKeyword = rawVal.trim().toLowerCase();

      if (btnClearSearch) {
        btnClearSearch.classList.toggle("d-none", rawVal.length === 0);
      }

      clearTimeout(searchDebounceTimer);

      if (!searchKeyword) {
        executeProductSearch(false);
        return;
      }

      // Tampilkan loading spinner & skeleton singkat agar terasa responsif di HP
      setSearchLoadingState(true);
      renderSearchSkeleton();

      searchDebounceTimer = setTimeout(() => {
        executeProductSearch(true);
      }, 380);
    });

    // Jika pengguna menekan tombol Enter / Cari di keyboard HP, langsung tampilkan & tutup keyboard
    searchInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        searchKeyword = searchInput.value.trim().toLowerCase();
        executeProductSearch(true);
        searchInput.blur();
      }
    });
  }

  if (btnClearSearch) {
    btnClearSearch.addEventListener("click", () => {
      resetProductSearch();
      if (searchInput) searchInput.focus();
    });
  }

  if (btnResetSearchInline) {
    btnResetSearchInline.addEventListener("click", resetProductSearch);
  }

  // Event klik chip kategori (horizontal)
  const filterContainer = document.getElementById("categoryFilter");
  if (filterContainer) {
    filterContainer.addEventListener("click", (e) => {
      const btn = e.target.closest("button[data-category]");
      if (btn) selectCategory(btn.dataset.category, false);
    });
  }

  // Event klik item kategori di dalam Bottom Sheet
  const sheetGrid = document.getElementById("categorySheetGrid");
  if (sheetGrid) {
    sheetGrid.addEventListener("click", (e) => {
      const btn = e.target.closest("button[data-category]");
      if (btn) selectCategory(btn.dataset.category, true);
    });
  }

  // Pencarian kategori di dalam Bottom Sheet
  const sheetSearch = document.getElementById("categorySheetSearch");
  if (sheetSearch) {
    sheetSearch.addEventListener("input", (e) => {
      categorySheetKeyword = e.target.value;
      renderCategorySheetGrid();
    });
  }

  // Reset kolom cari kategori setiap kali Bottom Sheet ditutup
  const sheetEl = document.getElementById("categoryBottomSheet");
  if (sheetEl) {
    sheetEl.addEventListener("hidden.bs.offcanvas", () => {
      if (categorySheetKeyword) {
        categorySheetKeyword = "";
        if (sheetSearch) sheetSearch.value = "";
        renderCategorySheetGrid();
      }
    });
  }

  renderCartIndicators();
  loadProducts();

  initFloatingDockAutoHide();

  const dockItems = document.querySelectorAll(
    ".mobile-floating-dock .dock-item",
  );
  let isDockScrolling = false;
  let dockScrollTimer = null;

  function clearDockActiveState() {
    dockItems.forEach((el) => el.classList.remove("active"));
  }

  dockItems.forEach((item) => {
    item.addEventListener("click", (e) => {
      clearDockActiveState();
      item.classList.add("active");

      if (item.getAttribute("href") === "#katalogSection") {
        const katalogEl = document.getElementById("katalogSection");
        if (katalogEl) {
          e.preventDefault();
          isDockScrolling = true;
          clearTimeout(dockScrollTimer);

          katalogEl.scrollIntoView({ behavior: "smooth", block: "start" });

          // Jaga status aktif selama animasi smooth scroll berlangsung (~750 ms)
          dockScrollTimer = setTimeout(() => {
            isDockScrolling = false;
          }, 750);
        }
      }
    });
  });

  // Matikan status aktif ketika pengguna menggulir halaman naik atau turun
  window.addEventListener(
    "scroll",
    () => {
      if (isDockScrolling) return;
      clearDockActiveState();
    },
    { passive: true },
  );

  // Langsung matikan juga jika pengguna menyentuh layar / memutar scroll saat animasi berjalan
  ["wheel", "touchmove"].forEach((evtName) => {
    window.addEventListener(
      evtName,
      () => {
        isDockScrolling = false;
        clearTimeout(dockScrollTimer);
        clearDockActiveState();
      },
      { passive: true },
    );
  });

  startRotatingSearchPlaceholder();
}

function optimizeCloudinaryUrl(rawUrl, width = 600) {
  const url = String(rawUrl || "").trim();
  if (!url) return "";

  if (
    url.includes("res.cloudinary.com") &&
    url.includes("/image/upload/") &&
    !url.includes("/image/upload/f_auto")
  ) {
    return url.replace(
      "/image/upload/",
      `/image/upload/f_auto,q_auto,w_${width},c_limit/`,
    );
  }

  return url;
}

function getOptimizedProductImage(rawUrl, width = 600) {
  const optimized = optimizeCloudinaryUrl(rawUrl, width);
  return optimized || optimizeCloudinaryUrl(DEFAULT_PRODUCT_IMAGE, width);
}

function handleProductImageError(img) {
  if (img.dataset.fallbackApplied === "1") return;
  img.dataset.fallbackApplied = "1";
  img.src = optimizeCloudinaryUrl(DEFAULT_PRODUCT_IMAGE, 600);
}

function readProductsCache() {
  try {
    const raw = localStorage.getItem(PRODUCTS_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.data)) return null;
    if (Date.now() - Number(parsed.savedAt || 0) > PRODUCTS_CACHE_TTL_MS) {
      return null;
    }
    return parsed.data;
  } catch (err) {
    return null;
  }
}

function saveProductsCache(products) {
  try {
    localStorage.setItem(
      PRODUCTS_CACHE_KEY,
      JSON.stringify({
        savedAt: Date.now(),
        data: products,
      }),
    );
  } catch (err) {
    // Abaikan jika mode private / kuota storage penuh
  }
}

function renderSkeletonCards(count = 4) {
  const grid = document.getElementById("productGrid");
  grid.innerHTML = Array.from({ length: count })
    .map(
      () => `
    <div class="col-6 col-md-4 col-lg-3">
      <div class="product-card h-100 p-2 p-sm-3">
        <div class="skeleton mb-3" style="aspect-ratio: 1 / 1; border-radius: 12px;"></div>
        <div class="skeleton mb-2" style="height: 12px; width: 45%;"></div>
        <div class="skeleton mb-3" style="height: 18px; width: 85%;"></div>
        <div class="skeleton mb-3" style="height: 22px; width: 60%;"></div>
        <div class="skeleton" style="height: 36px; width: 100%; border-radius: 10px;"></div>
      </div>
    </div>
  `,
    )
    .join("");
  renderLoadMoreControl(0, 0);
}

async function loadProducts(forceRefresh = false) {
  const cachedProducts = forceRefresh ? null : readProductsCache();
  let renderedFromCache = false;

  if (cachedProducts && cachedProducts.length > 0) {
    allProducts = cachedProducts;
    updateSearchPlaceholderFromProducts(allProducts);
    renderCategoryFilters();
    renderProducts();
    renderedFromCache = true;
  } else {
    renderSkeletonCards(4);
  }

  try {
    const res = await apiGet("getProducts");
    const freshProducts = Array.isArray(res.data) ? res.data : [];
    const hasChanged =
      !renderedFromCache ||
      JSON.stringify(freshProducts) !== JSON.stringify(allProducts);

    saveProductsCache(freshProducts);

    if (hasChanged) {
      allProducts = freshProducts;
      renderCategoryFilters();
      renderProducts();
    }
  } catch (err) {
    if (renderedFromCache) {
      console.warn("Gagal menyegarkan katalog di latar belakang:", err);
      return;
    }
    const grid = document.getElementById("productGrid");
    grid.innerHTML = `
      <div class="col-12">
        <div class="alert alert-danger rounded-4 d-flex justify-content-between align-items-center">
          <span><i class="bi bi-exclamation-triangle-fill me-2"></i>Gagal memuat produk: ${escapeHtml(err.message)}</span>
          <button class="btn btn-sm btn-danger rounded-pill px-3" onclick="loadProducts(true)">Coba Lagi</button>
        </div>
      </div>
    `;
    renderLoadMoreControl(0, 0);
  }
}

function getCategoryIcon(category) {
  const key = String(category || "").toLowerCase();
  if (key === "semua") return "bi-grid-fill";
  if (key.includes("safety") || key.includes("keselamatan"))
    return "bi-life-preserver";
  if (key.includes("tali") || key.includes("jangkar") || key.includes("dek"))
    return "bi-link-45deg";
  if (key.includes("navigasi") || key.includes("lampu"))
    return "bi-compass-fill";
  if (key.includes("mesin") || key.includes("sparepart"))
    return "bi-gear-wide-connected";
  return "bi-box-seam";
}

function getCategorySummary() {
  const counts = {};
  allProducts.forEach((p) => {
    if (!p.kategori) return;
    counts[p.kategori] = (counts[p.kategori] || 0) + 1;
  });

  const categories = Object.keys(counts)
    .sort((a, b) => a.localeCompare(b, "id"))
    .map((name) => ({ name, count: counts[name] }));

  return {
    totalProducts: allProducts.length,
    categories,
  };
}

function renderCategoryFilters() {
  const container = document.getElementById("categoryFilter");
  const sheetBtn = document.getElementById("btnOpenCategorySheet");
  const totalBadge = document.getElementById("categoryTotalBadge");
  if (!container) return;

  const { categories } = getCategorySummary();

  if (sheetBtn) {
    const showSheetBtn = categories.length > CATEGORY_SHEET_THRESHOLD;
    sheetBtn.classList.toggle("d-none", !showSheetBtn);
    sheetBtn.classList.toggle("d-inline-flex", showSheetBtn);
  }
  if (totalBadge) {
    totalBadge.textContent = categories.length;
  }

  // Hanya tampilkan daftar kategori produk di bar geser (tanpa chip "Semua Produk")
  const chipCategories = categories.map((c) => c.name);

  container.innerHTML = chipCategories
    .map((cat) => {
      const isActive = cat === activeCategory;
      const icon = getCategoryIcon(cat);
      return `
      <button type="button" class="filter-chip d-inline-flex align-items-center gap-2 flex-shrink-0 ${isActive ? "active" : ""}" data-category="${escapeHtml(cat)}">
        <i class="bi ${icon}"></i>
        <span>${escapeHtml(cat)}</span>
      </button>
    `;
    })
    .join("");

  renderCategorySheetGrid();
}

function renderCategorySheetGrid() {
  const grid = document.getElementById("categorySheetGrid");
  const subtitle = document.getElementById("categorySheetSubtitle");
  if (!grid) return;

  const { totalProducts, categories } = getCategorySummary();
  if (subtitle) {
    subtitle.textContent = `${categories.length} kategori • ${totalProducts} produk tersedia`;
  }

  const keyword = categorySheetKeyword.trim().toLowerCase();
  const filtered = categories.filter((c) =>
    c.name.toLowerCase().includes(keyword),
  );

  const items = [];
  if (!keyword || "semua produk".includes(keyword)) {
    items.push({ value: "SEMUA", label: "Semua Produk", count: totalProducts });
  }
  filtered.forEach((c) =>
    items.push({ value: c.name, label: c.name, count: c.count }),
  );

  if (items.length === 0) {
    grid.innerHTML = `<div class="text-muted small py-2" style="grid-column: 1 / -1;">Kategori "${escapeHtml(categorySheetKeyword)}" tidak ditemukan.</div>`;
    return;
  }

  grid.innerHTML = items
    .map((item) => {
      const isActive = item.value === activeCategory;
      const icon = getCategoryIcon(item.value);
      return `
        <button
          type="button"
          class="category-sheet-item ${isActive ? "active" : ""}"
          data-category="${escapeHtml(item.value)}"
        >
          <span class="d-flex align-items-center gap-2 min-w-0">
            <i class="bi ${icon} flex-shrink-0"></i>
            <span class="cat-name">${escapeHtml(item.label)}</span>
          </span>
          <span class="cat-count">${item.count}</span>
        </button>
      `;
    })
    .join("");
}

function selectCategory(categoryName, closeSheet = false) {
  // Jika mengetuk chip yang sedang aktif di bar geser, lepas filter (kembali ke SEMUA)
  if (!closeSheet && activeCategory === categoryName) {
    activeCategory = "SEMUA";
  } else {
    activeCategory = categoryName;
  }

  visibleCount = PRODUCTS_PER_PAGE;
  renderCategoryFilters();
  renderProducts();

  const container = document.getElementById("categoryFilter");
  if (container && activeCategory !== "SEMUA") {
    const activeBtn = Array.from(
      container.querySelectorAll("button[data-category]"),
    ).find((btn) => btn.dataset.category === activeCategory);
    if (activeBtn) {
      activeBtn.scrollIntoView({
        behavior: "smooth",
        inline: "center",
        block: "nearest",
      });
    }
  }

  if (closeSheet) {
    const sheetEl = document.getElementById("categoryBottomSheet");
    if (sheetEl && window.bootstrap) {
      bootstrap.Offcanvas.getOrCreateInstance(sheetEl).hide();
    }
  }
}

function getOrCreateLoadMoreContainer() {
  let container = document.getElementById("loadMoreContainer");
  if (!container) {
    const grid = document.getElementById("productGrid");
    if (!grid || !grid.parentNode) return null;
    container = document.createElement("div");
    container.id = "loadMoreContainer";
    container.className = "text-center mt-4";
    grid.insertAdjacentElement("afterend", container);
  }
  return container;
}

function renderLoadMoreControl(totalFiltered, shownCount) {
  const container = getOrCreateLoadMoreContainer();
  if (!container) return;

  if (totalFiltered <= PRODUCTS_PER_PAGE) {
    container.innerHTML = "";
    return;
  }

  const remaining = totalFiltered - shownCount;
  if (remaining > 0) {
    const nextBatch = Math.min(PRODUCTS_PER_PAGE, remaining);
    container.innerHTML = `
      <div class="small text-muted mb-2">
        Menampilkan <strong>${shownCount}</strong> dari <strong>${totalFiltered}</strong> produk
      </div>
      <button
        type="button"
        id="btnLoadMore"
        class="btn btn-outline-primary rounded-pill px-4 py-2 fw-semibold d-inline-flex align-items-center gap-2"
      >
        <i class="bi bi-plus-circle"></i>
        <span>Muat Lebih Banyak (+${nextBatch})</span>
      </button>
    `;
    document.getElementById("btnLoadMore").addEventListener("click", () => {
      visibleCount += PRODUCTS_PER_PAGE;
      renderProducts();
    });
  } else {
    container.innerHTML = `
      <div class="small text-muted">
        Semua ${totalFiltered} produk sudah ditampilkan
      </div>
    `;
  }
}

function formatSoldCount(count) {
  const num = Number(count) || 0;
  if (num >= 1000) {
    return `${(num / 1000).toFixed(1).replace(/\.0$/, "").replace(".", ",")}rb`;
  }
  return String(num);
}

function updateSearchResultBanner(totalMatch) {
  const infoBox = document.getElementById("searchResultInfo");
  const infoText = document.getElementById("searchResultText");
  if (!infoBox || !infoText) return;

  if (!searchKeyword) {
    infoBox.classList.add("d-none");
    infoBox.classList.remove("d-flex");
    return;
  }

  infoText.innerHTML = `Ditemukan <strong>${totalMatch}</strong> produk untuk "<strong>${escapeHtml(searchKeyword)}</strong>"`;
  infoBox.classList.remove("d-none");
  infoBox.classList.add("d-flex");
}

function renderProducts() {
  const grid = document.getElementById("productGrid");
  const cartMap = new Map(getCart().map((item) => [item.id_produk, item.qty]));

  const filtered = allProducts.filter((product) => {
    const matchCategory =
      activeCategory === "SEMUA" || product.kategori === activeCategory;
    const matchSearch = product.nama_produk
      .toLowerCase()
      .includes(searchKeyword);
    return matchCategory && matchSearch;
  });

  // Update banner hasil pencarian lebih dulu agar tetap akurat saat hasil = 0
  if (typeof updateSearchResultBanner === "function") {
    updateSearchResultBanner(filtered.length);
  }

  if (filtered.length === 0) {
    const searchInputEl = document.getElementById("searchInput");
    const displayKeyword =
      (searchInputEl && searchInputEl.value.trim()) ||
      (searchKeyword || "").trim();
    const hasSearch = Boolean(displayKeyword);
    const hasCategoryFilter = activeCategory !== "SEMUA";
    const waUrl = buildWhatsAppProductInquiryUrl(
      displayKeyword,
      activeCategory,
    );

    const titleText = hasSearch
      ? `Produk "${escapeHtml(displayKeyword)}" Belum Ditemukan`
      : "Belum Ada Produk di Kategori Ini";

    const descText = hasSearch
      ? "Sebagian Produk mungkin belum tampil di katalog online. Tanyakan langsung via WhatsApp untuk cek langsung stok gudang."
      : "Silakan pilih kategori lain atau tanyakan langsung via WhatsApp untuk informasi lebih lanjut.";

    grid.innerHTML = `
      <div class="col-12">
        <div class="checkout-card p-4 p-md-5 text-center my-2">
          <div
            class="d-inline-flex align-items-center justify-content-center rounded-circle bg-primary bg-opacity-10 text-primary mb-3"
            style="width: 64px; height: 64px"
          >
            <i class="bi bi-search fs-3"></i>
          </div>
          <h3 class="h6 fw-bold text-dark mb-2">${titleText}</h3>
          <p class="text-muted small mx-auto mb-4" style="max-width: 460px">
            ${descText}
          </p>
          <div class="d-flex flex-wrap justify-content-center gap-2">
            <a
              id="btnEmptyWaConsult"
              href="${waUrl}"
              target="_blank"
              rel="noopener noreferrer"
              class="btn btn-wa-consult rounded-3 fw-semibold d-inline-flex align-items-center gap-2 px-4 py-2"
            >
              <i class="bi bi-whatsapp fs-5"></i>
              <span>Tanya Stok via WhatsApp</span>
            </a>
            ${
              hasSearch || hasCategoryFilter
                ? `<button
                    type="button"
                    id="btnEmptyResetFilter"
                    class="btn btn-outline-secondary rounded-3 fw-semibold d-inline-flex align-items-center gap-2 px-3 py-2"
                  >
                    <i class="bi bi-arrow-counterclockwise"></i>
                    <span>Tampilkan Semua Produk</span>
                  </button>`
                : ""
            }
          </div>
        </div>
      </div>
    `;

    renderLoadMoreControl(0, 0);

    const btnEmptyReset = document.getElementById("btnEmptyResetFilter");
    if (btnEmptyReset) {
      btnEmptyReset.addEventListener("click", () => {
        const btnClearSearch = document.getElementById("btnClearSearch");
        if (searchInputEl) searchInputEl.value = "";
        if (btnClearSearch) btnClearSearch.classList.add("d-none");

        searchKeyword = "";

        if (typeof selectCategory === "function") {
          selectCategory("SEMUA", false);
        } else {
          activeCategory = "SEMUA";
          if (typeof renderCategoryChips === "function") {
            renderCategoryChips();
          } else {
            document
              .querySelectorAll("#categoryFilter [data-category]")
              .forEach((btn) => {
                btn.classList.toggle(
                  "active",
                  btn.dataset.category === "SEMUA",
                );
              });
          }
          renderProducts();
        }
      });
    }

    return;
  }

  const visibleProducts = filtered.slice(0, visibleCount);

  grid.innerHTML = visibleProducts
    .map((product) => {
      const stok = Number(product.stok_sisa) || 0;
      const terjual = Number(product.terjual) || 0;
      const isHabis = stok <= 0;
      const qtyInCart = cartMap.get(product.id_produk) || 0;
      const hargaNormal = Number(product.harga_normal) || 0;
      const hargaJual = Number(product.harga_jual) || 0;
      const diskonPersen =
        hargaNormal > hargaJual
          ? Math.round(((hargaNormal - hargaJual) / hargaNormal) * 100)
          : 0;
      const imgSrc = getOptimizedProductImage(product.foto_url, 600);

      let btnText = '<i class="bi bi-bag-plus me-1"></i> Tambah';
      let btnClass = "btn-add-cart";
      if (isHabis) {
        btnText = "Stok Habis";
        btnClass = "btn btn-secondary rounded-3 w-100";
      } else if (qtyInCart > 0) {
        btnText = `<i class="bi bi-check-lg me-1"></i> Di Keranjang (${qtyInCart})`;
        btnClass = "btn-add-cart in-cart";
      }

      let statusBadgeHtml = "";
      if (isHabis) {
        statusBadgeHtml = `<span class="badge-stock position-absolute bottom-0 end-0 m-2">Habis</span>`;
      } else if (terjual > 0) {
        statusBadgeHtml = `<span class="badge-stock position-absolute bottom-0 end-0 m-2"><i class="bi bi-bag-check me-1"></i>Terjual ${formatSoldCount(terjual)}</span>`;
      }

      return `
      <div class="col-6 col-md-4 col-lg-3">
        <div class="product-card h-100 d-flex flex-column">
          <div class="product-img-wrap position-relative">
            <img
              src="${escapeHtml(imgSrc)}"
              alt="${escapeHtml(product.nama_produk)}"
              loading="lazy"
              decoding="async"
              onerror="handleProductImageError(this)"
            />
            ${diskonPersen > 0 ? `<span class="badge-discount position-absolute top-0 start-0 m-2">Hemat ${diskonPersen}%</span>` : ""}
            ${statusBadgeHtml}
          </div>
          <div class="p-2 p-sm-3 d-flex flex-column flex-grow-1">
            <div class="product-category mb-1">${escapeHtml(product.kategori || "Umum")}</div>
            <h2 class="product-title mb-2 flex-grow-1">${escapeHtml(product.nama_produk)}</h2>
            <div class="mb-3">
              ${hargaNormal > hargaJual ? `<div class="price-normal">${formatRupiah(hargaNormal)}</div>` : ""}
              <div class="price-sale">${formatRupiah(hargaJual)}</div>
            </div>
            <button
              type="button"
              class="${btnClass} w-100"
              ${isHabis ? "disabled" : ""}
              onclick="handleAddToCart('${escapeHtml(product.id_produk)}')"
            >
              ${btnText}
            </button>
          </div>
        </div>
      </div>
    `;
    })
    .join("");

  renderLoadMoreControl(filtered.length, visibleProducts.length);
}

function handleAddToCart(idProduk) {
  const product = allProducts.find((p) => p.id_produk === idProduk);
  if (!product) return;

  const result = addToCart(product);
  renderProducts();
  renderCartIndicators();

  CartToast.fire({
    icon: result.ok ? "success" : "warning",
    title: result.message,
  });
}

function renderCartIndicators() {
  const cart = typeof getCart === "function" ? getCart() : [];
  const totalQty = cart.reduce((sum, item) => sum + (Number(item.qty) || 0), 0);

  const navCartCount = document.getElementById("navCartCount");
  if (navCartCount) {
    navCartCount.textContent = totalQty;
    navCartCount.classList.toggle("d-none", totalQty === 0);
  }

  // Otomatis aktif jika Anda menambahkan tab Keranjang di floating dock
  const dockCartCount = document.getElementById("dockCartCount");
  if (dockCartCount) {
    dockCartCount.textContent = totalQty;
    dockCartCount.classList.toggle("d-none", totalQty === 0);
  }
}

function escapeHtml(text) {
  return String(text ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function initFloatingDockAutoHide() {
  const dock = document.querySelector(".mobile-floating-dock");
  const footer = document.querySelector(".site-footer");
  if (!dock || !footer || !("IntersectionObserver" in window)) return;

  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        dock.classList.toggle("dock-hidden", entry.isIntersecting);
      });
    },
    {
      root: null,
      threshold: 0.05, // Mulai memudar begitu 5% bagian atas footer masuk layar
    },
  );

  observer.observe(footer);
}

async function loadActiveSalesContact(refCode) {
  const cleanRef = String(refCode || "")
    .trim()
    .toUpperCase();
  if (!cleanRef || cleanRef === "ORGANIC") return;

  const cacheKey = `sms_sales_contact_${cleanRef}`;
  try {
    const cached = sessionStorage.getItem(cacheKey);
    if (cached) {
      const parsed = JSON.parse(cached);
      activeSalesPhone = parsed.no_wa || "";
      activeSalesName = parsed.nama_sales || "";
      return;
    }

    const res = await apiGet("getSalesByRef", { ref: cleanRef });
    if (res && res.data && res.data.is_referral) {
      activeSalesPhone = res.data.no_wa || "";
      activeSalesName = res.data.nama_sales || "";
      sessionStorage.setItem(
        cacheKey,
        JSON.stringify({
          no_wa: activeSalesPhone,
          nama_sales: activeSalesName,
        }),
      );

      // Update tautan tombol WA langsung jika tampilan pencarian kosong sudah terbuka
      const emptyWaBtn = document.getElementById("btnEmptyWaConsult");
      if (emptyWaBtn) {
        emptyWaBtn.href = buildWhatsAppProductInquiryUrl(
          searchKeyword,
          activeCategory,
        );
      }
    }
  } catch (err) {
    console.warn("Gagal memuat WA sales referral, menggunakan WA pusat:", err);
  }
}

function buildWhatsAppProductInquiryUrl(keyword, category = "") {
  const fallbackAdminPhone =
    (typeof APP_SETTINGS !== "undefined" &&
      (APP_SETTINGS.WA_PUSAT ||
        APP_SETTINGS.ADMIN_WA ||
        APP_SETTINGS.NO_WA ||
        APP_SETTINGS.WHATSAPP)) ||
    "628814099105";

  // Prioritaskan nomor WA milik kode referral jika tersedia
  const targetPhone = activeSalesPhone || fallbackAdminPhone;

  const cleanPhone = String(targetPhone).replace(/\D/g, "").replace(/^0/, "62");

  const storeName =
    (typeof APP_SETTINGS !== "undefined" && APP_SETTINGS.NAMA_TOKO) ||
    "Samudra Marine Supply";

  const greetingTarget = activeSalesName
    ? `Kak ${activeSalesName} (${storeName})`
    : `Admin ${storeName}`;

  const cleanKeyword = (keyword || "").trim();
  const isDefaultCat =
    !category || /^(all|semua)$/i.test(String(category).trim());
  const catNote = !isDefaultCat ? ` (kategori: ${category})` : "";

  const activeRef =
    typeof getActiveReferral === "function" ? getActiveReferral() : "ORGANIC";
  const refNote =
    activeRef && activeRef !== "ORGANIC" ? ` [Ref: ${activeRef}]` : "";

  const message = cleanKeyword
    ? `Halo ${greetingTarget}, saya mencari produk "${cleanKeyword}"${catNote} di katalog online namun belum ditemukan. Apakah barang tersebut tersedia?${refNote}`
    : `Halo ${greetingTarget}, saya ingin menanyakan ketersediaan perlengkapan kapal${catNote}.${refNote}`;

  return `https://wa.me/${cleanPhone}?text=${encodeURIComponent(message)}`;
}
