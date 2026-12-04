// المستخدمون (يمكنك إضافة مستخدمين أو تغيير كلمات المرور بسهولة)
const USERS = [
  { username: "admin", pass: "1234", name: "إياد (مدير)", role: "admin" },
  { username: "cashier", pass: "1111", name: "كاشير الفرع", role: "cashier" }
];

let currentUser = null;

// البيانات الافتراضية
const initialTables = [
  { id: 1, name: "ترابيزة 1", zone: "صالة" },
  { id: 2, name: "ترابيزة 2", zone: "صالة" },
  { id: 3, name: "ترابيزة 3", zone: "صالة" },
  { id: 4, name: "ترابيزة 4", zone: "صالة" },
  { id: 5, name: "ترابيزة 5", zone: "جاردن" },
  { id: 6, name: "ترابيزة 6", zone: "جاردن" },
  { id: 7, name: "VIP 1", zone: "VIP" },
  { id: 8, name: "تيك أواي", zone: "سريع" }
];

const initialMenu = [
  { id: 101, name: "إسبريسو", price: 35, category: "قهوة ساخنة" },
  { id: 102, name: "كابتشينو", price: 55, category: "قهوة ساخنة" },
  { id: 103, name: "لاتيه", price: 60, category: "قهوة ساخنة" },
  { id: 104, name: "شاي كرك", price: 45, category: "قهوة ساخنة" },
  { id: 105, name: "آيس سبانش لاتيه", price: 75, category: "مشروبات باردة" },
  { id: 106, name: "آيس موكا", price: 70, category: "مشروبات باردة" },
  { id: 107, name: "موهيتو ليمون نعناع", price: 65, category: "مشروبات باردة" },
  { id: 108, name: "تشيز كيك", price: 85, category: "مأكولات وحلويات" },
  { id: 109, name: "كرواسون جبنة", price: 50, category: "مأكولات وحلويات" }
];

let tables = JSON.parse(localStorage.getItem("pos_tables")) || initialTables;
let menuItems = JSON.parse(localStorage.getItem("pos_menu")) || initialMenu;
let openOrders = JSON.parse(localStorage.getItem("pos_orders")) || {};
let closedBills = JSON.parse(localStorage.getItem("pos_closed_bills")) || [];

let selectedTableId = null;
let activeCategory = "الكل";
let isEditMode = false;

// عناصر الدخول والقفل
const loginScreen = document.getElementById("login-screen");
const loginForm = document.getElementById("login-form");
const loginError = document.getElementById("login-error");
const currentUserBadge = document.getElementById("current-user-badge");

loginForm.onsubmit = (e) => {
  e.preventDefault();
  const userVal = document.getElementById("login-user").value.trim().toLowerCase();
  const passVal = document.getElementById("login-pass").value.trim();

  const found = USERS.find(u => u.username === userVal && u.pass === passVal);
  if (!found) {
    loginError.classList.remove("hidden");
    return;
  }

  currentUser = found;
  loginError.classList.add("hidden");
  loginForm.reset();
  loginScreen.classList.add("hidden");
  currentUserBadge.textContent = `المستخدم: ${currentUser.name}`;
  renderMenu();
};

// قفل الشاشة
document.getElementById("lock-screen-btn").onclick = () => {
  currentUser = null;
  isEditMode = false;
  document.getElementById("toggle-edit-mode-btn").textContent = "✏️ تعديل الأسعار";
  loginScreen.classList.remove("hidden");
};

// عناصر الصفحة
const tablesGrid = document.getElementById("tables-grid");
const categoriesBar = document.getElementById("categories-bar");
const menuGrid = document.getElementById("menu-grid");
const orderItemsContainer = document.getElementById("order-items");
const orderSubtotalEl = document.getElementById("order-subtotal");
const discountInput = document.getElementById("discount-input");
const orderTotalEl = document.getElementById("order-total");
const selectedTableLabel = document.getElementById("selected-table-label");
const dailySalesEl = document.getElementById("daily-sales");
const closeBillBtn = document.getElementById("close-bill-btn");
const clearOrderBtn = document.getElementById("clear-order-btn");
const transferSelect = document.getElementById("transfer-select");

const printPrepBtn = document.getElementById("print-prep-btn");
const printCustomerBtn = document.getElementById("print-customer-btn");
const printBranchBtn = document.getElementById("print-branch-btn");

function saveData() {
  localStorage.setItem("pos_tables", JSON.stringify(tables));
  localStorage.setItem("pos_menu", JSON.stringify(menuItems));
  localStorage.setItem("pos_orders", JSON.stringify(openOrders));
  localStorage.setItem("pos_closed_bills", JSON.stringify(closedBills));
}

// عرض الترابيزات
function renderTables() {
  tablesGrid.innerHTML = "";
  tables.forEach((table) => {
    const hasOrder = openOrders[table.id] && openOrders[table.id].length > 0;
    const card = document.createElement("div");
    card.className = `table-card ${hasOrder ? "busy" : "free"} ${selectedTableId === table.id ? "active" : ""}`;
    card.innerHTML = `
      <h3>${table.name}</h3>
      <span>${table.zone} • ${hasOrder ? "مشغولة" : "متاحة"}</span>
    `;
    card.onclick = () => selectTable(table.id);
    tablesGrid.appendChild(card);
  });
  updateTransferDropdown();
}

document.getElementById("add-table-btn").onclick = () => {
  const name = prompt("اكتب اسم أو رقم الترابيزة الجديدة:");
  if (!name || !name.trim()) return;
  const zone = prompt("المنطقة (صالة / جاردن / VIP):", "صالة") || "صالة";
  tables.push({ id: Date.now(), name: name.trim(), zone: zone.trim() });
  saveData();
  renderTables();
};

function updateTransferDropdown() {
  transferSelect.innerHTML = `<option value="">⇄ نقل إلى ترابيزة...</option>`;
  const hasOrder = selectedTableId && openOrders[selectedTableId] && openOrders[selectedTableId].length > 0;
  transferSelect.disabled = !hasOrder;

  if (!hasOrder) return;

  tables.forEach((t) => {
    const isBusy = openOrders[t.id] && openOrders[t.id].length > 0;
    if (t.id !== selectedTableId && !isBusy) {
      const opt = document.createElement("option");
      opt.value = t.id;
      opt.textContent = t.name;
      transferSelect.appendChild(opt);
    }
  });
}

transferSelect.onchange = () => {
  const targetId = Number(transferSelect.value);
  if (!targetId || !selectedTableId) return;
  const targetTable = tables.find((t) => t.id === targetId);
  if (confirm(`نقل الأوردر بالكامل إلى (${targetTable.name})؟`)) {
    openOrders[targetId] = openOrders[selectedTableId];
    delete openOrders[selectedTableId];
    saveData();
    selectTable(targetId);
  } else {
    transferSelect.value = "";
  }
};

function selectTable(tableId) {
  selectedTableId = tableId;
  discountInput.value = 0;
  const table = tables.find((t) => t.id === tableId);
  selectedTableLabel.textContent = table ? table.name : "لم يتم الاختيار";
  renderTables();
  renderOrder();
}

// التصنيفات
function renderCategories() {
  const categories = ["الكل", ...new Set(menuItems.map((item) => item.category))];
  categoriesBar.innerHTML = "";
  categories.forEach((cat) => {
    const btn = document.createElement("button");
    btn.className = `cat-btn ${activeCategory === cat ? "active" : ""}`;
    btn.textContent = cat;
    btn.onclick = () => {
      activeCategory = cat;
      renderCategories();
      renderMenu();
    };
    categoriesBar.appendChild(btn);
  });
}

// تعديل الأسعار وحذف الأصناف (متاح للمدير فقط)
const editModeBtn = document.getElementById("toggle-edit-mode-btn");
editModeBtn.onclick = () => {
  if (currentUser?.role !== "admin") {
    alert("تعديل الأسعار وحذف الأصناف متاح لحساب المدير فقط!");
    return;
  }
  isEditMode = !isEditMode;
  editModeBtn.textContent = isEditMode ? "✅ إنهاء التعديل" : "✏️ تعديل الأسعار";
  editModeBtn.className = isEditMode ? "btn-success" : "btn-secondary";
  renderMenu();
};

function renderMenu() {
  menuGrid.innerHTML = "";
  const filtered = activeCategory === "الكل"
    ? menuItems
    : menuItems.filter((item) => item.category === activeCategory);

  filtered.forEach((item) => {
    const card = document.createElement("div");
    card.className = "menu-item";
    card.innerHTML = `
      <div>
        <strong>${item.name}</strong>
        <div style="font-size:0.75rem; color:#64748b;">${item.category}</div>
      </div>
      <div class="price">${item.price} ج.م</div>
      ${isEditMode ? `
        <div class="edit-controls">
          <button class="btn-small" onclick="editItemPrice(event, ${item.id})">سعر</button>
          <button class="btn-danger" style="padding:4px 8px;" onclick="deleteMenuItem(event, ${item.id})">حذف</button>
        </div>
      ` : ""}
    `;
    card.onclick = () => {
      if (!isEditMode) addItemToOrder(item);
    };
    menuGrid.appendChild(card);
  });
}

window.editItemPrice = function(e, id) {
  e.stopPropagation();
  const item = menuItems.find((i) => i.id === id);
  const newPrice = prompt(`السعر الجديد لصنف (${item.name}):`, item.price);
  if (newPrice !== null && !isNaN(newPrice) && Number(newPrice) > 0) {
    item.price = Number(newPrice);
    saveData();
    renderMenu();
  }
};

window.deleteMenuItem = function(e, id) {
  e.stopPropagation();
  const item = menuItems.find((i) => i.id === id);
  if (confirm(`حذف (${item.name}) من قائمة الأسعار؟`)) {
    menuItems = menuItems.filter((i) => i.id !== id);
    saveData();
    renderCategories();
    renderMenu();
  }
};

// إضافة صنف للفاتورة
function addItemToOrder(item) {
  if (!selectedTableId) {
    alert("اختر ترابيزة أولاً من القائمة على اليمين!");
    return;
  }

  if (!openOrders[selectedTableId]) {
    openOrders[selectedTableId] = [];
  }

  openOrders[selectedTableId].push({
    ...item,
    qty: 1,
    note: ""
  });

  saveData();
  renderTables();
  renderOrder();
}

// تحديث الكومنت على صنف معين
window.updateItemNote = function(index, noteValue) {
  if (!selectedTableId || !openOrders[selectedTableId][index]) return;
  openOrders[selectedTableId][index].note = noteValue;
  saveData();
};

// عرض الفاتورة
function renderOrder() {
  const totalSales = closedBills.reduce((sum, b) => sum + b.total, 0);
  dailySalesEl.textContent = totalSales;

  const items = selectedTableId ? (openOrders[selectedTableId] || []) : [];
  const hasItems = selectedTableId && items.length > 0;

  printPrepBtn.disabled = !hasItems;
  printCustomerBtn.disabled = !hasItems;
  printBranchBtn.disabled = !hasItems;
  closeBillBtn.disabled = !hasItems;
  clearOrderBtn.disabled = !hasItems;
  discountInput.disabled = !hasItems;

  if (!selectedTableId) {
    orderItemsContainer.innerHTML = `<p class="empty-msg">اختر ترابيزة لبدء أو عرض الأوردر</p>`;
    orderSubtotalEl.textContent = "0 ج.م";
    orderTotalEl.textContent = "0 ج.م";
    return;
  }

  if (!hasItems) {
    orderItemsContainer.innerHTML = `<p class="empty-msg">الترابيزة متاحة — اضغط على أي صنف لإضافته</p>`;
    orderSubtotalEl.textContent = "0 ج.م";
    orderTotalEl.textContent = "0 ج.م";
    return;
  }

  orderItemsContainer.innerHTML = "";
  let subtotal = 0;

  items.forEach((item, index) => {
    const lineTotal = item.price * item.qty;
    subtotal += lineTotal;

    const row = document.createElement("div");
    row.className = "order-row";
    row.innerHTML = `
      <div class="order-row-top">
        <div>
          <strong>${item.name}</strong>
          <div style="font-size:0.8rem; color:#64748b;">${item.price} × ${item.qty} = ${lineTotal} ج.م</div>
        </div>
        <div class="qty-controls">
          <button class="qty-btn" onclick="changeQty(${index}, -1)">-</button>
          <span>${item.qty}</span>
          <button class="qty-btn" onclick="changeQty(${index}, 1)">+</button>
        </div>
      </div>
      <div class="note-row">
        <input
          type="text"
          class="note-input"
          placeholder="💬 كومنت / ملاحظة (مثلاً: بدون ثلج، حليب شوفان)..."
          value="${item.note || ""}"
          oninput="updateItemNote(${index}, this.value)"
        />
      </div>
    `;
    orderItemsContainer.appendChild(row);
  });

  const discount = Math.min(Number(discountInput.value) || 0, subtotal);
  const finalTotal = subtotal - discount;

  orderSubtotalEl.textContent = `${subtotal} ج.م`;
  orderTotalEl.textContent = `${finalTotal} ج.م`;
}

discountInput.oninput = renderOrder;

window.changeQty = function(index, delta) {
  const items = openOrders[selectedTableId];
  items[index].qty += delta;
  if (items[index].qty <= 0) {
    items.splice(index, 1);
  }
  saveData();
  renderTables();
  renderOrder();
};

// طباعة الأنواع التلاتة (إيصال تحضير / شيك العميل / شيك الفرع)
function buildTicketHTML(type) {
  const table = tables.find(t => t.id === selectedTableId);
  const items = openOrders[selectedTableId] || [];
  const subtotal = items.reduce((s, i) => s + i.price * i.qty, 0);
  const discount = Math.min(Number(discountInput.value) || 0, subtotal);
  const total = subtotal - discount;
  const payMethod = document.querySelector('input[name="pay-method"]:checked').value;
  const timeNow = new Date().toLocaleTimeString("ar-EG", { hour: "2-digit", minute: "2-digit" });

  // 1. إيصال تحضير (بدون أسعار للبار/المطبخ)
  if (type === "prep") {
    return `
      <div class="receipt">
        <div class="receipt-center">
          <strong>🍳 إيصال تحضير (بار / مطبخ)</strong><br/>
          ${table.name} (${table.zone}) | ${timeNow}
        </div>
        <div class="receipt-line"></div>
        ${items.map(i => `
          <div style="margin-bottom:6px;">
            <div class="receipt-row">
              <strong>${i.name}</strong>
              <strong>× ${i.qty}</strong>
            </div>
            ${i.note ? `<div class="receipt-note">★ ملاحظة: ${i.note}</div>` : ""}
          </div>
        `).join("")}
        <div class="receipt-line"></div>
        <div class="receipt-center">بواسطة: ${currentUser ? currentUser.name : "-"}</div>
      </div>
    `;
  }

  // 2. شيك العميل
  if (type === "customer") {
    return `
      <div class="receipt">
        <div class="receipt-center">
          <strong>☕ شيك العميل</strong><br/>
          ${table.name} | ${timeNow}
        </div>
        <div class="receipt-line"></div>
        ${items.map(i => `
          <div style="margin-bottom:4px;">
            <div class="receipt-row">
              <span>${i.name} (${i.qty})</span>
              <span>${i.price * i.qty} ج.م</span>
            </div>
            ${i.note ? `<div class="receipt-note">(${i.note})</div>` : ""}
          </div>
        `).join("")}
        <div class="receipt-line"></div>
        <div class="receipt-row"><span>المجموع:</span><span>${subtotal} ج.م</span></div>
        ${discount > 0 ? `<div class="receipt-row"><span>الخصم:</span><span>-${discount} ج.م</span></div>` : ""}
        <div class="receipt-row"><strong>الإجمالي:</strong><strong>${total} ج.م</strong></div>
        <div class="receipt-line"></div>
        <div class="receipt-center">شكراً لتشريفكم!</div>
      </div>
    `;
  }

  // 3. شيك الفرع (نسخة الإدارة / الكاشير)
  return `
    <div class="receipt">
      <div class="receipt-center">
        <strong>🏢 شيك الفرع (نسخة إدارية)</strong><br/>
        ${table.name} (${table.zone}) | ${timeNow}
      </div>
      <div class="receipt-line"></div>
      ${items.map(i => `
        <div style="margin-bottom:4px;">
          <div class="receipt-row">
            <span>${i.name} (${i.qty})</span>
            <span>${i.price * i.qty} ج.م</span>
          </div>
          ${i.note ? `<div class="receipt-note">ملاحظة: ${i.note}</div>` : ""}
        </div>
      `).join("")}
      <div class="receipt-line"></div>
      <div class="receipt-row"><span>المجموع:</span><span>${subtotal} ج.م</span></div>
      ${discount > 0 ? `<div class="receipt-row"><span>الخصم:</span><span>-${discount} ج.م</span></div>` : ""}
      <div class="receipt-row"><strong>الإجمالي:</strong><strong>${total} ج.م</strong></div>
      <div class="receipt-row"><span>الدفع:</span><span>${payMethod}</span></div>
      <div class="receipt-row"><span>المستخدم:</span><span>${currentUser ? currentUser.name : "-"}</span></div>
    </div>
  `;
}

function openPrintModal(type) {
  document.getElementById("receipt-print-area").innerHTML = buildTicketHTML(type);
  document.getElementById("receipt-modal").classList.remove("hidden");
}

printPrepBtn.onclick = () => openPrintModal("prep");
printCustomerBtn.onclick = () => openPrintModal("customer");
printBranchBtn.onclick = () => openPrintModal("branch");

document.getElementById("close-receipt-btn").onclick = () => {
  document.getElementById("receipt-modal").classList.add("hidden");
};

// إقفال الفاتورة وتحصيل المبلغ
closeBillBtn.onclick = () => {
  const items = openOrders[selectedTableId] || [];
  const table = tables.find((t) => t.id === selectedTableId);
  const subtotal = items.reduce((sum, item) => sum + item.price * item.qty, 0);
  const discount = Math.min(Number(discountInput.value) || 0, subtotal);
  const total = subtotal - discount;
  const payMethod = document.querySelector('input[name="pay-method"]:checked').value;

  const bill = {
    billNo: closedBills.length + 1001,
    tableName: table.name,
    items: items.map(i => ({ ...i })),
    subtotal,
    discount,
    total,
    payMethod,
    cashier: currentUser ? currentUser.name : "-",
    time: new Date().toLocaleTimeString("ar-EG", { hour: "2-digit", minute: "2-digit" })
  };

  closedBills.unshift(bill);
  delete openOrders[selectedTableId];
  discountInput.value = 0;
  saveData();
  renderTables();
  renderOrder();
  alert(`تم إقفال الفاتورة #${bill.billNo} بإجمالي ${total} ج.م (${payMethod})`);
};

// إلغاء الأوردر
clearOrderBtn.onclick = () => {
  if (confirm("هل أنت متأكد من إلغاء أوردر هذه الترابيزة بالكامل؟")) {
    delete openOrders[selectedTableId];
    discountInput.value = 0;
    saveData();
    renderTables();
    renderOrder();
  }
};

// إضافة صنف جديد
const toggleAddBtn = document.getElementById("toggle-add-item-btn");
const addItemForm = document.getElementById("add-item-form");

toggleAddBtn.onclick = () => addItemForm.classList.toggle("hidden");

addItemForm.onsubmit = (e) => {
  e.preventDefault();
  const name = document.getElementById("new-item-name").value.trim();
  const price = Number(document.getElementById("new-item-price").value);
  const category = document.getElementById("new-item-category").value.trim();

  menuItems.push({ id: Date.now(), name, price, category });
  saveData();
  renderCategories();
  renderMenu();
  addItemForm.reset();
  addItemForm.classList.add("hidden");
};

// سجل فواتير اليوم وتقفيل الشيفت
const historyModal = document.getElementById("history-modal");
document.getElementById("open-history-btn").onclick = () => {
  const cashTotal = closedBills.filter(b => b.payMethod === "كاش").reduce((s, b) => s + b.total, 0);
  const visaTotal = closedBills.filter(b => b.payMethod !== "كاش").reduce((s, b) => s + b.total, 0);

  document.getElementById("shift-summary").innerHTML = `
    <div><small>إجمالي المبيعات</small><br/><strong>${cashTotal + visaTotal} ج.م</strong></div>
    <div><small>💵 كاش</small><br/><strong>${cashTotal} ج.م</strong></div>
    <div><small>💳 فيزا / تحويل</small><br/><strong>${visaTotal} ج.م</strong></div>
  `;

  const list = document.getElementById("history-list");
  list.innerHTML = closedBills.length === 0
    ? `<p style="text-align:center; color:#94a3b8; padding:20px;">لا توجد فواتير مغلقة اليوم بعد</p>`
    : closedBills.map(b => `
        <div class="history-item">
          <div>
            <strong>#${b.billNo} - ${b.tableName}</strong> (${b.time}) • <small>${b.cashier}</small>
            <div style="font-size:0.8rem; color:#64748b;">
              ${b.items.map(i => `${i.name} ×${i.qty}${i.note ? ` [${i.note}]` : ""}`).join("، ")}
            </div>
          </div>
          <div style="text-align:left;">
            <strong>${b.total} ج.م</strong><br/>
            <small>${b.payMethod}</small>
          </div>
        </div>
      `).join("");

  historyModal.classList.remove("hidden");
};

document.getElementById("close-history-btn").onclick = () => historyModal.classList.add("hidden");

document.getElementById("reset-day-btn").onclick = () => {
  if (currentUser?.role !== "admin") {
    alert("تصفير مبيعات اليوم متاح لحساب المدير فقط!");
    return;
  }
  if (confirm("تحذير: سيتم تصفير سجل مبيعات اليوم لبدء شيفت جديد. هل أنت متأكد؟")) {
    closedBills = [];
    saveData();
    renderOrder();
    historyModal.classList.add("hidden");
  }
};

// تشغيل أولي
renderTables();
renderCategories();