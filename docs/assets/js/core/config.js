/**
 * Konfigurasi pusat frontend & helper global.
 */
const APP_SETTINGS = {
  API_URL:
    "https://script.google.com/macros/s/AKfycbzBjeXGG-bYIGRstMVN4sb3JGQWsC81tkKf_GPSy9OeLc0FurQycxm6UA2GjWmE9tI/exec",
  NAMA_TOKO: "GlowCare Official Store",
  WA_PUSAT: "6281234567890", // Samakan dengan Config.js di backend
  FREE_ONGKIR_MIN: 200000,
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

// Jalankan otomatis setiap halaman dimuat
initReferralTracker();
