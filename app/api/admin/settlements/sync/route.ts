/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextResponse } from "next/server";
import {
  computeOrderFinancials,
  createReconciliationIssueIfMissing,
  getFinanceDb,
  isFinanceRuleEnabled,
  roundMoney,
} from "@/lib/finance-engine";

export async function POST() {
  try {
    const apiKey = process.env.STEADFAST_API_KEY;
    const secretKey = process.env.STEADFAST_SECRET_KEY;
    const baseUrl =
      process.env.STEADFAST_BASE_URL || "https://portal.packzy.com/api/v1";

    if (!apiKey || !secretKey) {
      return NextResponse.json(
        {
          success: false,
          message:
            "Steadfast API keys (.env.local) সেট করা নেই। ম্যানুয়াল সেটেলমেন্ট ব্যাচ ব্যবহার করতে পারেন।",
        },
        { status: 400 },
      );
    }

    const db = getFinanceDb();

    // Fetch active Steadfast orders from Supabase
    const { data: orders, error } = await db
      .from("orders")
      .select("*")
      .eq("is_deleted", false)
      .ilike("courier_provider", "%steadfast%")
      .not("tracking_id", "is", null)
      .order("id", { ascending: false })
      .limit(40);

    if (error) throw error;

    const codDeliveredRule = await isFinanceRuleEnabled(
      db,
      "cod_delivered_start_tracking",
    );

    let checkedCount = 0;
    let updatedCount = 0;

    for (const order of orders || []) {
      const trackingId = String(order.tracking_id || "").trim();
      if (!trackingId) continue;
      checkedCount++;

      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 5000);
        const res = await fetch(
          `${baseUrl}/status_by_cid/${encodeURIComponent(trackingId)}`,
          {
            method: "GET",
            headers: {
              "Api-Key": apiKey,
              "Secret-Key": secretKey,
              "Content-Type": "application/json",
            },
            signal: controller.signal,
            cache: "no-store",
          },
        );
        clearTimeout(timer);

        if (!res.ok) continue;
        const json: any = await res.json().catch(() => null);
        const rawStatus = String(
          json?.delivery_status || json?.status_label || "",
        )
          .trim()
          .toLowerCase();

        if (!rawStatus) continue;

        const oid = String(order.order_id || order.id);
        const patch: Record<string, any> = {
          courier_status: rawStatus,
          updated_at: new Date().toISOString(),
        };

        if (
          rawStatus.includes("delivered") &&
          codDeliveredRule &&
          order.cod_collection_status === "awaiting_delivery"
        ) {
          patch.oms_stage = "delivered";
          patch.status = "delivered";
          patch.delivered_at = order.delivered_at || new Date().toISOString();
          patch.cod_collection_status = "delivered_collection_pending";
        } else if (rawStatus.includes("return")) {
          patch.oms_stage = "returned";
          patch.status = "returned";
          patch.cod_collection_status = "returned_failed";
        } else if (rawStatus.includes("cancel")) {
          patch.oms_stage = "cancelled";
          patch.status = "cancelled";
          patch.cod_collection_status = "cancelled";
        }

        const calc = computeOrderFinancials({ ...order, ...patch });
        patch.expected_settlement = calc.expectedSettlement;
        patch.remaining_settlement = calc.remainingSettlement;

        await db.from("orders").update(patch).eq("id", order.id);
        updatedCount++;

        if (
          rawStatus.includes("delivered") &&
          roundMoney(order.courier_charge) <= 0
        ) {
          await createReconciliationIssueIfMissing(db, {
            issueCode: `MISS-CFEE-${oid}`,
            orderId: oid,
            issueType: "missing_courier_charges",
            expectedAmount: 70,
            actualAmount: 0,
            reason: `Steadfast delivered Order ${oid} (${trackingId}) has ৳0 courier charge recorded`,
          });
        }
      } catch {
        // Continue with next parcel safely
      }
    }

    return NextResponse.json({
      success: true,
      message: `Steadfast সিঙ্ক সম্পন্ন: ${checkedCount}টি কনসাইনমেন্ট চেক এবং ${updatedCount}টি অর্ডার আপডেট হয়েছে।`,
      checkedCount,
      updatedCount,
    });
  } catch (err: any) {
    console.error("Steadfast Sync Error:", err);
    return NextResponse.json(
      { success: false, message: err?.message || "Sync failed" },
      { status: 500 },
    );
  }
}