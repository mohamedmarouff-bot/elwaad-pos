// وحدة الطباعة الحرارية المستقلة (80mm / 58mm) لبراند الوعد للملابس
function printAlWaadThermalReceipt(invoice, paperWidthMm = 80) {
  const win = window.open('', '_blank', 'width=400,height=600');
  const widthCss = paperWidthMm === 58 ? '58mm' : '80mm';
  const fontSize = paperWidthMm === 58 ? '11px' : '13px';

  const rows = invoice.items.map(item => `
    <tr>
      <td style="text-align:right; padding:3px 0;">${item.name}</td>
      <td style="text-align:center;">${item.qty}</td>
      <td style="text-align:center;">${item.price}</td>
      <td style="text-align:left;">${item.qty * item.price}</td>
    </tr>
  `).join('');

  win.document.write(`
    <!DOCTYPE html>
    <html lang="ar" dir="rtl">
    <head>
      <meta charset="UTF-8">
      <style>
        @page { margin: 0; }
        body {
          width: ${widthCss};
          margin: 0 auto;
          padding: 8px;
          font-family: Tahoma, Arial, sans-serif;
          font-size: ${fontSize};
          color: #000;
        }
        h2 { margin: 0 0 4px; text-align: center; font-size: 16px; }
        p { margin: 2px 0; text-align: center; }
        table { width: 100%; border-collapse: collapse; margin: 8px 0; border-top: 1px dashed #000; border-bottom: 1px dashed #000; }
        th { border-bottom: 1px solid #000; padding: 4px 0; }
      </style>
    </head>
    <body onload="window.print(); window.close();">
      <h2>براند الوعد للملابس</h2>
      <p>القناطر الخيرية - شلقان - شارع وسط البلد<br>أمام منزل الحاج نعيم أو شحاته</p>
      <p>رقم الفاتورة: ${invoice.id}</p>
      <p>التاريخ: ${invoice.date}</p>
      <p>العميل: ${invoice.custName || 'نقدي'}</p>
      <table>
        <thead>
          <tr>
            <th style="text-align:right;">الصنف</th>
            <th>الكمية</th>
            <th>السعر</th>
            <th style="text-align:left;">الإجمالي</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
      <p><strong>الإجمالي: ${invoice.total} ج.م</strong></p>
      <p>المدفوع: ${invoice.paid} ج.م | المتبقي: ${invoice.rem} ج.م</p>
      <p style="margin-top:10px;">نشكركم لزيارتكم - الاستبدال خلال 14 يوماً بالفاتورة</p>
    </body>
    </html>
  `);
  win.document.close();
}