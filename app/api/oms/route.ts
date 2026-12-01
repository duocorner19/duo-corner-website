/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextResponse } from "next/server";
import crypto from "crypto";
import { supabase } from "@/lib/supabase";
import { applyStockMovement as applySingleProductStockMovement } from "@/lib/inventory-service";
import {
  evaluateCustomerRisk,
  normalizePhoneNumber,
  OmsStage,
  OMS_STAGES,
  resolveOmsStage,
  validateStageTransition,
} from "@/lib/oms-engine";

export interface SteadfastFraudCheckResult {
  checked: boolean;
  source: string;
  totalParcels: number;
  deliveredParcels: number;
  cancelledParcels: number;
  returnedParcels: number;
  fraudReportsCount: number;
  successRatio: number | null;
  riskPoints: number;
  notes: string[];
}

const STEADFAST_API_KEY = process.env.STEADFAST_API_KEY || "";
const STEADFAST_SECRET_KEY = process.env.STEADFAST_SECRET_KEY || "";

function cleanDeliveryAddress(rawAddress: unknown): string {
  let addr = String(rawAddress ?? "").trim();
  if (!addr) return "N/A";
  addr = addr
    .replace(
      /\s*\|\s*(Product|Items|Qty|Quantity|Delivery Charge|Shipping)[^|]*/gi,
      "",
    )
    .replace(
      /\s*\((Product|Items|Qty|Quantity|Delivery Charge|Shipping)[^)]*\)/gi,
      "",
    )
    .replace(/\s*-\s*(Qty|Quantity|Delivery Charge)\s*:\s*[^,]+/gi, "")
    .replace(/\s{2,}/g, " ")
    .replace(/,\s*,/g, ",")
    .trim();
  return addr || "N/A";
}

function mapSteadfastDeliveryStatus(rawStatus: unknown): {
  stage?: OmsStage;
  courierStatus: string;
} {
  const s = String(rawStatus ?? "")
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, "_");

  if (
    s === "delivered" ||
    s === "delivered_approval_pending" ||
    s === "partial_delivered" ||
    s === "partial_delivered_approval_pending"
  ) {
    return { stage: "delivered", courierStatus: s };
  }
  if (s === "cancelled" || s === "cancel") {
    return { stage: "cancelled", courierStatus: "cancelled" };
  }
  if (s === "returned" || s === "return" || s === "return_in_transit") {
    return { stage: "returned", courierStatus: s };
  }
  if (s === "delivery_failed" || s === "failed") {
    return { stage: "delivery_failed", courierStatus: "delivery_failed" };
  }
  if (s === "in_transit" || s === "pending_delivery" || s === "hold") {
    return { stage: "in_transit", courierStatus: s };
  }
  if (s === "in_review" || s === "booked" || s === "sent") {
    return { stage: "shipped", courierStatus: s };
  }
  return { courierStatus: s || "booked" };
}

async function fetchSteadfastSingleStatus(order: any): Promise<{
  checked: boolean;
  deliveryStatus?: string;
  mappedStage?: OmsStage;
} | null> {
  if (!STEADFAST_API_KEY || !STEADFAST_SECRET_KEY) return null;

  const trackingId = String(order?.tracking_id || "").trim();
  const invoiceId = String(order?.order_id || order?.id || "").trim();
  if (!trackingId && !invoiceId) return null;

  const endpoints: string[] = [];
  if (trackingId) {
    endpoints.push(
      `https://portal.packzy.com/api/v1/status_by_cid/${encodeURIComponent(trackingId)}`,
      `https://portal.packzy.com/api/v1/status_by_trackingcode/${encodeURIComponent(trackingId)}`,
    );
  }
  if (invoiceId) {
    endpoints.push(
      `https://portal.packzy.com/api/v1/status_by_invoice/${encodeURIComponent(invoiceId)}`,
    );
  }

  for (const url of endpoints) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 4500);
      const res = await fetch(url, {
        method: "GET",
        headers: {
          "Content-Type": "application/json",
          "Api-Key": STEADFAST_API_KEY,
          "Secret-Key": STEADFAST_SECRET_KEY,
        },
        signal: controller.signal,
        cache: "no-store",
      });
      clearTimeout(timer);
      if (!res.ok) continue;

      const json: any = await res.json().catch(() => null);
      if (!json || typeof json !== "object") continue;

      const rawStatus =
        json.delivery_status ||
        json.status_label ||
        json.current_status ||
        json.data?.delivery_status ||
        json.data?.status ||
        (typeof json.status === "string" ? json.status : "");

      if (!rawStatus || rawStatus === "200") continue;

      const mapped = mapSteadfastDeliveryStatus(rawStatus);
      return {
        checked: true,
        deliveryStatus: String(rawStatus),
        mappedStage: mapped.stage,
      };
    } catch {
      // Try next endpoint
    }
  }

  return null;
}

async function syncSteadfastOrdersInDb(
  ordersList: any[],
  operator = "Steadfast Sync",
): Promise<number> {
  const candidates = ordersList
    .filter((o: any) => {
      if (o?.is_deleted) return false;
      const provider = String(o?.courier_provider || "Steadfast").toLowerCase();
      if (!provider.includes("steadfast")) return false;
      const st = resolveOmsStage(o);
      return Boolean(o?.tracking_id) && st !== "completed" && st !== "cancelled";
    })
    .slice(0, 25);

  if (candidates.length === 0) return 0;

  let syncedCount = 0;

  await Promise.all(
    candidates.map(async (order: any) => {
      const sfStatus = await fetchSteadfastSingleStatus(order);
      if (!sfStatus?.checked || !sfStatus.mappedStage) return;

      const currentStage = resolveOmsStage(order);
      const nextStage = sfStatus.mappedStage;

      if (currentStage === nextStage) return;

      const updateFields: Record<string, any> = {
        courier_status: sfStatus.deliveryStatus || order.courier_status,
        oms_stage: nextStage,
        status: OMS_STAGES[nextStage]?.legacyStatus || order.status,
        updated_at: new Date().toISOString(),
      };

      if (nextStage === "delivered" && !order.delivered_at) {
        updateFields.delivered_at = new Date().toISOString();
        updateFields.expected_settlement = Math.max(
          0,
          Number(order.collection_amount || 0) -
            Number(order.advance_paid || 0) -
            Number(order.courier_charge || 0),
        );
      }

      const { error } = await supabase
        .from("orders")
        .update(updateFields)
        .eq("id", order.id);

      if (!error) {
        order.oms_stage = nextStage;
        order.status = updateFields.status;
        order.courier_status = updateFields.courier_status;
        if (updateFields.delivered_at) {
          order.delivered_at = updateFields.delivered_at;
        }
        syncedCount++;

        await logOrderActivity({
          orderId: String(order.order_id || order.id),
          actionType: "steadfast_status_synced",
          fieldChanged: "oms_stage",
          previousValue: currentStage,
          newValue: `${nextStage} (${sfStatus.deliveryStatus})`,
          reason: "Live delivery status synced from Steadfast Courier",
          operator,
        });
      }
    }),
  );

  return syncedCount;
}

async function fetchSteadfastFraudHistory(
  rawPhone: unknown,
): Promise<SteadfastFraudCheckResult> {
  const phone = normalizePhoneNumber(rawPhone);
  if (!phone || phone.length < 10) {
    return {
      checked: false,
      source: "none",
      totalParcels: 0,
      deliveredParcels: 0,
      cancelledParcels: 0,
      returnedParcels: 0,
      fraudReportsCount: 0,
      successRatio: null,
      riskPoints: 35,
      notes: ["ফোন নম্বর বৈধ বা ১১ ডিজিটের নয়"],
    };
  }

  if (!STEADFAST_API_KEY || !STEADFAST_SECRET_KEY) {
    return {
      checked: false,
      source: "Local OMS Only (Steadfast API keys missing)",
      totalParcels: 0,
      deliveredParcels: 0,
      cancelledParcels: 0,
      returnedParcels: 0,
      fraudReportsCount: 0,
      successRatio: null,
      riskPoints: 10,
      notes: [
        "Steadfast API ক্রেডেনশিয়াল সেট করা নেই; শুধু লোকাল অর্ডার হিস্ট্রি যাচাই করা হয়েছে",
      ],
    };
  }

  const candidateUrls = [
    `https://portal.packzy.com/api/v1/fraud_check/${encodeURIComponent(phone)}`,
    `https://portal.packzy.com/api/v1/customer_fraud_check/${encodeURIComponent(phone)}`,
    `https://portal.packzy.com/api/v1/check_fraud?phone=${encodeURIComponent(phone)}`,
  ];

  for (const url of candidateUrls) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5000);

      const res = await fetch(url, {
        method: "GET",
        headers: {
          "Content-Type": "application/json",
          "Api-Key": STEADFAST_API_KEY,
          "Secret-Key": STEADFAST_SECRET_KEY,
        },
        signal: controller.signal,
        cache: "no-store",
      });
      clearTimeout(timer);

      if (!res.ok) continue;

      const json: any = await res.json().catch(() => null);
      if (!json || typeof json !== "object") continue;

      const payload = json.data || json.result || json.customer || json;
      const totalParcels = Number(
        payload.total_parcels ??
          payload.total_parcel ??
          payload.totalOrders ??
          payload.total ??
          0,
      );
      const deliveredParcels = Number(
        payload.delivered_parcels ??
          payload.delivered_parcel ??
          payload.delivered ??
          0,
      );
      const cancelledParcels = Number(
        payload.cancelled_parcels ??
          payload.cancelled_parcel ??
          payload.cancelled ??
          0,
      );
      const returnedParcels = Number(
        payload.returned_parcels ??
          payload.returned_parcel ??
          payload.returned ??
          0,
      );
      const fraudReportsCount = Number(
        payload.fraud_reports ??
          payload.fraud_count ??
          payload.reports_count ??
          (Array.isArray(payload.reports) ? payload.reports.length : 0),
      );

      const hasAnyMetric =
        totalParcels > 0 ||
        deliveredParcels > 0 ||
        cancelledParcels > 0 ||
        returnedParcels > 0 ||
        fraudReportsCount > 0 ||
        json.status === 200 ||
        json.success === true;

      if (!hasAnyMetric) continue;

      const derivedTotal =
        totalParcels > 0
          ? totalParcels
          : deliveredParcels + cancelledParcels + returnedParcels;

      const successRatio =
        derivedTotal > 0
          ? Math.round((deliveredParcels / derivedTotal) * 100)
          : null;

      let riskPoints = 0;
      const notes: string[] = [];

      if (fraudReportsCount > 0) {
        riskPoints += Math.min(45, fraudReportsCount * 20);
        notes.push(`Steadfast Fraud Report: ${fraudReportsCount}টি রিপোর্ট`);
      }
      if (cancelledParcels + returnedParcels > 0) {
        const badParcels = cancelledParcels + returnedParcels;
        riskPoints += Math.min(35, badParcels * 12);
        notes.push(
          `Steadfast Cancel/Return: ${badParcels}টি (Cancel ${cancelledParcels}, Return ${returnedParcels})`,
        );
      }
      if (derivedTotal >= 3 && successRatio !== null) {
        if (successRatio < 50) {
          riskPoints += 25;
          notes.push(`Steadfast ডেলিভারি সাকসেস রেট কম (${successRatio}%)`);
        } else if (successRatio >= 80) {
          riskPoints -= 15;
          notes.push(
            `Steadfast ডেলিভারি হিস্ট্রি ভালো (${deliveredParcels}/${derivedTotal} সফল, ${successRatio}%)`,
          );
        } else {
          notes.push(
            `Steadfast হিস্ট্রি: ${deliveredParcels}/${derivedTotal} সফল (${successRatio}%)`,
          );
        }
      } else if (derivedTotal === 0 && fraudReportsCount === 0) {
        riskPoints += 10;
        notes.push(
          "Steadfast-এ এই নম্বরের কোনো পূর্ব ডেলিভারি হিস্ট্রি নেই (নতুন কাস্টমার)",
        );
      }

      return {
        checked: true,
        source: "Steadfast Fraud Checker",
        totalParcels: derivedTotal,
        deliveredParcels,
        cancelledParcels,
        returnedParcels,
        fraudReportsCount,
        successRatio,
        riskPoints,
        notes,
      };
    } catch {
      // Try next endpoint candidate
    }
  }

  return {
    checked: false,
    source: "Local OMS Only (Steadfast API unavailable)",
    totalParcels: 0,
    deliveredParcels: 0,
    cancelledParcels: 0,
    returnedParcels: 0,
    fraudReportsCount: 0,
    successRatio: null,
    riskPoints: 10,
    notes: [
      "Steadfast লাইভ ফ্রড ডাটা পাওয়া যায়নি; শুধু লোকাল অর্ডার হিস্ট্রি যাচাই করা হয়েছে",
    ],
  };
}

async function logOrderActivity(params: {
  orderId: string;
  actionType: string;
  fieldChanged?: string;
  previousValue?: string;
  newValue?: string;
  reason?: string;
  operator?: string;
  metadata?: Record<string, any>;
}) {
  try {
    await supabase.from("order_activity_logs").insert([
      {
        order_id: params.orderId,
        action_type: params.actionType,
        field_changed: params.fieldChanged || "",
        previous_value: params.previousValue || "",
        new_value: params.newValue || "",
        reason: params.reason || "",
        operator: params.operator || "Admin",
        metadata: params.metadata || {},
      },
    ]);
  } catch (err) {
    console.error("Order activity log insert skipped:", err);
  }
}

async function recordFinancialLedgerEntry(params: {
  orderId: string;
  entryType:
    | "advance_payment"
    | "partial_payment"
    | "cod_settlement"
    | "courier_fee"
    | "return_fee"
    | "refund"
    | "adjustment";
  direction: "credit" | "debit";
  amount: number;
  paymentMethod?: string;
  referenceNo?: string;
  reason: string;
  operator: string;
  idempotencyKey?: string;
}) {
  if (!Number.isFinite(params.amount) || params.amount === 0) {
    return { success: false, error: "সঠিক টাকার পরিমাণ দিন।" };
  }

  try {
    if (params.idempotencyKey) {
      const { data: existing } = await supabase
        .from("order_financial_ledger")
        .select("id")
        .eq("idempotency_key", params.idempotencyKey)
        .maybeSingle();
      if (existing) {
        return { success: true, duplicate: true };
      }
    }

    const { error } = await supabase.from("order_financial_ledger").insert([
      {
        order_id: params.orderId,
        entry_type: params.entryType,
        direction: params.direction,
        amount: Math.abs(params.amount),
        payment_method: params.paymentMethod || "COD",
        reference_no: params.referenceNo || "",
        reason: params.reason,
        operator: params.operator || "Admin",
        idempotency_key: params.idempotencyKey || null,
      },
    ]);

    if (error) throw error;
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || "Ledger insert failed" };
  }
}

function buildPurchaseEventId(orderId: string | number): string {
  const cleanId = String(orderId ?? "").trim();
  return cleanId ? `purchase_${cleanId}` : `purchase_${Date.now()}`;
}

function hashData(value: string | number | undefined | null) {
  if (!value) return undefined;
  return crypto
    .createHash("sha256")
    .update(String(value).trim().toLowerCase())
    .digest("hex");
}

function hashPhoneForMeta(rawPhone: string | undefined | null) {
  const digits = String(rawPhone ?? "").replace(/\D/g, "");
  if (!digits) return undefined;
  const internationalPhone = digits.startsWith("880")
    ? digits
    : digits.startsWith("0")
      ? "880" + digits.slice(1)
      : "880" + digits;
  return hashData(internationalPhone);
}

async function triggerMetaPurchaseCAPI(params: {
  phone?: string;
  name?: string;
  value: number;
  orderId: string;
  consignmentId?: string;
  clientIp: string;
  userAgent: string;
  eventSourceUrl: string;
}) {
  const PIXEL_ID = process.env.NEXT_PUBLIC_FB_PIXEL_ID;
  const ACCESS_TOKEN = process.env.FB_ACCESS_TOKEN;
  if (!PIXEL_ID || !ACCESS_TOKEN) return;

  try {
    const firstName =
      typeof params.name === "string" && params.name.trim()
        ? params.name.trim().split(/\s+/)[0]
        : undefined;

    await fetch(
      `https://graph.facebook.com/v19.0/${PIXEL_ID}/events?access_token=${ACCESS_TOKEN}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          data: [
            {
              event_name: "Purchase",
              event_time: Math.floor(Date.now() / 1000),
              action_source: "website",
              event_id: buildPurchaseEventId(params.orderId),
              event_source_url:
                params.eventSourceUrl || "https://duocornerbd.com/admin/orders",
              user_data: {
                ph: params.phone ? [hashPhoneForMeta(params.phone)] : undefined,
                fn: firstName ? [hashData(firstName)] : undefined,
                client_ip_address: params.clientIp,
                client_user_agent: params.userAgent,
              },
              custom_data: {
                currency: "BDT",
                value: Number(params.value) || 0,
                order_id: String(params.orderId),
                consignment_id: String(params.consignmentId || ""),
              },
            },
          ],
        }),
      },
    );
  } catch (err) {
    console.error("Meta CAPI purchase trigger error:", err);
  }
}

async function getAutomationRulesMap(): Promise<Record<string, boolean>> {
  try {
    const { data } = await supabase
      .from("oms_automation_rules")
      .select("rule_key, is_enabled");
    const map: Record<string, boolean> = {
      auto_reserve_on_confirm: true,
      auto_release_on_cancel: true,
      auto_courier_queue_ready: true,
      auto_sales_record_delivered: true,
      auto_return_workflow: true,
      auto_duplicate_warning: true,
      auto_long_pending_alert: true,
    };
    for (const row of data || []) {
      map[String(row.rule_key)] = Boolean(row.is_enabled);
    }
    return map;
  } catch {
    return {
      auto_reserve_on_confirm: true,
      auto_release_on_cancel: true,
      auto_courier_queue_ready: true,
      auto_sales_record_delivered: true,
      auto_return_workflow: true,
      auto_duplicate_warning: true,
      auto_long_pending_alert: true,
    };
  }
}

function extractItemsArray(order: any): Array<{
  productId: number;
  quantity: number;
  variantSku?: string;
  variantName?: string;
  image?: string;
  name?: string;
  price?: number;
}> {
  if (!Array.isArray(order?.items)) return [];
  return order.items
    .map((it: any) => ({
      productId: Number(it.productId ?? it.product_id ?? it.id ?? 0),
      quantity: Math.max(1, Number(it.quantity ?? it.qty ?? 1)),
      variantSku: it.variantSku || it.sku || undefined,
      variantName: it.variantName || it.variant || undefined,
      image: it.image || it.variantImage || it.imageUrl || undefined,
      name: it.name || it.productName || undefined,
      price: Number(it.price ?? it.offerPrice ?? 0),
    }))
    .filter((it: any) => it.productId > 0 || it.image);
}

async function runOrderStockMovement(params: {
  items: Array<{
    productId: number;
    quantity: number;
    variantSku?: string;
  }>;
  kind: "reserve" | "deduct" | "release" | "restock" | "damaged";
  orderId: string;
  operator: string;
  reason: string;
}): Promise<{ success: boolean; error?: string }> {
  const movementMap: Record<
    typeof params.kind,
    | "order_reserve"
    | "order_deduct"
    | "order_cancel_release"
    | "order_return_restock"
    | "order_return_damaged"
  > = {
    reserve: "order_reserve",
    deduct: "order_deduct",
    release: "order_cancel_release",
    restock: "order_return_restock",
    damaged: "order_return_damaged",
  };

  for (const item of params.items) {
    const pid = Number(item.productId || 0);
    const qty = Math.max(1, Math.floor(Number(item.quantity || 1)));
    if (pid <= 0) continue;

    const res = await applySingleProductStockMovement({
      productId: pid,
      movementType: movementMap[params.kind],
      quantity: qty,
      variantSku: item.variantSku,
      referenceType: "order",
      referenceId: params.orderId,
      idempotencyKey: `${params.kind}_${params.orderId}_${pid}_${item.variantSku || "default"}`,
      reason: params.reason,
      operator: params.operator,
    });

    if (!res.success) {
      return { success: false, error: res.error || "স্টক আপডেট ব্যর্থ হয়েছে।" };
    }
  }

  return { success: true };
}

async function findOrderRow(identifier: string) {
  const clean = String(identifier || "").trim();
  if (!clean) return null;

  const { data: byOrderId } = await supabase
    .from("orders")
    .select("*")
    .eq("order_id", clean)
    .maybeSingle();

  if (byOrderId) return byOrderId;

  const numericId = Number(clean);
  if (Number.isFinite(numericId) && String(numericId) === clean) {
    const { data: byId } = await supabase
      .from("orders")
      .select("*")
      .eq("id", numericId)
      .maybeSingle();
    if (byId) return byId;
  }

  return null;
}

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const includeDeleted = searchParams.get("includeDeleted") === "true";
    const skipSteadfastFraud =
      searchParams.get("skipSteadfastFraud") === "true";
    const skipCourierSync = searchParams.get("skipCourierSync") === "true";

    const [
      ordersRes,
      logsRes,
      ledgerRes,
      riskProfilesRes,
      rulesRes,
      filtersRes,
      productsRes,
    ] = await Promise.all([
      supabase.from("orders").select("*").order("id", { ascending: false }),
      supabase
        .from("order_activity_logs")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(400),
      supabase
        .from("order_financial_ledger")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(400),
      supabase.from("customer_risk_profiles").select("*"),
      supabase
        .from("oms_automation_rules")
        .select("*")
        .order("rule_key", { ascending: true }),
      supabase
        .from("oms_saved_filters")
        .select("*")
        .order("id", { ascending: false }),
      supabase.from("products").select("*").order("id", { ascending: false }),
    ]);

    if (ordersRes.error) {
      throw ordersRes.error;
    }

    const rawOrders = ordersRes.data || [];

    let syncedCourierCount = 0;
    if (!skipCourierSync) {
      syncedCourierCount = await syncSteadfastOrdersInDb(rawOrders);
    }

    const productImageMap: Record<string, string> = {};
    const normalizedProducts = (productsRes.data || []).map((p: any) => {
      const mainImg =
        p["Image URL1"] ||
        p["Image URL2"] ||
        p["Image URL3"] ||
        p["Image URL4"] ||
        "/parl.jpg";
      productImageMap[String(p.id)] = mainImg;

      const rawVariants = Array.isArray(p.variants) ? p.variants : [];
      const variants = rawVariants.map((v: any, idx: number) => ({
        id: v.id || `${p.id}-v-${idx}`,
        name: v.name || v.label || v.color || `Variant ${idx + 1}`,
        sku: v.sku || p.sku || "",
        price: Number(
          v.price ?? p["Offer Price"] ?? p["Regular Price"] ?? 0,
        ),
        image: v.image || v.imageUrl || mainImg,
        stock: Number(v.stock ?? p["Stock"] ?? 0),
      }));

      return {
        id: p.id,
        name: p["Product Name"] || "Product",
        sku: p.sku || "",
        category: p["Category"] || "Couple Item",
        price: Number(p["Offer Price"] || p["Regular Price"] || 0),
        regularPrice: Number(p["Regular Price"] || 0),
        purchaseCost: Number(p.purchase_cost || 0),
        stock: Number(p["Stock"] || 0),
        reservedStock: Number(p.reserved_stock || 0),
        availableStock: Math.max(
          0,
          Number(p["Stock"] || 0) - Number(p.reserved_stock || 0),
        ),
        image: mainImg,
        variants,
      };
    });

    const riskProfilesMap: Record<string, any> = {};
    for (const rp of riskProfilesRes.data || []) {
      riskProfilesMap[normalizePhoneNumber(rp.phone)] = rp;
    }

    const visibleOrders = rawOrders.filter((o: any) =>
      includeDeleted ? true : !o.is_deleted,
    );

    const uniquePhones = Array.from(
      new Set(
        visibleOrders
          .map((o: any) => normalizePhoneNumber(o.number))
          .filter((p: string) => p.length >= 10),
      ),
    ).slice(0, 40);

    const fraudMap: Record<string, SteadfastFraudCheckResult> = {};
    if (!skipSteadfastFraud && uniquePhones.length > 0) {
      const results = await Promise.all(
        uniquePhones.map((ph) => fetchSteadfastFraudHistory(ph)),
      );
      uniquePhones.forEach((ph, idx) => {
        fraudMap[ph] = results[idx];
      });
    }

    const enrichedOrders = visibleOrders.map((o: any) => {
      const normPhone = normalizePhoneNumber(o.number);
      const profile = riskProfilesMap[normPhone];
      const baseAssessment = evaluateCustomerRisk(o, rawOrders, profile);
      const sfFraud = fraudMap[normPhone];

      const mergedFlags = [...baseAssessment.flags];
      let combinedScore = baseAssessment.score;

      if (sfFraud) {
        combinedScore = Math.max(
          0,
          Math.min(100, combinedScore + sfFraud.riskPoints),
        );
        mergedFlags.push(...sfFraud.notes);
      }

      if (mergedFlags.length === 0) {
        mergedFlags.push(
          "কোনো ফ্রড বা পূর্ব ডেলিভারি রেকর্ড পাওয়া যায়নি (যাচাইকৃত হিস্ট্রি নেই)",
        );
      }

      const manualTag = String(
        profile?.manual_tag || o.manual_risk_tag || "",
      );
      if (manualTag === "Blocked" || manualTag === "High Risk") {
        combinedScore = Math.max(combinedScore, 85);
      } else if (manualTag === "VIP" || manualTag === "Trusted") {
        combinedScore = Math.min(combinedScore, 15);
      }

      const combinedLevel =
        combinedScore >= 75
          ? "critical"
          : combinedScore >= 50
            ? "high"
            : combinedScore >= 28
              ? "medium"
              : "low";

      const stage = resolveOmsStage(o);
      const collectionAmount = Number(o.collection_amount || 0);
      const courierCharge = Number(o.courier_charge || 0);
      const returnCharge = Number(o.return_charge || 0);
      const advancePaid = Number(o.advance_paid || 0);
      const refundedAmount = Number(o.refunded_amount || 0);
      const expectedSettlement =
        o.expected_settlement !== null && o.expected_settlement !== undefined
          ? Number(o.expected_settlement)
          : Math.max(0, collectionAmount - advancePaid - courierCharge);
      const actualSettlement = Number(o.actual_settlement || 0);
      const settlementDifference = Number(
        (actualSettlement - expectedSettlement).toFixed(2),
      );
      const dueAmount = Math.max(
        0,
        Number(
          (
            collectionAmount -
            advancePaid -
            actualSettlement +
            refundedAmount
          ).toFixed(2),
        ),
      );

      const enrichedItems = Array.isArray(o.items)
        ? o.items.map((it: any) => ({
            ...it,
            image:
              it.image ||
              it.variantImage ||
              it.imageUrl ||
              productImageMap[String(it.productId ?? it.product_id ?? "")] ||
              "/parl.jpg",
          }))
        : [];

      const totalQty = enrichedItems.reduce(
        (sum: number, it: any) =>
          sum + Math.max(1, Number(it.quantity ?? it.qty ?? 1)),
        0,
      );

      return {
        ...o,
        address: cleanDeliveryAddress(o.address),
        items: enrichedItems,
        total_quantity: totalQty || 1,
        oms_stage: stage,
        risk_score: combinedScore,
        reliability_score: 100 - combinedScore,
        risk_level: combinedLevel,
        risk_flags: mergedFlags,
        steadfast_fraud: sfFraud || null,
        customer_stats: baseAssessment.stats,
        manual_risk_tag: manualTag,
        customer_review_notes: profile?.review_notes || "",
        courier_charge: courierCharge,
        return_charge: returnCharge,
        advance_paid: advancePaid,
        refunded_amount: refundedAmount,
        expected_settlement: expectedSettlement,
        actual_settlement: actualSettlement,
        settlement_difference: settlementDifference,
        due_amount: dueAmount,
      };
    });

    return NextResponse.json({
      success: true,
      syncedCourierCount,
      orders: enrichedOrders,
      activityLogs: logsRes.data || [],
      financialLedger: ledgerRes.data || [],
      riskProfiles: riskProfilesRes.data || [],
      automationRules: rulesRes.data || [],
      savedFilters: filtersRes.data || [],
      products: normalizedProducts,
    });
  } catch (error: any) {
    console.error("OMS GET error:", error);
    return NextResponse.json(
      { success: false, error: error?.message || "Failed to load OMS data" },
      { status: 500 },
    );
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const action = String(body.action || "").trim();
    const operator = String(body.operator || "Admin").trim() || "Admin";
    const reason = String(body.reason || "").trim();

    if (!action) {
      return NextResponse.json(
        { success: false, error: "Action is required." },
        { status: 400 },
      );
    }

    if (action === "sync_steadfast_deliveries") {
      const { data: allOrders } = await supabase
        .from("orders")
        .select("*")
        .order("id", { ascending: false });
      const count = await syncSteadfastOrdersInDb(allOrders || [], operator);
      return NextResponse.json({
        success: true,
        syncedCount: count,
      });
    }

    if (action === "check_steadfast_fraud") {
      const phone = normalizePhoneNumber(body.phone || body.number || "");
      const sfResult = await fetchSteadfastFraudHistory(phone);
      return NextResponse.json({
        success: true,
        phone,
        fraudCheck: sfResult,
      });
    }

    if (action === "toggle_automation_rule") {
      const ruleKey = String(body.rule_key || "").trim();
      const isEnabled = Boolean(body.is_enabled);
      if (!ruleKey) {
        return NextResponse.json(
          { success: false, error: "Rule key is required." },
          { status: 400 },
        );
      }

      const { error } = await supabase
        .from("oms_automation_rules")
        .update({
          is_enabled: isEnabled,
          updated_by: operator,
          updated_at: new Date().toISOString(),
        })
        .eq("rule_key", ruleKey);

      if (error) {
        return NextResponse.json(
          { success: false, error: error.message },
          { status: 400 },
        );
      }

      await logOrderActivity({
        orderId: "SYSTEM",
        actionType: "automation_rule_toggled",
        fieldChanged: ruleKey,
        newValue: isEnabled ? "ENABLED" : "DISABLED",
        reason: reason || `Automation rule ${ruleKey} toggled`,
        operator,
      });

      return NextResponse.json({ success: true });
    }

    if (action === "save_filter_preset") {
      const name = String(body.name || "").trim();
      if (!name) {
        return NextResponse.json(
          { success: false, error: "Filter preset name is required." },
          { status: 400 },
        );
      }
      const { data, error } = await supabase
        .from("oms_saved_filters")
        .insert([
          {
            name,
            filter_payload: body.filter_payload || {},
            created_by: operator,
          },
        ])
        .select()
        .single();
      if (error) {
        return NextResponse.json(
          { success: false, error: error.message },
          { status: 400 },
        );
      }
      return NextResponse.json({ success: true, preset: data });
    }

    if (action === "update_customer_risk") {
      const phone = normalizePhoneNumber(body.phone);
      if (!phone) {
        return NextResponse.json(
          { success: false, error: "Valid phone number is required." },
          { status: 400 },
        );
      }

      const manualTag = String(body.manual_tag || "").trim();
      const reviewNotes = String(body.review_notes || "").trim();

      const { error } = await supabase.from("customer_risk_profiles").upsert(
        [
          {
            phone,
            customer_name: String(body.customer_name || "").trim(),
            manual_tag: manualTag,
            review_notes: reviewNotes,
            updated_by: operator,
            updated_at: new Date().toISOString(),
          },
        ],
        { onConflict: "phone" },
      );

      if (error) {
        return NextResponse.json(
          { success: false, error: error.message },
          { status: 400 },
        );
      }

      if (body.order_id) {
        await supabase
          .from("orders")
          .update({ manual_risk_tag: manualTag })
          .eq("order_id", String(body.order_id));

        await logOrderActivity({
          orderId: String(body.order_id),
          actionType: "customer_risk_updated",
          fieldChanged: "manual_risk_tag",
          newValue: `${manualTag || "None"} (${phone})`,
          reason: reviewNotes || reason || "Manual customer risk review",
          operator,
        });
      }

      return NextResponse.json({ success: true });
    }

    if (action === "create_manual_order") {
      const customerName = String(body.name || "").trim();
      const customerPhone = normalizePhoneNumber(
        body.number || body.phone || "",
      );
      const address = cleanDeliveryAddress(body.address || "");

      if (!customerName || !customerPhone || !address || address === "N/A") {
        return NextResponse.json(
          {
            success: false,
            error: "কাস্টমারের নাম, সঠিক ফোন নম্বর এবং ঠিকানা আবশ্যক।",
          },
          { status: 400 },
        );
      }

      const orderId =
        String(body.order_id || "").trim() ||
        `ORD-${Date.now().toString().slice(-6)}`;

      const items = Array.isArray(body.items) ? body.items : [];
      const subtotal = Number(
        body.subtotal ??
          items.reduce(
            (sum: number, it: any) =>
              sum +
              Number(it.price || 0) *
                Math.max(1, Number(it.quantity ?? it.qty ?? 1)),
            0,
          ),
      );
      const discountAmount = Math.max(0, Number(body.discount_amount || 0));
      const deliveryCharge = Math.max(0, Number(body.delivery_charge ?? 120));
      const collectionAmount = Math.max(
        0,
        Number(
          body.collection_amount ?? subtotal - discountAmount + deliveryCharge,
        ),
      );
      const advancePaid = Math.max(0, Number(body.advance_paid || 0));
      const paymentMethod = String(body.payment_method || "COD");
      const orderSource = String(body.order_source || "Manual / Phone");

      const addressParts = [address];
      if (body.thana) addressParts.push(`থানা: ${body.thana}`);
      if (body.district) addressParts.push(`জেলা: ${body.district}`);
      if (body.division) addressParts.push(`বিভাগ: ${body.division}`);
      const fullAddress = cleanDeliveryAddress(addressParts.join(", "));

      const { data, error } = await supabase
        .from("orders")
        .insert([
          {
            order_id: orderId,
            name: customerName,
            number: customerPhone,
            customer_email: String(body.customer_email || "").trim(),
            address: fullAddress,
            division: String(body.division || "").trim(),
            district: String(body.district || "").trim(),
            thana: String(body.thana || "").trim(),
            items,
            subtotal,
            discount_amount: discountAmount,
            delivery_charge: deliveryCharge,
            collection_amount: collectionAmount,
            advance_paid: advancePaid,
            due_amount: Math.max(0, collectionAmount - advancePaid),
            expected_settlement: Math.max(0, collectionAmount - advancePaid),
            payment_method: paymentMethod,
            payment_status:
              advancePaid >= collectionAmount && collectionAmount > 0
                ? "paid"
                : advancePaid > 0
                  ? "partial"
                  : "unpaid",
            status: "pending",
            oms_stage: "new_order",
            courier_provider: String(body.courier_provider || "Steadfast"),
            courier_status: "not_booked",
            internal_notes: String(body.internal_notes || "").trim(),
            order_source: orderSource,
            assigned_staff: String(body.assigned_staff || operator).trim(),
            utm_source: orderSource,
            is_deleted: false,
            updated_at: new Date().toISOString(),
          },
        ])
        .select()
        .single();

      if (error) {
        console.error("Supabase orders insert error:", error);
        return NextResponse.json(
          { success: false, error: error.message || "Database insert failed" },
          { status: 400 },
        );
      }

      if (advancePaid > 0) {
        await recordFinancialLedgerEntry({
          orderId,
          entryType: "advance_payment",
          direction: "credit",
          amount: advancePaid,
          paymentMethod,
          referenceNo: String(body.payment_reference || ""),
          reason: reason || "Manual order advance payment",
          operator,
          idempotencyKey: `adv_${orderId}_${advancePaid}`,
        });
      }

      await logOrderActivity({
        orderId,
        actionType: "manual_order_created",
        fieldChanged: "oms_stage",
        newValue: "new_order",
        reason: reason || `Created via ${orderSource}`,
        operator,
        metadata: { collectionAmount, advancePaid, orderSource },
      });

      return NextResponse.json({
        success: true,
        order: data,
      });
    }

    if (action === "bulk_action") {
      const orderIds = Array.isArray(body.order_ids) ? body.order_ids : [];
      const bulkType = String(body.bulk_type || "").trim();
      if (orderIds.length === 0 || !bulkType) {
        return NextResponse.json(
          { success: false, error: "Bulk order IDs and bulk_type are required." },
          { status: 400 },
        );
      }

      let processedCount = 0;
      for (const rawId of orderIds) {
        const ord = await findOrderRow(String(rawId));
        if (!ord || ord.is_deleted) continue;
        const oid = String(ord.order_id || ord.id);

        if (bulkType === "verify") {
          const { error } = await supabase
            .from("orders")
            .update({
              is_verified: true,
              verified_by: operator,
              verified_at: new Date().toISOString(),
              updated_at: new Date().toISOString(),
            })
            .eq("id", ord.id);
          if (!error) {
            processedCount++;
            await logOrderActivity({
              orderId: oid,
              actionType: "order_verified",
              fieldChanged: "is_verified",
              previousValue: "false",
              newValue: "true",
              reason: reason || "Bulk verification",
              operator,
            });
          }
        } else if (bulkType === "assign_staff") {
          const staff = String(body.assigned_staff || operator).trim();
          const { error } = await supabase
            .from("orders")
            .update({
              assigned_staff: staff,
              updated_at: new Date().toISOString(),
            })
            .eq("id", ord.id);
          if (!error) {
            processedCount++;
            await logOrderActivity({
              orderId: oid,
              actionType: "staff_assigned",
              fieldChanged: "assigned_staff",
              previousValue: String(ord.assigned_staff || ""),
              newValue: staff,
              reason: reason || "Bulk staff assignment",
              operator,
            });
          }
        } else if (bulkType === "change_stage") {
          const targetSt = String(body.stage || "").trim() as OmsStage;
          if (!targetSt || !OMS_STAGES[targetSt]) continue;
          const patch: Record<string, any> = {
            oms_stage: targetSt,
            status: OMS_STAGES[targetSt].legacyStatus,
            updated_at: new Date().toISOString(),
          };
          if (targetSt === "confirmed" && body.auto_verify_on_confirm) {
            patch.is_verified = true;
            patch.verified_by = operator;
            patch.verified_at = new Date().toISOString();
          }
          const { error } = await supabase
            .from("orders")
            .update(patch)
            .eq("id", ord.id);
          if (!error) {
            processedCount++;
            await logOrderActivity({
              orderId: oid,
              actionType: "bulk_stage_changed",
              fieldChanged: "oms_stage",
              previousValue: resolveOmsStage(ord),
              newValue: targetSt,
              reason: reason || `Bulk move to ${targetSt}`,
              operator,
            });
          }
        }
      }

      return NextResponse.json({ success: true, processedCount });
    }

    const targetIdentifier = String(
      body.order_id || body.orderId || body.id || "",
    ).trim();
    if (!targetIdentifier) {
      return NextResponse.json(
        { success: false, error: "Order identifier is required." },
        { status: 400 },
      );
    }

    const existingOrder = await findOrderRow(targetIdentifier);
    if (!existingOrder) {
      return NextResponse.json(
        { success: false, error: `Order '${targetIdentifier}' not found.` },
        { status: 404 },
      );
    }

    const canonicalOrderId = String(existingOrder.order_id || existingOrder.id);
    const rulesMap = await getAutomationRulesMap();
    const orderItems = extractItemsArray(existingOrder);

    if (action === "verify_order") {
      const verified = body.is_verified !== false;
      const { data: updated, error } = await supabase
        .from("orders")
        .update({
          is_verified: verified,
          verified_by: verified ? operator : "",
          verified_at: verified ? new Date().toISOString() : null,
          updated_at: new Date().toISOString(),
        })
        .eq("id", existingOrder.id)
        .select()
        .single();

      if (error) {
        return NextResponse.json(
          { success: false, error: error.message },
          { status: 400 },
        );
      }

      await logOrderActivity({
        orderId: canonicalOrderId,
        actionType: verified ? "order_verified" : "verification_revoked",
        fieldChanged: "is_verified",
        previousValue: String(Boolean(existingOrder.is_verified)),
        newValue: String(verified),
        reason: reason || (verified ? "Customer verified" : "Verification revoked"),
        operator,
      });

      return NextResponse.json({ success: true, order: updated });
    }

    if (action === "reopen_order") {
      if (!reason) {
        return NextResponse.json(
          {
            success: false,
            error: "Cancelled অর্ডার পুনরায় চালু করার কারণ লেখা বাধ্যতামূলক।",
          },
          { status: 400 },
        );
      }

      const { data: updated, error } = await supabase
        .from("orders")
        .update({
          oms_stage: "verification",
          status: OMS_STAGES.verification.legacyStatus,
          updated_at: new Date().toISOString(),
        })
        .eq("id", existingOrder.id)
        .select()
        .single();

      if (error) {
        return NextResponse.json(
          { success: false, error: error.message },
          { status: 400 },
        );
      }

      await logOrderActivity({
        orderId: canonicalOrderId,
        actionType: "order_reopened",
        fieldChanged: "oms_stage",
        previousValue: resolveOmsStage(existingOrder),
        newValue: "verification",
        reason,
        operator,
      });

      return NextResponse.json({ success: true, order: updated });
    }

    if (action === "inspect_return") {
      const inspectionResult = String(body.inspection_result || "good_restock");
      const currentStockState = String(existingOrder.stock_state || "none");
      let nextStockState = currentStockState;

      if (inspectionResult === "good_restock" && orderItems.length > 0) {
        const stockRes = await runOrderStockMovement({
          items: orderItems,
          kind: "restock",
          orderId: canonicalOrderId,
          operator,
          reason: reason || "Return inspected — good condition restocked",
        });
        if (!stockRes.success) {
          return NextResponse.json(
            { success: false, error: stockRes.error },
            { status: 400 },
          );
        }
        nextStockState = "restocked";
      } else if (inspectionResult === "damaged" && orderItems.length > 0) {
        const stockRes = await runOrderStockMovement({
          items: orderItems,
          kind: "damaged",
          orderId: canonicalOrderId,
          operator,
          reason: reason || "Return inspected — damaged item",
        });
        if (!stockRes.success) {
          return NextResponse.json(
            { success: false, error: stockRes.error },
            { status: 400 },
          );
        }
      }

      const { data: updated, error } = await supabase
        .from("orders")
        .update({
          return_inspection_status: inspectionResult,
          stock_state: nextStockState,
          updated_at: new Date().toISOString(),
        })
        .eq("id", existingOrder.id)
        .select()
        .single();

      if (error) {
        return NextResponse.json(
          { success: false, error: error.message },
          { status: 400 },
        );
      }

      await logOrderActivity({
        orderId: canonicalOrderId,
        actionType: "return_inspected",
        fieldChanged: "return_inspection_status",
        previousValue: String(existingOrder.return_inspection_status || "none"),
        newValue: inspectionResult,
        reason: reason || "Return inspection recorded",
        operator,
      });

      return NextResponse.json({ success: true, order: updated });
    }

    if (action === "change_stage") {
      const requestedStage = String(
        body.target_stage || body.stage || "",
      ).trim() as OmsStage;
      const forceOverride = Boolean(body.force_override);

      if (!requestedStage || !OMS_STAGES[requestedStage]) {
        return NextResponse.json(
          { success: false, error: "Invalid OMS stage provided." },
          { status: 400 },
        );
      }

      const currentStage = resolveOmsStage(existingOrder);
      if (currentStage === requestedStage) {
        return NextResponse.json({
          success: true,
          order: existingOrder,
          message: "Order is already in this stage.",
        });
      }

      const transitionCheck = validateStageTransition(
        existingOrder,
        requestedStage,
        {
          overrideUnverified:
            Boolean(body.auto_verify_on_confirm) || forceOverride,
        },
      );
      if (!transitionCheck.valid && !forceOverride) {
        return NextResponse.json(
          {
            success: false,
            requiresOverride: true,
            error:
              transitionCheck.error ||
              `${OMS_STAGES[currentStage].label} থেকে সরাসরি ${OMS_STAGES[requestedStage].label} এ নেওয়া যাবে না।`,
          },
          { status: 409 },
        );
      }

      const requiresReason =
        requestedStage === "cancelled" ||
        requestedStage === "returned" ||
        requestedStage === "on_hold" ||
        forceOverride;

      if (requiresReason && !reason) {
        return NextResponse.json(
          {
            success: false,
            error: "এই স্টেজ পরিবর্তনের জন্য একটি কারণ (Reason) লেখা বাধ্যতামূলক।",
          },
          { status: 400 },
        );
      }

      if (
        requestedStage === "ready_to_ship" ||
        requestedStage === "shipped"
      ) {
        const cleanAddr = cleanDeliveryAddress(existingOrder.address);
        const cleanPhone = normalizePhoneNumber(existingOrder.number);
        if (!cleanPhone || cleanPhone.length < 10) {
          return NextResponse.json(
            {
              success: false,
              error: "শিপিংয়ে পাঠানোর আগে সঠিক ফোন নম্বর থাকতে হবে।",
            },
            { status: 400 },
          );
        }
        if (!cleanAddr || cleanAddr === "N/A") {
          return NextResponse.json(
            {
              success: false,
              error: "শিপিংয়ে পাঠানোর আগে সঠিক ডেলিভারি ঠিকানা থাকতে হবে।",
            },
            { status: 400 },
          );
        }
      }

      const updatePayload: Record<string, any> = {
        oms_stage: requestedStage,
        status: OMS_STAGES[requestedStage].legacyStatus,
        updated_at: new Date().toISOString(),
      };

      if (
        String(requestedStage) === "confirmed" ||
        (requestedStage === "processing" && body.auto_verify_on_confirm)
      ) {
        updatePayload.is_verified = true;
        updatePayload.verified_by = operator;
        updatePayload.verified_at = new Date().toISOString();
      }

      if (requestedStage === "shipped" && !existingOrder.shipped_at) {
        updatePayload.shipped_at = new Date().toISOString();
        if (
          !existingOrder.courier_status ||
          existingOrder.courier_status === "not_booked"
        ) {
          updatePayload.courier_status = "booked";
        }
      }

      if (requestedStage === "delivered" && !existingOrder.delivered_at) {
        updatePayload.delivered_at = new Date().toISOString();
        updatePayload.courier_status = "delivered";
        updatePayload.expected_settlement = Math.max(
          0,
          Number(existingOrder.collection_amount || 0) -
            Number(existingOrder.advance_paid || 0) -
            Number(existingOrder.courier_charge || 0),
        );
      }

      if (requestedStage === "delivery_failed") {
        updatePayload.delivery_attempts =
          Number(existingOrder.delivery_attempts || 0) + 1;
        updatePayload.failed_reason =
          body.failed_reason || reason || existingOrder.failed_reason || "";
      }

      if (requestedStage === "returned") {
        updatePayload.return_inspection_status =
          existingOrder.return_inspection_status === "none"
            ? "pending_inspection"
            : existingOrder.return_inspection_status;
        if (reason) updatePayload.failed_reason = reason;
      }

      if (requestedStage === "cancelled") {
        updatePayload.failed_reason = reason || existingOrder.failed_reason || "";
      }

      const currentStockState = String(existingOrder.stock_state || "none");
      let nextStockState = currentStockState;

      if (
        (["confirmed", "packing", "processing", "ready_to_ship"].includes(
          String(requestedStage),
        )) &&
        rulesMap.auto_reserve_on_confirm &&
        currentStockState === "none" && 
        rulesMap.auto_reserve_on_confirm &&
        currentStockState === "none" &&
        orderItems.length > 0
      ) {
        const stockRes = await runOrderStockMovement({
          items: orderItems,
          kind: "reserve",
          orderId: canonicalOrderId,
          operator,
          reason: `Auto-reserved on ${requestedStage}`,
        });
        if (!stockRes.success && !forceOverride) {
          return NextResponse.json(
            {
              success: false,
              error: stockRes.error || "পর্যাপ্ত স্টক নেই।",
            },
            { status: 400 },
          );
        }
        if (stockRes.success) {
          nextStockState = "reserved";
        }
      }

      if (
        requestedStage === "shipped" &&
        currentStockState !== "deducted" &&
        orderItems.length > 0
      ) {
        const stockRes = await runOrderStockMovement({
          items: orderItems,
          kind: "deduct",
          orderId: canonicalOrderId,
          operator,
          reason: "Stock deducted on shipment",
        });
        if (!stockRes.success && !forceOverride) {
          return NextResponse.json(
            {
              success: false,
              error: stockRes.error || "স্টক ডিডাক্ট করা যায়নি।",
            },
            { status: 400 },
          );
        }
        if (stockRes.success) {
          nextStockState = "deducted";
        }
      }

      if (
        requestedStage === "cancelled" &&
        rulesMap.auto_release_on_cancel &&
        orderItems.length > 0
      ) {
        if (currentStockState === "reserved") {
          const rel = await runOrderStockMovement({
            items: orderItems,
            kind: "release",
            orderId: canonicalOrderId,
            operator,
            reason: reason || "Order cancelled",
          });
          if (rel.success) nextStockState = "released";
        } else if (currentStockState === "deducted") {
          const ret = await runOrderStockMovement({
            items: orderItems,
            kind: "restock",
            orderId: canonicalOrderId,
            operator,
            reason: reason || "Order cancelled after ship",
          });
          if (ret.success) nextStockState = "restocked";
        }
      }

      if (
        requestedStage === "returned" &&
        rulesMap.auto_return_workflow &&
        currentStockState === "deducted" &&
        orderItems.length > 0
      ) {
        const ret = await runOrderStockMovement({
          items: orderItems,
          kind: "restock",
          orderId: canonicalOrderId,
          operator,
          reason: reason || "Parcel returned to warehouse",
        });
        if (ret.success) nextStockState = "restocked";
      }

      updatePayload.stock_state = nextStockState;
      updatePayload.stock_processed =
        nextStockState === "deducted" || nextStockState === "restocked";

      const { data: updatedOrder, error: updateErr } = await supabase
        .from("orders")
        .update(updatePayload)
        .eq("id", existingOrder.id)
        .select()
        .single();

      if (updateErr) {
        return NextResponse.json(
          { success: false, error: updateErr.message },
          { status: 400 },
        );
      }

      let metaCapiTriggered = false;
      if (
        requestedStage === "delivered" &&
        rulesMap.auto_sales_record_delivered
      ) {
        const clientIp =
          request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
          request.headers.get("x-real-ip") ||
          "127.0.0.1";
        const userAgent = request.headers.get("user-agent") || "";
        const referer = request.headers.get("referer") || "";

        await triggerMetaPurchaseCAPI({
          phone: existingOrder.number,
          name: existingOrder.name,
          value: Number(existingOrder.collection_amount || 0),
          orderId: canonicalOrderId,
          consignmentId: existingOrder.tracking_id || "",
          clientIp,
          userAgent,
          eventSourceUrl: referer,
        });
        metaCapiTriggered = true;
      }

      await logOrderActivity({
        orderId: canonicalOrderId,
        actionType: forceOverride
          ? "stage_force_overridden"
          : "stage_changed",
        fieldChanged: "oms_stage",
        previousValue: currentStage,
        newValue: requestedStage,
        reason,
        operator,
        metadata: {
          stockState: nextStockState,
          metaCapiTriggered,
        },
      });

      return NextResponse.json({
        success: true,
        order: updatedOrder,
        metaCapiTriggered,
      });
    }

    if (action === "update_order_details") {
      const patch: Record<string, any> = {
        updated_at: new Date().toISOString(),
      };

      if (typeof body.name === "string" && body.name.trim()) {
        patch.name = body.name.trim();
      }
      if (typeof body.number === "string" && body.number.trim()) {
        patch.number = normalizePhoneNumber(body.number.trim());
      }
      if (typeof body.address === "string" && body.address.trim()) {
        patch.address = cleanDeliveryAddress(body.address.trim());
      }
      if (typeof body.division === "string") patch.division = body.division.trim();
      if (typeof body.district === "string") patch.district = body.district.trim();
      if (typeof body.thana === "string") patch.thana = body.thana.trim();
      if (typeof body.internal_notes === "string") {
        patch.internal_notes = body.internal_notes.trim();
      }
      if (typeof body.assigned_staff === "string") {
        patch.assigned_staff = body.assigned_staff.trim();
      }
      if (typeof body.courier_provider === "string") {
        patch.courier_provider = body.courier_provider.trim();
      }
      if (typeof body.tracking_id === "string") {
        patch.tracking_id = body.tracking_id.trim();
      }

      if (Array.isArray(body.items)) {
        patch.items = body.items;
        const calcSubtotal = body.items.reduce(
          (sum: number, it: any) =>
            sum +
            Number(it.price || 0) *
              Math.max(1, Number(it.quantity ?? it.qty ?? 1)),
          0,
        );
        patch.subtotal = Number(body.subtotal ?? calcSubtotal);
      }

      if (body.discount_amount !== undefined) {
        patch.discount_amount = Math.max(0, Number(body.discount_amount || 0));
      }
      if (body.delivery_charge !== undefined) {
        patch.delivery_charge = Math.max(0, Number(body.delivery_charge || 0));
      }
      if (body.collection_amount !== undefined) {
        patch.collection_amount = Math.max(
          0,
          Number(body.collection_amount || 0),
        );
      } else if (
        patch.subtotal !== undefined ||
        patch.discount_amount !== undefined ||
        patch.delivery_charge !== undefined
      ) {
        const sub = Number(patch.subtotal ?? existingOrder.subtotal ?? 0);
        const disc = Number(
          patch.discount_amount ?? existingOrder.discount_amount ?? 0,
        );
        const del = Number(
          patch.delivery_charge ?? existingOrder.delivery_charge ?? 0,
        );
        patch.collection_amount = Math.max(0, sub - disc + del);
      }

      const finalCollection = Number(
        patch.collection_amount ?? existingOrder.collection_amount ?? 0,
      );
      const finalAdvance = Number(existingOrder.advance_paid ?? 0);
      const finalCourier = Number(existingOrder.courier_charge ?? 0);
      const finalActualSettle = Number(existingOrder.actual_settlement ?? 0);
      const finalRefund = Number(existingOrder.refunded_amount ?? 0);

      patch.expected_settlement = Math.max(
        0,
        finalCollection - finalAdvance - finalCourier,
      );
      patch.due_amount = Math.max(
        0,
        finalCollection - finalAdvance - finalActualSettle + finalRefund,
      );

      const { data: updated, error } = await supabase
        .from("orders")
        .update(patch)
        .eq("id", existingOrder.id)
        .select()
        .single();

      if (error) {
        return NextResponse.json(
          { success: false, error: error.message },
          { status: 400 },
        );
      }

      await logOrderActivity({
        orderId: canonicalOrderId,
        actionType: "order_details_updated",
        fieldChanged: Object.keys(patch).join(", "),
        newValue: JSON.stringify({
          collection_amount: patch.collection_amount,
          address: patch.address,
        }),
        reason: reason || "Order details/items/pricing edited",
        operator,
      });

      return NextResponse.json({ success: true, order: updated });
    }

    if (action === "record_payment" || action === "record_payment_or_settlement") {
      const entryType = String(
        body.entry_type || body.payment_type || "advance_payment",
      ).trim();

      if (
        entryType === "cod_settlement" ||
        entryType === "courier_fee" ||
        entryType === "return_fee"
      ) {
        const amount = Math.max(0, Number(body.amount || 0));
        const referenceNo = String(body.reference_no || "").trim();
        const collectionAmount = Number(existingOrder.collection_amount || 0);
        const advancePaid = Number(existingOrder.advance_paid || 0);
        const refundedAmount = Number(existingOrder.refunded_amount || 0);

        const nextCourierCharge =
          entryType === "courier_fee"
            ? amount
            : Number(existingOrder.courier_charge || 0);
        const nextReturnCharge =
          entryType === "return_fee"
            ? amount
            : Number(existingOrder.return_charge || 0);
        const nextActualSettle =
          entryType === "cod_settlement"
            ? amount
            : Number(existingOrder.actual_settlement || 0);

        const expectedSettlement = Math.max(
          0,
          Number(
            (collectionAmount - advancePaid - nextCourierCharge).toFixed(2),
          ),
        );
        const difference = Number(
          (nextActualSettle - expectedSettlement).toFixed(2),
        );
        const dueAmount = Math.max(
          0,
          Number(
            (
              collectionAmount -
              advancePaid -
              nextActualSettle +
              refundedAmount
            ).toFixed(2),
          ),
        );

        await recordFinancialLedgerEntry({
          orderId: canonicalOrderId,
          entryType: entryType as any,
          direction: entryType === "cod_settlement" ? "credit" : "debit",
          amount,
          paymentMethod:
            String(body.payment_method || "") ||
            existingOrder.courier_provider ||
            "Steadfast",
          referenceNo,
          reason: reason || `${entryType} recorded`,
          operator,
          idempotencyKey: `fin_${canonicalOrderId}_${entryType}_${amount}_${referenceNo || Date.now()}`,
        });

        const { data: updated, error } = await supabase
          .from("orders")
          .update({
            courier_charge: nextCourierCharge,
            return_charge: nextReturnCharge,
            expected_settlement: expectedSettlement,
            actual_settlement: nextActualSettle,
            settlement_status:
              entryType === "cod_settlement"
                ? Math.abs(difference) < 0.01
                  ? "settled"
                  : "discrepancy"
                : existingOrder.settlement_status || "pending",
            settlement_date:
              entryType === "cod_settlement"
                ? new Date().toISOString()
                : existingOrder.settlement_date || null,
            due_amount: dueAmount,
            payment_status:
              dueAmount <= 0.01 ? "paid" : existingOrder.payment_status,
            updated_at: new Date().toISOString(),
          })
          .eq("id", existingOrder.id)
          .select()
          .single();

        if (error) {
          return NextResponse.json(
            { success: false, error: error.message },
            { status: 400 },
          );
        }

        await logOrderActivity({
          orderId: canonicalOrderId,
          actionType: "courier_settlement_recorded",
          fieldChanged: entryType,
          previousValue: String(existingOrder.actual_settlement || 0),
          newValue: String(amount),
          reason: reason || `Ref: ${referenceNo || "N/A"}`,
          operator,
        });

        return NextResponse.json({ success: true, order: updated });
      }

      const amount = Number(body.amount || 0);
      const isRefund = entryType === "refund";
      const ledgerEntryType =
        entryType === "refund"
          ? "refund"
          : entryType === "partial_payment" || entryType === "partial"
            ? "partial_payment"
            : entryType === "adjustment"
              ? "adjustment"
              : "advance_payment";
      const paymentMethod = String(body.payment_method || "bKash");
      const referenceNo = String(body.reference_no || "").trim();

      if (!Number.isFinite(amount) || amount <= 0) {
        return NextResponse.json(
          { success: false, error: "সঠিক পেমেন্টের পরিমাণ লিখুন।" },
          { status: 400 },
        );
      }

      const idempotencyKey =
        String(body.idempotency_key || "").trim() ||
        `pay_${canonicalOrderId}_${ledgerEntryType}_${amount}_${referenceNo || Date.now()}`;

      const ledgerRes = await recordFinancialLedgerEntry({
        orderId: canonicalOrderId,
        entryType: ledgerEntryType,
        direction: isRefund ? "debit" : "credit",
        amount,
        paymentMethod,
        referenceNo,
        reason:
          reason ||
          (isRefund
            ? "Customer refund recorded"
            : "Advance/partial payment recorded"),
        operator,
        idempotencyKey,
      });

      if (!ledgerRes.success) {
        return NextResponse.json(
          { success: false, error: ledgerRes.error },
          { status: 400 },
        );
      }

      const prevAdvance = Number(existingOrder.advance_paid || 0);
      const prevRefund = Number(existingOrder.refunded_amount || 0);
      const nextAdvance = isRefund ? prevAdvance : prevAdvance + amount;
      const nextRefund = isRefund ? prevRefund + amount : prevRefund;

      const collectionAmount = Number(existingOrder.collection_amount || 0);
      const courierCharge = Number(existingOrder.courier_charge || 0);
      const actualSettlement = Number(existingOrder.actual_settlement || 0);

      const nextPaymentStatus =
        nextAdvance >= collectionAmount && collectionAmount > 0
          ? "paid"
          : nextAdvance > 0
            ? "partial"
            : "unpaid";

      const nextDue = Math.max(
        0,
        Number(
          (
            collectionAmount -
            nextAdvance -
            actualSettlement +
            nextRefund
          ).toFixed(2),
        ),
      );
      const nextExpectedSettlement = Math.max(
        0,
        Number((collectionAmount - nextAdvance - courierCharge).toFixed(2)),
      );

      const { data: updated, error } = await supabase
        .from("orders")
        .update({
          advance_paid: nextAdvance,
          refunded_amount: nextRefund,
          payment_method: paymentMethod,
          payment_status: nextPaymentStatus,
          due_amount: nextDue,
          expected_settlement: nextExpectedSettlement,
          updated_at: new Date().toISOString(),
        })
        .eq("id", existingOrder.id)
        .select()
        .single();

      if (error) {
        return NextResponse.json(
          { success: false, error: error.message },
          { status: 400 },
        );
      }

      await logOrderActivity({
        orderId: canonicalOrderId,
        actionType: isRefund ? "refund_recorded" : "payment_recorded",
        fieldChanged: isRefund ? "refunded_amount" : "advance_paid",
        previousValue: String(isRefund ? prevRefund : prevAdvance),
        newValue: String(isRefund ? nextRefund : nextAdvance),
        reason: reason || `${paymentMethod} (${referenceNo || "No Ref"})`,
        operator,
      });

      return NextResponse.json({ success: true, order: updated });
    }

    if (action === "record_courier_settlement") {
      const courierCharge = Math.max(
        0,
        Number(body.courier_charge ?? existingOrder.courier_charge ?? 0),
      );
      const returnCharge = Math.max(
        0,
        Number(body.return_charge ?? existingOrder.return_charge ?? 0),
      );
      const actualSettlement = Math.max(0, Number(body.actual_settlement || 0));
      const referenceNo = String(body.reference_no || "").trim();
      const markCompleted = Boolean(body.mark_completed);

      const collectionAmount = Number(existingOrder.collection_amount || 0);
      const advancePaid = Number(existingOrder.advance_paid || 0);
      const refundedAmount = Number(existingOrder.refunded_amount || 0);

      const expectedSettlement = Math.max(
        0,
        Number((collectionAmount - advancePaid - courierCharge).toFixed(2)),
      );
      const difference = Number(
        (actualSettlement - expectedSettlement).toFixed(2),
      );
      const dueAmount = Math.max(
        0,
        Number(
          (
            collectionAmount -
            advancePaid -
            actualSettlement +
            refundedAmount
          ).toFixed(2),
        ),
      );

      if (actualSettlement > 0) {
        await recordFinancialLedgerEntry({
          orderId: canonicalOrderId,
          entryType: "cod_settlement",
          direction: "credit",
          amount: actualSettlement,
          paymentMethod: existingOrder.courier_provider || "Steadfast COD",
          referenceNo,
          reason: reason || "Courier COD payout settled",
          operator,
          idempotencyKey: `settle_${canonicalOrderId}_${actualSettlement}_${referenceNo || "default"}`,
        });
      }

      if (courierCharge > 0) {
        await recordFinancialLedgerEntry({
          orderId: canonicalOrderId,
          entryType: "courier_fee",
          direction: "debit",
          amount: courierCharge,
          paymentMethod: existingOrder.courier_provider || "Steadfast",
          referenceNo,
          reason: reason || "Courier delivery charge",
          operator,
          idempotencyKey: `cfee_${canonicalOrderId}_${courierCharge}`,
        });
      }

      if (returnCharge > 0) {
        await recordFinancialLedgerEntry({
          orderId: canonicalOrderId,
          entryType: "return_fee",
          direction: "debit",
          amount: returnCharge,
          paymentMethod: existingOrder.courier_provider || "Steadfast",
          referenceNo,
          reason: reason || "Courier return charge",
          operator,
          idempotencyKey: `rfee_${canonicalOrderId}_${returnCharge}`,
        });
      }

      const nextStage: OmsStage = markCompleted
        ? "completed"
        : resolveOmsStage(existingOrder);

      const { data: updated, error } = await supabase
        .from("orders")
        .update({
          courier_charge: courierCharge,
          return_charge: returnCharge,
          expected_settlement: expectedSettlement,
          actual_settlement: actualSettlement,
          settlement_status:
            Math.abs(difference) < 0.01 ? "settled" : "discrepancy",
          settlement_date: new Date().toISOString(),
          due_amount: dueAmount,
          payment_status:
            dueAmount <= 0.01 ? "paid" : existingOrder.payment_status,
          oms_stage: nextStage,
          status: OMS_STAGES[nextStage].legacyStatus,
          updated_at: new Date().toISOString(),
        })
        .eq("id", existingOrder.id)
        .select()
        .single();

      if (error) {
        return NextResponse.json(
          { success: false, error: error.message },
          { status: 400 },
        );
      }

      await logOrderActivity({
        orderId: canonicalOrderId,
        actionType: "courier_settlement_recorded",
        fieldChanged: "actual_settlement",
        previousValue: String(existingOrder.actual_settlement || 0),
        newValue: `${actualSettlement} (Expected: ${expectedSettlement}, Diff: ${difference})`,
        reason: reason || `Ref: ${referenceNo || "N/A"}`,
        operator,
      });

      return NextResponse.json({ success: true, order: updated });
    }

    if (action === "soft_delete_order") {
      if (!reason) {
        return NextResponse.json(
          {
            success: false,
            error: "অর্ডার ডিলিট/আর্কাইভ করার কারণ লেখা বাধ্যতামূলক।",
          },
          { status: 400 },
        );
      }

      const { data: updated, error } = await supabase
        .from("orders")
        .update({
          is_deleted: true,
          deleted_at: new Date().toISOString(),
          deleted_by: operator,
          updated_at: new Date().toISOString(),
        })
        .eq("id", existingOrder.id)
        .select()
        .single();

      if (error) {
        return NextResponse.json(
          { success: false, error: error.message },
          { status: 400 },
        );
      }

      await logOrderActivity({
        orderId: canonicalOrderId,
        actionType: "order_soft_deleted",
        fieldChanged: "is_deleted",
        previousValue: "false",
        newValue: "true",
        reason,
        operator,
      });

      return NextResponse.json({ success: true, order: updated });
    }

    if (action === "restore_order") {
      const { data: updated, error } = await supabase
        .from("orders")
        .update({
          is_deleted: false,
          deleted_at: null,
          deleted_by: "",
          updated_at: new Date().toISOString(),
        })
        .eq("id", existingOrder.id)
        .select()
        .single();

      if (error) {
        return NextResponse.json(
          { success: false, error: error.message },
          { status: 400 },
        );
      }

      await logOrderActivity({
        orderId: canonicalOrderId,
        actionType: "order_restored",
        fieldChanged: "is_deleted",
        previousValue: "true",
        newValue: "false",
        reason: reason || "Restored from archive",
        operator,
      });

      return NextResponse.json({ success: true, order: updated });
    }

    if (action === "dispatch_courier") {
      const provider =
        String(
          body.courier_provider || existingOrder.courier_provider || "Steadfast",
        ).trim() || "Steadfast";
      const isSteadfast = provider.toLowerCase().includes("steadfast");
      const manualTracking = String(body.tracking_id || "").trim();
      const courierCharge = Math.max(
        0,
        Number(body.courier_charge ?? existingOrder.courier_charge ?? 0) || 0,
      );
      const currentStage = resolveOmsStage(existingOrder);

      if (existingOrder.is_deleted) {
        return NextResponse.json(
          { success: false, error: "ডিলিট করা অর্ডার কুরিয়ারে বুক করা যাবে না।" },
          { status: 400 },
        );
      }
      if (currentStage === "cancelled") {
        return NextResponse.json(
          { success: false, error: "Cancelled অর্ডার কুরিয়ারে বুক করা যাবে না।" },
          { status: 400 },
        );
      }
      if (!isSteadfast && !manualTracking) {
        return NextResponse.json(
          { success: false, error: "এই কুরিয়ারের জন্য Tracking ID লিখুন।" },
          { status: 400 },
        );
      }

      let trackingId = manualTracking;

      if (isSteadfast && !manualTracking) {
        if (!STEADFAST_API_KEY || !STEADFAST_SECRET_KEY) {
          return NextResponse.json(
            {
              success: false,
              error:
                "Steadfast API Key বা Secret Key (.env.local) সেট করা নেই।",
            },
            { status: 400 },
          );
        }

        if (existingOrder.tracking_id) {
          return NextResponse.json(
            {
              success: false,
              error: `এই অর্ডার ইতিমধ্যে বুকড (Tracking: ${existingOrder.tracking_id})।`,
            },
            { status: 400 },
          );
        }

        const phone = normalizePhoneNumber(existingOrder.number);
        if (!/^01\d{9}$/.test(phone)) {
          return NextResponse.json(
            {
              success: false,
              error: `ফোন নম্বর সঠিক নয় ("${existingOrder.number}")। ১১ ডিজিটের নম্বর (01XXXXXXXXX) দিন।`,
            },
            { status: 400 },
          );
        }

        const address = cleanDeliveryAddress(existingOrder.address);
        if (!address || address === "N/A") {
          return NextResponse.json(
            {
              success: false,
              error: "ডেলিভারি ঠিকানা নেই। আগে ঠিকানা আপডেট করুন।",
            },
            { status: 400 },
          );
        }

        const rawCod =
          Number(existingOrder.collection_amount || 0) -
          Number(existingOrder.advance_paid || 0);
        const codAmount = Math.max(0, Number.isFinite(rawCod) ? rawCod : 0);
        const customerNote = String(
          existingOrder.note || existingOrder.internal_notes || "",
        ).trim();

        const invoiceCode =
          canonicalOrderId.replace(/[^A-Za-z0-9_-]/g, "-") ||
          `ORD-${Date.now()}`;

        const sfPayload: Record<string, any> = {
          invoice: invoiceCode,
          recipient_name:
            String(existingOrder.name || "Customer")
              .trim()
              .slice(0, 100) || "Customer",
          recipient_phone: phone,
          recipient_address: address.slice(0, 250),
          cod_amount: codAmount,
        };
        if (customerNote) sfPayload.note = customerNote.slice(0, 250);

        let sfJson: any = null;
        let sfStatusCode = 0;
        try {
          const controller = new AbortController();
          const timer = setTimeout(() => controller.abort(), 15000);
          const sfRes = await fetch(
            "https://portal.packzy.com/api/v1/create_order",
            {
              method: "POST",
              headers: {
                "Api-Key": STEADFAST_API_KEY,
                "Secret-Key": STEADFAST_SECRET_KEY,
                "Content-Type": "application/json",
              },
              body: JSON.stringify(sfPayload),
              signal: controller.signal,
              cache: "no-store",
            },
          );
          clearTimeout(timer);
          sfStatusCode = sfRes.status;
          sfJson = await sfRes.json().catch(() => null);
        } catch (netErr: any) {
          console.error("Steadfast create_order network error:", netErr);
          return NextResponse.json(
            {
              success: false,
              error: `Steadfast সার্ভারে সংযোগ ব্যর্থ: ${netErr?.message || "timeout"}`,
            },
            { status: 502 },
          );
        }

        const consignmentId =
          sfJson?.consignment?.consignment_id ?? sfJson?.consignment_id;

        if (
          sfStatusCode < 200 ||
          sfStatusCode >= 300 ||
          Number(sfJson?.status ?? 200) !== 200 ||
          !consignmentId
        ) {
          const sfErrors = sfJson?.errors
            ? Object.values(sfJson.errors).flat().join(" | ")
            : "";
          console.error("Steadfast create_order rejected:", {
            sfStatusCode,
            sfPayload,
            sfJson,
          });
          return NextResponse.json(
            {
              success: false,
              error:
                sfErrors ||
                sfJson?.message ||
                `Steadfast বুকিং ব্যর্থ (HTTP ${sfStatusCode})`,
              steadfastDetails: sfJson || null,
            },
            { status: 400 },
          );
        }

        trackingId = String(consignmentId);
      }

      const nowIso = new Date().toISOString();
      const collectionAmount = Number(existingOrder.collection_amount || 0);
      const advancePaid = Number(existingOrder.advance_paid || 0);

      const updatePayload: Record<string, any> = {
        courier_provider: provider,
        tracking_id: trackingId,
        courier_status: "booked",
        courier_charge: courierCharge,
        expected_settlement: Math.max(
          0,
          collectionAmount - advancePaid - courierCharge,
        ),
        updated_at: nowIso,
      };

      const preShipStages: OmsStage[] = [
        "new_order",
        "verification",
        "confirmed",
        "processing",
        "ready_to_ship",
        "on_hold",
        "exchange",
      ];
      let stockWarning = "";

      if (preShipStages.includes(currentStage)) {
        updatePayload.oms_stage = "shipped";
        updatePayload.status = OMS_STAGES.shipped.legacyStatus;
        updatePayload.shipped_at = existingOrder.shipped_at || nowIso;

        const currentStockState = String(existingOrder.stock_state || "none");
        if (currentStockState !== "deducted" && orderItems.length > 0) {
          const stockRes = await runOrderStockMovement({
            items: orderItems,
            kind: "deduct",
            orderId: canonicalOrderId,
            operator,
            reason: "Stock deducted on courier dispatch",
          });
          if (stockRes.success) {
            updatePayload.stock_state = "deducted";
            updatePayload.stock_processed = true;
          } else {
            stockWarning = stockRes.error || "স্টক ডিডাক্ট করা যায়নি।";
          }
        }
      }

      const { data: updated, error: dispatchErr } = await supabase
        .from("orders")
        .update(updatePayload)
        .eq("id", existingOrder.id)
        .select()
        .single();

      if (dispatchErr) {
        return NextResponse.json(
          {
            success: false,
            error: `কুরিয়ারে বুক হয়েছে (Tracking: ${trackingId}) কিন্তু ডাটাবেজে সেভ হয়নি: ${dispatchErr.message}`,
          },
          { status: 500 },
        );
      }

      await logOrderActivity({
        orderId: canonicalOrderId,
        actionType: "courier_dispatched",
        fieldChanged: "tracking_id",
        previousValue: String(existingOrder.tracking_id || ""),
        newValue: `${provider}: ${trackingId}`,
        reason: reason || `Dispatched via ${provider}`,
        operator,
        metadata: { stockWarning },
      });

      return NextResponse.json({
        success: true,
        order: updated,
        consignmentId: trackingId,
        stockWarning,
      });
    }

    return NextResponse.json(
      { success: false, error: `Unsupported action: ${action}` },
      { status: 400 },
    );
  } catch (error: any) {
    console.error("OMS POST error:", error);
    return NextResponse.json(
      {
        success: false,
        error: error?.message || error?.details || "OMS action failed",
      },
      { status: 500 },
    );
  }
}