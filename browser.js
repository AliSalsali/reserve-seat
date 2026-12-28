import { layout } from "./layout.js";
const key = "reserve-seat-demo-v1";
const uid = () => crypto.randomUUID().slice(0, 8);
function seed(today) {
  return ["شب جَز تهران", "نمایش سایه‌ها", "نشست طراحی معاصر"]
    .map((title, i) => {
      const map = i === 2 ? layout("round", 6, 8) : layout("row", 6, 12);
      for (const s of map.seats) s.price -= [0, 150000, 250000][i];
      return {
        id: "show" + i,
        title,
        days: Array.from({ length: i ? 1 : 3 }, (_, j) =>
          new Date(Date.parse(today) + (5 + j + i * 5) * 86400000)
            .toISOString()
            .slice(0, 10),
        ),
        time: "20:00",
        place: ["تالار وحدت", "خانه هنرمندان", "فرهنگسرای نیاوران"][i],
        category: ["موسیقی", "تئاتر", "نشست"][i],
        card: "",
        holder: "گروه نمونه",
        map,
        rev: 1,
      };
    })
    .reverse();
}
export async function api(action, b = {}) {
  const today = new Date(Date.now() + 12600000).toISOString().slice(0, 10);
  const state = JSON.parse(localStorage.getItem(key)) || {
    events: seed(today),
    orders: [],
    admin: false,
  };
  state.orders = state.orders.filter(
    (o) => o.state !== "held" || o.expires > Date.now(),
  );
  const { orders, events } = state,
    order = orders.find((o) => o.id === b.id),
    e = events.find((v) => v.id === b.event);
  const busy = (id, d) =>
    orders
      .filter((o) => o.event === id && o.day === d && o.state !== "rejected")
      .flatMap((o) => JSON.parse(o.seats));
  let result = {};
  switch (action) {
    case "load":
      result = {
        admin: state.admin,
        today,
        mine: orders,
        orders,
        events: events.map((v) => ({
          ...v,
          busy: Object.fromEntries(v.days.map((d) => [d, busy(v.id, d)])),
          locked: orders.some((o) => o.event === v.id),
        })),
      };
      break;
    case "login":
    case "logout":
      state.admin = action === "login";
      break;
    case "save": {
      const { title, place, time, days, map, category } = b.doc;
      const item = {
        title,
        place,
        time,
        days,
        map,
        category,
        card: "",
        holder: "گروه نمونه",
        id: e?.id || uid(),
        rev: (e?.rev || 0) + 1,
      };
      if (e) events[events.indexOf(e)] = item;
      else events.unshift(item);
      break;
    }
    case "hold": {
      if (b.seats.some((s) => busy(e.id, b.day).includes(s)))
        throw Error("صندلی رزرو شده است");
      const id = uid();
      orders.unshift({
        id,
        event: e.id,
        day: b.day,
        seats: JSON.stringify(b.seats),
        name: "مهمان آزمایشی",
        phone: "09000000000",
        total: e.map.seats
          .filter((s) => b.seats.includes(s.id))
          .reduce((n, s) => n + s.price, 0),
        state: "held",
        expires: Date.now() + 900000,
      });
      result = { id };
      break;
    }
    case "cancel":
      state.orders = orders.filter((o) => o.id !== b.id);
      break;
    case "upload":
      if (order?.state !== "held") throw Error("مهلت رزرو تمام شده است");
      order.state = "pending";
      break;
    case "review":
      order.state = b.state;
      break;
  }
  localStorage.setItem(key, JSON.stringify(state));
  return result;
}
document.querySelector("#reset").onclick = () => {
  if (confirm("اطلاعات آزمایشی این مرورگر پاک شود؟")) {
    localStorage.removeItem(key);
    location.replace(location.pathname);
    location.reload();
  }
};
