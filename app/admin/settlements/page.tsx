/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

import React, { useState, useEffect, useMemo } from "react";
import { useUser } from "@clerk/nextjs";
import {
  Crown,
  DollarSign,
  Wallet,
  Truck,
  Building2,
  AlertTriangle,
  CheckCircle2,
  RefreshCw,
  Download,
  Printer,
  FileSpreadsheet,
  Search,
  Plus,
  ArrowLeftRight,
  Scale,
  RotateCcw,
  ShieldAlert,
  Sliders,
  Layers,
  Receipt,
  X,
  Check,
  Ban,
} from "lucide-react";

type ActiveTab =
  | "overview"
  | "payments"
  | "cod"
  | "batches"
  | "accounts"
  | "ledger"
  | "reconciliation"
  | "refunds"
  | "reports";

type DateRangeKey =
  | "all"
  | "today"
  | "yesterday"
  | "last_7_days"
  | "last_30_days"
  | "this_month"
  | "previous_month"
  | "custom";

const COD_STATUS_LABELS: Record<string, { label: string; badge: string }> = {
  not_applicable: {
    label: "Not Applicable",
    badge: "bg-zinc-800/80 text-zinc-400 border-zinc-700",
  },
  awaiting_delivery: {
    label: "Awaiting Delivery",
    badge: "bg-amber-500/10 text-amber-300 border-amber-500/30",
  },
  delivered_collection_pending: {
    label: "Delivered, Collection Pending",
    badge: "bg-yellow-500/15 text-yellow-300 border-yellow-500/40",
  },
  collected_by_courier: {
    label: "Collected by Courier",
    badge: "bg-sky-500/15 text-sky-300 border-sky-500/40",
  },
  settlement_pending: {
    label: "Settlement Pending",
    badge: "bg-amber-500/15 text-amber-400 border-amber-500/40",
  },
  partially_settled: {
    label: "Partially Settled",
    badge: "bg-amber-400/15 text-amber-200 border-amber-400/40",
  },
  fully_settled: {
    label: "Fully Settled",
    badge: "bg-emerald-500/15 text-emerald-300 border-emerald-500/40",
  },
  settlement_discrepancy: {
    label: "Settlement Discrepancy",
    badge: "bg-rose-500/15 text-rose-300 border-rose-500/40",
  },
  returned_failed: {
    label: "Returned / Failed",
    badge: "bg-rose-500/15 text-rose-400 border-rose-500/40",
  },
  cancelled: {
    label: "Cancelled",
    badge: "bg-zinc-800 text-zinc-400 border-zinc-700",
  },
};

function formatBDT(amount: number): string {
  const n = Number(amount || 0);
  return `৳${n.toLocaleString("en-BD", {
    minimumFractionDigits: n % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}

export default function DuoCornerFinanceSettlementPage() {
  const { user } = useUser();
  const operatorName =
    user?.fullName ||
    user?.firstName ||
    user?.primaryEmailAddress?.emailAddress ||
    "Admin";
  const actorEmail = user?.primaryEmailAddress?.emailAddress || "";

  const [activeTab, setActiveTab] = useState<ActiveTab>("overview");
  const [dateRange, setDateRange] = useState<DateRangeKey>("all");
  const [customFrom, setCustomFrom] = useState("");
  const [customTo, setCustomTo] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [codFilter, setCodFilter] = useState("all");
  const [reportType, setReportType] = useState("payment_method");

  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [toast, setToast] = useState<{
    type: "success" | "error" | "warning";
    text: string;
  } | null>(null);

  const [data, setData] = useState<any>({
    kpis: {
      totalOrderValue: 0,
      totalPaymentReceived: 0,
      totalCodAmount: 0,
      totalOnlinePayment: 0,
      totalAdvancePayment: 0,
      totalPartialPayment: 0,
      totalCodCollectedByCourier: 0,
      totalExpectedCodSettlement: 0,
      totalReceivedSettlement: 0,
      totalPendingSettlement: 0,
      totalCourierCharges: 0,
      totalReturnCharges: 0,
      totalRefunds: 0,
      totalOutstandingAmount: 0,
      totalFinancialAdjustments: 0,
      totalUnreconciledTransactions: 0,
    },
    orders: [],
    payments: [],
    batches: [],
    batchItems: [],
    courierAccounts: [],
    accounts: [],
    ledger: [],
    reconciliationIssues: [],
    refunds: [],
    courierSettings: [],
    automationRules: [],
  });

  // Payment Form Modal / Drawer State
  const [paymentForm, setPaymentForm] = useState({
    orderId: "",
    paymentMethod: "bkash",
    paymentKind: "partial",
    amount: "",
    transactionReference: "",
    receivingAccountId: "",
    notes: "",
  });

  // Settlement Batch Builder State
  const [batchForm, setBatchForm] = useState({
    courierName: "Steadfast",
    settlementDate: new Date().toISOString().slice(0, 10),
    transactionReference: "",
    receivingAccountId: "",
    notes: "",
    allowOverSettlement: false,
  });
  const [selectedOrderAmounts, setSelectedOrderAmounts] = useState<
    Record<string, { selected: boolean; settledAmount: string; courierCharge: string }>
  >({});

  // Account Transfer & Reconciliation State
  const [transferForm, setTransferForm] = useState({
    sourceAccountId: "",
    destinationAccountId: "",
    amount: "",
    transferCategory: "account_transfer",
    reference: "",
    description: "",
  });
  const [reconcileForm, setReconcileForm] = useState({
    accountId: "",
    actualBalance: "",
    reason: "",
  });
  const [newAccountForm, setNewAccountForm] = useState({
    accountName: "",
    accountType: "bank",
    providerName: "",
    accountNumber: "",
    openingBalance: "0",
  });

  // Refund Form State
  const [refundForm, setRefundForm] = useState({
    orderId: "",
    refundType: "partial",
    refundMethod: "bkash",
    refundAmount: "",
    reason: "",
    payoutAccountId: "",
  });
  const [refundPayRefMap, setRefundPayRefMap] = useState<Record<string, string>>({});

  // Reversal Modal State
  const [reversalTarget, setReversalTarget] = useState<any>(null);
  const [reversalReason, setReversalReason] = useState("");

  const showToast = (
    text: string,
    type: "success" | "error" | "warning" = "success",
  ) => {
    setToast({ text, type });
    setTimeout(() => setToast(null), 4200);
  };

  const loadFinanceData = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ range: dateRange });
      if (dateRange === "custom" && customFrom && customTo) {
        params.set("from", customFrom);
        params.set("to", customTo);
      }
      const res = await fetch(`/api/admin/settlements?${params.toString()}`, {
        cache: "no-store",
      });
      const json = await res.json();
      if (json.success) {
        setData(json);
      } else {
        showToast(json.message || "ডাটা লোড করতে সমস্যা হয়েছে।", "error");
      }
    } catch {
      showToast("সার্ভার থেকে ফাইন্যান্স ডাটা আনা যায়নি।", "error");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadFinanceData();
  }, [dateRange, customFrom, customTo]);

  const postFinanceAction = async (payload: Record<string, any>) => {
    setSubmitting(true);
    try {
      const res = await fetch("/api/admin/settlements", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...payload,
          operator: operatorName,
          actorEmail,
        }),
      });
      const json = await res.json();
      if (json.success) {
        showToast(
          json.message || "অপারেশন সফলভাবে সম্পন্ন হয়েছে!",
          json.duplicateWarning ? "warning" : "success",
        );
        await loadFinanceData();
        return true;
      } else {
        showToast(json.message || "অপারেশন ব্যর্থ হয়েছে।", "error");
        return false;
      }
    } catch {
      showToast("নেটওয়ার্ক বা সার্ভার ত্রুটি ঘটেছে।", "error");
      return false;
    } finally {
      setSubmitting(false);
    }
  };

  const handleSyncSteadfast = async () => {
    setSyncing(true);
    try {
      const res = await fetch("/api/admin/settlements/sync", {
        method: "POST",
      });
      const json = await res.json();
      if (json.success) {
        showToast(json.message || "Steadfast সিঙ্ক সম্পন্ন হয়েছে!", "success");
        await loadFinanceData();
      } else {
        showToast(json.message || "Steadfast সিঙ্ক হয়নি।", "warning");
      }
    } catch {
      showToast("Steadfast সিঙ্ক করতে সমস্যা হয়েছে।", "error");
    } finally {
      setSyncing(false);
    }
  };

  // Filtered COD Orders
  const filteredCodOrders = useMemo(() => {
    return (data.orders || []).filter((o: any) => {
      const matchesStatus =
        codFilter === "all" || o.codStatus === codFilter;
      const q = searchQuery.trim().toLowerCase();
      const matchesSearch =
        !q ||
        String(o.canonicalOrderId || o.order_id || "").toLowerCase().includes(q) ||
        String(o.name || "").toLowerCase().includes(q) ||
        String(o.number || "").includes(q) ||
        String(o.tracking_id || "").toLowerCase().includes(q) ||
        String(o.courier_provider || "").toLowerCase().includes(q);
      return matchesStatus && matchesSearch;
    });
  }, [data.orders, codFilter, searchQuery]);

  // Orders eligible for settlement batch
  const eligibleBatchOrders = useMemo(() => {
    return (data.orders || []).filter(
      (o: any) =>
        String(o.courier_provider || "Steadfast")
          .toLowerCase()
          .includes(batchForm.courierName.toLowerCase()) &&
        Number(o.remainingSettlement || 0) > 0,
    );
  }, [data.orders, batchForm.courierName]);

  const batchSummary = useMemo(() => {
    let selectedCount = 0;
    let totalExpected = 0;
    let totalSettling = 0;
    const selectedItems: Array<{
      orderId: string;
      settledAmount: number;
      courierCharge: number;
    }> = [];

    for (const ord of eligibleBatchOrders) {
      const oid = String(ord.order_id || ord.id);
      const state = selectedOrderAmounts[oid];
      if (state?.selected) {
        const amt = Number(state.settledAmount ?? ord.remainingSettlement ?? 0);
        const cFee = Number(state.courierCharge ?? ord.courierCharge ?? 0);
        selectedCount++;
        totalExpected += Number(ord.remainingSettlement || 0);
        totalSettling += amt;
        selectedItems.push({
          orderId: oid,
          settledAmount: amt,
          courierCharge: cFee,
        });
      }
    }

    return {
      selectedCount,
      totalExpected,
      totalSettling,
      difference: totalSettling - totalExpected,
      selectedItems,
    };
  }, [eligibleBatchOrders, selectedOrderAmounts]);

  // Export Helpers (Zero paid libraries: CSV, Excel .xls HTML table, Print / PDF)
  const getExportRows = (): { headers: string[]; rows: (string | number)[][] } => {
    if (activeTab === "payments" || reportType === "payment_method") {
      return {
        headers: [
          "Payment ID",
          "Order ID",
          "Customer",
          "Method",
          "Kind",
          "Reference",
          "Amount",
          "Payment Status",
          "Verification",
          "Verified By",
          "Date",
        ],
        rows: (data.payments || []).map((p: any) => [
          p.payment_id,
          p.order_id,
          p.customer_name,
          p.payment_method,
          p.payment_kind,
          p.transaction_reference,
          p.amount,
          p.payment_status,
          p.verification_status,
          p.verified_by,
          String(p.payment_date || "").slice(0, 19),
        ]),
      };
    }

    if (activeTab === "ledger" || reportType === "ledger") {
      return {
        headers: [
          "Transaction ID",
          "Order ID",
          "Batch ID",
          "Category",
          "Direction",
          "Amount",
          "Reference",
          "Description",
          "Created By",
          "Date",
        ],
        rows: (data.ledger || []).map((l: any) => [
          l.transaction_id,
          l.order_id,
          l.settlement_batch_id,
          l.category,
          l.direction,
          l.amount,
          l.reference,
          l.description,
          l.created_by,
          String(l.occurred_at || "").slice(0, 19),
        ]),
      };
    }

    return {
      headers: [
        "Order ID",
        "Customer",
        "Phone",
        "Courier",
        "Tracking ID",
        "COD Status",
        "COD Amount",
        "Courier Charge",
        "Expected Settlement",
        "Settled Amount",
        "Remaining Settlement",
        "Customer Due",
      ],
      rows: filteredCodOrders.map((o: any) => [
        o.canonicalOrderId || o.order_id,
        o.name,
        o.number,
        o.courier_provider || "Steadfast",
        o.tracking_id || "",
        o.codStatus,
        o.codCollectionAmount,
        o.courierCharge,
        o.expectedSettlement,
        o.settledTotal,
        o.remainingSettlement,
        o.customerDue,
      ]),
    };
  };

  const handleExportCSV = () => {
    const { headers, rows } = getExportRows();
    const csvContent = [
      headers.map((h) => `"${String(h).replace(/"/g, '""')}"`).join(","),
      ...rows.map((r) =>
        r.map((cell) => `"${String(cell ?? "").replace(/"/g, '""')}"`).join(","),
      ),
    ].join("\n");

    const blob = new Blob(["\uFEFF" + csvContent], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `DuoCorner_Finance_${activeTab}_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportExcel = () => {
    const { headers, rows } = getExportRows();
    const tableHtml = `
      <html><head><meta charset="UTF-8" /></head><body>
      <table border="1">
        <thead><tr>${headers.map((h) => `<th>${h}</th>`).join("")}</tr></thead>
        <tbody>
          ${rows
            .map(
              (r) =>
                `<tr>${r.map((c) => `<td>${c ?? ""}</td>`).join("")}</tr>`,
            )
            .join("")}
        </tbody>
      </table></body></html>
    `;
    const blob = new Blob([tableHtml], {
      type: "application/vnd.ms-excel;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `DuoCorner_Finance_${activeTab}_${new Date().toISOString().slice(0, 10)}.xls`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handlePrintOrPdf = () => {
    window.print();
  };

  const kpis = data.kpis || {};

  const kpiCards = [
    {
      label: "Total Order Value",
      value: formatBDT(kpis.totalOrderValue),
      tag: "Active Orders",
      drill: "cod" as ActiveTab,
    },
    {
      label: "Total Payment Received",
      value: formatBDT(kpis.totalPaymentReceived),
      tag: "Verified + Settled",
      drill: "ledger" as ActiveTab,
    },
    {
      label: "Total COD Amount",
      value: formatBDT(kpis.totalCodAmount),
      tag: "Cash on Delivery",
      drill: "cod" as ActiveTab,
    },
    {
      label: "Total Online Payment",
      value: formatBDT(kpis.totalOnlinePayment),
      tag: "bKash/Nagad/Bank/Card",
      drill: "payments" as ActiveTab,
    },
    {
      label: "Total Advance Payment",
      value: formatBDT(kpis.totalAdvancePayment),
      tag: "Advance Received",
      drill: "payments" as ActiveTab,
    },
    {
      label: "Total Partial Payment",
      value: formatBDT(kpis.totalPartialPayment),
      tag: "Partial Installments",
      drill: "payments" as ActiveTab,
    },
    {
      label: "COD Collected by Courier",
      value: formatBDT(kpis.totalCodCollectedByCourier),
      tag: "Delivered Parcels",
      drill: "cod" as ActiveTab,
    },
    {
      label: "Expected COD Settlement",
      value: formatBDT(kpis.totalExpectedCodSettlement),
      tag: "COD - Charges",
      drill: "batches" as ActiveTab,
    },
    {
      label: "Received Settlement",
      value: formatBDT(kpis.totalReceivedSettlement),
      tag: "Merchant Payouts",
      drill: "batches" as ActiveTab,
    },
    {
      label: "Pending Settlement",
      value: formatBDT(kpis.totalPendingSettlement),
      tag: "Awaiting Payout",
      drill: "batches" as ActiveTab,
    },
    {
      label: "Total Courier Charges",
      value: formatBDT(kpis.totalCourierCharges),
      tag: "Delivery Fees",
      drill: "cod" as ActiveTab,
    },
    {
      label: "Total Return Charges",
      value: formatBDT(kpis.totalReturnCharges),
      tag: "Return Deductions",
      drill: "cod" as ActiveTab,
    },
    {
      label: "Total Refunds",
      value: formatBDT(kpis.totalRefunds),
      tag: "Paid Refunds",
      drill: "refunds" as ActiveTab,
    },
    {
      label: "Total Outstanding Amount",
      value: formatBDT(kpis.totalOutstandingAmount),
      tag: "Customer / Order Due",
      drill: "cod" as ActiveTab,
    },
    {
      label: "Financial Adjustments",
      value: formatBDT(kpis.totalFinancialAdjustments),
      tag: "Net Adjustments",
      drill: "accounts" as ActiveTab,
    },
    {
      label: "Unreconciled Transactions",
      value: `${Number(kpis.totalUnreconciledTransactions || 0)} Items`,
      tag: "Needs Review",
      drill: "reconciliation" as ActiveTab,
    },
  ];

  // Visual chart breakdown bars (Order vs COD vs Expected vs Received)
  const chartBars = [
    { label: "Order Value", val: Number(kpis.totalOrderValue || 0) },
    { label: "COD Amount", val: Number(kpis.totalCodAmount || 0) },
    { label: "Expected COD", val: Number(kpis.totalExpectedCodSettlement || 0) },
    { label: "Received COD", val: Number(kpis.totalReceivedSettlement || 0) },
    { label: "Pending COD", val: Number(kpis.totalPendingSettlement || 0) },
    { label: "Refunds", val: Number(kpis.totalRefunds || 0) },
  ];
  const maxChartVal = Math.max(1, ...chartBars.map((b) => b.val));

  const tabs: Array<{ id: ActiveTab; label: string; icon: any }> = [
    { id: "overview", label: "Overview", icon: Crown },
    { id: "payments", label: "Payments", icon: DollarSign },
    { id: "cod", label: "COD Tracking", icon: Truck },
    { id: "batches", label: "Settlement Batches", icon: Layers },
    { id: "accounts", label: "Accounts", icon: Building2 },
    { id: "ledger", label: "Ledger", icon: Receipt },
    { id: "reconciliation", label: "Reconciliation", icon: Scale },
    { id: "refunds", label: "Refunds", icon: RotateCcw },
    { id: "reports", label: "Reports & Rules", icon: Sliders },
  ];

  return (
    <div className="min-h-screen bg-[#070709] text-zinc-100 space-y-6 pb-12">
      {/* Toast Notification */}
      {toast && (
        <div
          className={`fixed top-5 right-5 z-50 px-5 py-3.5 rounded-2xl border shadow-2xl flex items-center gap-3 text-xs font-bold backdrop-blur-md ${
            toast.type === "error"
              ? "bg-rose-950/95 border-rose-500/50 text-rose-200"
              : toast.type === "warning"
                ? "bg-amber-950/95 border-amber-500/50 text-amber-200"
                : "bg-zinc-900/95 border-[#d4af37]/60 text-[#f3d27a]"
          }`}
        >
          {toast.type === "error" ? (
            <AlertTriangle size={18} className="text-rose-400 shrink-0" />
          ) : (
            <CheckCircle2 size={18} className="text-[#d4af37] shrink-0" />
          )}
          <span>{toast.text}</span>
        </div>
      )}

      {/* Luxury Black & Gold Header Banner */}
      <div className="bg-gradient-to-br from-[#12100b] via-[#0e0e12] to-[#09090b] border border-[#d4af37]/30 rounded-3xl p-6 shadow-[0_20px_60px_rgba(212,175,55,0.08)]">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#d4af37]/10 border border-[#d4af37]/30 text-[#e5c158] text-[11px] font-bold uppercase tracking-wider">
              <Crown size={13} /> Duo Corner Luxury Financial & COD Engine
            </div>
            <h1 className="text-2xl font-black text-white mt-2 tracking-tight flex items-center gap-2.5">
              <span>Smart Payment & COD Settlement Management</span>
            </h1>
            <p className="text-xs text-zinc-400 mt-1">
              রিয়েল-টাইম পেমেন্ট ভেরিফিকেশন, কুরিয়ার সেটেলমেন্ট ব্যাচ, অ্যাকাউন্ট রিকনসিলিয়েশন, রিফান্ড ও ইমিউটেবল লেজার।
            </p>
          </div>

          {/* Action Buttons & Export */}
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              onClick={handleSyncSteadfast}
              disabled={syncing}
              className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#d4af37] to-[#b88a1e] hover:from-[#e5c158] hover:to-[#c99928] text-zinc-950 font-black text-xs flex items-center gap-2 shadow-lg shadow-[#d4af37]/20 transition cursor-pointer disabled:opacity-50"
            >
              <RefreshCw size={14} className={syncing ? "animate-spin" : ""} />
              {syncing ? "Syncing..." : "Sync Steadfast"}
            </button>
            <button
              onClick={handleExportCSV}
              className="px-3.5 py-2.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-[#d4af37]/25 text-[#f3d27a] font-bold text-xs flex items-center gap-1.5 transition cursor-pointer"
            >
              <Download size={14} /> CSV
            </button>
            <button
              onClick={handleExportExcel}
              className="px-3.5 py-2.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-[#d4af37]/25 text-[#f3d27a] font-bold text-xs flex items-center gap-1.5 transition cursor-pointer"
            >
              <FileSpreadsheet size={14} /> Excel
            </button>
            <button
              onClick={handlePrintOrPdf}
              className="px-3.5 py-2.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-[#d4af37]/25 text-[#f3d27a] font-bold text-xs flex items-center gap-1.5 transition cursor-pointer"
            >
              <Printer size={14} /> PDF / Print
            </button>
          </div>
        </div>

        {/* Date Range Filter Bar */}
        <div className="mt-5 pt-4 border-t border-zinc-800/80 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                ["all", "All Time"],
                ["today", "Today"],
                ["yesterday", "Yesterday"],
                ["last_7_days", "Last 7 Days"],
                ["last_30_days", "Last 30 Days"],
                ["this_month", "This Month"],
                ["previous_month", "Previous Month"],
                ["custom", "Custom Range"],
              ] as Array<[DateRangeKey, string]>
            ).map(([key, label]) => (
              <button
                key={key}
                onClick={() => setDateRange(key)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                  dateRange === key
                    ? "bg-[#d4af37] text-zinc-950 shadow-sm"
                    : "bg-zinc-900/90 text-zinc-400 hover:text-white border border-zinc-800"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {dateRange === "custom" && (
            <div className="flex items-center gap-2 text-xs">
              <input
                type="date"
                value={customFrom}
                onChange={(e) => setCustomFrom(e.target.value)}
                className="bg-zinc-950 border border-zinc-700 rounded-xl px-3 py-1.5 text-white"
              />
              <span className="text-zinc-500">to</span>
              <input
                type="date"
                value={customTo}
                onChange={(e) => setCustomTo(e.target.value)}
                className="bg-zinc-950 border border-zinc-700 rounded-xl px-3 py-1.5 text-white"
              />
            </div>
          )}
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        {tabs.map((t) => {
          const Icon = t.icon;
          const active = activeTab === t.id;
          return (
            <button
              key={t.id}
              onClick={() => setActiveTab(t.id)}
              className={`px-4 py-2.5 rounded-2xl text-xs font-bold flex items-center gap-2 shrink-0 transition cursor-pointer border ${
                active
                  ? "bg-gradient-to-r from-[#d4af37] to-[#b88a1e] text-zinc-950 border-[#f3d27a] shadow-lg shadow-[#d4af37]/15"
                  : "bg-[#0e0e12] text-zinc-400 hover:text-white border-zinc-800/90 hover:border-[#d4af37]/30"
              }`}
            >
              <Icon size={15} />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {loading ? (
        <div className="bg-[#0e0e12] border border-zinc-800 rounded-3xl p-12 text-center space-y-3">
          <div className="w-10 h-10 border-4 border-[#d4af37]/20 border-t-[#d4af37] rounded-full animate-spin mx-auto" />
          <p className="text-xs font-bold text-[#e5c158]">
            Supabase থেকে রিয়েল-টাইম ফাইন্যান্সিয়াল রেকর্ড লোড হচ্ছে...
          </p>
        </div>
      ) : (
        <>
          {/* ================= 1. OVERVIEW DASHBOARD ================= */}
          {activeTab === "overview" && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {kpiCards.map((card) => (
                  <button
                    key={card.label}
                    onClick={() => setActiveTab(card.drill)}
                    className="text-left bg-[#0e0e12] hover:bg-[#14120c] border border-zinc-800/90 hover:border-[#d4af37]/40 rounded-2xl p-5 transition cursor-pointer group shadow-lg"
                  >
                    <p className="text-[11px] font-bold uppercase tracking-wider text-zinc-400 group-hover:text-[#e5c158] transition">
                      {card.label}
                    </p>
                    <h3 className="text-xl font-black text-white mt-1.5">
                      {card.value}
                    </h3>
                    <span className="inline-block mt-2.5 text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-[#d4af37]/10 text-[#e5c158] border border-[#d4af37]/20">
                      {card.tag} →
                    </span>
                  </button>
                ))}
              </div>

              {/* Interactive Financial Comparison Chart & Account Snapshot */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <div className="lg:col-span-7 bg-[#0e0e12] border border-zinc-800 rounded-3xl p-6 space-y-4 shadow-xl">
                  <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
                    <div>
                      <h3 className="text-sm font-black text-white">
                        Cash Flow & COD Settlement Distribution
                      </h3>
                      <p className="text-xs text-zinc-400">
                        রিয়েল ডাটাবেস রেকর্ড থেকে হিসাবকৃত তুলনামূলক চিত্র
                      </p>
                    </div>
                    <span className="text-[11px] font-bold text-[#e5c158] bg-[#d4af37]/10 px-3 py-1 rounded-full">
                      BDT (৳)
                    </span>
                  </div>

                  <div className="space-y-3.5 pt-1">
                    {chartBars.map((bar) => {
                      const pct = Math.min(
                        100,
                        Math.round((bar.val / maxChartVal) * 100),
                      );
                      return (
                        <div key={bar.label} className="space-y-1.5">
                          <div className="flex justify-between text-xs font-bold">
                            <span className="text-zinc-300">{bar.label}</span>
                            <span className="text-[#e5c158]">
                              {formatBDT(bar.val)} ({pct}%)
                            </span>
                          </div>
                          <div className="w-full h-3 rounded-full bg-zinc-900 overflow-hidden border border-zinc-800">
                            <div
                              className="h-full rounded-full bg-gradient-to-r from-[#b88a1e] via-[#d4af37] to-[#f3d27a] transition-all duration-500"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="lg:col-span-5 bg-[#0e0e12] border border-zinc-800 rounded-3xl p-6 space-y-4 shadow-xl">
                  <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
                    <h3 className="text-sm font-black text-white">
                      Internal Accounts Snapshot
                    </h3>
                    <button
                      onClick={() => setActiveTab("accounts")}
                      className="text-xs font-bold text-[#e5c158] hover:underline cursor-pointer"
                    >
                      Manage →
                    </button>
                  </div>
                  <div className="space-y-2.5">
                    {(data.accounts || []).map((acc: any) => (
                      <div
                        key={acc.id}
                        className="p-3.5 rounded-2xl bg-zinc-950 border border-zinc-800/80 flex items-center justify-between"
                      >
                        <div>
                          <p className="text-xs font-bold text-white">
                            {acc.account_name}
                          </p>
                          <p className="text-[10px] text-zinc-400 uppercase">
                            {acc.account_type}
                          </p>
                        </div>
                        <span className="text-sm font-black text-[#e5c158]">
                          {formatBDT(acc.current_balance)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ================= 2. PAYMENTS MANAGEMENT ================= */}
          {activeTab === "payments" && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* Record New Payment / Manual Entry */}
              <div className="lg:col-span-4 bg-[#0e0e12] border border-[#d4af37]/30 rounded-3xl p-6 space-y-4 shadow-xl h-fit">
                <h3 className="text-sm font-black text-[#f3d27a] flex items-center gap-2 border-b border-zinc-800 pb-3">
                  <Plus size={16} /> Record Payment / Partial / Manual
                </h3>
                <div className="space-y-3 text-xs">
                  <div>
                    <label className="text-zinc-400 font-bold block mb-1">
                      Order ID *
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. ORD-123456"
                      value={paymentForm.orderId}
                      onChange={(e) =>
                        setPaymentForm({ ...paymentForm, orderId: e.target.value })
                      }
                      className="w-full bg-zinc-950 border border-zinc-700 rounded-xl px-3.5 py-2.5 text-white"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="text-zinc-400 font-bold block mb-1">
                        Method
                      </label>
                      <select
                        value={paymentForm.paymentMethod}
                        onChange={(e) =>
                          setPaymentForm({
                            ...paymentForm,
                            paymentMethod: e.target.value,
                          })
                        }
                        className="w-full bg-zinc-950 border border-zinc-700 rounded-xl px-3 py-2.5 text-white"
                      >
                        <option value="bkash">bKash</option>
                        <option value="nagad">Nagad</option>
                        <option value="rocket">Rocket</option>
                        <option value="bank_transfer">Bank Transfer</option>
                        <option value="card">Card Payment</option>
                        <option value="cod">Cash on Delivery</option>
                        <option value="manual">Manual Payment</option>
                        <option value="other">Other</option>
                      </select>
                    </div>
                    <div>
                      <label className="text-zinc-400 font-bold block mb-1">
                        Payment Type
                      </label>
                      <select
                        value={paymentForm.paymentKind}
                        onChange={(e) =>
                          setPaymentForm({
                            ...paymentForm,
                            paymentKind: e.target.value,
                          })
                        }
                        className="w-full bg-zinc-950 border border-zinc-700 rounded-xl px-3 py-2.5 text-white"
                      >
                        <option value="advance">Advance</option>
                        <option value="partial">Partial</option>
                        <option value="full">Full Payment</option>
                        <option value="manual_entry">Manual Entry</option>
                      </select>
                    </div>
                  </div>
                  <div>
                    <label className="text-zinc-400 font-bold block mb-1">
                      Amount (BDT) *
                    </label>
                    <input
                      type="number"
                      placeholder="500"
                      value={paymentForm.amount}
                      onChange={(e) =>
                        setPaymentForm({ ...paymentForm, amount: e.target.value })
                      }
                      className="w-full bg-zinc-950 border border-zinc-700 rounded-xl px-3.5 py-2.5 text-white"
                    />
                  </div>
                  <div>
                    <label className="text-zinc-400 font-bold block mb-1">
                      Transaction Reference / TrxID
                    </label>
                    <input
                      type="text"
                      placeholder="TRX987654321"
                      value={paymentForm.transactionReference}
                      onChange={(e) =>
                        setPaymentForm({
                          ...paymentForm,
                          transactionReference: e.target.value,
                        })
                      }
                      className="w-full bg-zinc-950 border border-zinc-700 rounded-xl px-3.5 py-2.5 text-white font-mono"
                    />
                  </div>
                  <div>
                    <label className="text-zinc-400 font-bold block mb-1">
                      Receiving Account
                    </label>
                    <select
                      value={paymentForm.receivingAccountId}
                      onChange={(e) =>
                        setPaymentForm({
                          ...paymentForm,
                          receivingAccountId: e.target.value,
                        })
                      }
                      className="w-full bg-zinc-950 border border-zinc-700 rounded-xl px-3 py-2.5 text-white"
                    >
                      <option value="">Select Account...</option>
                      {(data.accounts || []).map((a: any) => (
                        <option key={a.id} value={a.id}>
                          {a.account_name} ({formatBDT(a.current_balance)})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="text-zinc-400 font-bold block mb-1">
                      Notes
                    </label>
                    <input
                      type="text"
                      placeholder="Verification reference or note..."
                      value={paymentForm.notes}
                      onChange={(e) =>
                        setPaymentForm({ ...paymentForm, notes: e.target.value })
                      }
                      className="w-full bg-zinc-950 border border-zinc-700 rounded-xl px-3.5 py-2.5 text-white"
                    />
                  </div>
                  <button
                    disabled={submitting}
                    onClick={async () => {
                      const ok = await postFinanceAction({
                        action: "create_payment",
                        orderId: paymentForm.orderId,
                        paymentMethod: paymentForm.paymentMethod,
                        paymentKind: paymentForm.paymentKind,
                        amount: Number(paymentForm.amount),
                        transactionReference: paymentForm.transactionReference,
                        receivingAccountId: paymentForm.receivingAccountId
                          ? Number(paymentForm.receivingAccountId)
                          : null,
                        notes: paymentForm.notes,
                      });
                      if (ok) {
                        setPaymentForm({
                          orderId: "",
                          paymentMethod: "bkash",
                          paymentKind: "partial",
                          amount: "",
                          transactionReference: "",
                          receivingAccountId: "",
                          notes: "",
                        });
                      }
                    }}
                    className="w-full py-3 rounded-xl bg-gradient-to-r from-[#d4af37] to-[#b88a1e] text-zinc-950 font-black cursor-pointer disabled:opacity-50"
                  >
                    Save Payment (Unverified)
                  </button>
                </div>
              </div>

              {/* Payments List & Manual Verification */}
              <div className="lg:col-span-8 bg-[#0e0e12] border border-zinc-800 rounded-3xl p-6 space-y-4 shadow-xl overflow-x-auto">
                <h3 className="text-sm font-black text-white border-b border-zinc-800 pb-3">
                  Payment History & Verification Queue ({(data.payments || []).length})
                </h3>
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-zinc-800 text-zinc-400 uppercase">
                      <th className="p-3">Payment / Order</th>
                      <th className="p-3">Method & Ref</th>
                      <th className="p-3">Amount</th>
                      <th className="p-3">Verification</th>
                      <th className="p-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-800/70">
                    {(data.payments || []).map((p: any) => (
                      <tr key={p.payment_id} className="hover:bg-zinc-900/50">
                        <td className="p-3">
                          <div className="font-bold text-[#e5c158]">
                            {p.order_id}
                          </div>
                          <div className="text-[10px] text-zinc-400 font-mono">
                            {p.payment_id}
                          </div>
                        </td>
                        <td className="p-3">
                          <div className="font-bold text-white uppercase">
                            {p.payment_method} •{" "}
                            <span className="text-zinc-400 font-normal">
                              {p.payment_kind}
                            </span>
                          </div>
                          <div className="text-[11px] font-mono text-zinc-300">
                            {p.transaction_reference || "No Ref"}
                          </div>
                          {p.duplicate_flag && (
                            <span className="inline-block mt-1 text-[10px] bg-rose-500/15 text-rose-300 border border-rose-500/30 px-2 py-0.5 rounded-full font-bold">
                              ⚠ Duplicate Ref
                            </span>
                          )}
                        </td>
                        <td className="p-3 font-black text-white">
                          {formatBDT(p.amount)}
                        </td>
                        <td className="p-3">
                          <span
                            className={`px-2.5 py-1 rounded-full text-[10px] font-bold border ${
                              p.verification_status === "verified"
                                ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
                                : p.verification_status === "rejected"
                                  ? "bg-rose-500/15 text-rose-300 border-rose-500/30"
                                  : "bg-amber-500/15 text-amber-300 border-amber-500/30"
                            }`}
                          >
                            {p.verification_status}
                          </span>
                          {p.verified_by && (
                            <div className="text-[10px] text-zinc-500 mt-0.5">
                              By {p.verified_by}
                            </div>
                          )}
                        </td>
                        <td className="p-3 text-right space-x-1.5">
                          {p.verification_status === "unverified" && (
                            <>
                              <button
                                onClick={() =>
                                  postFinanceAction({
                                    action: "verify_payment",
                                    paymentId: p.payment_id,
                                    decision: "verified",
                                  })
                                }
                                className="px-2.5 py-1.5 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/40 text-emerald-300 border border-emerald-500/30 font-bold text-[11px] cursor-pointer"
                              >
                                Verify
                              </button>
                              <button
                                onClick={() =>
                                  postFinanceAction({
                                    action: "verify_payment",
                                    paymentId: p.payment_id,
                                    decision: "rejected",
                                    notes: "Rejected during manual review",
                                  })
                                }
                                className="px-2.5 py-1.5 rounded-lg bg-rose-600/20 hover:bg-rose-600/40 text-rose-300 border border-rose-500/30 font-bold text-[11px] cursor-pointer"
                              >
                                Reject
                              </button>
                            </>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* ================= 3. COD MANAGEMENT SYSTEM ================= */}
          {activeTab === "cod" && (
            <div className="bg-[#0e0e12] border border-zinc-800 rounded-3xl p-6 space-y-4 shadow-xl">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-zinc-800 pb-4">
                <div>
                  <h3 className="text-sm font-black text-white">
                    COD Tracking & Settlement Engine ({filteredCodOrders.length})
                  </h3>
                  <p className="text-xs text-zinc-400">
                    Expected Settlement = COD Collection - Courier Charge - Other Deductions (Delivered মানেই Settled নয়)
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative">
                    <Search
                      size={14}
                      className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400"
                    />
                    <input
                      type="text"
                      placeholder="Order ID, Phone, Tracking..."
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      className="bg-zinc-950 border border-zinc-700 rounded-xl pl-8 pr-3 py-1.5 text-xs text-white"
                    />
                  </div>
                  <select
                    value={codFilter}
                    onChange={(e) => setCodFilter(e.target.value)}
                    className="bg-zinc-950 border border-zinc-700 rounded-xl px-3 py-1.5 text-xs text-white"
                  >
                    <option value="all">All COD Statuses</option>
                    {Object.entries(COD_STATUS_LABELS).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-zinc-800 text-zinc-400 uppercase">
                      <th className="p-3">Order & Courier</th>
                      <th className="p-3">COD Amount</th>
                      <th className="p-3">Courier / Return / Ded.</th>
                      <th className="p-3">Expected Settlement</th>
                      <th className="p-3">Settled / Remaining</th>
                      <th className="p-3">COD Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-800/70">
                    {filteredCodOrders.map((o: any) => {
                      const stInfo = COD_STATUS_LABELS[o.codStatus] || {
                        label: o.codStatus,
                        badge: "bg-zinc-800 text-zinc-300 border-zinc-700",
                      };
                      return (
                        <tr key={o.id} className="hover:bg-zinc-900/50">
                          <td className="p-3">
                            <div className="font-bold text-[#e5c158]">
                              {o.canonicalOrderId || o.order_id}
                            </div>
                            <div className="text-[11px] text-white">
                              {o.name} •{" "}
                              <span className="font-mono text-zinc-400">
                                {o.number}
                              </span>
                            </div>
                            <div className="text-[10px] text-zinc-400">
                              {o.courier_provider || "Steadfast"}{" "}
                              {o.tracking_id ? `(${o.tracking_id})` : ""}
                            </div>
                          </td>
                          <td className="p-3 font-black text-white">
                            {formatBDT(o.codCollectionAmount)}
                          </td>
                          <td className="p-3 text-[11px] text-zinc-300">
                            <div>Fee: -{formatBDT(o.courierCharge)}</div>
                            <div>Ret: -{formatBDT(o.returnCharge)}</div>
                            <div>Ded: -{formatBDT(o.otherDeductions)}</div>
                          </td>
                          <td className="p-3 font-black text-[#f3d27a]">
                            {formatBDT(o.expectedSettlement)}
                          </td>
                          <td className="p-3">
                            <div className="font-bold text-emerald-400">
                              Paid: {formatBDT(o.settledTotal)}
                            </div>
                            <div className="text-[11px] font-bold text-amber-300">
                              Rem: {formatBDT(o.remainingSettlement)}
                            </div>
                          </td>
                          <td className="p-3">
                            <span
                              className={`px-2.5 py-1 rounded-full text-[10px] font-bold border ${stInfo.badge}`}
                            >
                              {stInfo.label}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* ================= 4. COURIER SETTLEMENT BATCHES ================= */}
          {activeTab === "batches" && (
            <div className="space-y-6">
              {/* Batch Builder */}
              <div className="bg-[#0e0e12] border border-[#d4af37]/30 rounded-3xl p-6 space-y-5 shadow-xl">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-zinc-800 pb-3">
                  <div>
                    <h3 className="text-sm font-black text-[#f3d27a]">
                      Create Courier Settlement Batch (Full / Partial / Multi-Order)
                    </h3>
                    <p className="text-xs text-zinc-400">
                      একাধিক অর্ডার সিলেক্ট করে ফুল বা পার্শিয়াল সেটেলমেন্ট ব্যাচ তৈরি করুন।
                    </p>
                  </div>
                  <div className="text-xs font-bold text-zinc-300">
                    Selected: {batchSummary.selectedCount} orders | Settling:{" "}
                    <span className="text-[#f3d27a]">
                      {formatBDT(batchSummary.totalSettling)}
                    </span>{" "}
                    (Expected {formatBDT(batchSummary.totalExpected)})
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
                  <div>
                    <label className="text-zinc-400 font-bold block mb-1">
                      Courier
                    </label>
                    <select
                      value={batchForm.courierName}
                      onChange={(e) =>
                        setBatchForm({ ...batchForm, courierName: e.target.value })
                      }
                      className="w-full bg-zinc-950 border border-zinc-700 rounded-xl px-3 py-2 text-white"
                    >
                      <option value="Steadfast">Steadfast</option>
                      <option value="Pathao">Pathao</option>
                      <option value="REDX">REDX</option>
                      <option value="Paperfly">Paperfly</option>
                      <option value="Sundarban">Sundarban</option>
                      <option value="Other">Other Courier</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-zinc-400 font-bold block mb-1">
                      Settlement Date
                    </label>
                    <input
                      type="date"
                      value={batchForm.settlementDate}
                      onChange={(e) =>
                        setBatchForm({
                          ...batchForm,
                          settlementDate: e.target.value,
                        })
                      }
                      className="w-full bg-zinc-950 border border-zinc-700 rounded-xl px-3 py-2 text-white"
                    />
                  </div>
                  <div>
                    <label className="text-zinc-400 font-bold block mb-1">
                      Bank / Payout Ref
                    </label>
                    <input
                      type="text"
                      placeholder="SET-BATCH-REF-01"
                      value={batchForm.transactionReference}
                      onChange={(e) =>
                        setBatchForm({
                          ...batchForm,
                          transactionReference: e.target.value,
                        })
                      }
                      className="w-full bg-zinc-950 border border-zinc-700 rounded-xl px-3 py-2 text-white font-mono"
                    />
                  </div>
                  <div>
                    <label className="text-zinc-400 font-bold block mb-1">
                      Receiving Account
                    </label>
                    <select
                      value={batchForm.receivingAccountId}
                      onChange={(e) =>
                        setBatchForm({
                          ...batchForm,
                          receivingAccountId: e.target.value,
                        })
                      }
                      className="w-full bg-zinc-950 border border-zinc-700 rounded-xl px-3 py-2 text-white"
                    >
                      <option value="">Select Account...</option>
                      {(data.accounts || []).map((a: any) => (
                        <option key={a.id} value={a.id}>
                          {a.account_name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="text-zinc-400 font-bold block mb-1">
                      Notes
                    </label>
                    <input
                      type="text"
                      placeholder="Batch remark..."
                      value={batchForm.notes}
                      onChange={(e) =>
                        setBatchForm({ ...batchForm, notes: e.target.value })
                      }
                      className="w-full bg-zinc-950 border border-zinc-700 rounded-xl px-3 py-2 text-white"
                    />
                  </div>
                </div>

                {/* Eligible Orders Table */}
                <div className="overflow-x-auto max-h-64 border border-zinc-800 rounded-2xl">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-zinc-950 text-zinc-400 sticky top-0">
                      <tr>
                        <th className="p-2.5">Pick</th>
                        <th className="p-2.5">Order ID</th>
                        <th className="p-2.5">Remaining Settlement</th>
                        <th className="p-2.5">Courier Charge</th>
                        <th className="p-2.5">Settle Amount (Partial/Full)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-800/70">
                      {eligibleBatchOrders.map((ord: any) => {
                        const oid = String(ord.order_id || ord.id);
                        const st = selectedOrderAmounts[oid] || {
                          selected: false,
                          settledAmount: String(ord.remainingSettlement),
                          courierCharge: String(ord.courierCharge),
                        };
                        return (
                          <tr key={oid}>
                            <td className="p-2.5">
                              <input
                                type="checkbox"
                                checked={st.selected}
                                onChange={(e) =>
                                  setSelectedOrderAmounts((prev) => ({
                                    ...prev,
                                    [oid]: {
                                      ...st,
                                      selected: e.target.checked,
                                      settledAmount:
                                        st.settledAmount ||
                                        String(ord.remainingSettlement),
                                    },
                                  }))
                                }
                                className="accent-[#d4af37] cursor-pointer"
                              />
                            </td>
                            <td className="p-2.5 font-bold text-[#e5c158]">
                              {oid}
                            </td>
                            <td className="p-2.5 font-bold text-white">
                              {formatBDT(ord.remainingSettlement)}
                            </td>
                            <td className="p-2.5">
                              <input
                                type="number"
                                value={st.courierCharge}
                                onChange={(e) =>
                                  setSelectedOrderAmounts((prev) => ({
                                    ...prev,
                                    [oid]: {
                                      ...st,
                                      courierCharge: e.target.value,
                                    },
                                  }))
                                }
                                className="w-24 bg-zinc-950 border border-zinc-700 rounded-lg px-2 py-1 text-white"
                              />
                            </td>
                            <td className="p-2.5">
                              <input
                                type="number"
                                value={st.settledAmount}
                                onChange={(e) =>
                                  setSelectedOrderAmounts((prev) => ({
                                    ...prev,
                                    [oid]: {
                                      ...st,
                                      settledAmount: e.target.value,
                                    },
                                  }))
                                }
                                className="w-28 bg-zinc-950 border border-zinc-700 rounded-lg px-2 py-1 text-white font-bold"
                              />
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                <div className="flex items-center justify-between">
                  <label className="flex items-center gap-2 text-xs text-zinc-400 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={batchForm.allowOverSettlement}
                      onChange={(e) =>
                        setBatchForm({
                          ...batchForm,
                          allowOverSettlement: e.target.checked,
                        })
                      }
                    />
                    <span>Authorized Adjustment (allow above remaining)</span>
                  </label>
                  <button
                    disabled={submitting || batchSummary.selectedCount === 0}
                    onClick={async () => {
                      const ok = await postFinanceAction({
                        action: "create_settlement_batch",
                        courierName: batchForm.courierName,
                        settlementDate: batchForm.settlementDate,
                        transactionReference: batchForm.transactionReference,
                        receivingAccountId: batchForm.receivingAccountId
                          ? Number(batchForm.receivingAccountId)
                          : null,
                        notes: batchForm.notes,
                        allowOverSettlement: batchForm.allowOverSettlement,
                        items: batchSummary.selectedItems,
                      });
                      if (ok) {
                        setSelectedOrderAmounts({});
                        setBatchForm((prev) => ({
                          ...prev,
                          transactionReference: "",
                          notes: "",
                        }));
                      }
                    }}
                    className="px-6 py-2.5 rounded-xl bg-gradient-to-r from-[#d4af37] to-[#b88a1e] text-zinc-950 font-black text-xs cursor-pointer disabled:opacity-40"
                  >
                    Post Settlement Batch
                  </button>
                </div>
              </div>

              {/* Settlement Batches History */}
              <div className="bg-[#0e0e12] border border-zinc-800 rounded-3xl p-6 space-y-4 shadow-xl overflow-x-auto">
                <h3 className="text-sm font-black text-white border-b border-zinc-800 pb-3">
                  Settlement Batches ({(data.batches || []).length})
                </h3>
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-zinc-800 text-zinc-400 uppercase">
                      <th className="p-3">Batch ID & Date</th>
                      <th className="p-3">Courier & Ref</th>
                      <th className="p-3">Expected</th>
                      <th className="p-3">Received</th>
                      <th className="p-3">Difference</th>
                      <th className="p-3">Mode</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-800/70">
                    {(data.batches || []).map((b: any) => (
                      <tr key={b.batch_id} className="hover:bg-zinc-900/50">
                        <td className="p-3">
                          <div className="font-bold text-[#e5c158] font-mono">
                            {b.batch_id}
                          </div>
                          <div className="text-[10px] text-zinc-400">
                            {b.settlement_date}
                          </div>
                        </td>
                        <td className="p-3">
                          <div className="font-bold text-white">
                            {b.courier_name}
                          </div>
                          <div className="text-[11px] font-mono text-zinc-400">
                            {b.transaction_reference || "—"}
                          </div>
                        </td>
                        <td className="p-3 font-bold text-zinc-200">
                          {formatBDT(b.expected_amount)}
                        </td>
                        <td className="p-3 font-black text-emerald-400">
                          {formatBDT(b.received_amount)}
                        </td>
                        <td
                          className={`p-3 font-bold ${
                            Number(b.difference || 0) === 0
                              ? "text-zinc-400"
                              : "text-rose-400"
                          }`}
                        >
                          {formatBDT(b.difference)}
                        </td>
                        <td className="p-3">
                          <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-[#d4af37]/15 text-[#f3d27a] border border-[#d4af37]/30 uppercase">
                            {b.settlement_mode}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* ================= 5. FINANCIAL ACCOUNTS ================= */}
          {activeTab === "accounts" && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
                {(data.accounts || []).map((acc: any) => (
                  <div
                    key={acc.id}
                    className="bg-[#0e0e12] border border-[#d4af37]/25 rounded-2xl p-5 space-y-2 shadow-lg"
                  >
                    <p className="text-[10px] font-bold uppercase text-[#e5c158]">
                      {acc.account_type}
                    </p>
                    <h4 className="text-sm font-black text-white">
                      {acc.account_name}
                    </h4>
                    <p className="text-xl font-black text-[#f3d27a]">
                      {formatBDT(acc.current_balance)}
                    </p>
                    <div className="text-[10px] text-zinc-400 flex justify-between pt-1 border-t border-zinc-800/80">
                      <span>In: {formatBDT(acc.total_in)}</span>
                      <span>Out: {formatBDT(acc.total_out)}</span>
                    </div>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                {/* Account Transfer / Bank Deposit / Cash Withdrawal */}
                <div className="bg-[#0e0e12] border border-zinc-800 rounded-3xl p-6 space-y-3 text-xs shadow-xl">
                  <h4 className="text-sm font-black text-white flex items-center gap-2 border-b border-zinc-800 pb-2.5">
                    <ArrowLeftRight size={15} className="text-[#d4af37]" />{" "}
                    Account Transfer / Deposit / Withdrawal
                  </h4>
                  <select
                    value={transferForm.transferCategory}
                    onChange={(e) =>
                      setTransferForm({
                        ...transferForm,
                        transferCategory: e.target.value,
                      })
                    }
                    className="w-full bg-zinc-950 border border-zinc-700 rounded-xl px-3 py-2 text-white"
                  >
                    <option value="account_transfer">Account Transfer</option>
                    <option value="bank_deposit">Bank Deposit</option>
                    <option value="cash_withdrawal">Cash Withdrawal</option>
                  </select>
                  <select
                    value={transferForm.sourceAccountId}
                    onChange={(e) =>
                      setTransferForm({
                        ...transferForm,
                        sourceAccountId: e.target.value,
                      })
                    }
                    className="w-full bg-zinc-950 border border-zinc-700 rounded-xl px-3 py-2 text-white"
                  >
                    <option value="">From Account...</option>
                    {(data.accounts || []).map((a: any) => (
                      <option key={a.id} value={a.id}>
                        {a.account_name} ({formatBDT(a.current_balance)})
                      </option>
                    ))}
                  </select>
                  <select
                    value={transferForm.destinationAccountId}
                    onChange={(e) =>
                      setTransferForm({
                        ...transferForm,
                        destinationAccountId: e.target.value,
                      })
                    }
                    className="w-full bg-zinc-950 border border-zinc-700 rounded-xl px-3 py-2 text-white"
                  >
                    <option value="">To Account...</option>
                    {(data.accounts || []).map((a: any) => (
                      <option key={a.id} value={a.id}>
                        {a.account_name} ({formatBDT(a.current_balance)})
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    placeholder="Amount (BDT)"
                    value={transferForm.amount}
                    onChange={(e) =>
                      setTransferForm({ ...transferForm, amount: e.target.value })
                    }
                    className="w-full bg-zinc-950 border border-zinc-700 rounded-xl px-3 py-2 text-white"
                  />
                  <input
                    type="text"
                    placeholder="Reference / Description"
                    value={transferForm.description}
                    onChange={(e) =>
                      setTransferForm({
                        ...transferForm,
                        description: e.target.value,
                      })
                    }
                    className="w-full bg-zinc-950 border border-zinc-700 rounded-xl px-3 py-2 text-white"
                  />
                  <button
                    disabled={submitting}
                    onClick={() =>
                      postFinanceAction({
                        action: "account_transfer",
                        sourceAccountId: Number(transferForm.sourceAccountId),
                        destinationAccountId: Number(
                          transferForm.destinationAccountId,
                        ),
                        amount: Number(transferForm.amount),
                        transferCategory: transferForm.transferCategory,
                        reference: transferForm.reference,
                        description: transferForm.description,
                      })
                    }
                    className="w-full py-2.5 rounded-xl bg-[#d4af37] text-zinc-950 font-black cursor-pointer"
                  >
                    Execute Transfer
                  </button>
                </div>

                {/* Manual Balance Reconciliation & Adjustment */}
                <div className="bg-[#0e0e12] border border-zinc-800 rounded-3xl p-6 space-y-3 text-xs shadow-xl">
                  <h4 className="text-sm font-black text-white flex items-center gap-2 border-b border-zinc-800 pb-2.5">
                    <Scale size={15} className="text-[#d4af37]" /> Manual
                    Balance Reconciliation & Adjustment
                  </h4>
                  <select
                    value={reconcileForm.accountId}
                    onChange={(e) =>
                      setReconcileForm({
                        ...reconcileForm,
                        accountId: e.target.value,
                      })
                    }
                    className="w-full bg-zinc-950 border border-zinc-700 rounded-xl px-3 py-2 text-white"
                  >
                    <option value="">Select Account...</option>
                    {(data.accounts || []).map((a: any) => (
                      <option key={a.id} value={a.id}>
                        {a.account_name} (Sys: {formatBDT(a.current_balance)})
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    placeholder="Actual Physical / Bank Balance"
                    value={reconcileForm.actualBalance}
                    onChange={(e) =>
                      setReconcileForm({
                        ...reconcileForm,
                        actualBalance: e.target.value,
                      })
                    }
                    className="w-full bg-zinc-950 border border-zinc-700 rounded-xl px-3 py-2 text-white"
                  />
                  <input
                    type="text"
                    placeholder="Reason for adjustment / audit note *"
                    value={reconcileForm.reason}
                    onChange={(e) =>
                      setReconcileForm({
                        ...reconcileForm,
                        reason: e.target.value,
                      })
                    }
                    className="w-full bg-zinc-950 border border-zinc-700 rounded-xl px-3 py-2 text-white"
                  />
                  <button
                    disabled={submitting}
                    onClick={() =>
                      postFinanceAction({
                        action: "reconcile_or_adjust_account",
                        accountId: Number(reconcileForm.accountId),
                        actualBalance: Number(reconcileForm.actualBalance),
                        reason: reconcileForm.reason,
                      })
                    }
                    className="w-full py-2.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 border border-[#d4af37]/40 text-[#f3d27a] font-black cursor-pointer"
                  >
                    Reconcile & Record Adjustment
                  </button>
                </div>

                {/* Add Custom Account */}
                <div className="bg-[#0e0e12] border border-zinc-800 rounded-3xl p-6 space-y-3 text-xs shadow-xl">
                  <h4 className="text-sm font-black text-white flex items-center gap-2 border-b border-zinc-800 pb-2.5">
                    <Plus size={15} className="text-[#d4af37]" /> Add New
                    Financial Account
                  </h4>
                  <input
                    type="text"
                    placeholder="Account Name (e.g. City Bank / Nagad Merchant)"
                    value={newAccountForm.accountName}
                    onChange={(e) =>
                      setNewAccountForm({
                        ...newAccountForm,
                        accountName: e.target.value,
                      })
                    }
                    className="w-full bg-zinc-950 border border-zinc-700 rounded-xl px-3 py-2 text-white"
                  />
                  <select
                    value={newAccountForm.accountType}
                    onChange={(e) =>
                      setNewAccountForm({
                        ...newAccountForm,
                        accountType: e.target.value,
                      })
                    }
                    className="w-full bg-zinc-950 border border-zinc-700 rounded-xl px-3 py-2 text-white"
                  >
                    <option value="bank">Bank Account</option>
                    <option value="cash_in_hand">Cash in Hand</option>
                    <option value="bkash">bKash</option>
                    <option value="nagad">Nagad</option>
                    <option value="rocket">Rocket</option>
                    <option value="other">Other</option>
                  </select>
                  <input
                    type="number"
                    placeholder="Opening Balance"
                    value={newAccountForm.openingBalance}
                    onChange={(e) =>
                      setNewAccountForm({
                        ...newAccountForm,
                        openingBalance: e.target.value,
                      })
                    }
                    className="w-full bg-zinc-950 border border-zinc-700 rounded-xl px-3 py-2 text-white"
                  />
                  <button
                    disabled={submitting}
                    onClick={() =>
                      postFinanceAction({
                        action: "create_account",
                        accountName: newAccountForm.accountName,
                        accountType: newAccountForm.accountType,
                        openingBalance: Number(newAccountForm.openingBalance),
                      })
                    }
                    className="w-full py-2.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-white font-black cursor-pointer"
                  >
                    Create Account
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* ================= 6. IMMUTABLE TRANSACTION LEDGER ================= */}
          {activeTab === "ledger" && (
            <div className="bg-[#0e0e12] border border-zinc-800 rounded-3xl p-6 space-y-4 shadow-xl overflow-x-auto">
              <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
                <div>
                  <h3 className="text-sm font-black text-white">
                    Immutable Transaction Ledger ({(data.ledger || []).length})
                  </h3>
                  <p className="text-xs text-zinc-400">
                    পোস্টকৃত লেজার এন্ট্রি ডিলিট বা ওভাররাইট করা যায় না; ত্রুটি সংশোধনে Reversal Entry ব্যবহৃত হয়।
                  </p>
                </div>
              </div>
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-zinc-800 text-zinc-400 uppercase">
                    <th className="p-3">TXN ID & Time</th>
                    <th className="p-3">Order / Batch</th>
                    <th className="p-3">Category</th>
                    <th className="p-3">Dr / Cr</th>
                    <th className="p-3">Amount</th>
                    <th className="p-3">Reference & Note</th>
                    <th className="p-3 text-right">Audit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/70">
                  {(data.ledger || []).map((l: any) => (
                    <tr key={l.transaction_id} className="hover:bg-zinc-900/50">
                      <td className="p-3">
                        <div className="font-mono font-bold text-[#e5c158]">
                          {l.transaction_id}
                        </div>
                        <div className="text-[10px] text-zinc-500">
                          {String(l.occurred_at || "").replace("T", " ").slice(0, 16)}
                        </div>
                      </td>
                      <td className="p-3 font-mono text-zinc-300">
                        <div>{l.order_id || "—"}</div>
                        {l.settlement_batch_id && (
                          <div className="text-[10px] text-amber-400">
                            {l.settlement_batch_id}
                          </div>
                        )}
                      </td>
                      <td className="p-3 font-bold text-white">
                        {l.category}
                        {l.is_reversal && (
                          <span className="ml-1.5 text-[10px] px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-300">
                            Reversal
                          </span>
                        )}
                      </td>
                      <td className="p-3 uppercase font-black">
                        <span
                          className={
                            l.direction === "credit"
                              ? "text-emerald-400"
                              : "text-rose-400"
                          }
                        >
                          {l.direction}
                        </span>
                      </td>
                      <td className="p-3 font-black text-white">
                        {formatBDT(l.amount)}
                      </td>
                      <td className="p-3 text-zinc-300 max-w-xs">
                        <div className="font-mono text-[11px] text-zinc-400">
                          {l.reference}
                        </div>
                        <div className="truncate">{l.description}</div>
                      </td>
                      <td className="p-3 text-right">
                        {!l.is_reversal && l.category !== "reversal" && (
                          <button
                            onClick={() => {
                              setReversalTarget(l);
                              setReversalReason("");
                            }}
                            className="px-2.5 py-1 rounded-lg bg-zinc-800 hover:bg-amber-500/20 text-amber-300 border border-zinc-700 text-[11px] font-bold cursor-pointer"
                          >
                            Reverse
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* ================= 7. RECONCILIATION ================= */}
          {activeTab === "reconciliation" && (
            <div className="bg-[#0e0e12] border border-zinc-800 rounded-3xl p-6 space-y-4 shadow-xl">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-800 pb-4">
                <div>
                  <h3 className="text-sm font-black text-white">
                    Payment & Settlement Reconciliation Center
                  </h3>
                  <p className="text-xs text-zinc-400">
                    Missing/Duplicate Payment, Settlement Variance, Missing Courier Charge ও Unverified Transaction শনাক্তকরণ।
                  </p>
                </div>
                <button
                  disabled={submitting}
                  onClick={() => postFinanceAction({ action: "run_reconciliation" })}
                  className="px-4 py-2 rounded-xl bg-gradient-to-r from-[#d4af37] to-[#b88a1e] text-zinc-950 font-black text-xs cursor-pointer"
                >
                  Run Auto Reconciliation Scan
                </button>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-zinc-800 text-zinc-400 uppercase">
                      <th className="p-3">Issue & Order</th>
                      <th className="p-3">Type</th>
                      <th className="p-3">Expected vs Actual</th>
                      <th className="p-3">Reason</th>
                      <th className="p-3">Status</th>
                      <th className="p-3 text-right">Resolve</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-800/70">
                    {(data.reconciliationIssues || []).map((iss: any) => (
                      <tr key={iss.issue_code} className="hover:bg-zinc-900/50">
                        <td className="p-3">
                          <div className="font-mono font-bold text-[#e5c158]">
                            {iss.issue_code}
                          </div>
                          <div className="text-zinc-300 font-bold">
                            {iss.order_id || iss.settlement_batch_id || "—"}
                          </div>
                        </td>
                        <td className="p-3 font-bold text-rose-300">
                          {iss.issue_type}
                        </td>
                        <td className="p-3">
                          <div>Exp: {formatBDT(iss.expected_amount)}</div>
                          <div>Act: {formatBDT(iss.actual_amount)}</div>
                          <div className="font-bold text-amber-300">
                            Var: {formatBDT(iss.variance_amount)}
                          </div>
                        </td>
                        <td className="p-3 text-zinc-300 max-w-xs">
                          {iss.reason}
                        </td>
                        <td className="p-3 uppercase font-bold text-[10px]">
                          {iss.resolution_status}
                        </td>
                        <td className="p-3 text-right">
                          {iss.resolution_status !== "resolved" && (
                            <button
                              onClick={() =>
                                postFinanceAction({
                                  action: "resolve_reconciliation_issue",
                                  issueCode: iss.issue_code,
                                  resolutionStatus: "resolved",
                                  resolutionNotes: "Verified and reconciled by admin",
                                })
                              }
                              className="px-3 py-1.5 rounded-lg bg-emerald-600/20 text-emerald-300 border border-emerald-500/30 font-bold text-[11px] cursor-pointer"
                            >
                              Mark Resolved
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* ================= 8. REFUNDS WORKFLOW ================= */}
          {activeTab === "refunds" && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-4 bg-[#0e0e12] border border-[#d4af37]/30 rounded-3xl p-6 space-y-3 text-xs shadow-xl h-fit">
                <h3 className="text-sm font-black text-[#f3d27a] border-b border-zinc-800 pb-2.5">
                  Create Refund Request
                </h3>
                <input
                  type="text"
                  placeholder="Order ID *"
                  value={refundForm.orderId}
                  onChange={(e) =>
                    setRefundForm({ ...refundForm, orderId: e.target.value })
                  }
                  className="w-full bg-zinc-950 border border-zinc-700 rounded-xl px-3 py-2 text-white"
                />
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={refundForm.refundType}
                    onChange={(e) =>
                      setRefundForm({ ...refundForm, refundType: e.target.value })
                    }
                    className="w-full bg-zinc-950 border border-zinc-700 rounded-xl px-3 py-2 text-white"
                  >
                    <option value="full">Full Refund</option>
                    <option value="partial">Partial Refund</option>
                    <option value="advance">Advance Refund</option>
                    <option value="online_payment">Online Payment Refund</option>
                    <option value="cancelled_order">Cancelled Order Refund</option>
                    <option value="return_order">Return Order Refund</option>
                    <option value="cod_adjustment">COD Adjustment</option>
                  </select>
                  <select
                    value={refundForm.refundMethod}
                    onChange={(e) =>
                      setRefundForm({
                        ...refundForm,
                        refundMethod: e.target.value,
                      })
                    }
                    className="w-full bg-zinc-950 border border-zinc-700 rounded-xl px-3 py-2 text-white"
                  >
                    <option value="bkash">bKash</option>
                    <option value="nagad">Nagad</option>
                    <option value="rocket">Rocket</option>
                    <option value="bank">Bank Transfer</option>
                    <option value="cash">Cash</option>
                  </select>
                </div>
                <input
                  type="number"
                  placeholder="Refund Amount (BDT) *"
                  value={refundForm.refundAmount}
                  onChange={(e) =>
                    setRefundForm({
                      ...refundForm,
                      refundAmount: e.target.value,
                    })
                  }
                  className="w-full bg-zinc-950 border border-zinc-700 rounded-xl px-3 py-2 text-white"
                />
                <select
                  value={refundForm.payoutAccountId}
                  onChange={(e) =>
                    setRefundForm({
                      ...refundForm,
                      payoutAccountId: e.target.value,
                    })
                  }
                  className="w-full bg-zinc-950 border border-zinc-700 rounded-xl px-3 py-2 text-white"
                >
                  <option value="">Payout From Account...</option>
                  {(data.accounts || []).map((a: any) => (
                    <option key={a.id} value={a.id}>
                      {a.account_name} ({formatBDT(a.current_balance)})
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  placeholder="Refund Reason *"
                  value={refundForm.reason}
                  onChange={(e) =>
                    setRefundForm({ ...refundForm, reason: e.target.value })
                  }
                  className="w-full bg-zinc-950 border border-zinc-700 rounded-xl px-3 py-2 text-white"
                />
                <button
                  disabled={submitting}
                  onClick={async () => {
                    const ok = await postFinanceAction({
                      action: "create_refund",
                      orderId: refundForm.orderId,
                      refundType: refundForm.refundType,
                      refundMethod: refundForm.refundMethod,
                      refundAmount: Number(refundForm.refundAmount),
                      payoutAccountId: refundForm.payoutAccountId
                        ? Number(refundForm.payoutAccountId)
                        : null,
                      reason: refundForm.reason,
                    });
                    if (ok) {
                      setRefundForm({
                        orderId: "",
                        refundType: "partial",
                        refundMethod: "bkash",
                        refundAmount: "",
                        reason: "",
                        payoutAccountId: "",
                      });
                    }
                  }}
                  className="w-full py-2.5 rounded-xl bg-[#d4af37] text-zinc-950 font-black cursor-pointer"
                >
                  Submit Refund Request
                </button>
              </div>

              <div className="lg:col-span-8 bg-[#0e0e12] border border-zinc-800 rounded-3xl p-6 space-y-4 shadow-xl overflow-x-auto">
                <h3 className="text-sm font-black text-white border-b border-zinc-800 pb-3">
                  Refund Workflow Queue ({(data.refunds || []).length})
                </h3>
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-zinc-800 text-zinc-400 uppercase">
                      <th className="p-3">Refund / Order</th>
                      <th className="p-3">Amount & Type</th>
                      <th className="p-3">Workflow Status</th>
                      <th className="p-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-800/70">
                    {(data.refunds || []).map((r: any) => (
                      <tr key={r.refund_id} className="hover:bg-zinc-900/50">
                        <td className="p-3">
                          <div className="font-mono font-bold text-[#e5c158]">
                            {r.refund_id}
                          </div>
                          <div className="text-white font-bold">
                            Order: {r.order_id}
                          </div>
                          <div className="text-[11px] text-zinc-400">
                            {r.reason}
                          </div>
                        </td>
                        <td className="p-3">
                          <div className="font-black text-rose-400">
                            {formatBDT(r.refund_amount)}
                          </div>
                          <div className="text-[11px] text-zinc-400 uppercase">
                            {r.refund_type} • {r.refund_method}
                          </div>
                        </td>
                        <td className="p-3">
                          <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-[#d4af37]/15 text-[#f3d27a] border border-[#d4af37]/30 uppercase">
                            {r.refund_status}
                          </span>
                          <div className="text-[10px] text-zinc-500 mt-1">
                            Approval: {r.approval_status}
                          </div>
                        </td>
                        <td className="p-3 text-right space-y-1.5">
                          {r.approval_status === "pending" && (
                            <div className="flex justify-end gap-1">
                              <button
                                onClick={() =>
                                  postFinanceAction({
                                    action: "update_refund_status",
                                    refundId: r.refund_id,
                                    refundStatus: "approved",
                                  })
                                }
                                className="px-2 py-1 rounded bg-emerald-600/20 text-emerald-300 font-bold text-[10px] cursor-pointer"
                              >
                                Approve
                              </button>
                              <button
                                onClick={() =>
                                  postFinanceAction({
                                    action: "update_refund_status",
                                    refundId: r.refund_id,
                                    refundStatus: "rejected",
                                  })
                                }
                                className="px-2 py-1 rounded bg-rose-600/20 text-rose-300 font-bold text-[10px] cursor-pointer"
                              >
                                Reject
                              </button>
                            </div>
                          )}
                          {!["paid", "completed", "rejected", "cancelled"].includes(
                            r.refund_status,
                          ) && (
                            <div className="flex justify-end items-center gap-1">
                              <input
                                type="text"
                                placeholder="Pay Ref / TrxID"
                                value={refundPayRefMap[r.refund_id] || ""}
                                onChange={(e) =>
                                  setRefundPayRefMap((prev) => ({
                                    ...prev,
                                    [r.refund_id]: e.target.value,
                                  }))
                                }
                                className="w-28 bg-zinc-950 border border-zinc-700 rounded px-2 py-1 text-[10px] text-white font-mono"
                              />
                              <button
                                onClick={() =>
                                  postFinanceAction({
                                    action: "update_refund_status",
                                    refundId: r.refund_id,
                                    refundStatus: "paid",
                                    refundReference:
                                      refundPayRefMap[r.refund_id] || "",
                                  })
                                }
                                className="px-2 py-1 rounded bg-[#d4af37] text-zinc-950 font-black text-[10px] cursor-pointer"
                              >
                                Mark Paid
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* ================= 9. REPORTS & AUTOMATION RULES ================= */}
          {activeTab === "reports" && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Courier Charge Settings */}
              <div className="bg-[#0e0e12] border border-zinc-800 rounded-3xl p-6 space-y-4 shadow-xl">
                <h3 className="text-sm font-black text-white border-b border-zinc-800 pb-3">
                  Courier Charge Settings
                </h3>
                <div className="space-y-3 text-xs">
                  {(data.courierSettings || []).map((cs: any) => (
                    <div
                      key={cs.courier_name}
                      className="p-3.5 rounded-2xl bg-zinc-950 border border-zinc-800 flex items-center justify-between"
                    >
                      <div>
                        <div className="font-bold text-[#e5c158]">
                          {cs.courier_name}
                        </div>
                        <div className="text-[11px] text-zinc-400">
                          Inside Dhaka: {formatBDT(cs.inside_dhaka_charge)} •
                          Outside: {formatBDT(cs.outside_dhaka_charge)} • Return:{" "}
                          {formatBDT(cs.return_charge)}
                        </div>
                      </div>
                      <span className="text-[10px] font-bold text-emerald-400 bg-emerald-500/10 px-2.5 py-1 rounded-full">
                        Active
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Financial Automation Rules */}
              <div className="bg-[#0e0e12] border border-zinc-800 rounded-3xl p-6 space-y-4 shadow-xl">
                <h3 className="text-sm font-black text-white border-b border-zinc-800 pb-3">
                  Financial Automation Controls
                </h3>
                <div className="space-y-2.5 text-xs">
                  {(data.automationRules || []).map((rule: any) => (
                    <div
                      key={rule.rule_key}
                      className="p-3.5 rounded-2xl bg-zinc-950 border border-zinc-800 flex items-center justify-between gap-3"
                    >
                      <div>
                        <div className="font-bold text-white">
                          {rule.rule_name}
                        </div>
                        <div className="text-[11px] text-zinc-400">
                          {rule.description}
                        </div>
                      </div>
                      <button
                        onClick={() =>
                          postFinanceAction({
                            action: "toggle_automation_rule",
                            ruleKey: rule.rule_key,
                            isEnabled: !rule.is_enabled,
                          })
                        }
                        className={`px-3 py-1.5 rounded-xl font-bold text-[11px] shrink-0 cursor-pointer ${
                          rule.is_enabled
                            ? "bg-emerald-500/15 text-emerald-300 border border-emerald-500/30"
                            : "bg-zinc-800 text-zinc-400 border border-zinc-700"
                        }`}
                      >
                        {rule.is_enabled ? "Enabled" : "Disabled"}
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </>
      )}

      {/* Reversal Entry Confirmation Modal */}
      {reversalTarget && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#0e0e12] border border-[#d4af37]/40 rounded-3xl p-6 max-w-md w-full space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
              <h3 className="text-sm font-black text-[#f3d27a]">
                Create Ledger Reversal Entry
              </h3>
              <button
                onClick={() => setReversalTarget(null)}
                className="text-zinc-400 hover:text-white cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>
            <p className="text-xs text-zinc-300">
              Transaction{" "}
              <span className="font-mono text-[#e5c158]">
                {reversalTarget.transaction_id}
              </span>{" "}
              ({formatBDT(reversalTarget.amount)}) বাতিল করার বদলে একটি বিপরীত
              Reversal Entry তৈরি হবে।
            </p>
            <input
              type="text"
              placeholder="Reversal reason (required) *"
              value={reversalReason}
              onChange={(e) => setReversalReason(e.target.value)}
              className="w-full bg-zinc-950 border border-zinc-700 rounded-xl px-3.5 py-2.5 text-xs text-white"
            />
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setReversalTarget(null)}
                className="px-4 py-2 rounded-xl bg-zinc-800 text-zinc-300 text-xs font-bold cursor-pointer"
              >
                Cancel
              </button>
              <button
                disabled={!reversalReason.trim() || submitting}
                onClick={async () => {
                  const ok = await postFinanceAction({
                    action: "reverse_ledger_entry",
                    transactionId: reversalTarget.transaction_id,
                    reason: reversalReason.trim(),
                  });
                  if (ok) setReversalTarget(null);
                }}
                className="px-4 py-2 rounded-xl bg-[#d4af37] text-zinc-950 text-xs font-black cursor-pointer disabled:opacity-40"
              >
                Confirm Reversal
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}