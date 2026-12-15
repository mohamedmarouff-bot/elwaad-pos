// وحدة قراءة فواتير الشراء بالصورة (OCR) وتصحيح الأعمدة العربية المعكوسة
// متوافق للعمل مع Tesseract.js أو معالجة النصوص المستخرجة مباشرة لبراند الوعد للملابس

const AlWaadOCR = {
  /**
   * تصحيح ترتيب الأعمدة العربية المعكوسة عند القراءة من اليسار لليمين
   * مثال الإدخال: "150 | 10 | بنطلون جينز | W205"
   * المخرج المصحح: "W205 | بنطلون جينز | 10 | 150"
   */
  fixReversedArabicColumns(rawText, delimiter = '|') {
    if (!rawText || typeof rawText !== 'string') return '';
    return rawText
      .split('\n')
      .map(line => line.trim())
      .filter(line => line.length > 0)
      .map(line => {
        const cols = line.includes(delimiter)
          ? line.split(delimiter).map(c => c.trim())
          : line.split(/\s{2,}/).map(c => c.trim());
        return cols.reverse().join(` ${delimiter} `);
      })
      .join('\n');
  },

  /**
   * تحويل الأرقام الهندية (٠١٢٣٤٥٦٧٨٩) إلى أرقام إنجليزية (0123456789) لضمان دقة الحسابات
   */
  normalizeNumbers(str) {
    const arabicDigits = '٠١٢٣٤٥٦٧٨٩';
    return str.replace(/[٠-٩]/g, d => arabicDigits.indexOf(d));
  },

  /**
   * تحليل السطور المصححة وتحويلها إلى مصفوفة أصناف جاهزة للترحيل للمخزن
   * مع تطبيق نسبة الربح الخفية (50% افتراضياً) دون إظهارها في واجهة المستخدم
   */
  parseInvoiceLines(correctedText, hiddenMarkupPercent = 50, delimiter = '|') {
    const cleanText = this.normalizeNumbers(correctedText);
    const lines = cleanText.split('\n').map(l => l.trim()).filter(Boolean);
    const parsedItems = [];

    lines.forEach((line, index) => {
      const parts = line.split(delimiter).map(p => p.trim());
      if (parts.length >= 4) {
        const code = parts[0] || `W-${Date.now().toString().slice(-4)}-${index + 1}`;
        const name = parts[1] || 'صنف غير مسمى';
        const qty = parseInt(parts[2], 10) || 1;
        const cost = parseFloat(parts[3]) || 0;
        const sale = Math.round(cost * (1 + hiddenMarkupPercent / 100));

        parsedItems.push({
          code,
          name,
          qty,
          cost,
          sale
        });
      }
    });

    return parsedItems;
  },

  /**
   * دمج الأصناف المستخرجة مباشرة مع مخزن التطبيق (AlWaad_System)
   */
  mergeIntoInventory(state, parsedItems) {
    if (!state || !Array.isArray(state.items)) return 0;
    let updatedCount = 0;

    parsedItems.forEach(newItem => {
      const existing = state.items.find(i => i.code === newItem.code);
      if (existing) {
        existing.qty += newItem.qty;
        existing.cost = newItem.cost;
        existing.sale = newItem.sale;
      } else {
        state.items.push({ ...newItem });
      }
      updatedCount++;
    });

    return updatedCount;
  }
};

if (typeof window !== 'undefined') {
  window.AlWaadOCR = AlWaadOCR;
}
