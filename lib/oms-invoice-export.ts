/* eslint-disable @typescript-eslint/no-explicit-any */

export const DUO_CORNER_BRAND = {
  name: "DUO CORNER",
  taglineBn: "ভালোবাসা ও আভিজাত্যের বিশ্বস্ত ঠিকানা",
  taglineEn: "Luxury Couple & Lifestyle Store — Bangladesh",
  website: "https://duocornerbd.com",
  phone: "+880 17XX-XXXXXX",
  supportEmail: "support@duocornerbd.com",
  missionBn: "আমাদের প্রতিটি অর্ডারের লভ্যাংশের একটি অংশ অসহায় ও দরিদ্র মানুষের খাদ্য সহায়তায় ব্যয় করা হয়।",
};

function escapeHtml(val: unknown): string {
  return String(val ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function formatOrderItemsHtml(order: any): string {
  const items = Array.isArray(order?.items) ? order.items : [];
  if (items.length === 0) {
    const amount = Number(order?.collection_amount || 0);
    return `
      <tr>
        <td style="padding:10px;border-bottom:1px solid #e5e7eb;">1</td>
        <td style="padding:10px;border-bottom:1px solid #e5e7eb;"><strong>Duo Corner Order Parcel</strong></td>
        <td style="padding:10px;border-bottom:1px solid #e5e7eb;font-family:monospace;">DC-PARCEL</td>
        <td style="padding:10px;border-bottom:1px solid #e5e7eb;text-align:center;">1</td>
        <td style="padding:10px;border-bottom:1px solid #e5e7eb;text-align:right;">৳${amount.toLocaleString()}</td>
        <td style="padding:10px;border-bottom:1px solid #e5e7eb;text-align:right;">৳${amount.toLocaleString()}</td>
      </tr>
    `;
  }

  return items
    .map((it: any, index: number) => {
      const qty = Math.max(1, Number(it.quantity ?? it.qty ?? 1));
      const price = Number(it.price ?? it.offerPrice ?? 0);
      const lineTotal = qty * price;
      return `
        <tr>
          <td style="padding:10px;border-bottom:1px solid #e5e7eb;">${index + 1}</td>
          <td style="padding:10px;border-bottom:1px solid #e5e7eb;"><strong>${escapeHtml(it.name || it.productName || "Item")}</strong></td>
          <td style="padding:10px;border-bottom:1px solid #e5e7eb;font-family:monospace;">${escapeHtml(it.sku || it.variantSku || `PRD-${it.productId || index + 1}`)}</td>
          <td style="padding:10px;border-bottom:1px solid #e5e7eb;text-align:center;">${qty}</td>
          <td style="padding:10px;border-bottom:1px solid #e5e7eb;text-align:right;">৳${price.toLocaleString()}</td>
          <td style="padding:10px;border-bottom:1px solid #e5e7eb;text-align:right;">৳${lineTotal.toLocaleString()}</td>
        </tr>
      `;
    })
    .join("");
}

export function openPrintableDocuments(
  orders: any[],
  docType: "invoice" | "packing_slip" | "courier_sheet" | "summary",
  lang: "bn" | "en" = "bn",
) {
  if (!orders || orders.length === 0) return;

  const isBn = lang === "bn";
  const docTitle =
    docType === "invoice"
      ? isBn
        ? "ইনভয়েস (INVOICE)"
        : "CUSTOMER INVOICE"
      : docType === "packing_slip"
        ? isBn
          ? "প্যাকিং স্লিপ (PACKING SLIP)"
          : "WAREHOUSE PACKING SLIP"
        : docType === "courier_sheet"
          ? isBn
            ? "কুরিয়ার হ্যান্ডওভার শিট"
            : "COURIER DISPATCH SHEET"
          : isBn
            ? "অর্ডার সামারি রিপোর্ট"
            : "ORDER SUMMARY REPORT";

  const bodyContent =
    docType === "courier_sheet" || docType === "summary"
      ? `
      <div class="page">
        <div class="header">
          <div>
            <div class="brand">${DUO_CORNER_BRAND.name}</div>
            <div class="sub">${isBn ? DUO_CORNER_BRAND.taglineBn : DUO_CORNER_BRAND.taglineEn}</div>
          </div>
          <div style="text-align:right;">
            <div class="doc-badge">${escapeHtml(docTitle)}</div>
            <div class="meta">${isBn ? "তারিখ" : "Date"}: ${new Date().toLocaleString()}</div>
            <div class="meta">${isBn ? "মোট অর্ডার" : "Total Orders"}: ${orders.length}</div>
          </div>
        </div>

        <table>
          <thead>
            <tr style="background:#111827;color:#f59e0b;">
              <th style="padding:10px;text-align:left;">#</th>
              <th style="padding:10px;text-align:left;">Order ID</th>
              <th style="padding:10px;text-align:left;">${isBn ? "কাস্টমার ও ফোন" : "Customer & Phone"}</th>
              <th style="padding:10px;text-align:left;">${isBn ? "ঠিকানা ও কুরিয়ার" : "Address & Courier"}</th>
              <th style="padding:10px;text-align:left;">Tracking ID</th>
              <th style="padding:10px;text-align:right;">COD / Total</th>
            </tr>
          </thead>
          <tbody>
            ${orders
              .map(
                (o, i) => `
              <tr>
                <td style="padding:8px;border-bottom:1px solid #e5e7eb;">${i + 1}</td>
                <td style="padding:8px;border-bottom:1px solid #e5e7eb;font-weight:bold;">${escapeHtml(o.order_id || o.id)}</td>
                <td style="padding:8px;border-bottom:1px solid #e5e7eb;">${escapeHtml(o.name)}<br/><span style="font-family:monospace;">${escapeHtml(o.number)}</span></td>
                <td style="padding:8px;border-bottom:1px solid #e5e7eb;">${escapeHtml(o.address)}<br/><small>${escapeHtml(o.courier_provider || "Steadfast")}</small></td>
                <td style="padding:8px;border-bottom:1px solid #e5e7eb;font-family:monospace;">${escapeHtml(o.tracking_id || "—")}</td>
                <td style="padding:8px;border-bottom:1px solid #e5e7eb;text-align:right;font-weight:bold;">৳${Number(o.collection_amount || 0).toLocaleString()}</td>
              </tr>
            `,
              )
              .join("")}
          </tbody>
        </table>
      </div>
    `
      : orders
          .map((o) => {
            const total = Number(o.collection_amount || 0);
            const advance = Number(o.advance_paid || 0);
            const due = Math.max(0, total - advance);
            return `
            <div class="page invoice-card">
              <div class="header">
                <div>
                  <div class="brand">${DUO_CORNER_BRAND.name}</div>
                  <div class="sub">${isBn ? DUO_CORNER_BRAND.taglineBn : DUO_CORNER_BRAND.taglineEn}</div>
                  <div class="meta">${DUO_CORNER_BRAND.website}</div>
                </div>
                <div style="text-align:right;">
                  <div class="doc-badge">${escapeHtml(docTitle)}</div>
                  <div class="meta"><strong>Order ID:</strong> ${escapeHtml(o.order_id || o.id)}</div>
                  <div class="meta"><strong>Tracking:</strong> ${escapeHtml(o.tracking_id || "Pending")}</div>
                  <div class="meta"><strong>Courier:</strong> ${escapeHtml(o.courier_provider || "Steadfast")}</div>
                </div>
              </div>

              <div class="grid-2">
                <div class="box">
                  <div class="box-title">${isBn ? "কাস্টমারের তথ্য (Recipient)" : "RECIPIENT DETAILS"}</div>
                  <div><strong>${escapeHtml(o.name || "Customer")}</strong></div>
                  <div style="font-family:monospace;margin-top:3px;">${escapeHtml(o.number || "")}</div>
                  <div style="margin-top:4px;color:#374151;">${escapeHtml(o.address || "")}</div>
                </div>
                <div class="box">
                  <div class="box-title">${isBn ? "পেমেন্ট ও স্ট্যাটাস তথ্য" : "PAYMENT & ORDER INFO"}</div>
                  <div><strong>${isBn ? "পেমেন্ট মেথড" : "Method"}:</strong> ${escapeHtml(o.payment_method || "COD")}</div>
                  <div><strong>${isBn ? "অর্ডার স্ট্যাটাস" : "Stage"}:</strong> ${escapeHtml(o.oms_stage || o.status || "New Order")}</div>
                  <div><strong>${isBn ? "সোর্স" : "Source"}:</strong> ${escapeHtml(o.order_source || o.utm_source || "Website")}</div>
                  ${o.internal_notes ? `<div style="margin-top:4px;color:#92400e;"><strong>Note:</strong> ${escapeHtml(o.internal_notes)}</div>` : ""}
                </div>
              </div>

              <table>
                <thead>
                  <tr style="background:#111827;color:#f59e0b;">
                    <th style="padding:10px;text-align:left;">#</th>
                    <th style="padding:10px;text-align:left;">${isBn ? "পণ্যের বিবরণ" : "Item Description"}</th>
                    <th style="padding:10px;text-align:left;">SKU</th>
                    <th style="padding:10px;text-align:center;">${isBn ? "পরিমাণ" : "Qty"}</th>
                    <th style="padding:10px;text-align:right;">${isBn ? "একক মূল্য" : "Unit Price"}</th>
                    <th style="padding:10px;text-align:right;">${isBn ? "মোট" : "Total"}</th>
                  </tr>
                </thead>
                <tbody>
                  ${formatOrderItemsHtml(o)}
                </tbody>
              </table>

              <div class="summary-box">
                <div class="sum-row"><span>${isBn ? "সর্বমোট বিল (Total)" : "Grand Total"}:</span><strong>৳${total.toLocaleString()}</strong></div>
                <div class="sum-row"><span>${isBn ? "অগ্রিম পরিশোধ (Advance)" : "Advance Paid"}:</span><span>৳${advance.toLocaleString()}</span></div>
                <div class="sum-row total-due"><span>${isBn ? "কুরিয়ারে প্রদেয় (Collectable COD)" : "Collectable Amount"}:</span><strong>৳${due.toLocaleString()}</strong></div>
              </div>

              <div class="footer-note">
                ${isBn ? DUO_CORNER_BRAND.missionBn : "Thank you for shopping with Duo Corner. Please inspect parcel upon delivery."}
              </div>
            </div>
          `;
          })
          .join("");

  const html = `
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8" />
        <title>${escapeHtml(docTitle)} - Duo Corner</title>
        <style>
          body { font-family: system-ui, -apple-system, sans-serif; margin: 0; padding: 20px; background: #f3f4f6; color: #111827; }
          .page { background: #ffffff; max-width: 820px; margin: 0 auto 24px auto; padding: 28px; border-radius: 10px; box-shadow: 0 2px 10px rgba(0,0,0,0.06); page-break-after: always; }
          .page:last-child { page-break-after: auto; }
          .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #d4a24c; padding-bottom: 16px; margin-bottom: 20px; }
          .brand { font-size: 24px; font-weight: 900; letter-spacing: 1px; color: #111827; }
          .sub { font-size: 12px; color: #b45309; font-weight: 600; margin-top: 2px; }
          .doc-badge { display: inline-block; background: #111827; color: #f59e0b; padding: 6px 12px; border-radius: 6px; font-size: 12px; font-weight: 800; margin-bottom: 6px; }
          .meta { font-size: 12px; color: #4b5563; margin-top: 2px; }
          .grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin-bottom: 20px; }
          .box { background: #f9fafb; border: 1px solid #e5e7eb; border-radius: 8px; padding: 12px; font-size: 13px; }
          .box-title { font-size: 11px; font-weight: 800; text-transform: uppercase; color: #92400e; margin-bottom: 6px; }
          table { width: 100%; border-collapse: collapse; font-size: 13px; margin-bottom: 18px; }
          .summary-box { margin-left: auto; width: 290px; background: #fffbeb; border: 1px solid #fcd34d; border-radius: 8px; padding: 12px; font-size: 13px; }
          .sum-row { display: flex; justify-content: space-between; padding: 4px 0; }
          .total-due { border-top: 1px solid #f59e0b; margin-top: 6px; padding-top: 8px; font-size: 15px; color: #92400e; }
          .footer-note { margin-top: 18px; padding-top: 12px; border-top: 1px dashed #d1d5db; font-size: 12px; color: #4b5563; text-align: center; }
          @media print {
            body { background: #ffffff; padding: 0; }
            .page { box-shadow: none; margin: 0; max-width: 100%; border-radius: 0; padding: 16px; }
          }
        </style>
      </head>
      <body>
        ${bodyContent}
        <script>
          window.onload = function () {
            setTimeout(function () { window.print(); }, 250);
          };
        </script>
      </body>
    </html>
  `;

  const printWindow = window.open("", "_blank", "width=900,height=700");
  if (printWindow) {
    printWindow.document.open();
    printWindow.document.write(html);
    printWindow.document.close();
  }
}

function buildRowsForExport(orders: any[]): Record<string, any>[] {
  return orders.map((o) => ({
    Order_ID: o.order_id || o.id,
    Date: o.created_at ? new Date(o.created_at).toLocaleDateString() : "",
    Customer_Name: o.name || "",
    Phone: o.number || "",
    Address: o.address || "",
    Division: o.division || "",
    District: o.district || "",
    Thana: o.thana || "",
    Stage: o.oms_stage || o.status || "",
    Verified: o.is_verified ? "Yes" : "No",
    Courier: o.courier_provider || "Steadfast",
    Tracking_ID: o.tracking_id || "",
    Payment_Method: o.payment_method || "COD",
    Payment_Status: o.payment_status || "unpaid",
    Collection_Amount: Number(o.collection_amount || 0),
    Advance_Paid: Number(o.advance_paid || 0),
    Courier_Charge: Number(o.courier_charge || 0),
    Return_Charge: Number(o.return_charge || 0),
    Expected_Settlement: Number(o.expected_settlement || 0),
    Actual_Settlement: Number(o.actual_settlement || 0),
    Due_Amount: Number(o.due_amount || 0),
    Refunded_Amount: Number(o.refunded_amount || 0),
    Risk_Score: Number(o.risk_score || 0),
    Risk_Level: o.risk_level || "low",
    Staff: o.assigned_staff || "",
    Source: o.order_source || o.utm_source || "Website",
    Notes: o.internal_notes || "",
  }));
}

export function exportOrdersToCSV(orders: any[], filenamePrefix = "duo-corner-orders") {
  const rows = buildRowsForExport(orders);
  if (rows.length === 0) return;

  const headers = Object.keys(rows[0]);
  const csvLines = [
    headers.join(","),
    ...rows.map((r) =>
      headers
        .map((h) => {
          const cell = String(r[h] ?? "").replace(/"/g, '""');
          return `"${cell}"`;
        })
        .join(","),
    ),
  ];

  // UTF-8 BOM so Bangla characters open cleanly in Excel
  const blob = new Blob(["\uFEFF" + csvLines.join("\n")], {
    type: "text/csv;charset=utf-8;",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.setAttribute(
    "download",
    `${filenamePrefix}-${new Date().toISOString().slice(0, 10)}.xls`,
  );
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}