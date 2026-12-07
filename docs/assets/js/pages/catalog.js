/**
 * Logika halaman katalog produk modern (docs/index.html).
 * Mendukung skeleton loading, chip kategori, indikator item di keranjang, dan progress bar ongkir.
 */

let allProducts = [];
let activeCategory = "SEMUA";
let searchKeyword = "";

const CartToast = Swal.mixin({
  toast: true,
  position: "top-end",
  showConfirmButton: false,
  timer: 1600,
  timerProgressBar: true,
});

document.addEventListener("DOMContentLoaded", initCatalogPage);

function initCatalogPage() {
  document.getElementById("brandName").textContent = APP_SETTINGS.NAMA_TOKO;
  const freeOngkirEl = document.getElementById("freeOngkirText");
  if (freeOngkirEl) {
    freeOngkirEl.textContent = formatRupiah(APP_SETTINGS.MIN_GRATIS_ONGKIR);
  }

  const activeRef = getActiveReferral();
  if (activeRef !== "ORGANIC") {
    const refBadge = document.getElementById("refBadge");
    refBadge.innerHTML = `<i class="bi bi-person-badge me-1"></i>${escapeHtml(activeRef)}`;
    refBadge.classList.remove("d-none");
  }

  document.getElementById("searchInput").addEventListener("input", (e) => {
    searchKeyword = e.target.value.trim().toLowerCase();
    renderProducts();
  });

  renderCartIndicators();
  loadProducts();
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
}

async function loadProducts() {
  renderSkeletonCards(4);

  try {
    const res = await apiGet("getProducts");
    allProducts = Array.isArray(res.data) ? res.data : [];
    renderCategoryFilters();
    renderProducts();
  } catch (err) {
    const grid = document.getElementById("productGrid");
    grid.innerHTML = `
      <div class="col-12">
        <div class="alert alert-danger rounded-4 d-flex justify-content-between align-items-center">
          <span><i class="bi bi-exclamation-triangle-fill me-2"></i>Gagal memuat produk: ${escapeHtml(err.message)}</span>
          <button class="btn btn-sm btn-danger rounded-pill px-3" onclick="loadProducts()">Coba Lagi</button>
        </div>
      </div>
    `;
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

function renderCategoryFilters() {
  const container = document.getElementById("categoryFilter");
  const categories = [
    "SEMUA",
    ...new Set(allProducts.map((p) => p.kategori).filter(Boolean)),
  ];

  container.innerHTML = categories
    .map((cat) => {
      const isActive = cat === activeCategory;
      const label = cat === "SEMUA" ? "Semua Produk" : escapeHtml(cat);
      const icon = getCategoryIcon(cat);
      return `
      <button type="button" class="filter-chip d-inline-flex align-items-center gap-2 ${isActive ? "active" : ""}" data-category="${escapeHtml(cat)}">
        <i class="bi ${icon}"></i>
        <span>${label}</span>
      </button>
    `;
    })
    .join("");

  container.querySelectorAll("button").forEach((btn) => {
    btn.addEventListener("click", () => {
      activeCategory = btn.dataset.category;
      renderCategoryFilters();
      renderProducts();
    });
  });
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

  if (filtered.length === 0) {
    grid.innerHTML = `
      <div class="col-12 text-center py-5 text-muted">
        <i class="bi bi-search fs-1 d-block mb-2 opacity-50"></i>
        <div class="fw-semibold">Produk tidak ditemukan</div>
        <div class="small">Coba kata kunci atau kategori lainnya.</div>
      </div>
    `;
    return;
  }

  grid.innerHTML = filtered
    .map((product) => {
      const stok = Number(product.stok_sisa) || 0;
      const isHabis = stok <= 0;
      const qtyInCart = cartMap.get(product.id_produk) || 0;
      const hargaNormal = Number(product.harga_normal) || 0;
      const hargaJual = Number(product.harga_jual) || 0;
      const diskonPersen =
        hargaNormal > hargaJual
          ? Math.round(((hargaNormal - hargaJual) / hargaNormal) * 100)
          : 0;

      let btnText = '<i class="bi bi-bag-plus me-1"></i> Tambah';
      let btnClass = "btn-add-cart";
      if (isHabis) {
        btnText = "Stok Habis";
        btnClass = "btn btn-secondary rounded-3 w-100";
      } else if (qtyInCart > 0) {
        btnText = `<i class="bi bi-check-lg me-1"></i> Di Keranjang (${qtyInCart})`;
        btnClass = "btn-add-cart in-cart";
      }

      return `
      <div class="col-6 col-md-4 col-lg-3">
        <div class="product-card h-100 d-flex flex-column">
          <div class="product-img-wrap position-relative">
            <img src="${escapeHtml(product.foto_url)}" alt="${escapeHtml(product.nama_produk)}" loading="lazy" />
            ${diskonPersen > 0 ? `<span class="badge-discount position-absolute top-0 start-0 m-2">Hemat ${diskonPersen}%</span>` : ""}
            <span class="badge-stock position-absolute bottom-0 end-0 m-2">
              ${isHabis ? "Habis" : `Sisa ${stok}`}
            </span>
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
  const summary = getCartSummary();
  const navBadge = document.getElementById("navCartCount");
  const stickyBar = document.getElementById("stickyCartBar");
  const progressBar = document.getElementById("ongkirProgressBar");

  if (summary.totalQty > 0) {
    navBadge.textContent = summary.totalQty;
    navBadge.classList.remove("d-none");
  } else {
    navBadge.classList.add("d-none");
  }

  if (summary.totalQty === 0) {
    stickyBar.classList.add("d-none");
    return;
  }

  stickyBar.classList.remove("d-none");
  document.getElementById("stickyTotalQty").textContent = summary.totalQty;
  document.getElementById("stickySubtotal").textContent = formatRupiah(
    summary.subtotal,
  );

  const pct = Math.min(
    100,
    Math.round((summary.subtotal / APP_SETTINGS.FREE_ONGKIR_MIN) * 100),
  );
  progressBar.style.width = `${pct}%`;

  const ongkirInfo = document.getElementById("stickyOngkirInfo");
  if (summary.isGratisOngkir) {
    ongkirInfo.innerHTML = `<span class="text-info fw-semibold"><i class="bi bi-stars me-1"></i>Gratis Ongkir aktif untuk pesanan ini!</span>`;
  } else {
    ongkirInfo.textContent = `Tambah ${formatRupiah(summary.sisaGratisOngkir)} lagi untuk Gratis Ongkir`;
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
