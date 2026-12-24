import "dotenv/config";
import path from "path";
import http from "http";
import express from "express";
import { Server } from "socket.io";
import { fileURLToPath } from "url";
import {
  initDb,
  fetchOrders,
  createOrder,
  updateOrderStatus,
  editOrder,
  deleteOrder
} from "./src/services/db.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ALLOWED_STATUSES = ["Diterima", "Disiapkan", "Siap Diambil", "Pesanan Diterima"];
const ALLOWED_CATEGORIES = ["Ayam Goreng", "Ayam Mentah", "Campur"];
const ALLOWED_SESSIONS = ["Pagi", "Siang", "Sore", "Malam"];

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.json());
app.get("/", (req, res) => res.redirect("/admin.html"));
app.use(express.static(path.join(__dirname, "public")));

function formatTanggalWita(input) {
  let date = new Date();
  if (input) {
    const raw = String(input).trim();
    const match = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    const parsed = match
      ? new Date(`${match[1]}-${match[2]}-${match[3]}T00:00:00+08:00`)
      : new Date(raw);
    if (!Number.isNaN(parsed.getTime())) date = parsed;
  }
  return new Intl.DateTimeFormat("id-ID", {
    timeZone: "Asia/Makassar",
    day: "numeric",
    month: "short",
    year: "numeric"
  }).format(date);
}

app.get("/api/health", (req, res) => {
  res.json({
    ok: true,
    service: "satria-fried-chicken-pos",
    db: "json:orders.db.json",
    timezone: "Asia/Makassar"
  });
});

app.get("/api/orders", async (req, res) => {
  try {
    const orders = await fetchOrders();
    res.json({ status: "success", orders });
  } catch (err) {
    res.status(500).json({ status: "error", message: err.message });
  }
});

app.get("/api/orders/export.csv", async (req, res) => {
  try {
    const orders = await fetchOrders();
    const headers = [
      "Order ID",
      "Tanggal",
      "Waktu / Sesi",
      "Nama Pembeli",
      "No WA",
      "Kategori",
      "Detail Pesanan",
      "Catatan",
      "Total Harga",
      "Status"
    ];
    const esc = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const rows = [
      headers.map(esc).join(","),
      ...orders.map((o) =>
        [
          o.order_id,
          o.tanggal,
          o.waktu_sesi,
          o.nama_pembeli,
          o.no_wa,
          o.kategori,
          o.detail_pesanan,
          o.catatan,
          o.total_harga,
          o.status
        ]
          .map(esc)
          .join(",")
      )
    ];
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", 'attachment; filename="satria-fried-chicken-orders.csv"');
    res.send("\uFEFF" + rows.join("\n"));
  } catch (err) {
    res.status(500).send(err.message);
  }
});

app.post("/api/orders", async (req, res) => {
  try {
    const b = req.body || {};
    if (!b.nama_pembeli || !b.detail_pesanan) {
      return res.status(400).json({
        status: "error",
        message: "nama_pembeli dan detail_pesanan wajib diisi"
      });
    }

    const payload = {
      tanggal: formatTanggalWita(b.tanggal),
      waktu_sesi: ALLOWED_SESSIONS.includes(b.waktu_sesi) ? b.waktu_sesi : "Pagi",
      nama_pembeli: String(b.nama_pembeli).trim(),
      no_wa: b.no_wa ? String(b.no_wa).trim() : "-",
      kategori: ALLOWED_CATEGORIES.includes(b.kategori) ? b.kategori : "Ayam Mentah",
      detail_pesanan: String(b.detail_pesanan).trim(),
      catatan: b.catatan ? String(b.catatan).trim() : "-",
      total_harga: Number(b.total_harga) || 0,
      status: ALLOWED_STATUSES.includes(b.status) ? b.status : "Diterima"
    };

    const createdOrder = await createOrder(payload);
    io.emit("order:created", createdOrder);
    res.status(201).json({ status: "success", order: createdOrder });
  } catch (err) {
    console.error("POST /api/orders error:", err);
    res.status(500).json({ status: "error", message: err.message });
  }
});

app.patch("/api/orders/:orderId", async (req, res) => {
  try {
    const { orderId } = req.params;
    const b = req.body || {};
    const payload = {
      tanggal: b.tanggal ? formatTanggalWita(b.tanggal) : undefined,
      waktu_sesi: ALLOWED_SESSIONS.includes(b.waktu_sesi) ? b.waktu_sesi : undefined,
      nama_pembeli: b.nama_pembeli !== undefined ? String(b.nama_pembeli).trim() : undefined,
      no_wa: b.no_wa !== undefined ? String(b.no_wa).trim() : undefined,
      kategori: ALLOWED_CATEGORIES.includes(b.kategori) ? b.kategori : undefined,
      detail_pesanan: b.detail_pesanan !== undefined ? String(b.detail_pesanan).trim() : undefined,
      catatan: b.catatan !== undefined ? String(b.catatan).trim() : undefined,
      total_harga: b.total_harga !== undefined ? Number(b.total_harga) || 0 : undefined,
      status: ALLOWED_STATUSES.includes(b.status) ? b.status : undefined
    };

    await editOrder(orderId, payload);
    io.emit("order:updated", { order_id: orderId, payload });
    res.json({ status: "success", order_id: orderId });
  } catch (err) {
    res.status(500).json({ status: "error", message: err.message });
  }
});

app.patch("/api/orders/:orderId/status", async (req, res) => {
  try {
    const { orderId } = req.params;
    const { status } = req.body || {};
    if (!ALLOWED_STATUSES.includes(status)) {
      return res.status(400).json({ status: "error", message: "Status tidak valid" });
    }

    await updateOrderStatus(orderId, status);
    io.emit("order:status_updated", { order_id: orderId, status });
    res.json({ status: "success", order_id: orderId, new_status: status });
  } catch (err) {
    res.status(500).json({ status: "error", message: err.message });
  }
});

app.delete("/api/orders/:orderId", async (req, res) => {
  try {
    const { orderId } = req.params;
    await deleteOrder(orderId);
    io.emit("order:deleted", { order_id: orderId });
    res.json({ status: "success", order_id: orderId });
  } catch (err) {
    res.status(500).json({ status: "error", message: err.message });
  }
});

io.on("connection", (socket) => {
  console.log("Client terhubung:", socket.id);
});

const PORT = process.env.PORT || 10768;
await initDb();
server.listen(PORT, "0.0.0.0", () => {
  console.log(`Satria Fried Chicken POS jalan di http://0.0.0.0:${PORT}`);
});