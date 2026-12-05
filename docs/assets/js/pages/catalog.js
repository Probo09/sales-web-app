/**
 * Logika halaman katalog produk (docs/index.html).
 * Mengambil produk dari GAS API, menyaring kategori/pencarian, dan sinkronisasi keranjang.
 */

let allProducts = [];
let activeCategory = "SEMUA";
let searchKeyword = "";

// Konfigurasi toast ringkas SweetAlert2 agar tidak mengganggu alur belanja
const CartToast = Swal.mixin({
  toast: true,
  position: "top-end",
  showConfirmButton: false,
  timer: 1800,
  timerProgressBar: true,
});

document.addEventListener("DOMContentLoaded", initCatalogPage);

function initCatalogPage() {
  // Tampilkan nama toko & batas gratis ongkir dari config.js
  document.getElementById("brandName").textContent = APP_SETTINGS.NAMA_TOKO;
  document.getElementById("freeOngkirText").textContent = formatRupiah(
    APP_SETTINGS.FREE_ONGKIR_MIN,
  );

  // Tampilkan badge referral kecil jika pengunjung datang dari link sales (?ref=...)
  const activeRef = getActiveReferral();
  if (activeRef !== "ORGANIC") {
    const refBadge = document.getElementById("refBadge");
    refBadge.textContent = `Ref: ${activeRef}`;
    refBadge.classList.remove("d-none");
  }

  // Listener pencarian real-time
  document.getElementById("searchInput").addEventListener("input", (e) => {
    searchKeyword = e.target.value.trim().toLowerCase();
    renderProducts();
  });

  renderCartIndicators();
  loadProducts();
}

async function loadProducts() {
  const grid = document.getElementById("productGrid");
  grid.innerHTML = `
    <div class="col-12 text-center py-5 text-muted">
      <div class="spinner-border text-primary mb-2" role="status"></div>
      <div class="small">Memuat katalog dari server...</div>
    </div>
  `;

  try {
    const res = await apiGet("getProducts");
    allProducts = Array.isArray(res.data) ? res.data : [];
    renderCategoryFilters();
    renderProducts();
  } catch (err) {
    grid.innerHTML = `
      <div class="col-12">
        <div class="alert alert-danger d-flex justify-content-between align-items-center">
          <span>Gagal memuat produk: ${escapeHtml(err.message)}</span>
          <button class="btn btn-sm btn-outline-danger" onclick="loadProducts()">Coba Lagi</button>
        </div>
      </div>
    `;
  }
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
      const btnClass = isActive
        ? "btn-primary"
        : "btn-outline-secondary bg-white";
      const label = cat === "SEMUA" ? "Semua Produk" : escapeHtml(cat);
      return `<button type="button" class="btn btn-sm ${btnClass}" data-category="${escapeHtml(cat)}">${label}</button>`;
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
        <i class="bi bi-inbox fs-2 d-block mb-2"></i>
        Produk tidak ditemukan.
      </div>
    `;
    return;
  }

  grid.innerHTML = filtered
    .map((product) => {
      const stok = Number(product.stok_sisa) || 0;
      const isHabis = stok <= 0;
      const hargaNormal = Number(product.harga_normal) || 0;
      const hargaJual = Number(product.harga_jual) || 0;
      const diskonPersen =
        hargaNormal > hargaJual
          ? Math.round(((hargaNormal - hargaJual) / hargaNormal) * 100)
          : 0;

      return `
      <div class="col-6 col-md-4 col-lg-3">
        <div class="product-card h-100 d-flex flex-column">
          <div class="product-img-wrap position-relative">
            <img src="${escapeHtml(product.foto_url)}" alt="${escapeHtml(product.nama_produk)}" loading="lazy" />
            ${diskonPersen > 0 ? `<span class="badge bg-danger position-absolute top-0 start-0 m-2">-${diskonPersen}%</span>` : ""}
            <span class="badge ${isHabis ? "bg-secondary" : "bg-dark bg-opacity-75"} position-absolute bottom-0 end-0 m-2">
              ${isHabis ? "Habis" : `Stok: ${stok}`}
            </span>
          </div>
          <div class="p-3 d-flex flex-column flex-grow-1">
            <div class="text-muted small mb-1">${escapeHtml(product.kategori || "Umum")}</div>
            <h2 class="h6 fw-semibold mb-2 flex-grow-1">${escapeHtml(product.nama_produk)}</h2>
            <div class="mb-3">
              ${hargaNormal > hargaJual ? `<div class="price-normal">${formatRupiah(hargaNormal)}</div>` : ""}
              <div class="price-sale">${formatRupiah(hargaJual)}</div>
            </div>
            <button
              type="button"
              class="btn btn-sm ${isHabis ? "btn-secondary" : "btn-primary"} w-100 fw-semibold"
              ${isHabis ? "disabled" : ""}
              onclick="handleAddToCart('${escapeHtml(product.id_produk)}')"
            >
              <i class="bi bi-cart-plus me-1"></i> ${isHabis ? "Stok Habis" : "Tambah"}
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

  // Update badge angka di navbar
  if (summary.totalQty > 0) {
    navBadge.textContent = summary.totalQty;
    navBadge.classList.remove("d-none");
  } else {
    navBadge.classList.add("d-none");
  }

  // Update sticky bar di bawah layar
  if (summary.totalQty === 0) {
    stickyBar.classList.add("d-none");
    return;
  }

  stickyBar.classList.remove("d-none");
  document.getElementById("stickyTotalQty").textContent = summary.totalQty;
  document.getElementById("stickySubtotal").textContent = formatRupiah(
    summary.subtotal,
  );

  const ongkirInfo = document.getElementById("stickyOngkirInfo");
  if (summary.isGratisOngkir) {
    ongkirInfo.innerHTML = `<span class="text-success fw-semibold"><i class="bi bi-check-circle-fill me-1"></i>Selamat! Gratis Ongkir aktif</span>`;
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
