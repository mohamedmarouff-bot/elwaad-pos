// محرك الكاشير، التحكم المفتوح في الفواتير، التقارير، والصلاحيات
let cart = [];
let editingInvoiceDraft = null;
let html5QrScanner = null;

window.addEventListener('DOMContentLoaded', () => {
  loadState();
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
  initCloudSync();
  refreshAllUI();
});

function refreshAllUI() {
  applyBrandingAndPerms();
  renderCart();
  renderPendingOrders();
  renderInventory();
  renderInvoices();
  renderReports();
  loadSettingsForm();
}

function hasPerm(permKey) {
  if (!state.currentUser) return false;
  if (state.currentUser.role === 'admin') return true;
  return !!state.currentUser.perms[permKey];
}

function applyBrandingAndPerms() {
  document.getElementById('headerStoreName').textContent = state.settings.storeName;
  document.getElementById('currentUserBadge').textContent = state.currentUser.name;
  const logoBox = document.getElementById('headerLogoBox');
  if (state.settings.logoDataUrl) {
    logoBox.innerHTML = `<img src="${state.settings.logoDataUrl}" class="brand-logo" />`;
  } else {
    logoBox.textContent = state.settings.storeName.charAt(0) || 'و';
  }

  const isAdmin = state.currentUser.role === 'admin';
  document.getElementById('navStore').style.display = hasPerm('manageStore') ? 'flex' : 'none';
  document.getElementById('navReports').style.display = hasPerm('viewReports') ? 'flex' : 'none';
  document.getElementById('navSettings').style.display = isAdmin ? 'flex' : 'none';
  document.getElementById('profitStatBox').style.display = isAdmin ? 'block' : 'none';
  document.getElementById('biReportsCard').style.display = isAdmin ? 'block' : 'none';
  document.getElementById('activityLogCard').style.display = isAdmin ? 'block' : 'none';
}

function switchTab(tabId, btn) {
  document.querySelectorAll('.section').forEach(s => s.classList.remove('active'));
  document.querySelectorAll('.nav-item').forEach(b => b.classList.remove('active'));
  document.getElementById('sec-' + tabId).classList.add('active');
  if (btn) btn.classList.add('active');
  refreshAllUI();
}

function closeModal(id) {
  document.getElementById(id).classList.remove('open');
}

// البحث الفوري في الكاشير (كود أو اسم)
function searchPosItems() {
  const q = document.getElementById('posSearch').value.trim().toLowerCase();
  const box = document.getElementById('posSearchResults');
  if (!q) {
    box.style.display = 'none';
    return;
  }
  const matches = state.inventory.filter(i =>
    i.code.toLowerCase().includes(q) || i.name.toLowerCase().includes(q)
  );
  if (!matches.length) {
    box.innerHTML = '<div style="padding:8px;font-size:12px;color:#64748b;">لا توجد أصناف مطابقة</div>';
  } else {
    box.innerHTML = matches.map(item => `
      <div onclick="addToCart('${item.id}')" style="padding:8px 10px;border-bottom:1px solid #f1f5f9;cursor:pointer;display:flex;justify-content:space-between;align-items:center;">
        <div>
          <b>${item.name}</b> <span style="font-size:11px;color:#64748b;">[${item.code}] (${item.size} - ${item.color})</span>
        </div>
        <div>
          <span class="badge ${item.qty > 0 ? 'badge-ok' : 'badge-low'}">متاح: ${item.qty}</span>
          <b style="color:var(--primary);margin-right:6px;">${item.price} ج.م</b>
        </div>
      </div>
    `).join('');
  }
  box.style.display = 'block';
}

function addToCart(itemId) {
  const item = state.inventory.find(i => i.id === itemId);
  if (!item) return;
  if (item.qty <= 0) return alert('الكمية نفدت من المخزن لهذا الصنف!');

  const existing = cart.find(c => c.itemId === itemId);
  if (existing) {
    if (existing.qty + 1 > item.qty) return alert('الكمية المطلوبة أكبر من المتاح بالمخزن');
    existing.qty++;
  } else {
    cart.push({
      itemId: item.id,
      code: item.code,
      name: item.name,
      size: item.size,
      color: item.color,
      qty: 1,
      price: item.price,
      cost: item.cost
    });
  }
  document.getElementById('posSearch').value = '';
  document.getElementById('posSearchResults').style.display = 'none';
  renderCart();
}

function renderCart() {
  const tbody = document.getElementById('posCartBody');
  let subtotal = 0;
  tbody.innerHTML = cart.map((c, idx) => {
    const rowTotal = c.qty * c.price;
    subtotal += rowTotal;
    return `
      <tr>
        <td>${c.name} <br><small style="color:#64748b;">${c.size} / ${c.color}</small></td>
        <td><input type="number" value="${c.qty}" min="1" onchange="updateCartQty(${idx}, this.value)" style="width:55px;margin:0;padding:4px;" /></td>
        <td>${c.price}</td>
        <td><b>${rowTotal}</b></td>
        <td><button class="btn btn-sm btn-danger" onclick="cart.splice(${idx},1);renderCart()">✕</button></td>
      </tr>
    `;
  }).join('');

  const discount = parseFloat(document.getElementById('posDiscount').value) || 0;
  const grandTotal = Math.max(0, subtotal - discount);
  document.getElementById('posGrandTotal').textContent = grandTotal + ' ج.م';
}

function updateCartQty(idx, val) {
  const q = parseInt(val) || 1;
  const invItem = state.inventory.find(i => i.id === cart[idx].itemId);
  if (invItem && q > invItem.qty) {
    alert('المتاح بالمخزن فقط: ' + invItem.qty);
    cart[idx].qty = invItem.qty;
  } else {
    cart[idx].qty = Math.max(1, q);
  }
  renderCart();
}

function toggleDepositField() {
  const type = document.getElementById('posOrderType').value;
  document.getElementById('depositBox').style.display = (type === 'deposit' || type === 'online') ? 'grid' : 'none';
}

function completeSale(shouldPrint) {
  if (!cart.length) return alert('الفاتورة فارغة! أضف أصناف أولاً');
  const orderType = document.getElementById('posOrderType').value;
  const payMethod = document.getElementById('posPaymentMethod').value;
  const discount = parseFloat(document.getElementById('posDiscount').value) || 0;
  const paidAmount = parseFloat(document.getElementById('posPaidAmount').value) || 0;
  const custName = document.getElementById('posCustomerName').value.trim() || 'عميل نقدي';
  const custPhone = document.getElementById('posCustomerPhone').value.trim();
  const shipNote = document.getElementById('posShippingNote').value.trim();

  const subtotal = cart.reduce((sum, c) => sum + c.qty * c.price, 0);
  const total = Math.max(0, subtotal - discount);

  // خصم المخزن وتحديث آخر بيع
  cart.forEach(c => {
    const inv = state.inventory.find(i => i.id === c.itemId);
    if (inv) {
      inv.qty = Math.max(0, inv.qty - c.qty);
      inv.lastSold = Date.now();
    }
  });

  const invObj = {
    id: 'INV-' + Date.now().toString().slice(-6),
    type: 'sale',
    orderType,
    paymentMethod: payMethod,
    party: custName,
    phone: custPhone,
    note: shipNote,
    date: new Date().toLocaleString('ar-EG'),
    timestamp: Date.now(),
    items: JSON.parse(JSON.stringify(cart)),
    discount,
    total,
    paid: orderType === 'sale' ? (payMethod === 'credit' ? 0 : total) : paidAmount,
    status: orderType === 'sale' ? 'completed' : 'pending',
    seller: state.currentUser.name
  };

  state.invoices.unshift(invObj);
  addLog(`إنشاء فاتورة بيع ${invObj.id} بقيمة ${total} ج.م`);
  saveState();

  if (shouldPrint) printReceipt(invObj);

  cart = [];
  document.getElementById('posCustomerName').value = '';
  document.getElementById('posCustomerPhone').value = '';
  document.getElementById('posDiscount').value = '0';
  document.getElementById('posPaidAmount').value = '0';
  document.getElementById('posOrderType').value = 'sale';
  toggleDepositField();
  refreshAllUI();
}

// الطباعة الحرارية 80mm / 58mm باللوجو وعنوان المحل
function printReceipt(inv) {
  const width = state.settings.printerWidth || '80mm';
  const logoHtml = state.settings.logoDataUrl
    ? `<img src="${state.settings.logoDataUrl}" style="max-width:60px;max-height:60px;display:block;margin:0 auto 5px;" />`
    : '';
  const remaining = Math.max(0, inv.total - (inv.paid || 0));

  const printArea = document.getElementById('print-area');
  printArea.innerHTML = `
    <div style="width:${width};padding:6px;font-family:Tahoma,Arial;font-size:12px;direction:rtl;color:#000;">
      <div style="text-align:center;border-bottom:1px dashed #000;padding-bottom:6px;margin-bottom:6px;">
        ${logoHtml}
        <div style="font-weight:bold;font-size:15px;">${state.settings.storeName}</div>
        <div style="font-size:10px;margin-top:2px;">${state.settings.storeAddress}</div>
        <div style="font-size:11px;margin-top:4px;">فاتورة: ${inv.id} | ${inv.date}</div>
        <div style="font-size:11px;">العميل: ${inv.party} | البائع: ${inv.seller}</div>
      </div>
      <table style="width:100%;font-size:11px;border-collapse:collapse;">
        <thead>
          <tr style="border-bottom:1px solid #000;">
            <th style="text-align:right;">الصنف</th>
            <th>ك</th>
            <th>سعر</th>
            <th>إجمالي</th>
          </tr>
        </thead>
        <tbody>
          ${inv.items.map(it => `
            <tr>
              <td>${it.name} (${it.size})</td>
              <td style="text-align:center;">${it.qty}</td>
              <td style="text-align:center;">${it.price}</td>
              <td style="text-align:left;">${it.qty * it.price}</td>
            </tr>
          `).join('')}
        </tbody>
      </table>
      <div style="border-top:1px dashed #000;margin-top:6px;padding-top:6px;font-size:12px;">
        ${inv.discount > 0 ? `<div>الخصم: ${inv.discount} ج.م</div>` : ''}
        <div style="font-weight:bold;font-size:14px;">الإجمالي الصافي: ${inv.total} ج.م</div>
        <div>المدفوع: ${inv.paid} ج.م | المتبقي: ${remaining} ج.م</div>
      </div>
      <div style="text-align:center;margin-top:8px;font-size:11px;border-top:1px solid #000;padding-top:4px;">
        شكراً لتسوقكم من ${state.settings.storeName}
      </div>
    </div>
  `;
  window.print();
}

// إرسال الفاتورة واتساب للعميل
function sendWhatsAppInvoice(invId) {
  const inv = state.invoices.find(i => i.id === invId);
  if (!inv) return;
  const remaining = Math.max(0, inv.total - (inv.paid || 0));
  const lines = inv.items.map(it => `- ${it.name} (${it.size}/${it.color}) × ${it.qty} = ${it.qty * it.price} ج.م`).join('%0A');
  const msg = `*${state.settings.storeName}*%0Aفاتورة رقم: ${inv.id}%0Aالعميل: ${inv.party}%0A----------------%0A${lines}%0A----------------%0Aالإجمالي: ${inv.total} ج.م%0Aالمدفوع: ${inv.paid} ج.م%0Aالمتبقي: ${remaining} ج.م%0Aشكراً لتعاملكم معنا!`;
  const phone = inv.phone ? inv.phone.replace(/^0/, '20') : '';
  window.open(`https://wa.me/${phone}?text=${msg}`, '_blank');
}

// الحجوزات والأوردرات الأونلاين المعلقة
function renderPendingOrders() {
  const tbody = document.getElementById('pendingOrdersBody');
  const pending = state.invoices.filter(i => i.type === 'sale' && i.status === 'pending');
  tbody.innerHTML = pending.map(inv => {
    const rem = Math.max(0, inv.total - (inv.paid || 0));
    const label = inv.orderType === 'deposit' ? 'حجز بعربون' : 'شحن أونلاين';
    return `
      <tr>
        <td><b>${inv.id}</b></td>
        <td>${inv.party}<br><small>${inv.note || ''}</small></td>
        <td><span class="badge badge-warn">${label}</span></td>
        <td>${inv.total} / <b style="color:var(--danger);">باقي ${rem}</b></td>
        <td style="white-space:nowrap;">
          <button class="btn btn-sm btn-success" onclick="settlePendingOrder('${inv.id}')">✅ تحصيل</button>
          <button class="btn btn-sm btn-danger" onclick="cancelPendingOrder('${inv.id}')">↩️ مرتجع</button>
        </td>
      </tr>
    `;
  }).join('');
}

function settlePendingOrder(invId) {
  const inv = state.invoices.find(i => i.id === invId);
  if (!inv) return;
  inv.paid = inv.total;
  inv.status = 'completed';
  addLog(`تحصيل واستكمال أوردر/حجز رقم ${inv.id}`);
  saveState();
  refreshAllUI();
}

function cancelPendingOrder(invId) {
  if (!confirm('إلغاء الأوردر وإرجاع القطع للمخزن؟')) return;
  const inv = state.invoices.find(i => i.id === invId);
  if (!inv) return;
  inv.items.forEach(it => {
    const item = state.inventory.find(x => x.id === it.itemId);
    if (item) item.qty += it.qty;
  });
  inv.status = 'cancelled';
  inv.paid = 0;
  addLog(`إلغاء أوردر/حجز وإرجاع المخزن: ${inv.id}`);
  saveState();
  refreshAllUI();
}

// سجل الفواتير والتحكم المفتوح في تعديل وحذف أي عدد من الأصناف
function renderInvoices() {
  const q = (document.getElementById('invSearch')?.value || '').toLowerCase();
  const typeF = document.getElementById('invTypeFilter')?.value || 'all';
  const tbody = document.getElementById('invoicesBody');
  if (!tbody) return;

  const list = state.invoices.filter(inv => {
    if (typeF !== 'all' && inv.type !== typeF) return false;
    return inv.id.toLowerCase().includes(q) || inv.party.toLowerCase().includes(q);
  });

  tbody.innerHTML = list.map(inv => `
    <tr>
      <td><b>${inv.id}</b></td>
      <td><span class="badge ${inv.type === 'sale' ? 'badge-ok' : 'badge-warn'}">${inv.type === 'sale' ? 'مبيعات' : 'مشتريات'}</span></td>
      <td>${inv.party}</td>
      <td style="font-size:11px;">${inv.date}</td>
      <td><b>${inv.total} ج.م</b></td>
      <td style="white-space:nowrap;">
        <button class="btn btn-sm btn-outline" onclick="printReceiptById('${inv.id}')" title="طباعة">🖨️</button>
        <button class="btn btn-sm btn-success" onclick="sendWhatsAppInvoice('${inv.id}')" title="واتساب">💬</button>
        ${hasPerm('editInv') ? `<button class="btn btn-sm btn-primary" onclick="openEditInvoiceModal('${inv.id}')">✏️ تحكم</button>` : ''}
      </td>
    </tr>
  `).join('');
}

function printReceiptById(id) {
  const inv = state.invoices.find(i => i.id === id);
  if (inv) printReceipt(inv);
}

function openEditInvoiceModal(invId) {
  if (!hasPerm('editInv')) return alert('غير مصرح لك بتعديل الفواتير');
  const inv = state.invoices.find(i => i.id === invId);
  if (!inv) return;
  editingInvoiceDraft = JSON.parse(JSON.stringify(inv));
  document.getElementById('editingInvId').value = invId;
  document.getElementById('editInvTitle').textContent = `تحكم كامل في الفاتورة: ${inv.id}`;

  const sel = document.getElementById('addInvItemSelect');
  sel.innerHTML = state.inventory.map(i => `<option value="${i.id}">${i.name} (${i.size}/${i.color}) - متاح:${i.qty}</option>`).join('');

  renderEditingInvoiceItems();
  document.getElementById('editInvModal').classList.add('open');
}

function renderEditingInvoiceItems() {
  const box = document.getElementById('editInvItemsList');
  box.innerHTML = `
    <table>
      <thead><tr><th>الصنف</th><th>الكمية</th><th>السعر</th><th>حذف البند</th></tr></thead>
      <tbody>
        ${editingInvoiceDraft.items.map((it, idx) => `
          <tr>
            <td>${it.name} (${it.size})</td>
            <td><input type="number" value="${it.qty}" min="1" onchange="editingInvoiceDraft.items[${idx}].qty=parseInt(this.value)||1" style="width:60px;margin:0;padding:4px;" /></td>
            <td><input type="number" value="${it.price}" onchange="editingInvoiceDraft.items[${idx}].price=parseFloat(this.value)||0" style="width:70px;margin:0;padding:4px;" /></td>
            <td><button class="btn btn-sm btn-danger" onclick="editingInvoiceDraft.items.splice(${idx},1);renderEditingInvoiceItems()">🗑️ حذف</button></td>
          </tr>
        `).join('')}
      </tbody>
    </table>
  `;
}

function addItemToEditingInvoice() {
  const itemId = document.getElementById('addInvItemSelect').value;
  const item = state.inventory.find(i => i.id === itemId);
  if (!item) return;
  editingInvoiceDraft.items.push({
    itemId: item.id, code: item.code, name: item.name, size: item.size, color: item.color,
    qty: 1, price: editingInvoiceDraft.type === 'sale' ? item.price : item.cost
  });
  renderEditingInvoiceItems();
}

function saveEditedInvoice() {
  const origIdx = state.invoices.findIndex(i => i.id === editingInvoiceDraft.id);
  if (origIdx === -1) return;
  const origInv = state.invoices[origIdx];

  // 1. عكس تأثير الفاتورة القديمة على المخزن
  origInv.items.forEach(it => {
    const invItem = state.inventory.find(x => x.id === it.itemId);
    if (invItem) {
      if (origInv.type === 'sale') invItem.qty += it.qty;
      else invItem.qty = Math.max(0, invItem.qty - it.qty);
    }
  });

  // 2. تطبيق البنود المعدلة الجديدة على المخزن
  editingInvoiceDraft.items.forEach(it => {
    const invItem = state.inventory.find(x => x.id === it.itemId);
    if (invItem) {
      if (editingInvoiceDraft.type === 'sale') invItem.qty = Math.max(0, invItem.qty - it.qty);
      else invItem.qty += it.qty;
    }
  });

  const newSub = editingInvoiceDraft.items.reduce((s, it) => s + it.qty * it.price, 0);
  editingInvoiceDraft.total = Math.max(0, newSub - (editingInvoiceDraft.discount || 0));
  if (editingInvoiceDraft.paymentMethod !== 'credit' && editingInvoiceDraft.status === 'completed') {
    editingInvoiceDraft.paid = editingInvoiceDraft.total;
  }

  state.invoices[origIdx] = editingInvoiceDraft;
  addLog(`تعديل شامل على الفاتورة ${editingInvoiceDraft.id} وتحديث المخزن`);
  saveState();
  closeModal('editInvModal');
  refreshAllUI();
}

function deleteEntireInvoice() {
  if (!confirm('متأكد من إلغاء الفاتورة بالكامل وعكس تأثيرها على المخزن؟')) return;
  const origIdx = state.invoices.findIndex(i => i.id === editingInvoiceDraft.id);
  if (origIdx === -1) return;
  const origInv = state.invoices[origIdx];

  origInv.items.forEach(it => {
    const invItem = state.inventory.find(x => x.id === it.itemId);
    if (invItem) {
      if (origInv.type === 'sale') invItem.qty += it.qty;
      else invItem.qty = Math.max(0, invItem.qty - it.qty);
    }
  });

  state.invoices.splice(origIdx, 1);
  addLog(`حذف وإلغاء الفاتورة بالكامل: ${origInv.id}`);
  saveState();
  closeModal('editInvModal');
  refreshAllUI();
}

// الاستبدال والمرتجع السريع
function openExchangeModal() {
  const opts = state.inventory.map(i => `<option value="${i.id}">${i.name} (${i.size}/${i.color}) - ${i.price} ج.م</option>`).join('');
  document.getElementById('exReturnItem').innerHTML = opts;
  document.getElementById('exNewItem').innerHTML = '<option value="">-- مرتجع نقدي بدون بديل --</option>' + opts;
  document.getElementById('exchangeModal').classList.add('open');
}

function processExchange() {
  const retId = document.getElementById('exReturnItem').value;
  const newId = document.getElementById('exNewItem').value;
  const retItem = state.inventory.find(i => i.id === retId);
  if (!retItem) return;

  retItem.qty += 1;
  let diff = -retItem.price;
  let desc = `مرتجع: ${retItem.name}`;

  if (newId) {
    const newItem = state.inventory.find(i => i.id === newId);
    if (newItem.qty <= 0) return alert('القطعة البديلة غير متوفرة بالمخزن!');
    newItem.qty -= 1;
    diff = newItem.price - retItem.price;
    desc = `استبدال ${retItem.name} بـ ${newItem.name} (فرق: ${diff} ج.م)`;
  }

  state.invoices.unshift({
    id: 'EXC-' + Date.now().toString().slice(-6),
    type: 'sale',
    orderType: 'exchange',
    paymentMethod: 'cash',
    party: desc,
    date: new Date().toLocaleString('ar-EG'),
    timestamp: Date.now(),
    items: newId ? [{ itemId: newId, name: desc, size: '', color: '', qty: 1, price: diff }] : [],
    discount: 0,
    total: diff,
    paid: diff,
    status: 'completed',
    seller: state.currentUser.name
  });

  addLog(desc);
  saveState();
  closeModal('exchangeModal');
  refreshAllUI();
  alert(`تم التنفيذ! صافي الفرق المالي: ${diff} ج.م`);
}

// الجرد السريع بالموبايل
function openCycleCountModal() {
  const sel = document.getElementById('cycleItemSelect');
  sel.innerHTML = state.inventory.map(i => `<option value="${i.id}">${i.code} - ${i.name} (${i.size}/${i.color})</option>`).join('');
  loadCycleItemInfo();
  document.getElementById('cycleModal').classList.add('open');
}

function loadCycleItemInfo() {
  const id = document.getElementById('cycleItemSelect').value;
  const item = state.inventory.find(i => i.id === id);
  if (item) {
    document.getElementById('cycleSystemQty').textContent = `الرصيد المسجل على السيستم: ${item.qty} قطعة`;
    document.getElementById('cycleActualQty').value = item.qty;
  }
}

function applyCycleCount() {
  const id = document.getElementById('cycleItemSelect').value;
  const actual = parseInt(document.getElementById('cycleActualQty').value);
  const item = state.inventory.find(i => i.id === id);
  if (item && !isNaN(actual)) {
    const diff = actual - item.qty;
    item.qty = actual;
    addLog(`جرد سريع للصنف ${item.name}: الفارق (${diff > 0 ? '+' + diff : diff})`);
    saveState();
    closeModal('cycleModal');
    renderInventory();
    alert(`تمت التسوية! الفارق المسجل: ${diff} قطعة`);
  }
}

// سكانر الباركود بكاميرا الموبايل
function openScanner(mode) {
  document.getElementById('scannerModal').classList.add('open');
  if (window.Html5Qrcode) {
    html5QrScanner = new Html5Qrcode("reader");
    html5QrScanner.start({ facingMode: "environment" }, { fps: 10, qrbox: 220 }, (decodedText) => {
      closeScanner();
      const found = state.inventory.find(i => i.code === decodedText.trim());
      if (found) {
        addToCart(found.id);
      } else {
        alert('كود غير مسجل بالمخزن: ' + decodedText);
      }
    }).catch(() => alert('تعذر فتح الكاميرا، تأكد من إعطاء صلاحية الكاميرا للمتصفح'));
  }
}

function closeScanner() {
  if (html5QrScanner) {
    html5QrScanner.stop().catch(() => {});
  }
  closeModal('scannerModal');
}

// المصروفات، الوردية، والتقارير
function addExpense() {
  const title = document.getElementById('expTitle').value.trim();
  const amount = parseFloat(document.getElementById('expAmount').value) || 0;
  if (!title || amount <= 0) return alert('أدخل اسم المصروف والمبلغ');
  state.expenses.unshift({ id: 'exp_' + Date.now(), title, amount, date: new Date().toLocaleDateString('ar-EG') });
  addLog(`تسجيل مصروف: ${title} (${amount} ج.م)`);
  saveState();
  document.getElementById('expTitle').value = '';
  document.getElementById('expAmount').value = '';
  renderReports();
}

function renderReports() {
  const todayStr = new Date().toLocaleDateString('ar-EG');
  let todaySales = 0, todayCash = 0, todayProfit = 0;

  state.invoices.filter(i => i.type === 'sale' && i.status !== 'cancelled').forEach(inv => {
    if (inv.date.includes(todayStr)) {
      todaySales += inv.total;
      if (inv.paymentMethod === 'cash') todayCash += (inv.paid || 0);
      inv.items.forEach(it => {
        const cost = it.cost || 0;
        todayProfit += (it.price - cost) * it.qty;
      });
      todayProfit -= (inv.discount || 0);
    }
  });

  const todayExp = state.expenses.filter(e => e.date === todayStr).reduce((s, e) => s + e.amount, 0);
  todayCash -= todayExp;
  todayProfit -= todayExp;

  document.getElementById('statTodaySales').textContent = todaySales;
  document.getElementById('statTodayCash').textContent = todayCash;
  document.getElementById('statTodayProfit').textContent = todayProfit;

  document.getElementById('expensesBody').innerHTML = state.expenses.map((e, idx) => `
    <tr>
      <td>${e.title}</td>
      <td>${e.amount} ج.م</td>
      <td>${e.date}</td>
      <td><button class="btn btn-sm btn-danger" onclick="state.expenses.splice(${idx},1);saveState();renderReports()">✕</button></td>
    </tr>
  `).join('');

  // الأكثر مبيعاً والراكد
  const salesMap = {};
  state.invoices.filter(i => i.type === 'sale' && i.status === 'completed').forEach(inv => {
    inv.items.forEach(it => {
      salesMap[it.name] = (salesMap[it.name] || 0) + it.qty;
    });
  });
  const sortedBest = Object.entries(salesMap).sort((a, b) => b[1] - a[1]).slice(0, 5);
  document.getElementById('bestSellersList').innerHTML = sortedBest.map(([name, qty]) => `<li>${name} (<b>${qty} قطعة</b>)</li>`).join('') || '<li>لا توجد مبيعات بعد</li>';

  const slowItems = state.inventory.filter(i => i.qty > 0 && !salesMap[i.name]).slice(0, 5);
  document.getElementById('slowMovingList').innerHTML = slowItems.map(i => `<li>${i.name} (${i.size}/${i.color}) - متبقي ${i.qty}</li>`).join('') || '<li>كل الأصناف نشطة</li>';

  // عمولات البائعين
  document.getElementById('commissionsBody').innerHTML = state.users.map(u => {
    const uSales = state.invoices.filter(i => i.type === 'sale' && i.status === 'completed' && i.seller === u.name).reduce((s, i) => s + i.total, 0);
    const commVal = Math.round(uSales * ((u.comm || 0) / 100));
    return `<tr><td>${u.name}</td><td>${uSales} ج.م</td><td>${u.comm || 0}%</td><td><b>${commVal} ج.م</b></td></tr>`;
  }).join('');

  // سجل المراقبة
  document.getElementById('activityLogBody').innerHTML = state.logs.map(l => `
    <tr><td style="font-size:11px;">${l.time}</td><td><b>${l.user}</b></td><td>${l.action}</td></tr>
  `).join('');
}

function closeShiftReport() {
  const cash = document.getElementById('statTodayCash').textContent;
  const sales = document.getElementById('statTodaySales').textContent;
  addLog(`تقفيل الوردية - المبيعات: ${sales} | كاش الدرج: ${cash}`);
  saveState();
  alert(`ملخص تقفيل الوردية:\nإجمالي مبيعات اليوم: ${sales} ج.م\nصافي الكاش المفروض في الدرج: ${cash} ج.م`);
}

// الإعدادات، اللوجو، والصلاحيات
function loadSettingsForm() {
  document.getElementById('setStoreName').value = state.settings.storeName;
  document.getElementById('setStoreAddress').value = state.settings.storeAddress;
  document.getElementById('setProfitMargin').value = state.settings.profitMargin;
  document.getElementById('setLowStock').value = state.settings.lowStock;
  document.getElementById('setPrinterWidth').value = state.settings.printerWidth;
  document.getElementById('setFirebaseUrl').value = state.settings.firebaseUrl || '';

  document.getElementById('usersBody').innerHTML = state.users.map((u, idx) => `
    <tr>
      <td>${u.name}</td>
      <td>${u.comm || 0}%</td>
      <td style="font-size:11px;">${u.role === 'admin' ? 'مدير كامل' : [u.perms.editInv ? 'تعديل فواتير' : '', u.perms.manageStore ? 'مخزن' : '', u.perms.viewReports ? 'تقارير' : ''].filter(Boolean).join('، ') || 'كاشير فقط'}</td>
      <td>${u.role === 'admin' ? '-' : `<button class="btn btn-sm btn-danger" onclick="state.users.splice(${idx},1);saveState();loadSettingsForm()">✕</button>`}</td>
    </tr>
  `).join('');
}

function handleLogoUpload(e) {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = (ev) => {
    state.settings.logoDataUrl = ev.target.result;
    saveState();
    applyBrandingAndPerms();
    alert('تم تحديث لوجو البراند بنجاح!');
  };
  reader.readAsDataURL(file);
}

function saveSettings() {
  state.settings.storeName = document.getElementById('setStoreName').value.trim() || 'براند الوعد للملابس';
  state.settings.storeAddress = document.getElementById('setStoreAddress').value.trim();
  state.settings.profitMargin = parseFloat(document.getElementById('setProfitMargin').value) || 0;
  state.settings.lowStock = parseInt(document.getElementById('setLowStock').value) || 3;
  state.settings.printerWidth = document.getElementById('setPrinterWidth').value;
  addLog('تحديث إعدادات المحل والتسعير');
  saveState();
  refreshAllUI();
  alert('تم حفظ الإعدادات بنجاح');
}

function addUser() {
  const name = document.getElementById('newUserName').value.trim();
  const pin = document.getElementById('newUserPin').value.trim();
  const comm = parseFloat(document.getElementById('newUserComm').value) || 0;
  if (!name || !pin) return alert('أدخل اسم البائع والرقم السري');

  state.users.push({
    id: 'u_' + Date.now(),
    name, pin, role: 'seller', comm,
    perms: {
      editInv: document.getElementById('permEditInv').checked,
      manageStore: document.getElementById('permManageStore').checked,
      viewReports: document.getElementById('permViewReports').checked
    }
  });
  addLog(`إضافة بائع جديد: ${name}`);
  saveState();
  loadSettingsForm();
}

function openSwitchUserModal() {
  const sel = document.getElementById('loginUserSelect');
  sel.innerHTML = state.users.map(u => `<option value="${u.id}">${u.name}</option>`).join('');
  document.getElementById('loginPinInput').value = '';
  document.getElementById('userModal').classList.add('open');
}

function loginUser() {
  const uid = document.getElementById('loginUserSelect').value;
  const pin = document.getElementById('loginPinInput').value;
  const user = state.users.find(u => u.id === uid);
  if (user && user.pin === pin) {
    state.currentUser = user;
    addLog(`تسجيل دخول: ${user.name}`);
    saveState();
    closeModal('userModal');
    switchTab('pos');
  } else {
    alert('الرقم السري غير صحيح!');
  }
}

function saveFirebaseUrl() {
  state.settings.firebaseUrl = document.getElementById('setFirebaseUrl').value.trim();
  saveState();
  initCloudSync();
  alert('تم حفظ رابط المزامنة السحابية وتفعيل الربط اللحظي');
}

function exportBackup() {
  const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `AlWaad_Backup_${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
}

function importBackup(e) {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = (ev) => {
    try {
      const data = JSON.parse(ev.target.result);
      state = { ...state, ...data };
      saveState();
      refreshAllUI();
      alert('تم استرجاع النسخة الاحتياطية بنجاح!');
    } catch { alert('ملف غير صالح'); }
  };
  reader.readAsText(file);
}
