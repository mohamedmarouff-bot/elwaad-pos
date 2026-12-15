// قاعدة البيانات المحلية والمزامنة اللحظية
const DB_KEY = 'ALWAAD_ERP_DATA_V1';

let state = {
  settings: {
    storeName: 'براند الوعد للملابس',
    storeAddress: 'القناطر الخيرية شلقان شارع وسط البلد امام منزل الحاج نعيم أو شحاته',
    profitMargin: 50,
    lowStock: 3,
    printerWidth: '80mm',
    logoDataUrl: '',
    firebaseUrl: ''
  },
  users: [
    { id: 'u1', name: 'المدير العام', pin: '1234', role: 'admin', comm: 0, perms: { editInv: true, manageStore: true, viewReports: true } }
  ],
  currentUser: null,
  inventory: [],
  invoices: [],
  expenses: [],
  logs: []
};

function loadState() {
  const saved = localStorage.getItem(DB_KEY);
  if (saved) {
    try {
      const parsed = JSON.parse(saved);
      state = { ...state, ...parsed };
    } catch (e) { console.error(e); }
  }
  if (!state.currentUser) {
    state.currentUser = state.users[0];
  }
}

function saveState(skipCloud = false) {
  localStorage.setItem(DB_KEY, JSON.stringify(state));
  if (!skipCloud && state.settings.firebaseUrl && navigator.onLine) {
    pushToCloud();
  }
}

function addLog(action) {
  state.logs.unshift({
    time: new Date().toLocaleString('ar-EG'),
    user: state.currentUser ? state.currentUser.name : 'النظام',
    action
  });
  if (state.logs.length > 200) state.logs.pop();
}

let syncInterval = null;
function initCloudSync() {
  updateOnlineStatus();
  window.addEventListener('online', () => { updateOnlineStatus(); pushToCloud(); });
  window.addEventListener('offline', updateOnlineStatus);

  if (state.settings.firebaseUrl) {
    pullFromCloud();
    if (syncInterval) clearInterval(syncInterval);
    syncInterval = setInterval(pullFromCloud, 4000);
  }
}

function updateOnlineStatus() {
  const dot = document.getElementById('syncDot');
  const txt = document.getElementById('syncText');
  if (!dot || !txt) return;
  if (navigator.onLine) {
    dot.classList.remove('offline');
    txt.textContent = state.settings.firebaseUrl ? 'مزامنة حية' : 'متصل';
  } else {
    dot.classList.add('offline');
    txt.textContent = 'أوفلاين';
  }
}

async function pushToCloud() {
  if (!state.settings.firebaseUrl) return;
  const url = state.settings.firebaseUrl.replace(/\/$/, '') + '/alwaad_erp.json';
  try {
    const payload = {
      settings: state.settings,
      users: state.users,
      inventory: state.inventory,
      invoices: state.invoices,
      expenses: state.expenses,
      logs: state.logs,
      updatedAt: Date.now()
    };
    await fetch(url, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
  } catch (e) { console.warn('Sync push failed, queued offline'); }
}

let lastCloudTimestamp = 0;
async function pullFromCloud() {
  if (!state.settings.firebaseUrl || !navigator.onLine) return;
  const url = state.settings.firebaseUrl.replace(/\/$/, '') + '/alwaad_erp.json';
  try {
    const res = await fetch(url);
    const data = await res.json();
    if (data && data.updatedAt && data.updatedAt > lastCloudTimestamp) {
      lastCloudTimestamp = data.updatedAt;
      state.settings = { ...state.settings, ...data.settings };
      state.users = data.users || state.users;
      state.inventory = data.inventory || [];
      state.invoices = data.invoices || [];
      state.expenses = data.expenses || [];
      state.logs = data.logs || [];
      saveState(true);
      if (typeof refreshAllUI === 'function') refreshAllUI();
    }
  } catch (e) { console.warn('Sync pull error'); }
}

function autoCalcSellPrice() {
  const cost = parseFloat(document.getElementById('itemCost').value) || 0;
  const margin = parseFloat(state.settings.profitMargin) || 0;
  if (cost > 0) {
    document.getElementById('itemPrice').value = Math.ceil(cost * (1 + margin / 100));
  }
}

function openItemModal(id = null) {
  if (!hasPerm('manageStore')) return alert('غير مصرح لك بتعديل المخزن');
  document.getElementById('editItemId').value = id || '';
  if (id) {
    const item = state.inventory.find(i => i.id === id);
    document.getElementById('itemModalTitle').textContent = 'تعديل بيانات الصنف';
    document.getElementById('itemCode').value = item.code;
    document.getElementById('itemName').value = item.name;
    document.getElementById('itemSize').value = item.size;
    document.getElementById('itemColor').value = item.color;
    document.getElementById('itemQty').value = item.qty;
    document.getElementById('itemCost').value = item.cost;
    document.getElementById('itemPrice').value = item.price;
  } else {
    document.getElementById('itemModalTitle').textContent = 'إضافة صنف جديد';
    document.getElementById('itemCode').value = '';
    document.getElementById('itemName').value = '';
    document.getElementById('itemSize').value = '';
    document.getElementById('itemColor').value = '';
    document.getElementById('itemQty').value = '';
    document.getElementById('itemCost').value = '';
    document.getElementById('itemPrice').value = '';
  }
  document.getElementById('itemModal').classList.add('open');
}

function saveItem() {
  const id = document.getElementById('editItemId').value;
  let code = document.getElementById('itemCode').value.trim();
  const name = document.getElementById('itemName').value.trim();
  const size = document.getElementById('itemSize').value.trim() || 'موحد';
  const color = document.getElementById('itemColor').value.trim() || 'أساسي';
  const qty = parseInt(document.getElementById('itemQty').value) || 0;
  const cost = parseFloat(document.getElementById('itemCost').value) || 0;
  const price = parseFloat(document.getElementById('itemPrice').value) || 0;

  if (!name) return alert('اكتب اسم الصنف');
  if (!code) code = 'W' + Math.floor(1000 + Math.random() * 9000);

  if (id) {
    const idx = state.inventory.findIndex(i => i.id === id);
    if (idx > -1) {
      state.inventory[idx] = { ...state.inventory[idx], code, name, size, color, qty, cost, price };
      addLog(`تعديل الصنف: ${name} (${size}/${color})`);
    }
  } else {
    state.inventory.push({
      id: 'itm_' + Date.now(),
      code, name, size, color, qty, cost, price,
      lastSold: null
    });
    addLog(`إضافة صنف جديد: ${name} (${size}/${color})`);
  }
  saveState();
  closeModal('itemModal');
  renderInventory();
}

function deleteItem(id) {
  if (!hasPerm('manageStore')) return alert('غير مصرح لك بالحذف');
  if (!confirm('متأكد من حذف الصنف نهائياً من المخزن؟')) return;
  const item = state.inventory.find(i => i.id === id);
  state.inventory = state.inventory.filter(i => i.id !== id);
  addLog(`حذف صنف من المخزن: ${item ? item.name : id}`);
  saveState();
  renderInventory();
}

function renderInventory() {
  const q = (document.getElementById('storeSearch')?.value || '').toLowerCase();
  const tbody = document.getElementById('inventoryBody');
  if (!tbody) return;
  const lowLimit = parseInt(state.settings.lowStock) || 3;

  const filtered = state.inventory.filter(i =>
    i.code.toLowerCase().includes(q) ||
    i.name.toLowerCase().includes(q) ||
    i.size.toLowerCase().includes(q) ||
    i.color.toLowerCase().includes(q)
  );

  tbody.innerHTML = filtered.map(item => {
    const isLow = item.qty <= lowLimit;
    return `
      <tr>
        <td><b>${item.code}</b></td>
        <td>${item.name}</td>
        <td>${item.size} / ${item.color}</td>
        <td><span class="badge ${isLow ? 'badge-low' : 'badge-ok'}">${item.qty} قطعة</span></td>
        <td>${item.price} ج.م</td>
        <td style="white-space:nowrap;">
          <button class="btn btn-sm btn-outline" onclick="printBarcodeLabel('${item.id}')" title="طباعة تيكيت">🏷️</button>
          <button class="btn btn-sm btn-primary" onclick="openItemModal('${item.id}')">✏️</button>
          <button class="btn btn-sm btn-danger" onclick="deleteItem('${item.id}')">🗑️</button>
        </td>
      </tr>
    `;
  }).join('');
}

function printBarcodeLabel(id) {
  const item = state.inventory.find(i => i.id === id);
  if (!item) return;
  const printArea = document.getElementById('print-area');
  printArea.innerHTML = `
    <div style="width:50mm;padding:4px;text-align:center;font-family:Arial;">
      <div style="font-weight:bold;font-size:12px;">${state.settings.storeName}</div>
      <div style="font-size:11px;">${item.name} (${item.size} - ${item.color})</div>
      <svg id="barcodeSvg"></svg>
      <div style="font-weight:bold;font-size:13px;">السعر: ${item.price} ج.م</div>
    </div>
  `;
  if (window.JsBarcode) {
    JsBarcode("#barcodeSvg", item.code, { width: 1.5, height: 35, fontSize: 12 });
  }
  window.print();
}

let ocrDraftItems = [];

function openSmartOcrModal() {
  if (!hasPerm('manageStore')) return alert('غير مصرح لك بإضافة وارد للمخزن');
  ocrDraftItems = [];
  document.getElementById('ocrSupplierName').value = '';
  document.getElementById('ocrFileInput').value = '';
  document.getElementById('ocrStatus').textContent = '';
  renderOcrTable();
  document.getElementById('ocrModal').classList.add('open');
}

async function processSmartInvoice(event) {
  const file = event.target.files[0];
  if (!file) return;
  const statusEl = document.getElementById('ocrStatus');
  statusEl.textContent = '⏳ جاري قراءة الفاتورة بدقة واستخراج البنود...';

  try {
    let extractedText = '';
    if (file.type === 'application/pdf') {
      const arrayBuffer = await file.arrayBuffer();
      if (window.pdfjsLib) {
        pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
        const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
        for (let p = 1; p <= pdf.numPages; p++) {
          const page = await pdf.getPage(p);
          const content = await page.getTextContent();
          extractedText += content.items.map(it => it.str).join(' ') + '\n';
        }
      }
    } else if (window.Tesseract) {
      const result = await Tesseract.recognize(file, 'ara+eng');
      extractedText = result.data.text;
    }

    parseExactInvoiceLines(extractedText);
    statusEl.textContent = ocrDraftItems.length
      ? `✅ تم استخراج ${ocrDraftItems.length} بند من الفاتورة. راجعها وعدلها قبل الاعتماد.`
      : '⚠️ لم يتم العثور على سطور واضحة، يمكنك إضافة البنود يدوياً بالأسفل.';
  } catch (err) {
    console.error(err);
    statusEl.textContent = '⚠️ تعذرت القراءة التلقائية (تأكد من وضوح الصورة أو أضف السطور يدوياً).';
  }
}

function parseExactInvoiceLines(rawText) {
  ocrDraftItems = [];
  const lines = rawText.split(/\r?\n/).map(l => l.trim()).filter(l => l.length > 2);
  lines.forEach(line => {
    const nums = line.match(/\d+(\.\d+)?/g);
    const textOnly = line.replace(/[\d.,\-\/]+/g, ' ').replace(/\s+/g, ' ').trim();
    if (textOnly.length >= 2 && nums && nums.length >= 1) {
      const qty = nums.length >= 2 ? parseInt(nums[0]) : 1;
      const cost = nums.length >= 2 ? parseFloat(nums[1]) : parseFloat(nums[0]);
      ocrDraftItems.push({
        code: 'W' + Math.floor(1000 + Math.random() * 9000),
        name: textOnly,
        size: 'موحد',
        color: 'أساسي',
        qty: isNaN(qty) ? 1 : qty,
        cost: isNaN(cost) ? 0 : cost
      });
    }
  });
  renderOcrTable();
}

function addEmptyOcrRow() {
  ocrDraftItems.push({
    code: 'W' + Math.floor(1000 + Math.random() * 9000),
    name: '',
    size: 'موحد',
    color: 'أساسي',
    qty: 1,
    cost: 0
  });
  renderOcrTable();
}

function renderOcrTable() {
  const tbody = document.getElementById('ocrItemsBody');
  tbody.innerHTML = ocrDraftItems.map((row, idx) => `
    <tr>
      <td><input value="${row.code}" onchange="ocrDraftItems[${idx}].code=this.value" style="margin:0;padding:4px;" /></td>
      <td><input value="${row.name}" placeholder="اسم الصنف" onchange="ocrDraftItems[${idx}].name=this.value" style="margin:0;padding:4px;" /></td>
      <td>
        <input value="${row.size}" placeholder="مقاس" onchange="ocrDraftItems[${idx}].size=this.value" style="margin:0 0 2px;padding:3px;" />
        <input value="${row.color}" placeholder="لون" onchange="ocrDraftItems[${idx}].color=this.value" style="margin:0;padding:3px;" />
      </td>
      <td><input type="number" value="${row.qty}" onchange="ocrDraftItems[${idx}].qty=parseInt(this.value)||0" style="width:55px;margin:0;padding:4px;" /></td>
      <td><input type="number" value="${row.cost}" onchange="ocrDraftItems[${idx}].cost=parseFloat(this.value)||0" style="width:65px;margin:0;padding:4px;" /></td>
      <td><button class="btn btn-sm btn-danger" onclick="ocrDraftItems.splice(${idx},1);renderOcrTable()">✕</button></td>
    </tr>
  `).join('');
}

function commitOcrInvoice() {
  const validItems = ocrDraftItems.filter(r => r.name.trim() !== '' && r.qty > 0);
  if (!validItems.length) return alert('أضف صنف واحد صحيح على الأقل');

  const margin = parseFloat(state.settings.profitMargin) || 0;
  let totalCost = 0;
  const invItems = [];

  validItems.forEach(row => {
    const sellPrice = Math.ceil(row.cost * (1 + margin / 100));
    totalCost += row.cost * row.qty;

    let existing = state.inventory.find(i => i.code === row.code || (i.name === row.name && i.size === row.size && i.color === row.color));
    if (existing) {
      existing.qty += row.qty;
      existing.cost = row.cost;
      existing.price = sellPrice;
      invItems.push({ itemId: existing.id, code: existing.code, name: existing.name, size: existing.size, color: existing.color, qty: row.qty, price: row.cost });
    } else {
      const newId = 'itm_' + Date.now() + '_' + Math.floor(Math.random() * 100);
      state.inventory.push({
        id: newId, code: row.code, name: row.name, size: row.size, color: row.color,
        qty: row.qty, cost: row.cost, price: sellPrice, lastSold: null
      });
      invItems.push({ itemId: newId, code: row.code, name: row.name, size: row.size, color: row.color, qty: row.qty, price: row.cost });
    }
  });

  state.invoices.unshift({
    id: 'PUR-' + Date.now().toString().slice(-6),
    type: 'purchase',
    party: document.getElementById('ocrSupplierName').value.trim() || 'مورد عام',
    date: new Date().toLocaleString('ar-EG'),
    timestamp: Date.now(),
    items: invItems,
    discount: 0,
    total: totalCost,
    status: 'completed',
    seller: state.currentUser.name
  });

  addLog(`اعتماد فاتورة مشتريات ذكية (${validItems.length} أصناف)`);
  saveState();
  closeModal('ocrModal');
  renderInventory();
  alert('تمت إضافة الأصناف للمخزن وتسجيل فاتورة المشتريات بنجاح');
}
