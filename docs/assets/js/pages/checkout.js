/**
 * Logika halaman checkout (docs/checkout.html).
 * Sudah diselaraskan dengan OrderService.js, ProductService.js, dan invoice.html.
 * Dilengkapi optimasi thumbnail Cloudinary (WebP w_200) dan fallback placeholder.
 */

let appliedVoucher = null; // Format: { kode, diskon, min_belanja }

// Gambar bawaan jika kolom foto_url kosong atau link gambar rusak.
// Bisa memakai file lokal ("assets/img/placeholder-produk.jpg") atau URL mentah Cloudinary.
const DEFAULT_PRODUCT_IMAGE =
  "https://res.cloudinary.com/dcwzi7qt/image/upload/v1796809997/default.jpg";

document.addEventListener("DOMContentLoaded", initCheckoutPage);

function initCheckoutPage() {
  document.getElementById("brandName").textContent = APP_SETTINGS.NAMA_TOKO;

  const activeRef = getActiveReferral();
  if (activeRef !== "ORGANIC") {
    document.getElementById("refSummaryRow").classList.remove("d-none");
    document.getElementById("summaryRefCode").textContent = activeRef;
  }

  const savedVoucher = localStorage.getItem(APP_SETTINGS.STORAGE_KEYS.VOUCHER);
  if (savedVoucher) {
    document.getElementById("voucherInput").value = savedVoucher;
  }

  document
    .getElementById("btnApplyVoucher")
    .addEventListener("click", handleApplyVoucher);
  document
    .getElementById("checkoutForm")
    .addEventListener("submit", handleSubmitOrder);

  renderCheckout();
}

function optimizeCloudinaryUrl(rawUrl, width = 200) {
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

function getCheckoutThumbUrl(rawUrl) {
  const optimized = optimizeCloudinaryUrl(rawUrl, 200);
  return optimized || optimizeCloudinaryUrl(DEFAULT_PRODUCT_IMAGE, 200);
}

function handleCheckoutImageError(img) {
  if (img.dataset.fallbackApplied === "1") return;
  img.dataset.fallbackApplied = "1";
  img.src = optimizeCloudinaryUrl(DEFAULT_PRODUCT_IMAGE, 200);
}

function renderCheckout() {
  const summary = getCartSummary();
  const emptyState = document.getElementById("emptyCartState");
  const content = document.getElementById("checkoutContent");

  if (summary.totalQty === 0) {
    emptyState.classList.remove("d-none");
    content.classList.add("d-none");
    return;
  }

  emptyState.classList.add("d-none");
  content.classList.remove("d-none");
  document.getElementById("itemCountBadge").textContent =
    `${summary.totalQty} item`;

  const listEl = document.getElementById("checkoutItemList");
  listEl.innerHTML = summary.items
    .map((item) => {
      const lineTotal = item.harga_jual * item.qty;
      const thumbSrc = getCheckoutThumbUrl(item.foto_url);
      const rawStok = item.stok_sisa ?? item.max_stok;
      const hasStokInfo =
        rawStok !== undefined && rawStok !== null && rawStok !== "";
      const stokSisa = hasStokInfo ? Number(rawStok) || 0 : null;

      let stokBadgeHtml = "";
      if (hasStokInfo) {
        if (stokSisa <= 0) {
          stokBadgeHtml = `<span class="mx-1">•</span><span class="text-danger fw-semibold">Stok habis</span>`;
        } else if (stokSisa <= 5) {
          stokBadgeHtml = `<span class="mx-1">•</span><span class="text-warning fw-semibold">Sisa stok: ${stokSisa}</span>`;
        } else {
          stokBadgeHtml = `<span class="mx-1">•</span><span class="text-success">Sisa stok: ${stokSisa}</span>`;
        }
      }

      const isMaxQty = hasStokInfo && item.qty >= stokSisa;

      return `
      <div class="d-flex gap-3 align-items-center pb-3 border-bottom">
        <img
          src="${escapeHtml(thumbSrc)}"
          alt="${escapeHtml(item.nama_produk)}"
          class="checkout-thumb flex-shrink-0"
          loading="lazy"
          decoding="async"
          onerror="handleCheckoutImageError(this)"
        />
        <div class="flex-grow-1 min-w-0">
          <div class="fw-bold small text-truncate">${escapeHtml(item.nama_produk)}</div>
          <div class="text-muted small mb-2">
            ${formatRupiah(item.harga_jual)} / unit${stokBadgeHtml}
          </div>
          <div class="d-flex align-items-center justify-content-between gap-2">
            <div class="qty-stepper">
              <button type="button" aria-label="Kurangi" onclick="handleQtyChange('${escapeHtml(item.id_produk)}', -1)">-</button>
              <span>${item.qty}</span>
              <button type="button" aria-label="Tambah" ${isMaxQty ? "disabled" : ""} onclick="handleQtyChange('${escapeHtml(item.id_produk)}', 1)">+</button>
            </div>
            <div class="fw-bold small text-primary">${formatRupiah(lineTotal)}</div>
          </div>
        </div>
        <button type="button" class="btn btn-sm text-danger p-1" title="Hapus item" onclick="handleRemoveItem('${escapeHtml(item.id_produk)}')">
          <i class="bi bi-trash3"></i>
        </button>
      </div>
    `;
    })
    .join("");

  if (appliedVoucher && summary.subtotal < appliedVoucher.min_belanja) {
    appliedVoucher = null;
    setVoucherStatus(
      "Voucher dilepas karena subtotal di bawah batas minimal belanja.",
      "text-warning",
    );
  }

  renderSummary();
}

function handleQtyChange(idProduk, delta) {
  const result = updateCartQty(idProduk, delta);
  if (!result.ok) {
    Swal.fire({
      icon: "warning",
      title: "Batas Stok",
      text: result.message,
      timer: 2000,
      showConfirmButton: false,
    });
  }
  renderCheckout();
}

function handleRemoveItem(idProduk) {
  removeFromCart(idProduk);
  renderCheckout();
}

async function handleApplyVoucher() {
  const input = document.getElementById("voucherInput");
  const btn = document.getElementById("btnApplyVoucher");
  const kode = input.value.trim().toUpperCase();

  if (!kode) {
    appliedVoucher = null;
    setVoucherStatus("Masukkan kode voucher terlebih dahulu.", "text-danger");
    renderSummary();
    return;
  }

  const summary = getCartSummary();
  btn.disabled = true;
  btn.innerHTML = '<span class="spinner-border spinner-border-sm"></span>';

  try {
    const res = await apiGet("validateVoucher", {
      code: kode,
      subtotal: summary.subtotal,
    });

    const v = res.data || {};
    const diskonNominal = Number(v.nominal_diskon ?? v.diskon ?? 0);

    appliedVoucher = {
      kode: v.kode_voucher || kode,
      diskon: Math.min(diskonNominal, summary.subtotal),
      min_belanja: Number(v.min_belanja || 0),
    };

    localStorage.setItem(
      APP_SETTINGS.STORAGE_KEYS.VOUCHER,
      appliedVoucher.kode,
    );
    setVoucherStatus(
      `Voucher aktif! Hemat ${formatRupiah(appliedVoucher.diskon)}.`,
      "text-success fw-semibold",
    );
  } catch (err) {
    appliedVoucher = null;
    setVoucherStatus(
      err.message || "Kode voucher tidak valid atau kuota habis.",
      "text-danger",
    );
  } finally {
    btn.disabled = false;
    btn.textContent = "Pakai";
    renderSummary();
  }
}

function renderSummary() {
  const summary = getCartSummary();
  const diskon = appliedVoucher ? appliedVoucher.diskon : 0;
  const totalAkhir = Math.max(0, summary.subtotal - diskon);

  document.getElementById("summaryQty").textContent = summary.totalQty;
  document.getElementById("summarySubtotal").textContent = formatRupiah(
    summary.subtotal,
  );
  document.getElementById("summaryTotal").textContent =
    formatRupiah(totalAkhir);

  const discountRow = document.getElementById("discountRow");
  if (appliedVoucher && diskon > 0) {
    discountRow.classList.remove("d-none");
    document.getElementById("appliedVoucherCode").textContent =
      appliedVoucher.kode;
    document.getElementById("summaryDiscount").textContent =
      `-${formatRupiah(diskon)}`;
  } else {
    discountRow.classList.add("d-none");
  }

  const shippingEl = document.getElementById("summaryShipping");
  const hintEl = document.getElementById("ongkirHint");
  if (summary.isGratisOngkir) {
    shippingEl.innerHTML =
      '<span class="text-success">Gratis Antar Pelabuhan</span>';
    hintEl.innerHTML =
      '<i class="bi bi-check-circle-fill text-success me-1"></i>Pesanan memenuhi syarat Gratis Antar area pelabuhan.';
  } else {
    shippingEl.textContent = "Konfirmasi via WA";
    hintEl.textContent = `Tambah ${formatRupiah(summary.sisaGratisOngkir)} lagi untuk Gratis Antar Pelabuhan.`;
  }
}

async function handleSubmitOrder(e) {
  e.preventDefault();

  const summary = getCartSummary();
  if (summary.totalQty === 0) return;

  const nama = document.getElementById("buyerName").value.trim();
  const rawPhone = document.getElementById("buyerPhone").value.trim();
  const kapal = document.getElementById("vesselName").value.trim();
  const alamat = document.getElementById("buyerAddress").value.trim();
  const catatan = document.getElementById("orderNote").value.trim();

  if (!nama || !rawPhone || !alamat) {
    Swal.fire({
      icon: "warning",
      title: "Data Belum Lengkap",
      text: "Mohon isi Nama Pemesan, No. WhatsApp, dan Alamat / Pelabuhan Tujuan.",
    });
    return;
  }

  const phone = normalizePhone(rawPhone);
  if (phone.length < 10) {
    Swal.fire({
      icon: "warning",
      title: "Nomor WhatsApp Tidak Valid",
      text: "Pastikan nomor WhatsApp diisi minimal 10 digit angka.",
    });
    return;
  }

  const alamatParts = [];
  if (kapal) alamatParts.push(`[${kapal}]`);
  alamatParts.push(alamat);
  if (catatan) alamatParts.push(`(Catatan: ${catatan})`);

  const activeRef = getActiveReferral();

  const payload = {
    customer: {
      nama: nama,
      no_wa: phone,
      alamat: alamatParts.join(" "),
    },
    tracking: {
      id_sales: activeRef !== "ORGANIC" ? activeRef : "PUSAT",
      sumber_traffic: activeRef !== "ORGANIC" ? "referral" : "direct",
    },
    voucher_code: appliedVoucher ? appliedVoucher.kode : "",
    ongkir: 0,
    items: summary.items.map((item) => ({
      id_produk: item.id_produk,
      qty: item.qty,
    })),
  };

  const btn = document.getElementById("btnSubmitOrder");
  btn.disabled = true;
  btn.innerHTML =
    '<span class="spinner-border spinner-border-sm me-2"></span>Menyimpan pesanan...';

  try {
    const res = await apiPost("createOrder", payload);
    const data = res.data || {};
    const noInvoice = data.no_invoice || "INV-NEW";
    const targetWa = normalizePhone(data.wa_tujuan || APP_SETTINGS.WA_PUSAT);
    const namaSales = data.nama_sales || "";
    const invoiceUrl = new URL(
      `invoice.html?inv=${encodeURIComponent(noInvoice)}`,
      window.location.href,
    ).href;

    const serverTotals = {
      subtotal: Number(data.subtotal ?? summary.subtotal),
      diskon: Number(
        data.diskon ?? (appliedVoucher ? appliedVoucher.diskon : 0),
      ),
      total_bayar: Number(data.total_bayar ?? summary.subtotal),
    };

    const waText = buildWhatsAppMessage({
      noInvoice,
      nama,
      kapal,
      alamat,
      catatan,
      items: summary.items,
      voucherCode: payload.voucher_code,
      refCode: activeRef,
      namaSales,
      totals: serverTotals,
      invoiceUrl,
    });
    const waUrl = `https://wa.me/${targetWa}?text=${encodeURIComponent(waText)}`;

    clearCart();
    localStorage.removeItem(APP_SETTINGS.STORAGE_KEYS.VOUCHER);

    const confirmRes = await Swal.fire({
      icon: "success",
      title: "Pesanan Tercatat!",
      html:
        `Nomor Invoice: <strong>${escapeHtml(noInvoice)}</strong><br/>` +
        `<span class="small text-muted">Klik tombol di bawah untuk mengirim rincian ke WhatsApp${namaSales ? " (" + escapeHtml(namaSales) + ")" : ""}, lalu melihat nota digital Anda.</span>`,
      confirmButtonText:
        '<i class="bi bi-whatsapp me-1"></i> Kirim ke WhatsApp',
      confirmButtonColor: "#16a34a",
      allowOutsideClick: false,
    });

    if (confirmRes.isConfirmed) {
      window.open(waUrl, "_blank");
    }
    window.location.href = `invoice.html?inv=${encodeURIComponent(noInvoice)}`;
  } catch (err) {
    Swal.fire({
      icon: "error",
      title: "Gagal Memproses Pesanan",
      text:
        err.message ||
        "Terjadi kendala saat menghubungi server. Silakan coba lagi.",
    });
  } finally {
    btn.disabled = false;
    btn.innerHTML =
      '<i class="bi bi-whatsapp fs-5"></i><span>Kirim Pesanan ke WhatsApp</span>';
  }
}

function buildWhatsAppMessage({
  noInvoice,
  nama,
  kapal,
  alamat,
  catatan,
  items,
  voucherCode,
  refCode,
  namaSales,
  totals,
  invoiceUrl,
}) {
  const itemLines = items
    .map(
      (item, idx) =>
        `${idx + 1}. ${item.nama_produk} (${item.qty}x) = ${formatRupiah(item.harga_jual * item.qty)}`,
    )
    .join("\n");

  const lines = [
    `Halo *${APP_SETTINGS.NAMA_TOKO}*, saya ingin konfirmasi pesanan:`,
    "",
    `*No. Invoice:* ${noInvoice}`,
    `*Pemesan:* ${nama}`,
    kapal ? `*Kapal / Perusahaan:* ${kapal}` : null,
    `*Tujuan Kirim:* ${alamat}`,
    catatan ? `*Catatan:* ${catatan}` : null,
    "",
    "*Rincian Barang:*",
    itemLines,
    "",
    `Subtotal: ${formatRupiah(totals.subtotal)}`,
    totals.diskon > 0
      ? `Voucher (${voucherCode}): -${formatRupiah(totals.diskon)}`
      : null,
    `*Estimasi Total: ${formatRupiah(totals.total_bayar)}*`,
    invoiceUrl ? `*Invoice Digital:* ${invoiceUrl}` : null,
    refCode !== "ORGANIC"
      ? `_(Ref Sales: ${refCode}${namaSales ? " - " + namaSales : ""})_`
      : null,
  ].filter(Boolean);

  return lines.join("\n");
}

function normalizePhone(raw) {
  let digits = String(raw || "").replace(/\D/g, "");
  if (digits.startsWith("0")) {
    digits = "62" + digits.slice(1);
  } else if (digits.startsWith("8")) {
    digits = "62" + digits;
  }
  return digits;
}

function setVoucherStatus(msg, className) {
  const el = document.getElementById("voucherStatus");
  el.className = `small mt-1 ${className}`;
  el.textContent = msg;
}

function escapeHtml(text) {
  return String(text ?? "")
    .replace(/&/g, "&" + "amp;")
    .replace(/</g, "&" + "lt;")
    .replace(/>/g, "&" + "gt;")
    .replace(/"/g, "&" + "quot;")
    .replace(/'/g, "&" + "#039;");
}
