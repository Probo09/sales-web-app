/**
 * Logika halaman Invoice Digital (docs/invoice.html).
 * Mengambil detail pesanan langsung dari Google Sheets via endpoint getInvoice.
 */

let currentInvoiceData = null;

const InvoiceToast = Swal.mixin({
  toast: true,
  position: "top-end",
  showConfirmButton: false,
  timer: 1800,
  timerProgressBar: true,
});

document.addEventListener("DOMContentLoaded", initInvoicePage);

function initInvoicePage() {
  document.getElementById("brandName").textContent = APP_SETTINGS.NAMA_TOKO;
  document.getElementById("invStoreName").textContent = APP_SETTINGS.NAMA_TOKO;
  document.getElementById("invNoteStore").textContent = APP_SETTINGS.NAMA_TOKO;

  document
    .getElementById("invoiceSearchForm")
    .addEventListener("submit", handleSearchSubmit);
  document
    .getElementById("btnPrintInvoice")
    .addEventListener("click", () => window.print());
  document
    .getElementById("btnCopyInvoiceLink")
    .addEventListener("click", handleCopyLink);
  document
    .getElementById("btnContactSalesWa")
    .addEventListener("click", handleContactWa);

  // Cek parameter ?inv=INV-XXXX-XXX di URL
  const params = new URLSearchParams(window.location.search);
  const invCode = (params.get("inv") || "").trim().toUpperCase();

  if (invCode) {
    document.getElementById("invoiceSearchInput").value = invCode;
    loadInvoice(invCode);
  }
}

function handleSearchSubmit(e) {
  e.preventDefault();
  const invCode = document
    .getElementById("invoiceSearchInput")
    .value.trim()
    .toUpperCase();
  if (!invCode) return;

  // Perbarui URL di address bar tanpa reload agar link bisa langsung disalin
  const nextUrl = new URL(window.location.href);
  nextUrl.searchParams.set("inv", invCode);
  window.history.replaceState({}, "", nextUrl.toString());

  loadInvoice(invCode);
}

async function loadInvoice(noInvoice) {
  const loadingEl = document.getElementById("invoiceLoading");
  const errorEl = document.getElementById("invoiceError");
  const cardEl = document.getElementById("invoiceCard");
  const btnSearch = document.getElementById("btnSearchInvoice");

  loadingEl.classList.remove("d-none");
  errorEl.classList.add("d-none");
  cardEl.classList.add("d-none");
  btnSearch.disabled = true;

  try {
    const res = await apiGet("getInvoice", { inv: noInvoice });
    currentInvoiceData = res.data || null;

    if (!currentInvoiceData || !currentInvoiceData.no_invoice) {
      throw new Error("Data invoice kosong atau tidak valid.");
    }

    renderInvoice(currentInvoiceData);
    cardEl.classList.remove("d-none");
  } catch (err) {
    currentInvoiceData = null;
    document.getElementById("invoiceErrorMessage").textContent =
      err.message || `Nomor invoice ${noInvoice} tidak ditemukan di sistem.`;
    errorEl.classList.remove("d-none");
  } finally {
    loadingEl.classList.add("d-none");
    btnSearch.disabled = false;
  }
}

function renderInvoice(inv) {
  document.title = `Invoice ${inv.no_invoice} — ${APP_SETTINGS.NAMA_TOKO}`;

  document.getElementById("invNumber").textContent = inv.no_invoice;
  document.getElementById("invBuyerName").textContent = inv.nama_pembeli || "-";
  document.getElementById("invBuyerPhone").textContent = formatPhoneDisplay(
    inv.no_wa_pembeli,
  );
  document.getElementById("invBuyerAddress").textContent =
    inv.alamat_kirim || "-";
  document.getElementById("invDate").textContent = formatTanggalIndonesia(
    inv.tanggal,
  );
  document.getElementById("invSalesName").textContent =
    inv.nama_sales || "Admin Pusat";
  document.getElementById("invSalesId").textContent = inv.id_sales || "PUSAT";

  // Badge status dinamis sesuai sheet Transaksi
  const badgeEl = document.getElementById("invStatusBadge");
  const statusInfo = getStatusMeta(inv.status_order);
  badgeEl.className = `status-pill ${statusInfo.className}`;
  badgeEl.innerHTML = `<i class="bi ${statusInfo.icon}"></i><span>${escapeHtml(statusInfo.label)}</span>`;

  // Render baris item
  const items = Array.isArray(inv.items) ? inv.items : [];
  const tbody = document.getElementById("invItemsBody");

  if (items.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="5" class="text-center text-muted small py-4">Tidak ada rincian barang tercatat.</td>
      </tr>
    `;
  } else {
    tbody.innerHTML = items
      .map((item, idx) => {
        const qty = Number(item.qty) || 0;
        const harga = Number(item.harga_satuan) || 0;
        const lineTotal = Number(item.subtotal_item) || qty * harga;
        return `
        <tr>
          <td class="text-center text-muted small">${idx + 1}</td>
          <td>
            <div class="fw-semibold text-dark">${escapeHtml(item.nama_produk)}</div>
            <div class="text-muted" style="font-size: 0.72rem;">Kode: ${escapeHtml(item.id_produk)}</div>
          </td>
          <td class="text-center fw-semibold">${qty}</td>
          <td class="text-end text-nowrap">${formatRupiah(harga)}</td>
          <td class="text-end fw-bold text-nowrap">${formatRupiah(lineTotal)}</td>
        </tr>
      `;
      })
      .join("");
  }

  // Render ringkasan biaya
  const subtotal = Number(inv.subtotal) || 0;
  const diskon = Number(inv.diskon) || 0;
  const ongkir = Number(inv.ongkir) || 0;
  const totalBayar =
    Number(inv.total_bayar) || Math.max(0, subtotal - diskon + ongkir);

  document.getElementById("invSubtotal").textContent = formatRupiah(subtotal);

  const discountRow = document.getElementById("invDiscountRow");
  if (diskon > 0) {
    discountRow.classList.remove("d-none");
    document.getElementById("invVoucherCode").textContent =
      inv.kode_voucher || "PROMO";
    document.getElementById("invDiscount").textContent =
      `-${formatRupiah(diskon)}`;
  } else {
    discountRow.classList.add("d-none");
  }

  document.getElementById("invShipping").textContent =
    ongkir > 0 ? formatRupiah(ongkir) : "Konfirmasi via WA";
  document.getElementById("invTotal").textContent = formatRupiah(totalBayar);
}

function getStatusMeta(status) {
  const s = String(status || "Baru")
    .trim()
    .toLowerCase();
  if (s === "diproses") {
    return {
      label: "Sedang Diproses",
      icon: "bi-truck",
      className: "status-diproses",
    };
  }
  if (s === "selesai") {
    return {
      label: "Selesai / Lunas",
      icon: "bi-check-circle-fill",
      className: "status-selesai",
    };
  }
  if (s === "batal") {
    return {
      label: "Dibatalkan",
      icon: "bi-x-circle-fill",
      className: "status-batal",
    };
  }
  return {
    label: "Menunggu Konfirmasi",
    icon: "bi-clock-fill",
    className: "status-baru",
  };
}

function handleCopyLink() {
  if (!currentInvoiceData) return;
  const url = window.location.href;
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(url);
  }
  InvoiceToast.fire({
    icon: "success",
    title: "Link invoice berhasil disalin",
  });
}

function handleContactWa() {
  if (!currentInvoiceData) return;
  const inv = currentInvoiceData;
  const targetWa = normalizePhone(inv.wa_tujuan || APP_SETTINGS.WA_PUSAT);
  const text = [
    `Halo *${APP_SETTINGS.NAMA_TOKO}*, saya ingin menanyakan / konfirmasi pesanan:`,
    `*No. Invoice:* ${inv.no_invoice}`,
    `*Atas Nama:* ${inv.nama_pembeli}`,
    `*Total Tagihan:* ${formatRupiah(inv.total_bayar)}`,
    `*Link Invoice:* ${window.location.href}`,
  ].join("\n");

  window.open(
    `https://wa.me/${targetWa}?text=${encodeURIComponent(text)}`,
    "_blank",
  );
}

function normalizePhone(raw) {
  let digits = String(raw || "").replace(/\D/g, "");
  if (digits.startsWith("0")) return "62" + digits.slice(1);
  if (digits.startsWith("8")) return "62" + digits;
  return digits;
}

function formatPhoneDisplay(raw) {
  const digits = String(raw || "").replace(/\D/g, "");
  if (!digits) return "-";
  return digits.startsWith("62") ? "+" + digits : digits;
}

function formatTanggalIndonesia(rawDate) {
  if (!rawDate) return "-";

  const str = String(rawDate).trim();
  let date = null;

  // Tangani jika format string DD/MM/YYYY HH:mm:ss
  const dmyMatch = str.match(
    /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/,
  );
  if (dmyMatch) {
    date = new Date(
      Number(dmyMatch[3]),
      Number(dmyMatch[2]) - 1,
      Number(dmyMatch[1]),
      Number(dmyMatch[4] || 0),
      Number(dmyMatch[5] || 0),
      Number(dmyMatch[6] || 0),
    );
  } else {
    // Hapus teks zona waktu dalam kurung seperti "(Waktu Indonesia)" agar aman di semua browser (termasuk Safari/iPhone)
    const cleaned = str.replace(/\s*\([^)]*\)\s*$/, "").trim();
    date = new Date(cleaned);
  }

  if (isNaN(date.getTime())) {
    return str;
  }

  const formatter = new Intl.DateTimeFormat("id-ID", {
    timeZone: "Asia/Jakarta",
    weekday: "long",
    day: "2-digit",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  });

  const parts = {};
  formatter.formatToParts(date).forEach((p) => {
    parts[p.type] = p.value;
  });

  const hour = parts.hour === "24" ? "00" : parts.hour;
  return `${parts.weekday}, ${parts.day} ${parts.month} ${parts.year} ${hour}:${parts.minute}:${parts.second}`;
}

function escapeHtml(text) {
  return String(text ?? "")
    .replace(/&/g, "&" + "amp;")
    .replace(/</g, "&" + "lt;")
    .replace(/>/g, "&" + "gt;")
    .replace(/"/g, "&" + "quot;")
    .replace(/'/g, "&" + "#039;");
}
