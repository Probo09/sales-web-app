/**
 * Logika halaman klaim voucher dinamis (docs/voucher.html).
 * Memuat voucher aktif dari Google Sheets via endpoint getVouchers
 * dengan cache localStorage (stale-while-revalidate).
 */

let allVouchers = [];

const VOUCHERS_CACHE_KEY = "sms_vouchers_cache_v1";
const VOUCHERS_CACHE_TTL_MS = 15 * 60 * 1000; // 15 menit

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
  loadVouchers();
}

function readVouchersCache() {
  try {
    const raw = localStorage.getItem(VOUCHERS_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.data)) return null;
    if (Date.now() - Number(parsed.savedAt || 0) > VOUCHERS_CACHE_TTL_MS) {
      return null;
    }
    return parsed.data;
  } catch (err) {
    return null;
  }
}

function saveVouchersCache(vouchers) {
  try {
    localStorage.setItem(
      VOUCHERS_CACHE_KEY,
      JSON.stringify({
        savedAt: Date.now(),
        data: vouchers,
      }),
    );
  } catch (err) {
    // Abaikan jika mode private atau kuota storage penuh
  }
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

function renderVoucherSkeletons(count = 3) {
  const container = document.getElementById("voucherList");
  container.innerHTML = Array.from({ length: count })
    .map(
      () => `
    <div class="col-md-6 col-lg-4">
      <div class="voucher-ticket h-100 p-3">
        <div class="skeleton mb-3" style="height: 88px; border-radius: 14px;"></div>
        <div class="skeleton mb-2" style="height: 18px; width: 70%;"></div>
        <div class="skeleton mb-3" style="height: 14px; width: 95%;"></div>
        <div class="skeleton mb-3" style="height: 32px; width: 55%;"></div>
        <div class="skeleton" style="height: 40px; width: 100%; border-radius: 12px;"></div>
      </div>
    </div>
  `,
    )
    .join("");
}

async function loadVouchers(forceRefresh = false) {
  const cachedVouchers = forceRefresh ? null : readVouchersCache();
  let renderedFromCache = false;

  if (cachedVouchers !== null) {
    allVouchers = cachedVouchers;
    renderVoucherCards();
    renderedFromCache = true;
  } else {
    renderVoucherSkeletons(3);
  }

  try {
    const res = await apiGet("getVouchers");
    const freshVouchers = Array.isArray(res.data) ? res.data : [];
    const hasChanged =
      !renderedFromCache ||
      JSON.stringify(freshVouchers) !== JSON.stringify(allVouchers);

    saveVouchersCache(freshVouchers);

    if (hasChanged) {
      allVouchers = freshVouchers;
      renderVoucherCards();
    }
  } catch (err) {
    if (renderedFromCache) {
      console.warn("Gagal menyegarkan voucher di latar belakang:", err);
      return;
    }

    const container = document.getElementById("voucherList");
    container.innerHTML = `
      <div class="col-12">
        <div class="alert alert-danger rounded-4 d-flex justify-content-between align-items-center">
          <span><i class="bi bi-exclamation-triangle-fill me-2"></i>Gagal memuat voucher: ${escapeHtml(err.message)}</span>
          <button class="btn btn-sm btn-danger rounded-pill px-3" onclick="loadVouchers(true)">Coba Lagi</button>
        </div>
      </div>
    `;
  }
}

function renderVoucherCards() {
  const container = document.getElementById("voucherList");
  const claimedCode = getClaimedVoucher();

  if (allVouchers.length === 0) {
    container.innerHTML = `
      <div class="col-12">
        <div class="checkout-card p-4 text-center text-muted">
          <i class="bi bi-ticket-perforated fs-1 d-block mb-2 opacity-50"></i>
          <div class="fw-semibold text-dark">Belum ada voucher promo publik saat ini</div>
          <div class="small">Jika Anda menerima kode khusus dari tim sales, masukkan pada kolom cek voucher di bawah.</div>
        </div>
      </div>
    `;
    return;
  }

  container.innerHTML = allVouchers
    .map((v) => {
      const isClaimed = claimedCode === v.kode_voucher;
      const isPersen = v.jenis_potongan === "Persen";
      const potonganText = isPersen
        ? `Diskon ${v.nilai_potongan}%`
        : `Potongan ${formatRupiah(v.nilai_potongan)}`;
      const judul = isPersen
        ? `Promo Hemat ${v.nilai_potongan}% Pengadaan Kapal`
        : `Potongan Langsung ${formatRupiah(v.nilai_potongan)}`;
      const minBelanjaText =
        v.min_belanja > 0
          ? `Min. belanja ${formatRupiah(v.min_belanja)}`
          : "Tanpa minimal belanja";
      const deskripsi =
        v.min_belanja > 0
          ? `Berlaku untuk pembelian perlengkapan kapal dengan total transaksi minimal ${formatRupiah(v.min_belanja)}.`
          : "Berlaku langsung untuk seluruh perlengkapan kapal di katalog tanpa batas minimal transaksi.";

      return `
      <div class="col-md-6 col-lg-4">
        <article class="voucher-ticket h-100 d-flex flex-column ${isClaimed ? "claimed" : ""}">
          <div class="voucher-stub">
            <div class="d-flex justify-content-between align-items-center mb-2">
              <span class="hero-pill"><i class="bi bi-fire text-warning"></i> Sisa ${v.sisa_kuota} kuota</span>
              ${isClaimed ? '<span class="badge rounded-pill text-bg-warning text-dark fw-bold"><i class="bi bi-check-circle-fill me-1"></i>Diklaim</span>' : ""}
            </div>
            <div class="fs-4 fw-bold">${escapeHtml(potonganText)}</div>
            <div class="small text-white-50">${escapeHtml(minBelanjaText)}</div>
          </div>

          <div class="p-3 d-flex flex-column flex-grow-1">
            <h3 class="h6 fw-bold mb-1">${escapeHtml(judul)}</h3>
            <p class="text-muted small mb-3 flex-grow-1">${escapeHtml(deskripsi)}</p>

            <div class="d-flex align-items-center justify-content-between gap-2 mb-3">
              <span class="voucher-code-pill">
                <i class="bi bi-tag-fill text-primary"></i>
                <span>${escapeHtml(v.kode_voucher)}</span>
              </span>
              <button
                type="button"
                class="btn btn-sm btn-outline-secondary rounded-3"
                title="Salin kode"
                onclick="handleCopyCode('${escapeHtml(v.kode_voucher)}')"
              >
                <i class="bi bi-clipboard"></i> Salin
              </button>
            </div>

            <button
              type="button"
              class="btn btn-claim-voucher w-100 ${isClaimed ? "is-claimed" : ""}"
              onclick="handleClaimCardVoucher('${escapeHtml(v.kode_voucher)}', ${Number(v.min_belanja) || 0})"
            >
              ${
                isClaimed
                  ? '<i class="bi bi-check2-circle me-1"></i> Tersimpan — Lanjut Belanja'
                  : '<i class="bi bi-ticket-perforated-fill me-1"></i> Klaim & Pakai Voucher'
              }
            </button>
          </div>
        </article>
      </div>
    `;
    })
    .join("");
}

async function handleClaimCardVoucher(kode, minBelanja) {
  saveClaimedVoucher(kode);
  renderActiveVoucherBanner();
  renderVoucherCards();

  trackLeadSilently("Klaim Voucher", kode);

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
    const diskonNominal = Number(v.nominal_diskon ?? v.diskon ?? 0);
    const validCode = v.kode_voucher || kode;

    saveClaimedVoucher(validCode);
    renderActiveVoucherBanner();
    renderVoucherCards();
    trackLeadSilently("Cek Voucher Khusus", validCode);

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
      "Kode voucher tidak ditemukan, kuota habis, atau belum memenuhi minimal belanja.";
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
  trackLeadSilently("Minta Penawaran WA", "Halaman Voucher");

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

function trackLeadSilently(jenisAksi, detailMinat) {
  const activeRef = getActiveReferral();
  apiPost("logLead", {
    jenis_aksi: jenisAksi,
    sumber_traffic: activeRef !== "ORGANIC" ? "referral" : "direct",
    id_sales: activeRef !== "ORGANIC" ? activeRef : "PUSAT",
    detail_minat: detailMinat,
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
