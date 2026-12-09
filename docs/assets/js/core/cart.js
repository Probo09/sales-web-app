/**
 * Modul manajemen keranjang belanja berbasis localStorage.
 * Dipakai bersama oleh halaman katalog (index.html) dan checkout (checkout.html).
 */

function getCart() {
  try {
    const raw = localStorage.getItem(APP_SETTINGS.STORAGE_KEYS.CART);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch (err) {
    return [];
  }
}

function saveCart(items) {
  localStorage.setItem(APP_SETTINGS.STORAGE_KEYS.CART, JSON.stringify(items));
}

function addToCart(product) {
  const cart = getCart();
  const existing = cart.find((item) => item.id_produk === product.id_produk);
  const maxStok = Number(product.stok_sisa) || 0;

  if (maxStok <= 0) {
    return { ok: false, message: "Stok produk sedang habis." };
  }

  if (existing) {
    if (existing.qty >= maxStok) {
      return {
        ok: false,
        message: `Maksimal pembelian sesuai sisa stok (${maxStok}).`,
      };
    }
    existing.qty += 1;
    existing.stok_sisa = maxStok;
    existing.foto_url = product.foto_url || "";
    existing.harga_jual = Number(product.harga_jual) || 0;
  } else {
    cart.push({
      id_produk: product.id_produk,
      nama_produk: product.nama_produk,
      harga_jual: Number(product.harga_jual) || 0,
      stok_sisa: maxStok,
      foto_url: product.foto_url || "",
      qty: 1,
    });
  }

  saveCart(cart);
  return { ok: true, message: `${product.nama_produk} masuk ke keranjang.` };
}

function updateCartQty(idProduk, delta) {
  const cart = getCart();
  const index = cart.findIndex((item) => item.id_produk === idProduk);
  if (index === -1)
    return { ok: false, message: "Produk tidak ditemukan di keranjang." };

  const target = cart[index];
  const nextQty = target.qty + delta;

  if (nextQty <= 0) {
    cart.splice(index, 1);
  } else if (nextQty > target.stok_sisa) {
    return { ok: false, message: `Stok tersisa hanya ${target.stok_sisa}.` };
  } else {
    target.qty = nextQty;
  }

  saveCart(cart);
  return { ok: true, message: "Jumlah keranjang diperbarui." };
}

function removeFromCart(idProduk) {
  const filtered = getCart().filter((item) => item.id_produk !== idProduk);
  saveCart(filtered);
}

function clearCart() {
  localStorage.removeItem(APP_SETTINGS.STORAGE_KEYS.CART);
}

function getCartSummary() {
  const cart = getCart();
  const totalQty = cart.reduce((sum, item) => sum + item.qty, 0);
  const subtotal = cart.reduce(
    (sum, item) => sum + item.harga_jual * item.qty,
    0,
  );
  const sisaGratisOngkir = Math.max(0, APP_SETTINGS.FREE_ONGKIR_MIN - subtotal);

  return {
    items: cart,
    totalQty,
    subtotal,
    sisaGratisOngkir,
    isGratisOngkir: subtotal >= APP_SETTINGS.FREE_ONGKIR_MIN && totalQty > 0,
  };
}
