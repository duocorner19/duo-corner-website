/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

import React, { useState, useEffect, useMemo, useCallback } from "react";
import { useUser } from "@clerk/nextjs";
import {
  ShoppingCart,
  Search,
  RefreshCw,
  Plus,
  Printer,
  FileSpreadsheet,
  ShieldAlert,
  CheckCircle2,
  Truck,
  DollarSign,
  RotateCcw,
  Clock,
  Zap,
  BarChart3,
  Trash2,
  X,
  SlidersHorizontal,
  History,
  UserCheck,
  AlertTriangle,
  PackageCheck,
  Bookmark,
  Eye,
  RotateCw,
} from "lucide-react";
import CustomerRiskBadge from "@/components/admin/CustomerRiskBadge";
import * as OmsEngine from "@/lib/oms-engine";
import {
  openPrintableDocuments,
  exportOrdersToCSV,
} from "@/lib/oms-invoice-export";

type OmsStage =
  | "new_order"
  | "verification"
  | "confirmed"
  | "processing"
  | "ready_to_ship"
  | "shipped"
  | "in_transit"
  | "delivered"
  | "completed"
  | "on_hold"
  | "cancelled"
  | "delivery_failed"
  | "return_requested"
  | "returned"
  | "exchange";

interface StageMeta {
  key: OmsStage;
  label: string;
  bnLabel: string;
  legacyStatus: string;
  color: string;
  allowedNext: OmsStage[];
}

type WorkspaceTab = "orders" | "analytics" | "automation" | "audit_ledger";
type DrawerTab = "overview" | "courier_cod" | "risk_verify" | "timeline";

const FALLBACK_STAGE_LIST: StageMeta[] = [
  {
    key: "new_order",
    label: "New Order",
    bnLabel: "নতুন অর্ডার",
    legacyStatus: "pending",
    color: "amber",
    allowedNext: ["verification", "confirmed", "on_hold", "cancelled"],
  },
  {
    key: "verification",
    label: "Verification",
    bnLabel: "ভেরিফিকেশন চলছে",
    legacyStatus: "pending",
    color: "sky",
    allowedNext: ["confirmed", "on_hold", "cancelled"],
  },
  {
    key: "confirmed",
    label: "Confirmed",
    bnLabel: "কনফার্মড",
    legacyStatus: "Confirmed",
    color: "indigo",
    allowedNext: ["processing", "ready_to_ship", "on_hold", "cancelled"],
  },
  {
    key: "processing",
    label: "Processing",
    bnLabel: "প্যাকেজিং / প্রসেসিং",
    legacyStatus: "Processing",
    color: "purple",
    allowedNext: ["ready_to_ship", "on_hold", "cancelled"],
  },
  {
    key: "ready_to_ship",
    label: "Ready to Ship",
    bnLabel: "শিপমেন্টের জন্য প্রস্তুত",
    legacyStatus: "Ready to Ship",
    color: "cyan",
    allowedNext: ["shipped", "on_hold", "cancelled"],
  },
  {
    key: "shipped",
    label: "Shipped",
    bnLabel: "কুরিয়ারে বুকড / শিপড",
    legacyStatus: "Booked",
    color: "blue",
    allowedNext: ["in_transit", "delivered", "delivery_failed", "return_requested"],
  },
  {
    key: "in_transit",
    label: "In Transit",
    bnLabel: "ডেলিভারি পথে (In Transit)",
    legacyStatus: "Booked",
    color: "blue",
    allowedNext: ["delivered", "delivery_failed", "return_requested"],
  },
  {
    key: "delivered",
    label: "Delivered",
    bnLabel: "ডেলিভারড",
    legacyStatus: "Delivered",
    color: "emerald",
    allowedNext: ["completed", "return_requested", "exchange"],
  },
  {
    key: "completed",
    label: "Completed",
    bnLabel: "সম্পন্ন (Settled)",
    legacyStatus: "Completed",
    color: "emerald",
    allowedNext: ["return_requested", "exchange"],
  },
  {
    key: "on_hold",
    label: "On Hold",
    bnLabel: "হোল্ড করা হয়েছে",
    legacyStatus: "On Hold",
    color: "orange",
    allowedNext: ["verification", "confirmed", "processing", "ready_to_ship", "cancelled"],
  },
  {
    key: "cancelled",
    label: "Cancelled",
    bnLabel: "বাতিল (Cancelled)",
    legacyStatus: "Cancelled",
    color: "rose",
    allowedNext: [],
  },
  {
    key: "delivery_failed",
    label: "Delivery Failed",
    bnLabel: "ডেলিভারি ব্যর্থ",
    legacyStatus: "Delivery Failed",
    color: "red",
    allowedNext: ["in_transit", "return_requested", "returned", "cancelled"],
  },
  {
    key: "return_requested",
    label: "Return Requested",
    bnLabel: "রিটার্ন রিকোয়েস্ট",
    legacyStatus: "Return Requested",
    color: "amber",
    allowedNext: ["returned", "delivered"],
  },
  {
    key: "returned",
    label: "Returned",
    bnLabel: "রিটার্ন এসেছে",
    legacyStatus: "Returned",
    color: "rose",
    allowedNext: ["exchange"],
  },
  {
    key: "exchange",
    label: "Exchange",
    bnLabel: "এক্সচেঞ্জ প্রসেস",
    legacyStatus: "Exchange",
    color: "violet",
    allowedNext: ["confirmed", "processing", "ready_to_ship", "completed"],
  },
];

const SAFE_STAGE_LIST: StageMeta[] =
  Array.isArray(OmsEngine.OMS_STAGE_LIST) && OmsEngine.OMS_STAGE_LIST.length > 0
    ? OmsEngine.OMS_STAGE_LIST
    : FALLBACK_STAGE_LIST;

const SAFE_STAGE_MAP: Record<string, StageMeta> = SAFE_STAGE_LIST.reduce(
  (acc, item) => {
    acc[item.key] = item;
    return acc;
  },
  { ...(OmsEngine.OMS_STAGES || {}) } as Record<string, StageMeta>,
);

function safeResolveOmsStage(order: any): OmsStage {
  if (typeof OmsEngine.resolveOmsStage === "function") {
    return OmsEngine.resolveOmsStage(order);
  }
  const raw = String(order?.oms_stage || "").trim().toLowerCase() as OmsStage;
  if (raw && SAFE_STAGE_MAP[raw]) return raw;

  const legacy = String(order?.status || "").trim().toLowerCase();
  if (legacy === "completed") return "completed";
  if (legacy === "delivered") return "delivered";
  if (legacy === "booked" || legacy === "sent" || legacy === "shipped") return "shipped";
  if (legacy === "cancelled") return "cancelled";
  if (legacy === "returned") return "returned";
  if (legacy === "on hold") return "on_hold";
  if (legacy === "confirmed") return "confirmed";
  if (legacy === "processing") return "processing";
  if (legacy === "ready to ship") return "ready_to_ship";
  return "new_order";
}

function safeNormalizePhone(raw: unknown): string {
  if (typeof OmsEngine.normalizePhoneNumber === "function") {
    return OmsEngine.normalizePhoneNumber(raw);
  }
  let digits = String(raw ?? "").replace(/\D/g, "");
  if (digits.startsWith("880") && digits.length === 13) {
    digits = "0" + digits.slice(3);
  } else if (digits.length === 10 && !digits.startsWith("0")) {
    digits = "0" + digits;
  }
  return digits;
}

const COURIER_OPTIONS = [
  "Steadfast",
  "Pathao",
  "REDX",
  "Paperfly",
  "Sundarban",
  "Manual Courier",
];

const PAYMENT_METHODS = [
  "COD",
  "bKash",
  "Nagad",
  "Rocket",
  "Bank Transfer",
  "Advance + COD",
];

const RISK_TAGS = ["", "VIP", "Trusted", "Watchlist", "High Risk", "Blocked"];

const GOLD_CARD =
  "bg-[#141619] border border-[#2a2e35] rounded-2xl shadow-xl";
const GOLD_SURFACE =
  "bg-[#1a1c20] border border-[#2b2f36] rounded-xl";
const GOLD_INPUT =
  "bg-[#1b1d21] border border-[#2f333a] rounded-xl px-3 py-2 text-xs text-gray-100 placeholder-gray-500 focus:outline-none focus:border-[#c8963e] transition";
const GOLD_BTN =
  "bg-[#d4a24c] hover:bg-[#c3913b] text-[#111315] font-bold transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed";

export default function AdminOrdersPage() {
  const { user } = useUser();
  const operatorName =
    user?.fullName ||
    user?.primaryEmailAddress?.emailAddress ||
    "Admin Operator";

  const [orders, setOrders] = useState<any[]>([]);
  const [activityLogs, setActivityLogs] = useState<any[]>([]);
  const [financialLedger, setFinancialLedger] = useState<any[]>([]);
  const [automationRules, setAutomationRules] = useState<any[]>([]);
  const [savedFilters, setSavedFilters] = useState<any[]>([]);
  const [products, setProducts] = useState<any[]>([]);

  const [loading, setLoading] = useState(true);
  const [actionBusy, setActionBusy] = useState(false);
  const [toast, setToast] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const [activeTab, setActiveTab] = useState<WorkspaceTab>("orders");
  const [stageFilter, setStageFilter] = useState<string>("all");
  const [searchTerm, setSearchTerm] = useState("");
  const [courierFilter, setCourierFilter] = useState("all");
  const [paymentFilter, setPaymentFilter] = useState("all");
  const [riskFilter, setRiskFilter] = useState("all");
  const [sourceFilter, setSourceFilter] = useState("all");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [showAdvancedFilters, setShowAdvancedFilters] = useState(false);
  const [includeDeleted, setIncludeDeleted] = useState(false);
  const [sortBy, setSortBy] = useState<
    "newest" | "oldest" | "amount_high" | "risk_high"
  >("newest");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);

  const [visibleCols, setVisibleCols] = useState({
    date: true,
    customer: true,
    phone: true,
    address: true,
    note: true,
    courier: true,
    amount: true,
    risk: true,
    stage: true,
  });
  const [showColMenu, setShowColMenu] = useState(false);

  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkStageTarget, setBulkStageTarget] = useState<OmsStage>("confirmed");
  const [bulkStaffName, setBulkStaffName] = useState("");
  const [printLang, setPrintLang] = useState<"bn" | "en">("bn");

  const [activeOrderId, setActiveOrderId] = useState<string | null>(null);
  const [drawerTab, setDrawerTab] = useState<DrawerTab>("overview");

  const [nextStageChoice, setNextStageChoice] = useState<OmsStage>("confirmed");
  const [autoVerifyConfirm, setAutoVerifyConfirm] = useState(true);
  const [reopenReason, setReopenReason] = useState("");
  const [stageReason, setStageReason] = useState("");
  const [failedReasonInput, setFailedReasonInput] = useState("");

  const [courierProviderInput, setCourierProviderInput] = useState("Steadfast");
  const [trackingIdInput, setTrackingIdInput] = useState("");
  const [courierChargeInput, setCourierChargeInput] = useState("0");

  const [ledgerEntryType, setLedgerEntryType] = useState<
    | "cod_settlement"
    | "advance_payment"
    | "partial_payment"
    | "courier_fee"
    | "return_fee"
    | "refund"
    | "adjustment"
  >("cod_settlement");
  const [ledgerAmountInput, setLedgerAmountInput] = useState("");
  const [ledgerMethodInput, setLedgerMethodInput] = useState("COD");
  const [ledgerRefInput, setLedgerRefInput] = useState("");
  const [ledgerReasonInput, setLedgerReasonInput] = useState("");

  const [riskTagInput, setRiskTagInput] = useState("");
  const [riskNotesInput, setRiskNotesInput] = useState("");
  const [verifyReasonInput, setVerifyReasonInput] = useState("");

  const [editNameInput, setEditNameInput] = useState("");
  const [editPhoneInput, setEditPhoneInput] = useState("");
  const [editAddressInput, setEditAddressInput] = useState("");
  const [editAmountInput, setEditAmountInput] = useState("");
  const [editNotesInput, setEditNotesInput] = useState("");
  const [editStaffInput, setEditStaffInput] = useState("");
  const [deleteReasonInput, setDeleteReasonInput] = useState("");

  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [newOrderForm, setNewOrderForm] = useState({
    name: "",
    number: "",
    address: "",
    district: "",
    thana: "",
    division: "",
    collection_amount: "",
    advance_paid: "0",
    delivery_charge: "120",
    payment_method: "COD",
    courier_provider: "Steadfast",
    order_source: "Manual / Phone",
    internal_notes: "",
    productId: "",
    quantity: "1",
  });

  const [presetNameInput, setPresetNameInput] = useState("");

  const showToast = useCallback((type: "success" | "error", text: string) => {
    setToast({ type, text });
    setTimeout(() => {
      setToast((prev) => (prev?.text === text ? null : prev));
    }, 4500);
  }, []);

  const loadWorkspace = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(
        `/api/oms?includeDeleted=${includeDeleted ? "true" : "false"}`,
        { cache: "no-store" },
      );
      const data = await res.json();
      if (res.ok && data.success) {
        setOrders(Array.isArray(data.orders) ? data.orders : []);
        setActivityLogs(Array.isArray(data.activityLogs) ? data.activityLogs : []);
        setFinancialLedger(
          Array.isArray(data.financialLedger) ? data.financialLedger : [],
        );
        setAutomationRules(
          Array.isArray(data.automationRules) ? data.automationRules : [],
        );
        setSavedFilters(Array.isArray(data.savedFilters) ? data.savedFilters : []);
        setProducts(Array.isArray(data.products) ? data.products : []);
      } else {
        const fallbackRes = await fetch("/api/save-order", { cache: "no-store" });
        const fallbackData = await fallbackRes.json();
        if (Array.isArray(fallbackData)) {
          setOrders(fallbackData);
        }
      }
    } catch (err) {
      console.error("OMS load error:", err);
      showToast("error", "OMS ডাটা লোড করতে সমস্যা হয়েছে।");
    } finally {
      setLoading(false);
    }
  }, [includeDeleted, showToast]);

  useEffect(() => {
    void loadWorkspace();
  }, [loadWorkspace]);

  const activeOrder = useMemo(
    () =>
      orders.find(
        (o) => String(o.order_id || o.id) === String(activeOrderId),
      ) || null,
    [orders, activeOrderId],
  );

  useEffect(() => {
    if (!activeOrder) return;
    const st = safeResolveOmsStage(activeOrder);
    const allowed = SAFE_STAGE_MAP[st]?.allowedNext || [];
    setNextStageChoice(allowed[0] || st);
    setCourierProviderInput(activeOrder.courier_provider || "Steadfast");
    setTrackingIdInput(activeOrder.tracking_id || "");
    setCourierChargeInput(String(activeOrder.courier_charge ?? 0));
    setLedgerAmountInput(
      String(
        activeOrder.expected_settlement ?? activeOrder.collection_amount ?? 0,
      ),
    );
    setLedgerMethodInput(activeOrder.payment_method || "COD");
    setLedgerRefInput(activeOrder.tracking_id || activeOrder.order_id || "");
    setRiskTagInput(activeOrder.manual_risk_tag || "");
    setRiskNotesInput(activeOrder.customer_review_notes || "");
    setEditNameInput(activeOrder.name || "");
    setEditPhoneInput(activeOrder.number || "");
    setEditAddressInput(activeOrder.address || "");
    setEditAmountInput(String(activeOrder.collection_amount ?? 0));
    setEditNotesInput(activeOrder.internal_notes || "");
    setEditStaffInput(activeOrder.assigned_staff || operatorName);
    setStageReason("");
    setFailedReasonInput("");
    setReopenReason("");
    setDeleteReasonInput("");
    setLedgerReasonInput("");
    setVerifyReasonInput("");
  }, [activeOrder, operatorName]);

  const callOmsAction = async (payload: Record<string, any>) => {
    setActionBusy(true);
    try {
      const res = await fetch("/api/oms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...payload,
          operator: payload.operator || operatorName,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        showToast("error", data.error || "অ্যাকশন সম্পন্ন করা যায়নি।");
        return { ok: false, data };
      }
      await loadWorkspace();
      return { ok: true, data };
    } catch (err: any) {
      showToast("error", err?.message || "সার্ভার ত্রুটি হয়েছে।");
      return { ok: false, data: null };
    } finally {
      setActionBusy(false);
    }
  };

  const handleQuickSteadfastBook = async (order: any) => {
    const oid = String(order.order_id || order.id || "");
    if (!oid) return;
    const res = await callOmsAction({
      action: "dispatch_courier",
      order_id: oid,
      courier_provider: "Steadfast",
      courier_charge: Number(order.courier_charge || 0),
      reason: "Quick Steadfast dispatch from OMS table",
    });
    if (res.ok) {
      showToast(
        "success",
        `Steadfast বুকিং সফল! Tracking ID: ${res.data?.consignmentId || "Generated"}`,
      );
    }
  };

  const metrics = useMemo(() => {
    const nonDeleted = orders.filter((o) => !o.is_deleted);
    let totalCollection = 0;
    let totalSettled = 0;
    let pendingSettlement = 0;
    let highRiskCount = 0;
    let longPendingCount = 0;
    const stageCounts: Record<string, number> = {};

    const now = Date.now();

    for (const o of nonDeleted) {
      const st = safeResolveOmsStage(o);
      stageCounts[st] = (stageCounts[st] || 0) + 1;

      const amt = Number(o.collection_amount || 0);
      const actualSet = Number(o.actual_settlement || 0);
      const expSet = Number(o.expected_settlement ?? amt);

      totalCollection += amt;
      totalSettled += actualSet;

      if (
        (st === "delivered" || st === "shipped" || st === "in_transit") &&
        o.settlement_status !== "settled"
      ) {
        pendingSettlement += Math.max(0, expSet - actualSet);
      }

      if (o.risk_level === "high" || o.risk_level === "critical") {
        highRiskCount++;
      }

      if (
        (st === "new_order" || st === "verification") &&
        o.created_at &&
        now - new Date(o.created_at).getTime() > 24 * 60 * 60 * 1000
      ) {
        longPendingCount++;
      }
    }

    const deliveredTotal =
      (stageCounts["delivered"] || 0) + (stageCounts["completed"] || 0);
    const closedTotal =
      deliveredTotal +
      (stageCounts["cancelled"] || 0) +
      (stageCounts["returned"] || 0);
    const deliverySuccessRate =
      closedTotal > 0 ? Math.round((deliveredTotal / closedTotal) * 100) : 0;

    return {
      totalOrders: nonDeleted.length,
      stageCounts,
      totalCollection,
      totalSettled,
      pendingSettlement,
      highRiskCount,
      longPendingCount,
      deliverySuccessRate,
    };
  }, [orders]);

  const filteredOrders = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();

    const list = orders.filter((o) => {
      const st = safeResolveOmsStage(o);

      if (stageFilter !== "all" && st !== stageFilter) return false;
      if (
        courierFilter !== "all" &&
        String(o.courier_provider || "Steadfast") !== courierFilter
      ) {
        return false;
      }
      if (
        paymentFilter !== "all" &&
        String(o.payment_status || "unpaid") !== paymentFilter
      ) {
        return false;
      }
      if (riskFilter !== "all" && String(o.risk_level || "low") !== riskFilter) {
        return false;
      }
      if (
        sourceFilter !== "all" &&
        String(o.order_source || o.utm_source || "Website") !== sourceFilter
      ) {
        return false;
      }

      if (dateFrom && o.created_at) {
        if (new Date(o.created_at) < new Date(`${dateFrom}T00:00:00`)) {
          return false;
        }
      }
      if (dateTo && o.created_at) {
        if (new Date(o.created_at) > new Date(`${dateTo}T23:59:59`)) {
          return false;
        }
      }

      if (!q) return true;
      const oid = String(o.order_id || o.id || "").toLowerCase();
      const name = String(o.name || "").toLowerCase();
      const phone = String(o.number || "").toLowerCase();
      const addr = String(o.address || "").toLowerCase();
      const track = String(o.tracking_id || "").toLowerCase();

      return (
        oid.includes(q) ||
        name.includes(q) ||
        phone.includes(q) ||
        addr.includes(q) ||
        track.includes(q)
      );
    });

    return list.sort((a, b) => {
      if (sortBy === "oldest") return Number(a.id || 0) - Number(b.id || 0);
      if (sortBy === "amount_high")
        return (
          Number(b.collection_amount || 0) - Number(a.collection_amount || 0)
        );
      if (sortBy === "risk_high")
        return Number(b.risk_score || 0) - Number(a.risk_score || 0);
      return Number(b.id || 0) - Number(a.id || 0);
    });
  }, [
    orders,
    stageFilter,
    courierFilter,
    paymentFilter,
    riskFilter,
    sourceFilter,
    dateFrom,
    dateTo,
    searchTerm,
    sortBy,
  ]);

  const totalPages = Math.max(1, Math.ceil(filteredOrders.length / pageSize));
  const paginatedOrders = useMemo(() => {
    const start = (page - 1) * pageSize;
    return filteredOrders.slice(start, start + pageSize);
  }, [filteredOrders, page, pageSize]);

  const toggleSelectOrder = (oid: string) => {
    setSelectedIds((prev) =>
      prev.includes(oid) ? prev.filter((x) => x !== oid) : [...prev, oid],
    );
  };

  const toggleSelectAllPage = () => {
    const pageIds = paginatedOrders.map((o) => String(o.order_id || o.id));
    const allSelected =
      pageIds.length > 0 && pageIds.every((id) => selectedIds.includes(id));
    if (allSelected) {
      setSelectedIds((prev) => prev.filter((id) => !pageIds.includes(id)));
    } else {
      setSelectedIds((prev) => Array.from(new Set([...prev, ...pageIds])));
    }
  };

  const analyticsData = useMemo(() => {
    const byCourier: Record<
      string,
      { orders: number; delivered: number; returned: number; cod: number }
    > = {};
    const byDistrict: Record<string, { orders: number; revenue: number }> = {};
    const bySource: Record<string, { orders: number; revenue: number }> = {};

    for (const o of orders.filter((x) => !x.is_deleted)) {
      const c = String(o.courier_provider || "Steadfast");
      const st = safeResolveOmsStage(o);
      const amt = Number(o.collection_amount || 0);

      if (!byCourier[c]) {
        byCourier[c] = { orders: 0, delivered: 0, returned: 0, cod: 0 };
      }
      byCourier[c].orders++;
      byCourier[c].cod += amt;
      if (st === "delivered" || st === "completed") byCourier[c].delivered++;
      if (st === "returned" || st === "delivery_failed") byCourier[c].returned++;

      const dist =
        String(o.district || "").trim() ||
        String(o.address || "")
          .split(",")
          .pop()
          ?.trim() ||
        "Unspecified";
      if (!byDistrict[dist]) byDistrict[dist] = { orders: 0, revenue: 0 };
      byDistrict[dist].orders++;
      byDistrict[dist].revenue += amt;

      const src = String(o.order_source || o.utm_source || "Website");
      if (!bySource[src]) bySource[src] = { orders: 0, revenue: 0 };
      bySource[src].orders++;
      bySource[src].revenue += amt;
    }

    return {
      couriers: Object.entries(byCourier).map(([name, stats]) => ({
        name,
        ...stats,
        successRate:
          stats.orders > 0
            ? Math.round((stats.delivered / stats.orders) * 100)
            : 0,
      })),
      districts: Object.entries(byDistrict)
        .map(([name, stats]) => ({ name, ...stats }))
        .sort((a, b) => b.revenue - a.revenue)
        .slice(0, 8),
      sources: Object.entries(bySource)
        .map(([name, stats]) => ({ name, ...stats }))
        .sort((a, b) => b.orders - a.orders),
    };
  }, [orders]);

  return (
    <div className="space-y-6 max-w-[1440px] mx-auto font-sans text-gray-200">
      {toast && (
        <div
          className={`fixed bottom-5 right-5 z-[100] px-4 py-3 rounded-xl border shadow-2xl text-xs font-bold flex items-center gap-2.5 ${
            toast.type === "success"
              ? "bg-[#141619] border-emerald-500/40 text-emerald-400"
              : "bg-[#141619] border-rose-500/40 text-rose-400"
          }`}
        >
          {toast.type === "success" ? (
            <CheckCircle2 size={16} />
          ) : (
            <AlertTriangle size={16} />
          )}
          <span>{toast.text}</span>
          <button
            onClick={() => setToast(null)}
            className="ml-2 text-gray-400 hover:text-white cursor-pointer"
          >
            <X size={14} />
          </button>
        </div>
      )}

      <div
        className={`${GOLD_CARD} p-5 sm:p-6 flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4`}
      >
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#e0b056] bg-[#d4a24c]/10 px-3 py-1 rounded-full border border-[#d4a24c]/30">
              Duo Corner Smart OMS v3.0
            </span>
            {metrics.longPendingCount > 0 && (
              <span className="text-[11px] font-bold text-amber-300 bg-amber-500/10 px-2.5 py-1 rounded-full border border-amber-500/30">
                ⏰ {metrics.longPendingCount}টি অর্ডার ২৪+ ঘণ্টা পেন্ডিং
              </span>
            )}
            {metrics.highRiskCount > 0 && (
              <span className="text-[11px] font-bold text-rose-300 bg-rose-500/10 px-2.5 py-1 rounded-full border border-rose-500/30">
                ⚠️ {metrics.highRiskCount}টি High-Risk অর্ডার
              </span>
            )}
          </div>
          <h1 className="text-xl sm:text-2xl font-black text-white mt-2 flex items-center gap-2.5">
            <ShoppingCart className="text-[#d4a24c]" size={24} />
            Order & Processing Management System
          </h1>
          <p className="text-xs text-gray-400 mt-1">
            ভেরিফিকেশন, ফ্রড রিস্ক স্কোর, কুরিয়ার ডিসপ্যাচ, COD সেটেলমেন্ট লেজার, স্টক রিজার্ভেশন এবং ইনভয়েস প্রিন্ট।
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={printLang}
            onChange={(e) => setPrintLang(e.target.value as "bn" | "en")}
            className={GOLD_INPUT}
            title="Invoice Language"
          >
            <option value="bn">🇧🇩 বাংলা ইনভয়েস</option>
            <option value="en">🇬🇧 English Invoice</option>
          </select>

          <button
            onClick={() =>
              openPrintableDocuments(filteredOrders, "summary", printLang)
            }
            className="flex items-center gap-1.5 bg-[#1b1d21] hover:bg-[#242830] text-[#e0b056] border border-[#2f333a] px-3.5 py-2 rounded-xl text-xs font-bold transition cursor-pointer"
          >
            <Printer size={15} /> Print Summary
          </button>

          <button
            onClick={() => exportOrdersToCSV(filteredOrders, "duo-corner-oms")}
            className="flex items-center gap-1.5 bg-[#1b1d21] hover:bg-[#242830] text-emerald-400 border border-[#2f333a] px-3.5 py-2 rounded-xl text-xs font-bold transition cursor-pointer"
          >
            <FileSpreadsheet size={15} /> Export CSV/Excel
          </button>

          <button
            onClick={() => setCreateModalOpen(true)}
            className={`flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs ${GOLD_BTN}`}
          >
            <Plus size={15} /> New Order
          </button>

          <button
            onClick={() => void loadWorkspace()}
            className="flex items-center gap-1.5 bg-[#1b1d21] hover:bg-[#242830] text-white border border-[#2f333a] px-3.5 py-2 rounded-xl text-xs font-bold transition cursor-pointer"
          >
            <RefreshCw size={15} className={loading ? "animate-spin" : ""} />{" "}
            Sync
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3.5">
        <div className={`${GOLD_CARD} p-4`}>
          <p className="text-[11px] font-semibold text-gray-400">Total Orders</p>
          <p className="text-xl font-black text-white mt-1">
            {metrics.totalOrders}
          </p>
          <p className="text-[11px] text-[#d4a24c] mt-1">
            Success Rate: {metrics.deliverySuccessRate}%
          </p>
        </div>

        <div className={`${GOLD_CARD} p-4`}>
          <p className="text-[11px] font-semibold text-gray-400">
            New / Verification
          </p>
          <p className="text-xl font-black text-amber-400 mt-1">
            {(metrics.stageCounts["new_order"] || 0) +
              (metrics.stageCounts["verification"] || 0)}
          </p>
          <p className="text-[11px] text-gray-400 mt-1">
            Confirmed: {metrics.stageCounts["confirmed"] || 0}
          </p>
        </div>

        <div className={`${GOLD_CARD} p-4`}>
          <p className="text-[11px] font-semibold text-gray-400">
            Shipped / In Transit
          </p>
          <p className="text-xl font-black text-sky-400 mt-1">
            {(metrics.stageCounts["shipped"] || 0) +
              (metrics.stageCounts["in_transit"] || 0)}
          </p>
          <p className="text-[11px] text-gray-400 mt-1">
            Ready: {metrics.stageCounts["ready_to_ship"] || 0}
          </p>
        </div>

        <div className={`${GOLD_CARD} p-4`}>
          <p className="text-[11px] font-semibold text-gray-400">
            Delivered / Settled
          </p>
          <p className="text-xl font-black text-emerald-400 mt-1">
            {(metrics.stageCounts["delivered"] || 0) +
              (metrics.stageCounts["completed"] || 0)}
          </p>
          <p className="text-[11px] text-gray-400 mt-1">
            Return/Cancel:{" "}
            {(metrics.stageCounts["returned"] || 0) +
              (metrics.stageCounts["cancelled"] || 0)}
          </p>
        </div>

        <div className={`${GOLD_CARD} p-4`}>
          <p className="text-[11px] font-semibold text-gray-400">
            Total Collection
          </p>
          <p className="text-xl font-black text-[#e0b056] mt-1">
            ৳{metrics.totalCollection.toLocaleString()}
          </p>
          <p className="text-[11px] text-emerald-400 mt-1">
            Settled: ৳{metrics.totalSettled.toLocaleString()}
          </p>
        </div>

        <div className={`${GOLD_CARD} p-4`}>
          <p className="text-[11px] font-semibold text-gray-400">
            Pending COD / Risk
          </p>
          <p className="text-xl font-black text-rose-400 mt-1">
            ৳{metrics.pendingSettlement.toLocaleString()}
          </p>
          <p className="text-[11px] text-rose-300 mt-1">
            High Risk: {metrics.highRiskCount} orders
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 border-b border-[#262a30] pb-3">
        {[
          { id: "orders", label: "Orders Workspace", icon: ShoppingCart },
          { id: "analytics", label: "Reports & Analytics", icon: BarChart3 },
          { id: "automation", label: "Automation Rules", icon: Zap },
          { id: "audit_ledger", label: "Audit Trail & COD Ledger", icon: History },
        ].map((t) => {
          const Icon = t.icon;
          const active = activeTab === t.id;
          return (
            <button
              key={t.id}
              onClick={() => setActiveTab(t.id as WorkspaceTab)}
              className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                active
                  ? "bg-[#d4a24c] text-[#111315] shadow-md"
                  : "bg-[#141619] text-gray-300 hover:bg-[#1c1f24] border border-[#2a2e35]"
              }`}
            >
              <Icon size={15} />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {activeTab === "orders" && (
        <div className="space-y-4">
          <div className={`${GOLD_CARD} p-3.5 flex flex-wrap items-center gap-1.5`}>
            <button
              onClick={() => {
                setStageFilter("all");
                setPage(1);
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                stageFilter === "all"
                  ? "bg-[#d4a24c] text-[#111315]"
                  : "bg-[#1b1d21] text-gray-300 hover:bg-[#252830]"
              }`}
            >
              All ({orders.length})
            </button>
            {SAFE_STAGE_LIST.map((st) => {
              const cnt = metrics.stageCounts[st.key] || 0;
              return (
                <button
                  key={st.key}
                  onClick={() => {
                    setStageFilter(st.key);
                    setPage(1);
                  }}
                  className={`px-3 py-1.5 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                    stageFilter === st.key
                      ? "bg-[#d4a24c] text-[#111315]"
                      : "bg-[#1b1d21] text-gray-300 hover:bg-[#252830]"
                  }`}
                >
                  {st.label} ({cnt})
                </button>
              );
            })}
          </div>

          <div className={`${GOLD_CARD} p-4 space-y-3`}>
            <div className="flex flex-col md:flex-row justify-between items-stretch md:items-center gap-3">
              <div className="relative flex-1 max-w-md">
                <Search
                  className="absolute left-3.5 top-2.5 text-gray-500"
                  size={15}
                />
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => {
                    setSearchTerm(e.target.value);
                    setPage(1);
                  }}
                  placeholder="Order ID, কাস্টমার নাম, ফোন, ঠিকানা বা Tracking ID খুঁজুন..."
                  className={`${GOLD_INPUT} pl-10 w-full`}
                />
              </div>

              <div className="flex flex-wrap items-center gap-2 relative">
                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as any)}
                  className={GOLD_INPUT}
                >
                  <option value="newest">Sort: Newest First</option>
                  <option value="oldest">Sort: Oldest First</option>
                  <option value="amount_high">Sort: Highest Amount</option>
                  <option value="risk_high">Sort: Highest Risk</option>
                </select>

                <button
                  onClick={() => setShowAdvancedFilters(!showAdvancedFilters)}
                  className="flex items-center gap-1.5 bg-[#1b1d21] hover:bg-[#252830] text-gray-200 border border-[#2f333a] px-3 py-2 rounded-xl text-xs font-bold transition cursor-pointer"
                >
                  <SlidersHorizontal size={14} className="text-[#d4a24c]" />{" "}
                  Filters
                </button>

                <button
                  onClick={() => setShowColMenu(!showColMenu)}
                  className="flex items-center gap-1.5 bg-[#1b1d21] hover:bg-[#252830] text-gray-200 border border-[#2f333a] px-3 py-2 rounded-xl text-xs font-bold transition cursor-pointer"
                >
                  <Eye size={14} className="text-[#d4a24c]" /> Columns
                </button>

                {showColMenu && (
                  <div className="absolute right-0 top-11 z-40 w-48 bg-[#141619] border border-[#2f333a] rounded-xl p-3 shadow-2xl space-y-2 text-xs">
                    <div className="font-bold text-[#e0b056] pb-1 border-b border-[#262a30]">
                      Visible Columns
                    </div>
                    {(
                      Object.keys(visibleCols) as Array<keyof typeof visibleCols>
                    ).map((col) => (
                      <label
                        key={col}
                        className="flex items-center justify-between cursor-pointer"
                      >
                        <span className="capitalize">{col}</span>
                        <input
                          type="checkbox"
                          checked={visibleCols[col]}
                          onChange={() =>
                            setVisibleCols((prev) => ({
                              ...prev,
                              [col]: !prev[col],
                            }))
                          }
                          className="accent-[#d4a24c]"
                        />
                      </label>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {showAdvancedFilters && (
              <div className="pt-3 border-t border-[#262a30] grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
                <select
                  value={courierFilter}
                  onChange={(e) => setCourierFilter(e.target.value)}
                  className={GOLD_INPUT}
                >
                  <option value="all">All Couriers</option>
                  {COURIER_OPTIONS.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>

                <select
                  value={paymentFilter}
                  onChange={(e) => setPaymentFilter(e.target.value)}
                  className={GOLD_INPUT}
                >
                  <option value="all">Payment: All</option>
                  <option value="unpaid">Unpaid (COD)</option>
                  <option value="partial">Partial Paid</option>
                  <option value="paid">Paid / Settled</option>
                  <option value="refunded">Refunded</option>
                </select>

                <select
                  value={riskFilter}
                  onChange={(e) => setRiskFilter(e.target.value)}
                  className={GOLD_INPUT}
                >
                  <option value="all">Risk: All</option>
                  <option value="low">Low Risk</option>
                  <option value="medium">Medium Risk</option>
                  <option value="high">High Risk</option>
                  <option value="critical">Critical Risk</option>
                </select>

                <select
                  value={sourceFilter}
                  onChange={(e) => setSourceFilter(e.target.value)}
                  className={GOLD_INPUT}
                >
                  <option value="all">Source: All</option>
                  <option value="Website">Website</option>
                  <option value="Direct">Direct</option>
                  <option value="Manual / Phone">Manual / Phone</option>
                  <option value="Facebook">Facebook</option>
                  <option value="TikTok">TikTok</option>
                </select>

                <input
                  type="date"
                  value={dateFrom}
                  onChange={(e) => setDateFrom(e.target.value)}
                  className={GOLD_INPUT}
                  title="From Date"
                />

                <input
                  type="date"
                  value={dateTo}
                  onChange={(e) => setDateTo(e.target.value)}
                  className={GOLD_INPUT}
                  title="To Date"
                />
              </div>
            )}

            <div className="pt-2 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-gray-400 flex items-center gap-1">
                  <Bookmark size={12} className="text-[#d4a24c]" /> Presets:
                </span>
                {savedFilters.map((f) => (
                  <button
                    key={f.id}
                    onClick={() => {
                      const p = f.filter_payload || {};
                      if (p.stageFilter) setStageFilter(p.stageFilter);
                      if (p.courierFilter) setCourierFilter(p.courierFilter);
                      if (p.riskFilter) setRiskFilter(p.riskFilter);
                      if (p.searchTerm !== undefined) setSearchTerm(p.searchTerm);
                    }}
                    className="px-2.5 py-1 rounded-lg bg-[#1b1d21] hover:bg-[#262a32] text-[#e0b056] border border-[#2f333a] text-[11px] font-semibold cursor-pointer"
                  >
                    {f.name}
                  </button>
                ))}
                <input
                  type="text"
                  value={presetNameInput}
                  onChange={(e) => setPresetNameInput(e.target.value)}
                  placeholder="Preset name..."
                  className="bg-[#1b1d21] border border-[#2f333a] rounded-lg px-2.5 py-1 text-[11px] text-white w-28"
                />
                <button
                  onClick={async () => {
                    if (!presetNameInput.trim()) return;
                    await callOmsAction({
                      action: "save_filter_preset",
                      name: presetNameInput.trim(),
                      filter_payload: {
                        stageFilter,
                        courierFilter,
                        riskFilter,
                        searchTerm,
                      },
                    });
                    setPresetNameInput("");
                    showToast("success", "ফিল্টার প্রিসেট সংরক্ষিত হয়েছে।");
                  }}
                  className="px-2.5 py-1 rounded-lg bg-[#d4a24c]/15 text-[#e0b056] border border-[#d4a24c]/30 text-[11px] font-bold cursor-pointer"
                >
                  + Save
                </button>
              </div>

              <label className="flex items-center gap-1.5 text-gray-400 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeDeleted}
                  onChange={(e) => setIncludeDeleted(e.target.checked)}
                  className="accent-[#d4a24c]"
                />
                <span>Show Soft-Deleted Orders</span>
              </label>
            </div>
          </div>

          {selectedIds.length > 0 && (
            <div className="bg-[#1f1c14] border border-[#d4a24c] rounded-2xl p-3.5 flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs font-bold text-[#e0b056]">
                {selectedIds.length}টি অর্ডার সিলেক্ট করা হয়েছে
              </div>

              <div className="flex flex-wrap items-center gap-2 text-xs">
                <button
                  disabled={actionBusy}
                  onClick={async () => {
                    await callOmsAction({
                      action: "bulk_action",
                      order_ids: selectedIds,
                      bulk_type: "verify",
                      reason: "Bulk phone verification",
                    });
                    setSelectedIds([]);
                    showToast(
                      "success",
                      "সিলেক্টেড অর্ডারগুলো ভেরিফাই করা হয়েছে।",
                    );
                  }}
                  className="px-3 py-1.5 rounded-lg bg-emerald-600/20 text-emerald-300 border border-emerald-500/30 font-bold cursor-pointer"
                >
                  ✓ Bulk Verify
                </button>

                <select
                  value={bulkStageTarget}
                  onChange={(e) =>
                    setBulkStageTarget(e.target.value as OmsStage)
                  }
                  className={GOLD_INPUT}
                >
                  {SAFE_STAGE_LIST.map((st) => (
                    <option key={st.key} value={st.key}>
                      Move to: {st.label}
                    </option>
                  ))}
                </select>

                <button
                  disabled={actionBusy}
                  onClick={async () => {
                    const res = await callOmsAction({
                      action: "bulk_action",
                      order_ids: selectedIds,
                      bulk_type: "change_stage",
                      stage: bulkStageTarget,
                      auto_verify_on_confirm: true,
                      reason: `Bulk move to ${bulkStageTarget}`,
                    });
                    if (res.ok) {
                      setSelectedIds([]);
                      showToast(
                        "success",
                        `${res.data?.processedCount || 0}টি অর্ডার আপডেট হয়েছে।`,
                      );
                    }
                  }}
                  className={`px-3 py-1.5 rounded-lg ${GOLD_BTN}`}
                >
                  Apply Stage
                </button>

                <input
                  type="text"
                  value={bulkStaffName}
                  onChange={(e) => setBulkStaffName(e.target.value)}
                  placeholder="Staff name..."
                  className="bg-[#141619] border border-[#2f333a] rounded-lg px-2.5 py-1.5 text-xs text-white w-28"
                />
                <button
                  disabled={actionBusy}
                  onClick={async () => {
                    await callOmsAction({
                      action: "bulk_action",
                      order_ids: selectedIds,
                      bulk_type: "assign_staff",
                      assigned_staff: bulkStaffName || operatorName,
                    });
                    setSelectedIds([]);
                    showToast("success", "স্টাফ অ্যাসাইন সম্পন্ন হয়েছে।");
                  }}
                  className="px-3 py-1.5 rounded-lg bg-[#141619] text-gray-200 border border-[#2f333a] font-bold cursor-pointer"
                >
                  Assign Staff
                </button>

                <button
                  onClick={() => {
                    const chosen = orders.filter((o) =>
                      selectedIds.includes(String(o.order_id || o.id)),
                    );
                    openPrintableDocuments(chosen, "invoice", printLang);
                  }}
                  className="px-3 py-1.5 rounded-lg bg-[#141619] text-[#e0b056] border border-[#d4a24c]/40 font-bold cursor-pointer"
                >
                  🖨️ Bulk Invoices
                </button>

                <button
                  onClick={() => {
                    const chosen = orders.filter((o) =>
                      selectedIds.includes(String(o.order_id || o.id)),
                    );
                    openPrintableDocuments(chosen, "courier_sheet", printLang);
                  }}
                  className="px-3 py-1.5 rounded-lg bg-[#141619] text-sky-300 border border-sky-500/30 font-bold cursor-pointer"
                >
                  📋 Courier Sheet
                </button>
              </div>
            </div>
          )}

          <div className={`${GOLD_CARD} overflow-hidden`}>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-[#1a1c20] text-[#e0b056] text-[11px] uppercase tracking-wider border-b border-[#2a2e35]">
                    <th className="p-3.5 w-10">
                      <input
                        type="checkbox"
                        checked={
                          paginatedOrders.length > 0 &&
                          paginatedOrders.every((o) =>
                            selectedIds.includes(String(o.order_id || o.id)),
                          )
                        }
                        onChange={toggleSelectAllPage}
                        className="accent-[#d4a24c] cursor-pointer"
                      />
                    </th>
                    <th className="p-3.5 font-bold">Order ID</th>
                    {visibleCols.date && <th className="p-3.5 font-bold">Date</th>}
                    {visibleCols.customer && (
                      <th className="p-3.5 font-bold">Customer & Verify</th>
                    )}
                    {visibleCols.phone && (
                      <th className="p-3.5 font-bold">Phone</th>
                    )}
                    {visibleCols.address && (
                      <th className="p-3.5 font-bold">Address</th>
                    )}
                    {visibleCols.note && (
                      <th className="p-3.5 font-bold">Customer Note</th>
                    )}
                    {visibleCols.courier && (
                      <th className="p-3.5 font-bold">Courier & Tracking</th>
                    )}
                    {visibleCols.amount && (
                      <th className="p-3.5 font-bold">Collection & COD</th>
                    )}
                    {visibleCols.risk && <th className="p-3.5 font-bold">Risk</th>}
                    {visibleCols.stage && <th className="p-3.5 font-bold">Stage</th>}
                    <th className="p-3.5 font-bold text-center">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#22262c] text-xs">
                  {loading ? (
                    <tr>
                      <td
                        colSpan={12}
                        className="text-center py-12 text-gray-400"
                      >
                        <div className="w-8 h-8 mx-auto mb-2 border-2 border-[#d4a24c]/20 border-t-[#d4a24c] rounded-full animate-spin" />
                        OMS ডাটা লোড হচ্ছে...
                      </td>
                    </tr>
                  ) : paginatedOrders.length === 0 ? (
                    <tr>
                      <td
                        colSpan={12}
                        className="text-center py-12 text-gray-400"
                      >
                        কোনো অর্ডার পাওয়া যায়নি।
                      </td>
                    </tr>
                  ) : (
                    paginatedOrders.map((order, idx) => {
                      const oid = String(
                        order.order_id || order.id || `ORD-${idx + 1}`,
                      );
                      const stageKey = safeResolveOmsStage(order);
                      const stageMeta = SAFE_STAGE_MAP[stageKey];
                      const isSelected = selectedIds.includes(oid);
                      const alreadyBooked = Boolean(order.tracking_id);
                      const riskScore = Number(order.risk_score ?? 15);

                      return (
                        <tr
                          key={String(order.id ?? `${oid}-${idx}`)}
                          className={`hover:bg-[#1a1d23] transition ${
                            order.is_deleted ? "opacity-50 line-through" : ""
                          } ${activeOrderId === oid ? "bg-[#1f1c14]/70" : ""}`}
                        >
                          <td className="p-3.5">
                            <input
                              type="checkbox"
                              checked={isSelected}
                              onChange={() => toggleSelectOrder(oid)}
                              className="accent-[#d4a24c] cursor-pointer"
                            />
                          </td>

                          <td className="p-3.5 font-mono font-bold text-[#e0b056]">
                            <button
                              onClick={() => {
                                setActiveOrderId(oid);
                                setDrawerTab("overview");
                              }}
                              className="hover:underline cursor-pointer text-left"
                            >
                              {oid}
                            </button>
                            <div className="text-[10px] text-gray-400 font-sans font-normal">
                              {order.order_source ||
                                order.utm_source ||
                                "Website"}
                            </div>
                          </td>

                          {visibleCols.date && (
                            <td className="p-3.5 text-gray-400 text-[11px]">
                              {order.created_at
                                ? new Date(order.created_at).toLocaleDateString()
                                : order.date || "N/A"}
                            </td>
                          )}

                          {visibleCols.customer && (
                            <td className="p-3.5">
                              <div className="font-bold text-white flex items-center gap-1.5">
                                <span>{order.name || "Unknown"}</span>
                                {order.is_verified ? (
                                  <span
                                    title={`Verified by ${order.verified_by || "Admin"}`}
                                    className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30"
                                  >
                                    ✓ Verified
                                  </span>
                                ) : (
                                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30">
                                    Unverified
                                  </span>
                                )}
                              </div>
                            </td>
                          )}

                          {visibleCols.phone && (
                            <td className="p-3.5">
                              <div className="flex items-center flex-wrap gap-1">
                                <span className="text-xs text-cyan-400 font-mono">
                                  {order.number || "No Number"}
                                </span>
                                {order.number && (
                                  <CustomerRiskBadge phone={order.number} />
                                )}
                              </div>
                            </td>
                          )}

                          {visibleCols.address && (
                            <td className="p-3.5 text-gray-300 max-w-[220px] truncate">
                              {order.address || "N/A"}
                            </td>
                          )}

                          {visibleCols.note && (
                            <td className="p-3.5 max-w-[220px]">
                              {order.note ? (
                                <div
                                  title={String(order.note)}
                                  className="text-[11px] text-amber-200 bg-amber-500/10 border border-amber-500/25 rounded-lg px-2 py-1 whitespace-normal break-words line-clamp-3"
                                >
                                  {order.note}
                                </div>
                              ) : (
                                <span className="text-gray-600">—</span>
                              )}
                            </td>
                          )}

                          {visibleCols.courier && (
                            <td className="p-3.5">
                              <div className="font-semibold text-white">
                                {order.courier_provider || "Steadfast"}
                              </div>
                              <div className="font-mono text-[11px] text-cyan-400">
                                {order.tracking_id || "Not Booked"}
                              </div>
                            </td>
                          )}

                          {visibleCols.amount && (
                            <td className="p-3.5">
                              <div className="font-bold text-emerald-400 text-sm">
                                ৳
                                {Number(
                                  order.collection_amount || 0,
                                ).toLocaleString()}
                              </div>
                              <div className="text-[10px] text-gray-400">
                                Settle:{" "}
                                <span
                                  className={
                                    order.settlement_status === "settled"
                                      ? "text-emerald-400 font-bold"
                                      : "text-amber-400"
                                  }
                                >
                                  {order.settlement_status === "settled"
                                    ? `৳${Number(order.actual_settlement || 0).toLocaleString()} Paid`
                                    : "Pending"}
                                </span>
                              </div>
                            </td>
                          )}

                          {visibleCols.risk && (
                            <td className="p-3.5">
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                                  riskScore >= 70
                                    ? "bg-rose-500/15 text-rose-300 border-rose-500/30"
                                    : riskScore >= 40
                                      ? "bg-amber-500/15 text-amber-300 border-amber-500/30"
                                      : "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
                                }`}
                              >
                                {riskScore}% ({order.risk_level || "low"})
                              </span>
                            </td>
                          )}

                          {visibleCols.stage && (
                            <td className="p-3.5">
                              <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-[#d4a24c]/15 text-[#e0b056] border border-[#d4a24c]/30 whitespace-nowrap">
                                {stageMeta?.label ||
                                  order.status ||
                                  "New Order"}
                              </span>
                            </td>
                          )}

                          <td className="p-3.5 text-center">
                            <div className="inline-flex items-center justify-center gap-1.5">
                              <button
                                disabled={
                                  actionBusy ||
                                  alreadyBooked ||
                                  stageKey === "cancelled"
                                }
                                onClick={() => void handleQuickSteadfastBook(order)}
                                className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition ${
                                  alreadyBooked
                                    ? "bg-emerald-600/15 text-emerald-400 border border-emerald-500/25 cursor-not-allowed"
                                    : "bg-[#d4a24c] hover:bg-[#c3913b] text-[#111315] cursor-pointer"
                                }`}
                              >
                                {alreadyBooked ? "✅ Booked" : "🚚 Steadfast"}
                              </button>

                              <button
                                onClick={() => {
                                  setActiveOrderId(oid);
                                  setDrawerTab("overview");
                                }}
                                className="px-2.5 py-1.5 rounded-lg bg-[#1b1d21] hover:bg-[#262a32] text-white border border-[#2f333a] text-[11px] font-bold cursor-pointer"
                              >
                                Manage
                              </button>

                              <button
                                onClick={() =>
                                  openPrintableDocuments(
                                    [order],
                                    "invoice",
                                    printLang,
                                  )
                                }
                                title="Print Invoice"
                                className="p-1.5 rounded-lg bg-[#1b1d21] hover:bg-[#262a32] text-[#e0b056] border border-[#2f333a] cursor-pointer"
                              >
                                <Printer size={14} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            <div className="p-3.5 bg-[#1a1c20] border-t border-[#2a2e35] flex flex-wrap items-center justify-between gap-3 text-xs text-gray-400">
              <div>
                Showing{" "}
                <strong className="text-white">{paginatedOrders.length}</strong>{" "}
                of <strong className="text-white">{filteredOrders.length}</strong>{" "}
                orders
              </div>

              <div className="flex items-center gap-2">
                <select
                  value={pageSize}
                  onChange={(e) => {
                    setPageSize(Number(e.target.value));
                    setPage(1);
                  }}
                  className={GOLD_INPUT}
                >
                  <option value={15}>15 / page</option>
                  <option value={30}>30 / page</option>
                  <option value={50}>50 / page</option>
                </select>

                <button
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="px-3 py-1.5 rounded-lg bg-[#141619] border border-[#2f333a] text-white disabled:opacity-40 cursor-pointer"
                >
                  Prev
                </button>
                <span className="font-bold text-[#e0b056]">
                  Page {page} / {totalPages}
                </span>
                <button
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="px-3 py-1.5 rounded-lg bg-[#141619] border border-[#2f333a] text-white disabled:opacity-40 cursor-pointer"
                >
                  Next
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {activeTab === "analytics" && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className={`${GOLD_CARD} p-5`}>
            <h3 className="text-sm font-black text-[#e0b056] mb-3">
              Courier Performance Report
            </h3>
            <div className="space-y-2.5 text-xs">
              {analyticsData.couriers.map((c) => (
                <div
                  key={c.name}
                  className={`${GOLD_SURFACE} p-3 flex items-center justify-between`}
                >
                  <div>
                    <div className="font-bold text-white">{c.name}</div>
                    <div className="text-[11px] text-gray-400">
                      Orders: {c.orders} • Delivered: {c.delivered} •
                      Return/Fail: {c.returned}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="font-bold text-emerald-400">
                      {c.successRate}% Success
                    </div>
                    <div className="text-[11px] text-[#e0b056]">
                      ৳{c.cod.toLocaleString()}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className={`${GOLD_CARD} p-5`}>
            <h3 className="text-sm font-black text-[#e0b056] mb-3">
              Top District-Wise Orders
            </h3>
            <div className="space-y-2.5 text-xs">
              {analyticsData.districts.map((d) => (
                <div
                  key={d.name}
                  className={`${GOLD_SURFACE} p-3 flex items-center justify-between`}
                >
                  <span className="font-bold text-white">{d.name}</span>
                  <span className="text-gray-300">{d.orders} orders</span>
                  <span className="font-bold text-emerald-400">
                    ৳{d.revenue.toLocaleString()}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className={`${GOLD_CARD} p-5`}>
            <h3 className="text-sm font-black text-[#e0b056] mb-3">
              Order Source & Channel Breakdown
            </h3>
            <div className="space-y-2.5 text-xs">
              {analyticsData.sources.map((s) => (
                <div
                  key={s.name}
                  className={`${GOLD_SURFACE} p-3 flex items-center justify-between`}
                >
                  <span className="font-bold text-white">{s.name}</span>
                  <span className="text-gray-300">{s.orders} orders</span>
                  <span className="font-bold text-[#e0b056]">
                    ৳{s.revenue.toLocaleString()}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {activeTab === "automation" && (
        <div className={`${GOLD_CARD} p-5 space-y-3`}>
          <div className="flex items-center justify-between border-b border-[#2a2e35] pb-3">
            <div>
              <h3 className="text-sm font-black text-white flex items-center gap-2">
                <Zap className="text-[#d4a24c]" size={16} /> OMS Automation
                Rules (Idempotent & Audited)
              </h3>
              <p className="text-xs text-gray-400">
                প্রতিটি অটোমেশন রুল অন/অফ করতে পারবেন এবং প্রতিটি ট্রিগার অডিট লগে রেকর্ড হয়।
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {automationRules.map((rule) => (
              <div
                key={rule.rule_key}
                className={`${GOLD_SURFACE} p-4 flex items-center justify-between gap-3`}
              >
                <div>
                  <div className="text-xs font-bold text-white">
                    {rule.title}
                  </div>
                  <div className="text-[11px] text-gray-400 mt-0.5">
                    {rule.description}
                  </div>
                </div>
                <button
                  disabled={actionBusy}
                  onClick={async () => {
                    await callOmsAction({
                      action: "toggle_automation_rule",
                      rule_key: rule.rule_key,
                      is_enabled: !rule.is_enabled,
                      reason: `Toggled ${rule.rule_key}`,
                    });
                    showToast("success", "অটোমেশন রুল আপডেট হয়েছে।");
                  }}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold shrink-0 cursor-pointer ${
                    rule.is_enabled
                      ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/40"
                      : "bg-[#141619] text-gray-400 border border-[#2f333a]"
                  }`}
                >
                  {rule.is_enabled ? "● Active" : "○ Off"}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {activeTab === "audit_ledger" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className={`${GOLD_CARD} p-5 space-y-3`}>
            <h3 className="text-sm font-black text-[#e0b056]">
              COD & Payment Financial Ledger
            </h3>
            <div className="space-y-2 max-h-[480px] overflow-y-auto pr-1 text-xs">
              {financialLedger.map((entry) => (
                <div
                  key={entry.id}
                  className={`${GOLD_SURFACE} p-3 flex items-center justify-between`}
                >
                  <div>
                    <div className="font-bold text-white">
                      <span className="font-mono text-[#e0b056]">
                        {entry.order_id}
                      </span>{" "}
                      • {entry.entry_type}
                    </div>
                    <div className="text-[11px] text-gray-400">
                      {entry.reason || "Ledger entry"} • By {entry.operator}
                    </div>
                  </div>
                  <div className="text-right">
                    <div
                      className={`font-bold ${
                        entry.direction === "credit"
                          ? "text-emerald-400"
                          : "text-rose-400"
                      }`}
                    >
                      {entry.direction === "credit" ? "+" : "-"}৳
                      {Number(entry.amount || 0).toLocaleString()}
                    </div>
                    <div className="text-[10px] text-gray-500">
                      {entry.created_at
                        ? new Date(entry.created_at).toLocaleString()
                        : ""}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className={`${GOLD_CARD} p-5 space-y-3`}>
            <h3 className="text-sm font-black text-[#e0b056]">
              Order Activity & Security Audit Trail
            </h3>
            <div className="space-y-2 max-h-[480px] overflow-y-auto pr-1 text-xs">
              {activityLogs.map((log) => (
                <div key={log.id} className={`${GOLD_SURFACE} p-3 space-y-1`}>
                  <div className="flex items-center justify-between">
                    <span className="font-mono font-bold text-[#e0b056]">
                      {log.order_id}
                    </span>
                    <span className="text-[10px] text-gray-400">
                      {log.created_at
                        ? new Date(log.created_at).toLocaleString()
                        : ""}
                    </span>
                  </div>
                  <div className="font-bold text-white">{log.action_type}</div>
                  {(log.previous_value || log.new_value) && (
                    <div className="text-[11px] text-gray-300">
                      {log.previous_value && (
                        <span className="text-gray-400">
                          {log.previous_value} →{" "}
                        </span>
                      )}
                      <span className="text-emerald-300">{log.new_value}</span>
                    </div>
                  )}
                  <div className="text-[11px] text-gray-400">
                    Reason: {log.reason || "—"} • Staff: {log.operator}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {activeOrder && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/75 backdrop-blur-xs">
          <div className="w-full max-w-2xl bg-[#141619] border-l border-[#2f333a] h-full overflow-y-auto p-5 sm:p-6 space-y-5 shadow-2xl">
            <div className="flex items-start justify-between border-b border-[#262a30] pb-4">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-base font-black text-[#e0b056]">
                    {activeOrder.order_id || activeOrder.id}
                  </span>
                  <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-[#d4a24c]/15 text-[#e0b056] border border-[#d4a24c]/30">
                    {SAFE_STAGE_MAP[safeResolveOmsStage(activeOrder)]?.label}
                  </span>
                </div>
                <h2 className="text-lg font-black text-white mt-1">
                  {activeOrder.name || "Customer"} •{" "}
                  <span className="font-mono text-sm text-cyan-400">
                    {activeOrder.number}
                  </span>
                </h2>
                <p className="text-xs text-gray-400 mt-0.5">
                  {activeOrder.address}
                </p>
              </div>

              <div className="flex items-center gap-2">
                <button
                  onClick={() =>
                    openPrintableDocuments([activeOrder], "invoice", printLang)
                  }
                  className="p-2 rounded-xl bg-[#1b1d21] hover:bg-[#262a32] text-[#e0b056] border border-[#2f333a] cursor-pointer"
                  title="Print Invoice"
                >
                  <Printer size={16} />
                </button>
                <button
                  onClick={() =>
                    openPrintableDocuments(
                      [activeOrder],
                      "packing_slip",
                      printLang,
                    )
                  }
                  className="p-2 rounded-xl bg-[#1b1d21] hover:bg-[#262a32] text-gray-200 border border-[#2f333a] cursor-pointer"
                  title="Print Packing Slip"
                >
                  <PackageCheck size={16} />
                </button>
                <button
                  onClick={() => setActiveOrderId(null)}
                  className="p-2 rounded-xl bg-[#1b1d21] hover:bg-rose-600/20 text-gray-300 hover:text-rose-400 border border-[#2f333a] cursor-pointer"
                >
                  <X size={16} />
                </button>
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5 bg-[#1a1c20] p-1.5 rounded-xl border border-[#2a2e35] text-xs">
              {[
                {
                  id: "overview",
                  label: "Workflow & Edit",
                  icon: SlidersHorizontal,
                },
                { id: "courier_cod", label: "Courier & COD", icon: Truck },
                {
                  id: "risk_verify",
                  label: "Verify & Risk",
                  icon: ShieldAlert,
                },
                {
                  id: "timeline",
                  label: "Timeline & Return",
                  icon: Clock,
                },
              ].map((dt) => {
                const Icon = dt.icon;
                return (
                  <button
                    key={dt.id}
                    onClick={() => setDrawerTab(dt.id as DrawerTab)}
                    className={`flex-1 min-w-[120px] flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg font-bold transition cursor-pointer ${
                      drawerTab === dt.id
                        ? "bg-[#d4a24c] text-[#111315]"
                        : "text-gray-300 hover:bg-[#242830]"
                    }`}
                  >
                    <Icon size={13} />
                    <span>{dt.label}</span>
                  </button>
                );
              })}
            </div>

            {drawerTab === "overview" && (
              <div className="space-y-4">
                <div className={`${GOLD_SURFACE} p-4 space-y-3`}>
                  <h3 className="text-xs font-black text-[#e0b056] uppercase">
                    Controlled Order Status Transition
                  </h3>

                  {safeResolveOmsStage(activeOrder) === "cancelled" ? (
                    <div className="space-y-2.5 bg-rose-500/10 border border-rose-500/30 p-3 rounded-xl">
                      <p className="text-xs text-rose-300 font-semibold">
                        এই অর্ডারটি Cancelled অবস্থায় আছে। পুনরায় চালু করতে অনুমোদিত কারণ লিখুন:
                      </p>
                      <input
                        type="text"
                        value={reopenReason}
                        onChange={(e) => setReopenReason(e.target.value)}
                        placeholder="Reopen করার কারণ লিখুন..."
                        className={`${GOLD_INPUT} w-full`}
                      />
                      <button
                        disabled={actionBusy}
                        onClick={async () => {
                          const res = await callOmsAction({
                            action: "reopen_order",
                            order_id: activeOrder.order_id || activeOrder.id,
                            reason: reopenReason,
                          });
                          if (res.ok)
                            showToast(
                              "success",
                              "অর্ডারটি Verification অবস্থায় পুনরায় চালু হয়েছে।",
                            );
                        }}
                        className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-[#111315] text-xs font-bold cursor-pointer"
                      >
                        <RotateCw size={13} className="inline mr-1" /> Reopen
                        Cancelled Order
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <div>
                          <label className="text-[11px] text-gray-400 block mb-1">
                            Next Stage
                          </label>
                          <select
                            value={nextStageChoice}
                            onChange={(e) =>
                              setNextStageChoice(e.target.value as OmsStage)
                            }
                            className={`${GOLD_INPUT} w-full`}
                          >
                            {(
                              SAFE_STAGE_MAP[safeResolveOmsStage(activeOrder)]
                                ?.allowedNext || []
                            ).map((k) => (
                              <option key={k} value={k}>
                                {SAFE_STAGE_MAP[k]?.label} (
                                {SAFE_STAGE_MAP[k]?.bnLabel})
                              </option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label className="text-[11px] text-gray-400 block mb-1">
                            Transition Reason / Note
                          </label>
                          <input
                            type="text"
                            value={stageReason}
                            onChange={(e) => setStageReason(e.target.value)}
                            placeholder="কারণ বা নোট..."
                            className={`${GOLD_INPUT} w-full`}
                          />
                        </div>
                      </div>

                      {nextStageChoice === "delivery_failed" && (
                        <input
                          type="text"
                          value={failedReasonInput}
                          onChange={(e) => setFailedReasonInput(e.target.value)}
                          placeholder="ডেলিভারি ব্যর্থ হওয়ার কারণ (যেমন: ফোন বন্ধ, কাস্টমার রিসিভ করেনি)..."
                          className={`${GOLD_INPUT} w-full`}
                        />
                      )}

                      {nextStageChoice === "confirmed" &&
                        !activeOrder.is_verified && (
                          <label className="flex items-center gap-2 text-xs text-amber-300">
                            <input
                              type="checkbox"
                              checked={autoVerifyConfirm}
                              onChange={(e) =>
                                setAutoVerifyConfirm(e.target.checked)
                              }
                              className="accent-[#d4a24c]"
                            />
                            <span>
                              কনফার্ম করার সময় ফোন ভেরিফিকেশন সম্পন্ন হয়েছে হিসেবে মার্ক করুন
                            </span>
                          </label>
                        )}

                      <button
                        disabled={actionBusy}
                        onClick={async () => {
                          const res = await callOmsAction({
                            action: "change_stage",
                            order_id: activeOrder.order_id || activeOrder.id,
                            stage: nextStageChoice,
                            target_stage: nextStageChoice,
                            auto_verify_on_confirm: autoVerifyConfirm,
                            failed_reason: failedReasonInput,
                            reason: stageReason,
                          });
                          if (res.ok) {
                            showToast(
                              "success",
                              `স্ট্যাটাস '${SAFE_STAGE_MAP[nextStageChoice]?.label}'-এ আপডেট হয়েছে।`,
                            );
                          }
                        }}
                        className={`px-4 py-2 rounded-xl text-xs ${GOLD_BTN}`}
                      >
                        Update Order Stage
                      </button>
                    </div>
                  )}
                </div>

                {activeOrder.note && (
                  <div className="bg-amber-500/10 border border-amber-500/30 rounded-xl p-4 space-y-1">
                    <h3 className="text-xs font-black text-amber-300 uppercase">
                      Customer Note
                    </h3>
                    <p className="text-xs text-amber-100 whitespace-pre-wrap break-words">
                      {activeOrder.note}
                    </p>
                  </div>
                )}

                <div className={`${GOLD_SURFACE} p-4 space-y-2`}>
                  <h3 className="text-xs font-black text-[#e0b056] uppercase">
                    Ordered Items & Stock State (
                    {activeOrder.stock_state || "none"})
                  </h3>
                  {Array.isArray(activeOrder.items) &&
                  activeOrder.items.length > 0 ? (
                    <div className="space-y-1.5 text-xs">
                      {activeOrder.items.map((it: any, i: number) => (
                        <div
                          key={i}
                          className="flex items-center justify-between bg-[#141619] p-2.5 rounded-lg border border-[#262a30]"
                        >
                          <div>
                            <div className="font-bold text-white">
                              {it.name || `Product #${it.productId}`}
                            </div>
                            <div className="text-[11px] text-gray-400">
                              SKU: {it.variantSku || it.sku || "N/A"} • Qty:{" "}
                              {it.quantity || 1}
                            </div>
                          </div>
                          <div className="font-bold text-[#e0b056]">
                            ৳
                            {(
                              Number(it.price || 0) * Number(it.quantity || 1)
                            ).toLocaleString()}
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-gray-400">
                      Total Collection: ৳
                      {Number(
                        activeOrder.collection_amount || 0,
                      ).toLocaleString()}
                    </p>
                  )}
                </div>

                <div className={`${GOLD_SURFACE} p-4 space-y-2.5`}>
                  <h3 className="text-xs font-black text-[#e0b056] uppercase">
                    Edit Customer, Amount & Internal Notes
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <input
                      type="text"
                      value={editNameInput}
                      onChange={(e) => setEditNameInput(e.target.value)}
                      placeholder="Customer Name"
                      className={GOLD_INPUT}
                    />
                    <input
                      type="text"
                      value={editPhoneInput}
                      onChange={(e) => setEditPhoneInput(e.target.value)}
                      placeholder="Phone"
                      className={GOLD_INPUT}
                    />
                    <input
                      type="number"
                      value={editAmountInput}
                      onChange={(e) => setEditAmountInput(e.target.value)}
                      placeholder="Collection Amount"
                      className={GOLD_INPUT}
                    />
                    <input
                      type="text"
                      value={editStaffInput}
                      onChange={(e) => setEditStaffInput(e.target.value)}
                      placeholder="Assigned Staff"
                      className={GOLD_INPUT}
                    />
                  </div>
                  <input
                    type="text"
                    value={editAddressInput}
                    onChange={(e) => setEditAddressInput(e.target.value)}
                    placeholder="Full Address"
                    className={`${GOLD_INPUT} w-full`}
                  />
                  <textarea
                    rows={2}
                    value={editNotesInput}
                    onChange={(e) => setEditNotesInput(e.target.value)}
                    placeholder="Internal operational notes..."
                    className={`${GOLD_INPUT} w-full`}
                  />
                  <button
                    disabled={actionBusy}
                    onClick={async () => {
                      const res = await callOmsAction({
                        action: "update_order_details",
                        order_id: activeOrder.order_id || activeOrder.id,
                        name: editNameInput,
                        number: editPhoneInput,
                        address: editAddressInput,
                        collection_amount: Number(editAmountInput || 0),
                        assigned_staff: editStaffInput,
                        internal_notes: editNotesInput,
                        reason: "Order details edited in OMS drawer",
                      });
                      if (res.ok) showToast("success", "অর্ডার তথ্য আপডেট হয়েছে।");
                    }}
                    className={`px-4 py-2 rounded-xl text-xs ${GOLD_BTN}`}
                  >
                    Save Changes
                  </button>
                </div>

                <div className="bg-rose-950/20 border border-rose-500/25 rounded-xl p-4 space-y-2">
                  <h3 className="text-xs font-bold text-rose-400 flex items-center gap-1.5">
                    <Trash2 size={14} /> Protected Soft Delete / Recovery
                  </h3>
                  {activeOrder.is_deleted ? (
                    <button
                      disabled={actionBusy}
                      onClick={async () => {
                        const res = await callOmsAction({
                          action: "restore_order",
                          order_id: activeOrder.order_id || activeOrder.id,
                          reason: "Restored from soft-deleted state",
                        });
                        if (res.ok)
                          showToast("success", "অর্ডারটি রিস্টোর করা হয়েছে।");
                      }}
                      className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-bold cursor-pointer"
                    >
                      Restore Order
                    </button>
                  ) : (
                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="text"
                        value={deleteReasonInput}
                        onChange={(e) => setDeleteReasonInput(e.target.value)}
                        placeholder="ডিলিট করার কারণ লিখুন (আবশ্যক)..."
                        className={`${GOLD_INPUT} flex-1`}
                      />
                      <button
                        disabled={actionBusy}
                        onClick={async () => {
                          const res = await callOmsAction({
                            action: "soft_delete_order",
                            order_id: activeOrder.order_id || activeOrder.id,
                            reason: deleteReasonInput,
                          });
                          if (res.ok) {
                            showToast(
                              "success",
                              "অর্ডারটি সফট-ডিলিট (Audited) করা হয়েছে।",
                            );
                          }
                        }}
                        className="px-3.5 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer"
                      >
                        Soft Delete
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )}

            {drawerTab === "courier_cod" && (
              <div className="space-y-4">
                <div className={`${GOLD_SURFACE} p-4 space-y-3`}>
                  <h3 className="text-xs font-black text-[#e0b056] uppercase">
                    Courier Dispatch & Tracking
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <div>
                      <label className="text-[11px] text-gray-400 block mb-1">
                        Courier Provider
                      </label>
                      <select
                        value={courierProviderInput}
                        onChange={(e) => setCourierProviderInput(e.target.value)}
                        className={`${GOLD_INPUT} w-full`}
                      >
                        {COURIER_OPTIONS.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="text-[11px] text-gray-400 block mb-1">
                        Tracking / Consignment ID
                      </label>
                      <input
                        type="text"
                        value={trackingIdInput}
                        onChange={(e) => setTrackingIdInput(e.target.value)}
                        placeholder="Auto or Manual CN"
                        className={`${GOLD_INPUT} w-full`}
                      />
                    </div>
                    <div>
                      <label className="text-[11px] text-gray-400 block mb-1">
                        Courier Charge (৳)
                      </label>
                      <input
                        type="number"
                        value={courierChargeInput}
                        onChange={(e) => setCourierChargeInput(e.target.value)}
                        className={`${GOLD_INPUT} w-full`}
                      />
                    </div>
                  </div>
                  <button
                    disabled={actionBusy}
                    onClick={async () => {
                      const res = await callOmsAction({
                        action: "dispatch_courier",
                        order_id: activeOrder.order_id || activeOrder.id,
                        courier_provider: courierProviderInput,
                        tracking_id: trackingIdInput,
                        courier_charge: Number(courierChargeInput || 0),
                        reason: `Dispatched via ${courierProviderInput}`,
                      });
                      if (res.ok) {
                        showToast(
                          "success",
                          `কুরিয়ার আপডেট সম্পন্ন! Tracking: ${res.data?.consignmentId || trackingIdInput}`,
                        );
                      }
                    }}
                    className={`px-4 py-2 rounded-xl text-xs ${GOLD_BTN}`}
                  >
                    Book / Dispatch Courier
                  </button>
                </div>

                <div
                  className={`${GOLD_SURFACE} p-4 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs`}
                >
                  <div>
                    <div className="text-gray-400">Collection</div>
                    <div className="font-bold text-white text-sm">
                      ৳
                      {Number(
                        activeOrder.collection_amount || 0,
                      ).toLocaleString()}
                    </div>
                  </div>
                  <div>
                    <div className="text-gray-400">Advance Paid</div>
                    <div className="font-bold text-sky-400 text-sm">
                      ৳{Number(activeOrder.advance_paid || 0).toLocaleString()}
                    </div>
                  </div>
                  <div>
                    <div className="text-gray-400">Expected Settle</div>
                    <div className="font-bold text-[#e0b056] text-sm">
                      ৳
                      {Number(
                        activeOrder.expected_settlement || 0,
                      ).toLocaleString()}
                    </div>
                  </div>
                  <div>
                    <div className="text-gray-400">Actual Settled</div>
                    <div className="font-bold text-emerald-400 text-sm">
                      ৳
                      {Number(
                        activeOrder.actual_settlement || 0,
                      ).toLocaleString()}
                    </div>
                  </div>
                </div>

                <div className={`${GOLD_SURFACE} p-4 space-y-2.5`}>
                  <h3 className="text-xs font-black text-[#e0b056] uppercase flex items-center gap-1.5">
                    <DollarSign size={14} /> Record COD Settlement, Advance or
                    Refund
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <select
                      value={ledgerEntryType}
                      onChange={(e) => setLedgerEntryType(e.target.value as any)}
                      className={GOLD_INPUT}
                    >
                      <option value="cod_settlement">
                        COD Settlement Received
                      </option>
                      <option value="advance_payment">Advance Payment</option>
                      <option value="partial_payment">Partial Payment</option>
                      <option value="courier_fee">Courier Fee</option>
                      <option value="return_fee">Return Fee</option>
                      <option value="refund">Refund</option>
                      <option value="adjustment">Balance Adjustment</option>
                    </select>
                    <input
                      type="number"
                      value={ledgerAmountInput}
                      onChange={(e) => setLedgerAmountInput(e.target.value)}
                      placeholder="Amount (৳)"
                      className={GOLD_INPUT}
                    />
                    <select
                      value={ledgerMethodInput}
                      onChange={(e) => setLedgerMethodInput(e.target.value)}
                      className={GOLD_INPUT}
                    >
                      {PAYMENT_METHODS.map((m) => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <input
                      type="text"
                      value={ledgerRefInput}
                      onChange={(e) => setLedgerRefInput(e.target.value)}
                      placeholder="Bank / Batch / Trx Reference"
                      className={GOLD_INPUT}
                    />
                    <input
                      type="text"
                      value={ledgerReasonInput}
                      onChange={(e) => setLedgerReasonInput(e.target.value)}
                      placeholder="Reason (Refund/Adjustment-এর জন্য আবশ্যক)"
                      className={GOLD_INPUT}
                    />
                  </div>
                  <button
                    disabled={actionBusy}
                    onClick={async () => {
                      const res = await callOmsAction({
                        action: "record_payment_or_settlement",
                        order_id: activeOrder.order_id || activeOrder.id,
                        entry_type: ledgerEntryType,
                        amount: Number(ledgerAmountInput || 0),
                        payment_method: ledgerMethodInput,
                        reference_no: ledgerRefInput,
                        reason: ledgerReasonInput,
                      });
                      if (res.ok) {
                        setLedgerReasonInput("");
                        showToast("success", "ফিন্যান্সিয়াল লেজার আপডেট হয়েছে।");
                      }
                    }}
                    className={`px-4 py-2 rounded-xl text-xs ${GOLD_BTN}`}
                  >
                    Record Financial Entry
                  </button>
                </div>
              </div>
            )}

            {drawerTab === "risk_verify" && (
              <div className="space-y-4">
                <div className={`${GOLD_SURFACE} p-4 space-y-2.5`}>
                  <h3 className="text-xs font-black text-[#e0b056] uppercase flex items-center gap-1.5">
                    <UserCheck size={14} /> Order Verification Status
                  </h3>
                  <p className="text-xs text-gray-300">
                    Current Status:{" "}
                    <strong
                      className={
                        activeOrder.is_verified
                          ? "text-emerald-400"
                          : "text-amber-400"
                      }
                    >
                      {activeOrder.is_verified
                        ? `Verified by ${activeOrder.verified_by || "Admin"}`
                        : "Not Yet Verified"}
                    </strong>
                  </p>
                  <input
                    type="text"
                    value={verifyReasonInput}
                    onChange={(e) => setVerifyReasonInput(e.target.value)}
                    placeholder="Verification note (যেমন: কাস্টমার ফোনে কনফার্ম করেছে)..."
                    className={`${GOLD_INPUT} w-full`}
                  />
                  <div className="flex gap-2">
                    <button
                      disabled={actionBusy}
                      onClick={async () => {
                        const res = await callOmsAction({
                          action: "verify_order",
                          order_id: activeOrder.order_id || activeOrder.id,
                          is_verified: true,
                          reason:
                            verifyReasonInput || "Customer verified via call",
                        });
                        if (res.ok)
                          showToast("success", "অর্ডার ভেরিফাই করা হয়েছে।");
                      }}
                      className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                    >
                      ✓ Mark Verified
                    </button>
                    {activeOrder.is_verified && (
                      <button
                        disabled={actionBusy}
                        onClick={async () => {
                          await callOmsAction({
                            action: "verify_order",
                            order_id: activeOrder.order_id || activeOrder.id,
                            is_verified: false,
                            reason: verifyReasonInput || "Verification revoked",
                          });
                        }}
                        className="px-3 py-2 rounded-xl bg-[#141619] text-gray-300 border border-[#2f333a] text-xs font-bold cursor-pointer"
                      >
                        Revoke
                      </button>
                    )}
                  </div>
                </div>

                <div className={`${GOLD_SURFACE} p-4 space-y-2.5`}>
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-black text-[#e0b056] uppercase">
                      Customer Risk & Fraud Assessment
                    </h3>
                    <span className="text-xs font-bold text-white">
                      Risk: {activeOrder.risk_score ?? 15}% | Reliability:{" "}
                      {activeOrder.reliability_score ?? 85}%
                    </span>
                  </div>

                  {Array.isArray(activeOrder.risk_flags) &&
                  activeOrder.risk_flags.length > 0 ? (
                    <ul className="list-disc list-inside text-xs text-amber-200 space-y-1">
                      {activeOrder.risk_flags.map((fl: string, i: number) => (
                        <li key={i}>{fl}</li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-xs text-emerald-400">
                      কোনো সন্দেহজনক রিস্ক ফ্ল্যাগ পাওয়া যায়নি।
                    </p>
                  )}

                  {activeOrder.customer_stats && (
                    <div className="grid grid-cols-4 gap-2 pt-2 text-[11px] text-center">
                      <div className="bg-[#141619] p-2 rounded-lg">
                        <div className="text-gray-400">Total</div>
                        <div className="font-bold text-white">
                          {activeOrder.customer_stats.totalOrders}
                        </div>
                      </div>
                      <div className="bg-[#141619] p-2 rounded-lg">
                        <div className="text-gray-400">Delivered</div>
                        <div className="font-bold text-emerald-400">
                          {activeOrder.customer_stats.deliveredCount}
                        </div>
                      </div>
                      <div className="bg-[#141619] p-2 rounded-lg">
                        <div className="text-gray-400">Cancelled</div>
                        <div className="font-bold text-rose-400">
                          {activeOrder.customer_stats.cancelledCount}
                        </div>
                      </div>
                      <div className="bg-[#141619] p-2 rounded-lg">
                        <div className="text-gray-400">Returned</div>
                        <div className="font-bold text-amber-400">
                          {activeOrder.customer_stats.returnedCount}
                        </div>
                      </div>
                    </div>
                  )}

                  <div className="pt-2 space-y-2">
                    <select
                      value={riskTagInput}
                      onChange={(e) => setRiskTagInput(e.target.value)}
                      className={`${GOLD_INPUT} w-full`}
                    >
                      {RISK_TAGS.map((tag) => (
                        <option key={tag || "none"} value={tag}>
                          Manual Tag: {tag || "None"}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      value={riskNotesInput}
                      onChange={(e) => setRiskNotesInput(e.target.value)}
                      placeholder="Customer review notes..."
                      className={`${GOLD_INPUT} w-full`}
                    />
                    <button
                      disabled={actionBusy}
                      onClick={async () => {
                        const res = await callOmsAction({
                          action: "update_customer_risk",
                          phone: safeNormalizePhone(activeOrder.number),
                          customer_name: activeOrder.name,
                          order_id: activeOrder.order_id || activeOrder.id,
                          manual_tag: riskTagInput,
                          review_notes: riskNotesInput,
                        });
                        if (res.ok)
                          showToast(
                            "success",
                            "কাস্টমার রিস্ক প্রোফাইল আপডেট হয়েছে।",
                          );
                      }}
                      className={`px-4 py-2 rounded-xl text-xs ${GOLD_BTN}`}
                    >
                      Save Risk Profile
                    </button>
                  </div>
                </div>
              </div>
            )}

            {drawerTab === "timeline" && (
              <div className="space-y-4">
                <div className={`${GOLD_SURFACE} p-4 space-y-2.5`}>
                  <h3 className="text-xs font-black text-[#e0b056] uppercase flex items-center gap-1.5">
                    <RotateCcw size={14} /> Return Physical Inspection & Stock
                    Action
                  </h3>
                  <p className="text-xs text-gray-300">
                    Inspection Status:{" "}
                    <strong className="text-[#e0b056]">
                      {activeOrder.return_inspection_status || "none"}
                    </strong>
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <button
                      disabled={actionBusy}
                      onClick={async () => {
                        const res = await callOmsAction({
                          action: "inspect_return",
                          order_id: activeOrder.order_id || activeOrder.id,
                          inspection_result: "good_restock",
                          reason:
                            "Return inspected — good condition, stock restored",
                        });
                        if (res.ok) {
                          showToast(
                            "success",
                            "রিটার্ন পণ্য ভালো অবস্থায় পাওয়া গেছে এবং স্টক রিস্টোর হয়েছে।",
                          );
                        }
                      }}
                      className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                    >
                      ✓ Good Condition → Restore Stock
                    </button>
                    <button
                      disabled={actionBusy}
                      onClick={async () => {
                        const res = await callOmsAction({
                          action: "inspect_return",
                          order_id: activeOrder.order_id || activeOrder.id,
                          inspection_result: "damaged",
                          reason: "Return inspected — damaged item",
                        });
                        if (res.ok) {
                          showToast(
                            "success",
                            "রিটার্ন আইটেমটি Damaged হিসেবে মার্ক করা হয়েছে।",
                          );
                        }
                      }}
                      className="px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer"
                    >
                      ✕ Damaged Return
                    </button>
                  </div>
                </div>

                <div className={`${GOLD_SURFACE} p-4 space-y-2.5`}>
                  <h3 className="text-xs font-black text-[#e0b056] uppercase">
                    Order Activity Timeline
                  </h3>
                  <div className="space-y-2 max-h-64 overflow-y-auto text-xs">
                    {activityLogs
                      .filter(
                        (l) =>
                          String(l.order_id) ===
                          String(activeOrder.order_id || activeOrder.id),
                      )
                      .map((l) => (
                        <div
                          key={l.id}
                          className="bg-[#141619] p-2.5 rounded-lg border border-[#262a30]"
                        >
                          <div className="flex justify-between font-bold text-white">
                            <span>{l.action_type}</span>
                            <span className="text-[10px] text-gray-400">
                              {l.created_at
                                ? new Date(l.created_at).toLocaleString()
                                : ""}
                            </span>
                          </div>
                          {(l.previous_value || l.new_value) && (
                            <div className="text-[11px] text-emerald-300 mt-0.5">
                              {l.previous_value
                                ? `${l.previous_value} → `
                                : ""}
                              {l.new_value}
                            </div>
                          )}
                          <div className="text-[11px] text-gray-400">
                            {l.reason} ({l.operator})
                          </div>
                        </div>
                      ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {createModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-4">
          <div className={`${GOLD_CARD} w-full max-w-lg p-6 space-y-4`}>
            <div className="flex items-center justify-between border-b border-[#2a2e35] pb-3">
              <h3 className="text-base font-black text-white">
                Create New Manual Order
              </h3>
              <button
                onClick={() => setCreateModalOpen(false)}
                className="text-gray-400 hover:text-white cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <input
                type="text"
                value={newOrderForm.name}
                onChange={(e) =>
                  setNewOrderForm({ ...newOrderForm, name: e.target.value })
                }
                placeholder="Customer Full Name *"
                className={GOLD_INPUT}
              />
              <input
                type="text"
                value={newOrderForm.number}
                onChange={(e) =>
                  setNewOrderForm({ ...newOrderForm, number: e.target.value })
                }
                placeholder="Phone (017XXXXXXXX) *"
                className={GOLD_INPUT}
              />
              <input
                type="text"
                value={newOrderForm.district}
                onChange={(e) =>
                  setNewOrderForm({ ...newOrderForm, district: e.target.value })
                }
                placeholder="District"
                className={GOLD_INPUT}
              />
              <input
                type="text"
                value={newOrderForm.thana}
                onChange={(e) =>
                  setNewOrderForm({ ...newOrderForm, thana: e.target.value })
                }
                placeholder="Thana / Upazila"
                className={GOLD_INPUT}
              />
              <select
                value={newOrderForm.productId}
                onChange={(e) => {
                  const pid = e.target.value;
                  const found = products.find((p) => String(p.id) === pid);
                  const qty = Math.max(1, Number(newOrderForm.quantity || 1));
                  const deliv = Number(newOrderForm.delivery_charge || 120);
                  const calcTotal = found
                    ? Number(found.price || 0) * qty + deliv
                    : newOrderForm.collection_amount;
                  setNewOrderForm({
                    ...newOrderForm,
                    productId: pid,
                    collection_amount: String(calcTotal),
                  });
                }}
                className={GOLD_INPUT}
              >
                <option value="">Select Product (Optional)</option>
                {products.map((p) => (
                  <option key={p.id} value={String(p.id)}>
                    {p.name} — ৳{p.price} (Avail: {p.availableStock})
                  </option>
                ))}
              </select>
              <input
                type="number"
                value={newOrderForm.collection_amount}
                onChange={(e) =>
                  setNewOrderForm({
                    ...newOrderForm,
                    collection_amount: e.target.value,
                  })
                }
                placeholder="Total Collection (৳) *"
                className={GOLD_INPUT}
              />
            </div>

            <input
              type="text"
              value={newOrderForm.address}
              onChange={(e) =>
                setNewOrderForm({ ...newOrderForm, address: e.target.value })
              }
              placeholder="Full Delivery Address *"
              className={`${GOLD_INPUT} w-full`}
            />

            <div className="grid grid-cols-2 gap-3 text-xs">
              <select
                value={newOrderForm.courier_provider}
                onChange={(e) =>
                  setNewOrderForm({
                    ...newOrderForm,
                    courier_provider: e.target.value,
                  })
                }
                className={GOLD_INPUT}
              >
                {COURIER_OPTIONS.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={newOrderForm.order_source}
                onChange={(e) =>
                  setNewOrderForm({
                    ...newOrderForm,
                    order_source: e.target.value,
                  })
                }
                placeholder="Order Source"
                className={GOLD_INPUT}
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                onClick={() => setCreateModalOpen(false)}
                className="px-4 py-2 rounded-xl bg-[#1b1d21] text-gray-300 text-xs font-bold cursor-pointer"
              >
                Cancel
              </button>
              <button
                disabled={actionBusy}
                onClick={async () => {
                  const chosenProd = products.find(
                    (p) => String(p.id) === String(newOrderForm.productId),
                  );
                  const items = chosenProd
                    ? [
                        {
                          productId: chosenProd.id,
                          name: chosenProd.name,
                          sku: chosenProd.sku,
                          quantity: Math.max(
                            1,
                            Number(newOrderForm.quantity || 1),
                          ),
                          price: Number(chosenProd.price || 0),
                        },
                      ]
                    : [];

                  const res = await callOmsAction({
                    action: "create_manual_order",
                    ...newOrderForm,
                    collection_amount: Number(
                      newOrderForm.collection_amount || 0,
                    ),
                    advance_paid: Number(newOrderForm.advance_paid || 0),
                    delivery_charge: Number(newOrderForm.delivery_charge || 120),
                    items,
                  });

                  if (res.ok) {
                    setCreateModalOpen(false);
                    setNewOrderForm({
                      name: "",
                      number: "",
                      address: "",
                      district: "",
                      thana: "",
                      division: "",
                      collection_amount: "",
                      advance_paid: "0",
                      delivery_charge: "120",
                      payment_method: "COD",
                      courier_provider: "Steadfast",
                      order_source: "Manual / Phone",
                      internal_notes: "",
                      productId: "",
                      quantity: "1",
                    });
                    showToast("success", "নতুন ম্যানুয়াল অর্ডার তৈরি হয়েছে।");
                  }
                }}
                className={`px-5 py-2 rounded-xl text-xs ${GOLD_BTN}`}
              >
                Create Order
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}