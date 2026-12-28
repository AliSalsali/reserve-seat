import { createServer } from "node:http";
import { DatabaseSync } from "node:sqlite";
import { randomBytes } from "node:crypto";
import { mkdirSync, readFileSync, existsSync, writeFileSync } from "node:fs";
import { layout } from "./public/layout.js";
const dir = process.env.DATA_DIR || "data",
  token = () => randomBytes(24).toString("hex");
mkdirSync(dir, { recursive: true, mode: 0o700 });
if (!process.env.ADMIN_PASSWORD && !existsSync(dir + "/admin.txt"))
  writeFileSync(dir + "/admin.txt", token().slice(0, 16), { mode: 0o600 });
const password =
    process.env.ADMIN_PASSWORD ||
    readFileSync(dir + "/admin.txt", "utf8").trim(),
  db = new DatabaseSync(dir + "/events.sqlite");
db.exec(
  "CREATE TABLE IF NOT EXISTS events(id TEXT PRIMARY KEY, doc TEXT); CREATE TABLE IF NOT EXISTS bookings(id TEXT PRIMARY KEY, owner TEXT, event TEXT, day TEXT, seats TEXT,total INTEGER,name TEXT,phone TEXT,state TEXT,expires INTEGER,receipt BLOB,mime TEXT);",
);
const stmt = (q) => db.prepare(q),
  all = (q, ...a) => stmt(q).all(...a),
  one = (q, ...a) => stmt(q).get(...a),
  run = (q, ...a) => stmt(q).run(...a);
const today = () => new Date(Date.now() + 12600000).toISOString().slice(0, 10);
if (!one("SELECT id FROM events"))
  ["شب جَز تهران", "نمایش سایه‌ها", "نشست طراحی معاصر"].forEach((title, i) => {
    const days = Array.from({ length: i ? 1 : 3 }, (_, j) =>
      new Date(Date.parse(today()) + (5 + j + i * 5) * 86400000)
        .toISOString()
        .slice(0, 10),
    );
    const map = i === 2 ? layout("round", 6, 8) : layout("row", 6, 12);
    for (const s of map.seats) s.price -= [0, 150000, 250000][i];
    const id = token().slice(0, 10);
    run(
      "INSERT INTO events VALUES(?,?)",
      id,
      JSON.stringify({
        id,
        title,
        days,
        time: "20:00",
        place: ["تالار وحدت", "خانه هنرمندان", "فرهنگسرای نیاوران"][i],
        category: ["موسیقی", "تئاتر", "نشست"][i],
        card: "",
        holder: "گروه نمونه",
        map,
        rev: 1,
      }),
    );
  });
const sessions = new Map(),
  attempts = new Map(),
  holdTime = 900000;
function check(ok, message = "اطلاعات واردشده معتبر نیست") {
  if (!ok) throw Object.assign(new Error(message), { client: true });
}
const fields = "id,event,day,seats,total,name,phone,state,expires",
  busy = (id, day) =>
    all(
      "SELECT seats FROM bookings WHERE event=? AND day=? AND state!='rejected'",
      id,
      day,
    ).flatMap((b) => JSON.parse(b.seats));
const types = {
  "/": "text/html",
  "/app.js": "text/javascript",
  "/layout.js": "text/javascript",
  "/style.css": "text/css",
  "/Vazirmatn.woff2": "font/woff2",
  "/OFL.txt": "text/plain",
};
createServer(async (req, res) => {
  const path = req.url.split("?")[0],
    send = (v) => res.end(JSON.stringify(v));
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  try {
    if (Object.hasOwn(types, path)) {
      res.setHeader("Content-Type", types[path]);
      return res.end(
        readFileSync("public" + (path === "/" ? "/index.html" : path)),
      );
    }
    const cookie = (k) =>
        req.headers.cookie?.match(
          new RegExp("(?:^|; )" + k + "=([a-f0-9]{48})(?:;|$)"),
        )?.[1],
      set = (k, v, ttl) =>
        res.setHeader(
          "Set-Cookie",
          k + "=" + v + "; Path=/; HttpOnly; SameSite=Strict; Max-Age=" + ttl,
        );
    let owner = cookie("guest");
    if (!owner) {
      owner = token();
      set("guest", owner, 31536000);
    }
    const admin = sessions.get(cookie("admin")) > Date.now();
    if (path.startsWith("/receipt/") && admin) {
      const r = one(
        "SELECT receipt,mime FROM bookings WHERE id=?",
        path.slice(9),
      );
      check(r?.receipt);
      res.setHeader("Content-Type", r.mime);
      return res.end(r.receipt);
    }
    check(
      path === "/api" &&
        req.method === "POST" &&
        req.headers["content-type"] === "application/json" &&
        new URL(req.headers.origin).host === req.headers.host,
    );
    let size = 0,
      chunks = [];
    for await (const chunk of req) {
      size += chunk.length;
      check(size < 7100000, "حجم فایل بیش از حد مجاز است");
      chunks.push(chunk);
    }
    const b = JSON.parse(Buffer.concat(chunks)),
      a = b.action,
      now = Date.now();
    run("DELETE FROM bookings WHERE state='held' AND expires<=?", now);
    const events = all("SELECT doc FROM events ORDER BY rowid DESC").map((r) =>
        JSON.parse(r.doc),
      ),
      e = events.find((v) => v.id === b.event);
    if (a === "load")
      return send({
        admin,
        today: today(),
        events: events.map((v) => ({
          ...v,
          busy: Object.fromEntries(v.days.map((d) => [d, busy(v.id, d)])),
          locked: !!one("SELECT id FROM bookings WHERE event=?", v.id),
        })),
        mine: all(
          "SELECT " +
            fields +
            " FROM bookings WHERE owner=? ORDER BY rowid DESC",
          owner,
        ),
        orders: admin
          ? all("SELECT " + fields + " FROM bookings ORDER BY rowid DESC")
          : [],
      });
    if (a === "login") {
      const ip = req.socket.remoteAddress;
      let tries = (attempts.get(ip) || []).filter((t) => t > now - 60000);
      check(tries.length < 8, "یک دقیقه دیگر تلاش کنید");
      attempts.set(ip, [...tries, now]);
      check(b.password === password, "رمز اشتباه است");
      const key = token();
      sessions.set(key, now + 28800000);
      set("admin", key, 28800);
    } else if (a === "logout") {
      sessions.delete(cookie("admin"));
      set("admin", "", 0);
    } else if (a === "save" && admin) {
      const { title, place, days, time, category, card, holder, map } = b.doc;
      check(
        !b.event || e?.rev === b.doc.rev,
        "اطلاعات تغییر کرده، صفحه را تازه کنید",
      );
      check(
        [title, place, category, holder].every(
          (s) => typeof s === "string" && s.trim() && s.length <= 90,
        ) &&
          /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time) &&
          typeof card === "string" &&
          /^([0-9]{16})?$/.test(card),
      );
      check(
        Array.isArray(days) &&
          days.length &&
          days.length <= 100 &&
          days.every(
            (d) =>
              /^\d{4}-\d{2}-\d{2}$/.test(d) &&
              new Date(d).toISOString().slice(0, 10) === d,
          ),
      );
      check(
        ["row", "round"].includes(map.type) &&
          [map.groups, map.count].every(
            (n) => Number.isInteger(n) && n >= 1 && n <= 30,
          ) &&
          map.count <= (map.type === "round" ? 16 : 30),
      );
      const clean = layout(map.type, map.groups, map.count);
      for (const [i, s] of [...clean.seats, ...clean.tables].entries()) {
        const p =
          i < clean.seats.length
            ? map.seats[i]
            : map.tables[i - clean.seats.length];
        check(
          Number.isFinite(p.x) &&
            Number.isFinite(p.y) &&
            p.x >= 18 &&
            p.y >= 60 &&
            p.x <= clean.width - 18 &&
            p.y <= clean.height - 18,
          "صندلی خارج از نقشه است",
        );
        s.x = p.x;
        s.y = p.y;
        if (s.id) {
          check(
            Number.isSafeInteger(p.price) && p.price > 0 && p.price <= 1e9,
            "قیمت نامعتبر است",
          );
          s.price = p.price;
        }
      }
      check(
        !clean.seats.some(
          (s, i) =>
            clean.seats
              .slice(0, i)
              .some(
                (p) => Math.abs(p.x - s.x) < 35 && Math.abs(p.y - s.y) < 35,
              ) ||
            clean.tables.some((p) => Math.hypot(p.x - s.x, p.y - s.y) < 62),
        ),
        "صندلی‌ها و میزها نباید روی هم باشند",
      );
      if (e && one("SELECT id FROM bookings WHERE event=?", e.id))
        check(
          JSON.stringify(clean) === JSON.stringify(e.map) &&
            e.days.every((d) => days.includes(d)) &&
            time === e.time &&
            card === e.card &&
            holder === e.holder,
          "بعد از رزرو، تغییر نقشه، زمان یا حساب و حذف روز ممکن نیست",
        );
      const id = e?.id || token().slice(0, 10);
      run(
        "INSERT OR REPLACE INTO events VALUES(?,?)",
        id,
        JSON.stringify({
          id,
          title,
          place,
          days: [...new Set(days)].sort(),
          time,
          category,
          card,
          holder,
          map: clean,
          rev: (e?.rev || 0) + 1,
        }),
      );
      return send({ id });
    } else if (a === "hold") {
      check(
        e &&
          e.rev === b.rev &&
          e.days.includes(b.day) &&
          Date.parse(b.day + "T" + e.time + ":00+03:30") > now,
        "این اجرا در دسترس نیست",
      );
      check(
        typeof b.name === "string" &&
          b.name.trim().length >= 2 &&
          b.name.length <= 70 &&
          /^09[0-9]{9}$/.test(b.phone),
        "نام و شماره موبایل را بررسی کنید",
      );
      const seats = e.map.seats.filter((s) => b.seats.includes(s.id));
      check(
        Array.isArray(b.seats) &&
          seats.length &&
          seats.length === b.seats.length,
      );
      const taken = busy(e.id, b.day);
      check(
        !seats.some((s) => taken.includes(s.id)),
        "یکی از صندلی‌ها رزرو شده، دوباره انتخاب کنید",
      );
      const id = token().slice(0, 12);
      run(
        "INSERT INTO bookings VALUES(?,?,?,?,?,?,?,?,'held',?,NULL,NULL)",
        id,
        owner,
        e.id,
        b.day,
        JSON.stringify(b.seats),
        seats.reduce((n, s) => n + s.price, 0),
        b.name.trim(),
        b.phone,
        now + holdTime,
      );
      return send({ id });
    } else if (a === "upload") {
      const data = Buffer.from(b.image.split(",")[1] || "", "base64"),
        sig = data.subarray(0, 8).toString("hex");
      check(
        data.length <= 5242880 &&
          (sig === "89504e470d0a1a0a" || sig.startsWith("ffd8ff")),
        "تصویر PNG یا JPG تا ۵ مگابایت انتخاب کنید",
      );
      check(
        run(
          "UPDATE bookings SET state='pending',receipt=?,mime=? WHERE owner=? AND id=? AND state='held'",
          data,
          sig.startsWith("89") ? "image/png" : "image/jpeg",
          owner,
          b.id,
        ).changes,
        "مهلت رزرو تمام شده",
      );
    } else if (a === "cancel")
      check(
        run(
          "DELETE FROM bookings WHERE id=? AND owner=? AND state='held'",
          b.id,
          owner,
        ).changes,
      );
    else if (
      admin &&
      a === "review" &&
      ["confirmed", "rejected"].includes(b.state)
    )
      check(
        run(
          "UPDATE bookings SET state=? WHERE id=? AND state='pending'",
          b.state,
          b.id,
        ).changes,
        "قبلاً بررسی شده است",
      );
    else check(false);
    send({ ok: true });
  } catch (err) {
    res.statusCode = 400;
    send({ error: err.client ? err.message : "درخواست نامعتبر است" });
  }
}).listen(process.env.PORT || 3000, "127.0.0.1", () =>
  console.log("Jaygah ready"),
);
