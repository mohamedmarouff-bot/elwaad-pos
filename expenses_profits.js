// وحدة إدارة المصروفات اليومية وتقارير الأرباح السرية - براند الوعد للملابس
// جاهزة للإرفاق المباشر مع باقي ملفات النظام (AlWaad_System.html)

const AlWaadFinance = {
  /**
   * تسجيل مصروف جديد في قاعدة بيانات النظام
   */
  addExpense(state, category, description, amount) {
    if (!state.expenses) state.expenses = [];
    const val = parseFloat(amount);
    if (!val || val <= 0) return null;

    const entry = {
      id: 'EXP-' + Date.now().toString().slice(-6),
      date: new Date().toLocaleDateString('ar-EG'),
      isoDate: new Date().toISOString().slice(0, 10),
      category: category || 'مصروفات تشغيلية',
      description: (description || '-').trim(),
      amount: val
    };

    state.expenses.unshift(entry);
    return entry;
  },

  /**
   * حذف مصروف بالرقم التعريفي أو الفهرس
   */
  removeExpense(state, index) {
    if (!state.expenses || index < 0 || index >= state.expenses.length) return false;
    state.expenses.splice(index, 1);
    return true;
  },

  /**
   * حساب تقرير الأرباح والخسائر الفعلي (سري للإدارة فقط)
   * يدعم الفلترة الاختيارية بالتاريخ (fromDate, toDate بصيغة YYYY-MM-DD)
   */
  calculateProfitReport(state, fromDate = null, toDate = null) {
    const markup = (state.config && state.config.markup) ? parseFloat(state.config.markup) : 50;

    const filteredInvoices = (state.invoices || []).filter(inv => {
      if (!fromDate && !toDate) return true;
      const invDay = inv.isoDate || new Date().toISOString().slice(0, 10);
      if (fromDate && invDay < fromDate) return false;
      if (toDate && invDay > toDate) return false;
      return true;
    });

    const filteredExpenses = (state.expenses || []).filter(exp => {
      if (!fromDate && !toDate) return true;
      const expDay = exp.isoDate || new Date().toISOString().slice(0, 10);
      if (fromDate && expDay < fromDate) return false;
      if (toDate && expDay > toDate) return false;
      return true;
    });

    const totalSales = filteredInvoices.reduce((sum, inv) => sum + (parseFloat(inv.total) || 0), 0);

    const totalCogs = filteredInvoices.reduce((sum, inv) => {
      if (typeof inv.totalCost === 'number') return sum + inv.totalCost;
      return sum + (inv.items || []).reduce((sub, item) => {
        const invRecord = (state.items || []).find(x => x.code === item.code);
        const unitCost = typeof item.cost === 'number'
          ? item.cost
          : (invRecord && typeof invRecord.cost === 'number'
              ? invRecord.cost
              : Math.round(item.price / (1 + markup / 100)));
        return sub + unitCost * (item.qty || 1);
      }, 0);
    }, 0);

    const grossProfit = totalSales - totalCogs;
    const totalExpenses = filteredExpenses.reduce((sum, exp) => sum + (parseFloat(exp.amount) || 0), 0);
    const netProfit = grossProfit - totalExpenses;

    return {
      invoicesCount: filteredInvoices.length,
      totalSales: Math.round(totalSales),
      totalCogs: Math.round(totalCogs),
      grossProfit: Math.round(grossProfit),
      totalExpenses: Math.round(totalExpenses),
      netProfit: Math.round(netProfit)
    };
  },

  /**
   * تصدير تقرير الأرباح والمصروفات كملف CSV يفتح مباشرة في Excel باللغة العربية
   */
  exportFinanceCSV(state) {
    const report = this.calculateProfitReport(state);
    const rows = [
      ['تقرير الأرباح والمصروفات - براند الوعد للملابس'],
      ['العنوان', 'القناطر الخيرية - شلقان - شارع وسط البلد أمام منزل الحاج نعيم أو شحاته'],
      [],
      ['البند المالي', 'القيمة (ج.م)'],
      ['إجمالي المبيعات', report.totalSales],
      ['تكلفة البضاعة المباعة', report.totalCogs],
      ['مجمل الربح', report.grossProfit],
      ['إجمالي المصروفات', report.totalExpenses],
      ['صافي الربح النهائي', report.netProfit],
      [],
      ['سجل المصروفات التفصيلي'],
      ['التاريخ', 'التصنيف', 'البيان', 'المبلغ (ج.م)'],
      ...(state.expenses || []).map(e => [e.date, e.category, e.description, e.amount])
    ];

    const csvContent = '\uFEFF' + rows.map(r => r.join(',')).join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'AlWaad_Profit_Expenses_' + new Date().toISOString().slice(0, 10) + '.csv';
    a.click();
  }
};

if (typeof window !== 'undefined') {
  window.AlWaadFinance = AlWaadFinance;
}
