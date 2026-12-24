import fs from "fs";
import path from "path";

const DB_PATH = path.resolve("orders.db.json");
let ordersCache = [];

function persist() {
  const tmp = `${DB_PATH}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify({ orders: ordersCache }, null, 2), "utf8");
  fs.renameSync(tmp, DB_PATH);
}

export async function initDb() {
  if (fs.existsSync(DB_PATH)) {
    try {
      const raw = JSON.parse(fs.readFileSync(DB_PATH, "utf8"));
      ordersCache = Array.isArray(raw.orders) ? raw.orders : [];
    } catch {
      ordersCache = [];
    }
  } else {
    persist();
  }
  return ordersCache;
}

function nextOrderId() {
  let num = ordersCache.length + 1;
  let candidate = `SFC-${String(num).padStart(3, "0")}`;
  const used = new Set(ordersCache.map((o) => String(o.order_id)));
  while (used.has(candidate)) {
    num += 1;
    candidate = `SFC-${String(num).padStart(3, "0")}`;
  }
  return candidate;
}

export async function fetchOrders() {
  await initDb();
  return [...ordersCache].reverse();
}

export async function createOrder(payload) {
  await initDb();
  const orderId = payload.order_id || nextOrderId();
  const created = {
    order_id: orderId,
    tanggal: payload.tanggal,
    waktu_sesi: payload.waktu_sesi,
    nama_pembeli: payload.nama_pembeli,
    no_wa: payload.no_wa || "-",
    kategori: payload.kategori,
    detail_pesanan: payload.detail_pesanan,
    catatan: payload.catatan || "-",
    total_harga: Number(payload.total_harga) || 0,
    status: payload.status || "Diterima",
    created_at: new Date().toISOString()
  };
  ordersCache.push(created);
  persist();
  return created;
}

export async function updateOrderStatus(orderId, status) {
  await initDb();
  const idx = ordersCache.findIndex((o) => String(o.order_id) === String(orderId));
  if (idx === -1) throw new Error(`Order ID tidak ditemukan: ${orderId}`);
  ordersCache[idx].status = status;
  persist();
}

export async function editOrder(orderId, payload) {
  await initDb();
  const idx = ordersCache.findIndex((o) => String(o.order_id) === String(orderId));
  if (idx === -1) throw new Error(`Order ID tidak ditemukan: ${orderId}`);
  const cur = ordersCache[idx];
  ordersCache[idx] = {
    ...cur,
    tanggal: payload.tanggal ?? cur.tanggal,
    waktu_sesi: payload.waktu_sesi ?? cur.waktu_sesi,
    nama_pembeli: payload.nama_pembeli ?? cur.nama_pembeli,
    no_wa: payload.no_wa ?? cur.no_wa,
    kategori: payload.kategori ?? cur.kategori,
    detail_pesanan: payload.detail_pesanan ?? cur.detail_pesanan,
    catatan: payload.catatan ?? cur.catatan,
    total_harga: payload.total_harga ?? cur.total_harga,
    status: payload.status ?? cur.status
  };
  persist();
}

export async function deleteOrder(orderId) {
  await initDb();
  const before = ordersCache.length;
  ordersCache = ordersCache.filter((o) => String(o.order_id) !== String(orderId));
  if (ordersCache.length === before) throw new Error(`Order ID tidak ditemukan: ${orderId}`);
  persist();
}