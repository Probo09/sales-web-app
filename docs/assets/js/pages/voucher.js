/**
 * Logika halaman klaim voucher soft-selling (docs/voucher.html).
 * Terhubung ke localStorage (untuk auto-isi di checkout.html) serta endpoint validateVoucher & logLead di backend.
 */

// Samakan kode, minimal belanja, dan info potongan dengan sheet "Voucher" di Google Sheets
const PROMO_VOUCHERS = [
  {
    kode: "HEMAT20",
    judul: "Potongan Belanja Perdana",
    badge: "Paling Populer",
    potonganText: "Diskon Rp20.000",
    minBelanja: 150000,
    deskripsi:
      "Berlaku untuk semua item perlengkapan safety laut, tali tambang, dan aksesoris navigasi.",
  },
  {
    kode: "SHIP10",
    judul: "Promo Pengadaan Kapal 10%",
    badge: "Khusus Armada",
    potonganText: "Diskon 10%",
    minBelanja: 500000,
    deskripsi:
      "Hemat lebih banyak untuk pembelian bundling life jacket, lifebuoy, atau stok perlengkapan dek.",
  },
  {
    kode: "FREEKIRIM",
    judul: "Subsidi Antar Dermaga",
    badge: "Pengiriman Cepat",
    potonganText: "Potongan Rp50.000",
    minBelanja: 1000000,
    deskripsi:
      "Membantu meringankan biaya pengiriman alat kapal langsung menuju area pelabuhan tujuan.",
  },
];

const VoucherToast = Swal.mixin({
  toast: true,
  position: "top-end",
  showConfirmButton: false,
  timer: 1800,
  timerProgressBar: true,
});

document.addEventListener("DOMContentLoaded", initVoucherPage);

function initVoucherPage() {
  document.getElementById("brandName").textContent = APP_SETTINGS.NAMA_TOKO;

  document
    .getElementById("customVoucherForm")
    .addEventListener("submit", handleCheckCustomVoucher);
  document
    .getElementById("btnAskQuotation")
    .addEventListener("click", handleAskQuotation);

  renderNavCartBadge();
  renderActiveVoucherBanner();
  renderVoucherCards();
}

function getClaimedVoucher() {
  return localStorage.getItem(APP_SETTINGS.STORAGE_KEYS.VOUCHER) || "";
}

function saveClaimedVoucher(kode) {
  localStorage.setItem(
    APP_SETTINGS.STORAGE_KEYS.VOUCHER,
    String(kode).trim().toUpperCase(),
  );
}

function renderNavCartBadge() {
  const summary = getCartSummary();
  const badge = document.getElementById("navCartCount");
  if (summary.totalQty > 0) {
    badge.textContent = summary.totalQty;
    badge.classList.remove("d-none");
  } else {
    badge.classList.add("d-none");
  }
}

function renderActiveVoucherBanner() {
  const claimed = getClaimedVoucher();
  const banner = document.getElementById("activeVoucherBanner");
  if (!claimed) {
    banner.classList.add("d-none");
    return;
  }

  document.getElementById("activeVoucherLabel").textContent = claimed;
  banner.classList.remove("d-none");
}

function renderVoucherCards() {
  const container = document.getElementById("voucherList");
  const claimedCode = getClaimedVoucher();

  container.innerHTML = PROMO_VOUCHERS.map((v) => {
    const isClaimed = claimedCode === v.kode;
    return `
      <div class="col-md-6 col-lg-4">
        <article class="voucher-ticket h-100 d-flex flex-column ${isClaimed ? "claimed" : ""}">
          <div class="voucher-stub">
            <div class="d-flex justify-content-between align-items-center mb-2">
              <span class="hero-pill">${escapeHtml(v.badge)}</span>
              ${isClaimed ? '<span class="badge rounded-pill text-bg-warning text-dark fw-bold"><i class="bi bi-check-circle-fill me-1"></i>Diklaim</span>' : ""}
            </div>
            <div class="fs-4 fw-bold">${escapeHtml(v.potonganText)}</div>
            <div class="small text-white-50">Min. belanja ${formatRupiah(v.minBelanja)}</div>
          </div>

          <div class="p-3 d-flex flex-column flex-grow-1">
            <h3 class="h6 fw-bold mb-1">${escapeHtml(v.judul)}</h3>
            <p class="text-muted small mb-3 flex-grow-1">${escapeHtml(v.deskripsi)}</p>

            <div class="d-flex align-items-center justify-content-between gap-2 mb-3">
              <span class="voucher-code-pill">
                <i class="bi bi-tag-fill text-primary"></i>
                <span>${escapeHtml(v.kode)}</span>
              </span>
              <button
                type="button"
                class="btn btn-sm btn-outline-secondary rounded-3"
                title="Salin kode"
                onclick="handleCopyCode('${escapeHtml(v.kode)}')"
              >
                <i class="bi bi-clipboard"></i> Salin
              </button>
            </div>

            <button
              type="button"
              class="btn btn-claim-voucher w-100 ${isClaimed ? "is-claimed" : ""}"
              onclick="handleClaimCardVoucher('${escapeHtml(v.kode)}', ${Number(v.minBelanja) || 0})"
            >
              ${
                isClaimed
                  ? '<i class="bi bi-check2-circle me-1"></i> Tersimpan — Lanjut Belanja'
                  : '<i class="bi bi-ticket-perforated-fill me-1"></i> Klaim &amp; Pakai Voucher'
              }
            </button>
          </div>
        </article>
      </div>
    `;
  }).join("");
}

async function handleClaimCardVoucher(kode, minBelanja) {
  saveClaimedVoucher(kode);
  renderActiveVoucherBanner();
  renderVoucherCards();

  // Catat aktivitas klaim secara ringan ke backend (non-blocking agar UX tetap instan)
  trackLeadSilently("claim_voucher", kode);

  const summary = getCartSummary();
  const hasItems = summary.totalQty > 0;

  const action = await Swal.fire({
    icon: "success",
    title: `Voucher ${escapeHtml(kode)} Diklaim!`,
    html: hasItems
      ? `Kode sudah otomatis disiapkan di halaman Checkout.<br/><span class="small text-muted">Subtotal keranjang Anda saat ini: <strong>${formatRupiah(summary.subtotal)}</strong> (Min. belanja ${formatRupiah(minBelanja)}).</span>`
      : `Kode sudah tersimpan otomatis di browser Anda.<br/><span class="small text-muted">Pilih perlengkapan kapal di katalog (min. belanja ${formatRupiah(minBelanja)}), lalu tekan <strong>Pakai</strong> saat checkout.</span>`,
    showCancelButton: true,
    confirmButtonText: hasItems
      ? "Lanjut ke Checkout"
      : "Pilih Produk di Katalog",
    cancelButtonText: "Tetap di Sini",
    confirmButtonColor: "#f97316",
  });

  if (action.isConfirmed) {
    window.location.href = hasItems ? "checkout.html" : "index.html";
  }
}

async function handleCheckCustomVoucher(e) {
  e.preventDefault();
  const input = document.getElementById("customVoucherInput");
  const btn = document.getElementById("btnCheckCustom");
  const feedback = document.getElementById("customVoucherFeedback");
  const kode = input.value.trim().toUpperCase();

  if (!kode) return;

  const summary = getCartSummary();
  // Jika keranjang masih kosong, gunakan simulasi subtotal Rp1.000.000 agar keaktifan kode di Sheets tetap bisa dicek
  const checkSubtotal = summary.subtotal > 0 ? summary.subtotal : 1000000;

  btn.disabled = true;
  btn.innerHTML = '<span class="spinner-border spinner-border-sm"></span>';
  feedback.textContent = "";

  try {
    const res = await apiGet("validateVoucher", {
      code: kode,
      subtotal: checkSubtotal,
    });

    const v = res.data || {};
    const diskonNominal = Number(v.diskon ?? v.potongan_nominal ?? 0);
    const validCode = v.kode_voucher || kode;

    saveClaimedVoucher(validCode);
    renderActiveVoucherBanner();
    renderVoucherCards();
    trackLeadSilently("claim_custom_voucher", validCode);

    const catatanKeranjang =
      summary.subtotal === 0
        ? " (Simulasi belanja Rp1.000.000 — otomatis terpasang saat Anda checkout)."
        : " — langsung siap dipakai di keranjang Anda.";

    feedback.className = "small mt-2 text-success fw-semibold";
    feedback.textContent = `Kode ${validCode} aktif! Estimasi potongan ${formatRupiah(diskonNominal)}${catatanKeranjang}`;
  } catch (err) {
    feedback.className = "small mt-2 text-danger";
    feedback.textContent =
      err.message ||
      "Kode voucher tidak ditemukan, sudah kedaluwarsa, atau belum memenuhi minimal belanja.";
  } finally {
    btn.disabled = false;
    btn.textContent = "Cek & Klaim";
  }
}

function handleCopyCode(kode) {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(kode);
  }
  VoucherToast.fire({
    icon: "success",
    title: `Kode ${kode} disalin`,
  });
}

function handleAskQuotation() {
  trackLeadSilently("ask_quotation", "WA_BUTTON");

  const ref = getActiveReferral();
  const text = [
    `Halo *${APP_SETTINGS.NAMA_TOKO}*, saya ingin menanyakan penawaran harga / stok pengadaan perlengkapan kapal.`,
    ref !== "ORGANIC" ? `_(Ref Sales: ${ref})_` : null,
  ]
    .filter(Boolean)
    .join("\n");

  const waTarget = String(APP_SETTINGS.WA_PUSAT || "").replace(/\D/g, "");
  window.open(
    `https://wa.me/${waTarget}?text=${encodeURIComponent(text)}`,
    "_blank",
  );
}

function trackLeadSilently(eventType, detail) {
  apiPost("logLead", {
    id_sales: getActiveReferral() !== "ORGANIC" ? getActiveReferral() : "PUSAT",
    event: eventType,
    detail: detail,
    page: "voucher.html",
  }).catch(() => {
    // Abaikan error log agar tidak mengganggu pengalaman klaim pengguna
  });
}

function escapeHtml(text) {
  return String(text ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}
