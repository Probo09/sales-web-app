/**
 * Konfigurasi pusat frontend & helper global.
 */
const APP_SETTINGS = {
  API_URL:
    "https://script.google.com/macros/s/AKfycbzBjeXGG-bYIGRstMVN4sb3JGQWsC81tkKf_GPSy9OeLc0FurQycxm6UA2GjWmE9tI/exec",
  NAMA_TOKO: "Samudra Marine Supply", // Ganti dengan nama toko kapal Mas
  WA_PUSAT: "6281234567890", // Format 628... tanpa tanda +
  FREE_ONGKIR_MIN: 1500000, // Minimal belanja untuk gratis ongkir / antar pelabuhan
  STORAGE_KEYS: {
    CART: "gc_cart_items",
    REF: "gc_sales_ref",
    VOUCHER: "gc_claimed_voucher",
  },
};

function formatRupiah(angka) {
  const num = Number(angka) || 0;
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    minimumFractionDigits: 0,
  }).format(num);
}

/**
 * Tangkap kode referral dari URL (?ref=SLS-01 atau ?utm_source=...)
 * dan simpan di localStorage agar tidak hilang saat pindah halaman.
 */
function initReferralTracker() {
  const params = new URLSearchParams(window.location.search);
  const ref = params.get("ref") || params.get("utm_source");
  if (ref && ref.trim() !== "") {
    localStorage.setItem(
      APP_SETTINGS.STORAGE_KEYS.REF,
      ref.trim().toUpperCase(),
    );
  }
}

function getActiveReferral() {
  return localStorage.getItem(APP_SETTINGS.STORAGE_KEYS.REF) || "ORGANIC";
}

initReferralTracker();
