/**
 * Helper komunikasi REST API ke Google Apps Script.
 */
async function apiGet(action, params = {}) {
  const url = new URL(APP_SETTINGS.API_URL);
  url.searchParams.set("action", action);

  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== "") {
      url.searchParams.set(key, value);
    }
  });

  const response = await fetch(url.toString(), {
    method: "GET",
    redirect: "follow",
  });

  if (!response.ok) {
    throw new Error("Gagal terhubung ke server (" + response.status + ")");
  }

  const result = await response.json();
  if (result.status !== "success") {
    throw new Error(result.message || "Terjadi kesalahan pada server.");
  }

  return result;
}

async function apiPost(action, payload = {}) {
  const response = await fetch(APP_SETTINGS.API_URL, {
    method: "POST",
    redirect: "follow",
    headers: {
      "Content-Type": "text/plain;charset=utf-8",
    },
    body: JSON.stringify({ action, ...payload }),
  });

  if (!response.ok) {
    throw new Error("Gagal mengirim data (" + response.status + ")");
  }

  const result = await response.json();
  if (result.status !== "success") {
    throw new Error(result.message || "Permintaan ditolak oleh server.");
  }

  return result;
}
