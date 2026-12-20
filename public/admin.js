const $ = (selector) => document.querySelector(selector);
const loginPanel = $("#login-panel");
const dashboard = $("#dashboard");
const loginForm = $("#login-form");
const pageSize = 20;
let offset = 0;
let total = 0;

async function request(url, options = {}) {
  const response = await fetch(url, options);
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "The request could not be completed.");
  return data;
}
function showError(target, error) {
  target.textContent = error.message;
  target.classList.add("is-error");
}
function showDashboard() {
  loginPanel.hidden = true;
  dashboard.hidden = false;
  loadDashboard();
}
async function loadOverview() {
  const data = await request("/api/admin/overview");
  const labels = { room_booking: "Room bookings", restaurant_reservation: "Restaurant reservations", meal_order: "Meal orders", contact_message: "Messages" };
  const cards = [["All requests", data.total], ...Object.entries(labels).map(([key, label]) => [label, data.byType[key] || 0]), ["Awaiting action", data.byStatus.new || 0]];
  const grid = $("#summary-grid");
  grid.replaceChildren();
  cards.forEach(([label, count]) => {
    const card = document.createElement("article");
    card.className = "card summary-card";
    const value = document.createElement("strong");
    value.textContent = count;
    const caption = document.createElement("span");
    caption.textContent = label;
    card.append(value, caption);
    grid.append(card);
  });
}
async function loadInventory() {
  const data = await request("/api/admin/inventory");
  data.inventory.forEach((room) => {
    const field = $("#inventory-form").elements.namedItem(room.roomType);
    if (field) field.value = room.totalRooms;
  });
}
function recordRow(record) {
  const row = document.createElement("tr");
  const date = document.createElement("td");
  date.textContent = new Date(record.created_at + "Z").toLocaleString();
  const details = document.createElement("td");
  const heading = document.createElement("strong");
  heading.textContent = ({ room_booking: "Room booking", contact_message: "Contact message", meal_order: "Meal order", restaurant_reservation: "Restaurant reservation" })[record.type] || record.type;
  const info = document.createElement("p");
  info.textContent = Object.entries(record.details || {}).map(([key, value]) => key + ": " + String(value)).join(" · ");
  details.append(heading, info);
  const guest = document.createElement("td");
  const name = document.createElement("strong");
  name.textContent = record.name;
  const email = document.createElement("a");
  email.href = "mailto:" + record.email;
  email.textContent = record.email;
  guest.append(name, document.createElement("br"), email);
  if (record.phone) guest.append(document.createElement("br"), document.createTextNode(record.phone));
  const statusCell = document.createElement("td");
  const select = document.createElement("select");
  select.setAttribute("aria-label", "Status for request " + record.id);
  [["new", "New"], ["confirmed", "Confirmed"], ["in_progress", "In progress"], ["completed", "Completed"], ["cancelled", "Cancelled"]].forEach(([value, label]) => {
    const option = document.createElement("option");
    option.value = value; option.textContent = label; option.selected = value === record.status; select.append(option);
  });
  select.addEventListener("change", async () => {
    select.disabled = true;
    try {
      await request("/api/admin/records/" + record.id, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status: select.value }) });
      await loadOverview();
    } catch (error) { showError($("#dashboard-status"), error); select.value = record.status; }
    finally { select.disabled = false; }
  });
  statusCell.append(select);
  row.append(date, details, guest, statusCell);
  return row;
}
async function loadRecords() {
  const params = new URLSearchParams({ limit: String(pageSize), offset: String(offset) });
  if ($("#type-filter").value) params.set("type", $("#type-filter").value);
  if ($("#status-filter").value) params.set("status", $("#status-filter").value);
  const data = await request("/api/admin/records?" + params);
  total = data.total;
  const body = $("#records-body");
  body.replaceChildren();
  if (!data.records.length) {
    const row = document.createElement("tr");
    const cell = document.createElement("td");
    cell.colSpan = 4; cell.textContent = "No requests found.";
    row.append(cell); body.append(row);
  } else data.records.forEach((record) => body.append(recordRow(record)));
  $("#records-count").textContent = total + " request(s)";
  $("#page-label").textContent = total ? (offset + 1) + "–" + Math.min(offset + pageSize, total) + " of " + total : "0 requests";
  $("#previous-page").disabled = offset === 0;
  $("#next-page").disabled = offset + pageSize >= total;
}
async function loadDashboard() {
  $("#dashboard-status").textContent = "";
  try { await Promise.all([loadOverview(), loadInventory(), loadRecords()]); }
  catch (error) { showError($("#dashboard-status"), error); }
}
loginForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const button = loginForm.querySelector("button");
  button.disabled = true;
  try {
    await request("/api/admin/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ password: new FormData(loginForm).get("password") }) });
    loginForm.reset(); showDashboard();
  } catch (error) { showError($("#login-status"), error); }
  finally { button.disabled = false; }
});
$("#logout-button").addEventListener("click", async () => {
  try { await request("/api/admin/logout", { method: "POST" }); dashboard.hidden = true; loginPanel.hidden = false; }
  catch (error) { showError($("#dashboard-status"), error); }
});
$("#inventory-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  try {
    const values = Object.fromEntries(new FormData(form));
    await request("/api/admin/inventory", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(values) });
    $("#inventory-status").textContent = "Room counts saved.";
  } catch (error) { showError($("#inventory-status"), error); }
});
["type-filter", "status-filter"].forEach((id) => $("#" + id).addEventListener("change", () => { offset = 0; loadRecords().catch(error => showError($("#dashboard-status"), error)); }));
$("#previous-page").addEventListener("click", () => { offset = Math.max(0, offset - pageSize); loadRecords().catch(error => showError($("#dashboard-status"), error)); });
$("#next-page").addEventListener("click", () => { offset += pageSize; loadRecords().catch(error => showError($("#dashboard-status"), error)); });
request("/api/admin/me").then(showDashboard).catch(() => {});
