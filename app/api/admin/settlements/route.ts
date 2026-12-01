/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextRequest, NextResponse } from "next/server";
import {
  checkFinancePermission,
  computeOrderFinancials,
  createReconciliationIssueIfMissing,
  getFinanceDb,
  isFinanceRuleEnabled,
  postImmutableLedgerEntry,
  roundMoney,
} from "@/lib/finance-engine";

function getDateRangeBounds(
  range: string,
  from?: string | null,
  to?: string | null,
) {
  const now = new Date();
  const startOfDay = (d: Date) =>
    new Date(
      Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 0, 0, 0),
    );
  const endOfDay = (d: Date) =>
    new Date(
      Date.UTC(
        d.getUTCFullYear(),
        d.getUTCMonth(),
        d.getUTCDate(),
        23,
        59,
        59,
        999,
      ),
    );

  switch (range) {
    case "today":
      return { start: startOfDay(now), end: endOfDay(now) };
    case "yesterday": {
      const y = new Date(now);
      y.setUTCDate(y.getUTCDate() - 1);
      return { start: startOfDay(y), end: endOfDay(y) };
    }
    case "last_7_days": {
      const s = new Date(now);
      s.setUTCDate(s.getUTCDate() - 6);
      return { start: startOfDay(s), end: endOfDay(now) };
    }
    case "last_30_days": {
      const s = new Date(now);
      s.setUTCDate(s.getUTCDate() - 29);
      return { start: startOfDay(s), end: endOfDay(now) };
    }
    case "this_month": {
      const s = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
      return { start: s, end: endOfDay(now) };
    }
    case "previous_month": {
      const s = new Date(
        Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1),
      );
      const e = new Date(
        Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 0, 23, 59, 59, 999),
      );
      return { start: s, end: e };
    }
    case "custom": {
      if (from && to) {
        return {
          start: startOfDay(new Date(from)),
          end: endOfDay(new Date(to)),
        };
      }
      return null;
    }
    default:
      return null;
  }
}

function inDateRange(
  isoDate: string | null | undefined,
  bounds: { start: Date; end: Date } | null,
) {
  if (!bounds) return true;
  if (!isoDate) return false;
  const d = new Date(isoDate);
  if (Number.isNaN(d.getTime())) return false;
  return d >= bounds.start && d <= bounds.end;
}

async function safeSelect(
  queryPromise: PromiseLike<{ data: any[] | null; error: any }>,
  fallback: any[] = [],
): Promise<any[]> {
  try {
    const res = await queryPromise;
    if (res?.error) {
      console.warn("Finance safeSelect warning:", res.error?.message || res.error);
      return fallback;
    }
    return Array.isArray(res?.data) ? res.data : fallback;
  } catch (err: any) {
    console.warn("Finance safeSelect exception:", err?.message || err);
    return fallback;
  }
}

export async function GET(req: NextRequest) {
  try {
    const db = getFinanceDb();
    const { searchParams } = new URL(req.url);
    const range = searchParams.get("range") || "all";
    const from = searchParams.get("from");
    const to = searchParams.get("to");
    const bounds = getDateRangeBounds(range, from, to);

    // Fetch orders safely (handles schemas with or without is_deleted)
    let rawOrders = await safeSelect(
      db
        .from("orders")
        .select("*")
        .eq("is_deleted", false)
        .order("id", { ascending: false }) as any,
      [],
    );

    if (rawOrders.length === 0) {
      rawOrders = await safeSelect(
        db.from("orders").select("*").order("id", { ascending: false }) as any,
        [],
      );
    }

    const [
      allPayments,
      allBatches,
      allBatchItems,
      accounts,
      allLedger,
      issues,
      allRefunds,
      courierSettings,
      automationRules,
    ] = await Promise.all([
      safeSelect(
        db.from("payments").select("*").order("created_at", { ascending: false }) as any,
      ),
      safeSelect(
        db
          .from("settlement_batches")
          .select("*")
          .order("created_at", { ascending: false }) as any,
      ),
      safeSelect(
        db.from("settlement_batch_items").select("*").order("id", { ascending: false }) as any,
      ),
      safeSelect(
        db.from("financial_accounts").select("*").order("id", { ascending: true }) as any,
      ),
      safeSelect(
        db
          .from("financial_ledger")
          .select("*")
          .order("created_at", { ascending: false })
          .limit(500) as any,
      ),
      safeSelect(
        db
          .from("reconciliation_issues")
          .select("*")
          .order("created_at", { ascending: false }) as any,
      ),
      safeSelect(
        db.from("refunds").select("*").order("created_at", { ascending: false }) as any,
      ),
      safeSelect(
        db
          .from("courier_charge_settings")
          .select("*")
          .order("id", { ascending: true }) as any,
      ),
      safeSelect(
        db
          .from("finance_automation_rules")
          .select("*")
          .order("id", { ascending: true }) as any,
      ),
    ]);

    const visibleOrders = rawOrders.filter((o: any) => !o?.is_deleted);

    const enrichedOrders = visibleOrders.map((o: any) => {
      const calc = computeOrderFinancials(o);
      const canonicalOrderId = String(o.order_id || o.id);
      return {
        ...o,
        canonicalOrderId,
        ...calc,
      };
    });

    const filteredOrders = enrichedOrders.filter((o: any) =>
      inDateRange(o.created_at || o.date, bounds),
    );
    const filteredPayments = allPayments.filter((p: any) =>
      inDateRange(p.payment_date || p.created_at, bounds),
    );
    const filteredBatches = allBatches.filter((b: any) =>
      inDateRange(b.settlement_date || b.created_at, bounds),
    );
    const filteredLedger = allLedger.filter((l: any) =>
      inDateRange(l.occurred_at || l.created_at, bounds),
    );
    const filteredRefunds = allRefunds.filter((r: any) =>
      inDateRange(r.created_at, bounds),
    );

    const activeOrders = filteredOrders.filter(
      (o: any) =>
        String(o.oms_stage || o.status || "").toLowerCase() !== "cancelled",
    );

    const totalOrderValue = roundMoney(
      activeOrders.reduce((s: number, o: any) => s + o.orderTotal, 0),
    );

    const verifiedPayments = filteredPayments.filter(
      (p: any) =>
        p.verification_status === "verified" && p.payment_status === "verified",
    );

    const verifiedCustomerPaid = roundMoney(
      verifiedPayments.reduce((s: number, p: any) => s + roundMoney(p.amount), 0),
    );
    const totalReceivedSettlement = roundMoney(
      filteredBatches
        .filter((b: any) => b.verification_status === "verified")
        .reduce((s: number, b: any) => s + roundMoney(b.received_amount), 0),
    );

    const orderLevelSettled = roundMoney(
      activeOrders.reduce((s: number, o: any) => s + o.settledTotal, 0),
    );
    const effectiveReceivedSettlement =
      totalReceivedSettlement > 0 ? totalReceivedSettlement : orderLevelSettled;

    const totalPaymentReceived = roundMoney(
      verifiedCustomerPaid + effectiveReceivedSettlement,
    );

    const totalCodAmount = roundMoney(
      activeOrders.reduce((s: number, o: any) => s + o.codCollectionAmount, 0),
    );

    const totalOnlinePayment = roundMoney(
      verifiedPayments
        .filter((p: any) =>
          ["bkash", "nagad", "rocket", "bank_transfer", "card"].includes(
            p.payment_method,
          ),
        )
        .reduce((s: number, p: any) => s + roundMoney(p.amount), 0),
    );

    const totalAdvancePayment = roundMoney(
      verifiedPayments
        .filter((p: any) => p.payment_kind === "advance")
        .reduce((s: number, p: any) => s + roundMoney(p.amount), 0),
    );

    const totalPartialPayment = roundMoney(
      verifiedPayments
        .filter((p: any) => p.payment_kind === "partial")
        .reduce((s: number, p: any) => s + roundMoney(p.amount), 0),
    );

    const totalCodCollectedByCourier = roundMoney(
      activeOrders
        .filter((o: any) =>
          [
            "delivered_collection_pending",
            "collected_by_courier",
            "settlement_pending",
            "partially_settled",
            "fully_settled",
          ].includes(o.codStatus),
        )
        .reduce((s: number, o: any) => s + o.codCollectionAmount, 0),
    );

    const totalExpectedCodSettlement = roundMoney(
      activeOrders.reduce((s: number, o: any) => s + o.expectedSettlement, 0),
    );

    const totalPendingSettlement = roundMoney(
      activeOrders.reduce((s: number, o: any) => s + o.remainingSettlement, 0),
    );

    const totalCourierCharges = roundMoney(
      activeOrders.reduce((s: number, o: any) => s + o.courierCharge, 0),
    );

    const totalReturnCharges = roundMoney(
      filteredOrders.reduce((s: number, o: any) => s + o.returnCharge, 0),
    );

    const totalRefunds = roundMoney(
      filteredRefunds
        .filter((r: any) => ["paid", "completed"].includes(r.refund_status))
        .reduce((s: number, r: any) => s + roundMoney(r.refund_amount), 0),
    );

    const totalOutstandingAmount = roundMoney(
      activeOrders.reduce((s: number, o: any) => s + o.customerDue, 0),
    );

    const totalFinancialAdjustments = roundMoney(
      filteredLedger
        .filter((l: any) => l.category === "financial_adjustment")
        .reduce(
          (s: number, l: any) =>
            s +
            (l.direction === "credit"
              ? roundMoney(l.amount)
              : -roundMoney(l.amount)),
          0,
        ),
    );

    const totalUnreconciledTransactions = issues.filter(
      (i: any) =>
        i.resolution_status === "open" || i.resolution_status === "in_review",
    ).length;

    const courierMap: Record<string, any> = {};
    for (const o of activeOrders) {
      const cName =
        String(o.courier_provider || "Steadfast").trim() || "Steadfast";
      if (!courierMap[cName]) {
        courierMap[cName] = {
          courierName: cName,
          totalOrders: 0,
          codCollected: 0,
          expectedSettlement: 0,
          actualSettlement: 0,
          pendingSettlement: 0,
          courierCharges: 0,
          returnCharges: 0,
        };
      }
      courierMap[cName].totalOrders += 1;
      if (
        [
          "delivered_collection_pending",
          "collected_by_courier",
          "settlement_pending",
          "partially_settled",
          "fully_settled",
        ].includes(o.codStatus)
      ) {
        courierMap[cName].codCollected = roundMoney(
          courierMap[cName].codCollected + o.codCollectionAmount,
        );
      }
      courierMap[cName].expectedSettlement = roundMoney(
        courierMap[cName].expectedSettlement + o.expectedSettlement,
      );
      courierMap[cName].actualSettlement = roundMoney(
        courierMap[cName].actualSettlement + o.settledTotal,
      );
      courierMap[cName].pendingSettlement = roundMoney(
        courierMap[cName].pendingSettlement + o.remainingSettlement,
      );
      courierMap[cName].courierCharges = roundMoney(
        courierMap[cName].courierCharges + o.courierCharge,
      );
      courierMap[cName].returnCharges = roundMoney(
        courierMap[cName].returnCharges + o.returnCharge,
      );
    }

    const legacySettlements = enrichedOrders
      .filter((o: any) => o.codCollectionAmount > 0 || o.settledTotal > 0)
      .map((o: any) => ({
        orderId: o.canonicalOrderId,
        date: o.date || String(o.created_at || "").slice(0, 10),
        customerName: o.name,
        phone: o.number,
        collectionAmount: o.codCollectionAmount,
        deliveryCharge: o.courierCharge,
        netReceivable: o.expectedSettlement,
        status:
          o.codStatus === "fully_settled"
            ? "Matched"
            : o.codStatus === "partially_settled"
              ? "Partially Matched"
              : o.codStatus === "settlement_discrepancy"
                ? "Disputed"
                : "Pending",
        courierName: o.courier_provider || "Steadfast",
      }));

    return NextResponse.json({
      success: true,
      kpis: {
        totalOrderValue,
        totalPaymentReceived,
        totalCodAmount,
        totalOnlinePayment,
        totalAdvancePayment,
        totalPartialPayment,
        totalCodCollectedByCourier,
        totalExpectedCodSettlement,
        totalReceivedSettlement: effectiveReceivedSettlement,
        totalPendingSettlement,
        totalCourierCharges,
        totalReturnCharges,
        totalRefunds,
        totalOutstandingAmount,
        totalFinancialAdjustments,
        totalUnreconciledTransactions,
      },
      orders: enrichedOrders,
      settlements: legacySettlements,
      payments: allPayments,
      batches: allBatches,
      batchItems: allBatchItems,
      courierAccounts: Object.values(courierMap),
      accounts,
      ledger: allLedger,
      reconciliationIssues: issues,
      refunds: allRefunds,
      courierSettings,
      automationRules,
    });
  } catch (err: any) {
    console.error("Finance GET Error:", err);
    return NextResponse.json(
      {
        success: false,
        message: err?.message || "Failed to load finance data",
      },
      { status: 500 },
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const db = getFinanceDb();
    const body = await req.json();
    const action = String(body.action || "").trim();
    const operator = String(body.operator || "Admin").trim() || "Admin";
    const actorEmail = String(body.actorEmail || "").trim();

    if (!action && body.orderId && body.newStatus) {
      const statusMap: Record<string, string> = {
        Matched: "fully_settled",
        Disputed: "settlement_discrepancy",
        Pending: "settlement_pending",
        "Partially Matched": "partially_settled",
      };
      const mapped = statusMap[body.newStatus] || "settlement_pending";
      const { error } = await db
        .from("orders")
        .update({
          cod_collection_status: mapped,
          settlement_status:
            mapped === "fully_settled"
              ? "settled"
              : mapped === "settlement_discrepancy"
                ? "discrepancy"
                : "pending",
          updated_at: new Date().toISOString(),
        })
        .eq("order_id", String(body.orderId));

      if (error) throw error;
      return NextResponse.json({
        success: true,
        message: "Status updated successfully",
      });
    }

    if (action === "create_payment") {
      const orderId = String(body.orderId || "").trim();
      const amount = roundMoney(body.amount);
      const paymentMethod = String(body.paymentMethod || "bkash").toLowerCase();
      const paymentKind = String(body.paymentKind || "partial").toLowerCase();
      const txRef = String(body.transactionReference || "").trim();
      const receivingAccountId = body.receivingAccountId
        ? Number(body.receivingAccountId)
        : null;
      const notes = String(body.notes || "").trim();

      if (!orderId || amount <= 0) {
        return NextResponse.json(
          { success: false, message: "Order ID এবং সঠিক টাকার পরিমাণ দিন।" },
          { status: 400 },
        );
      }

      const { data: order } = await db
        .from("orders")
        .select("*")
        .eq("order_id", orderId)
        .maybeSingle();

      if (!order) {
        return NextResponse.json(
          { success: false, message: `Order ${orderId} পাওয়া যায়নি।` },
          { status: 404 },
        );
      }

      let duplicateFlag = false;
      if (txRef) {
        const { data: dup } = await db
          .from("payments")
          .select("payment_id, order_id")
          .eq("transaction_reference", txRef)
          .neq("payment_status", "rejected")
          .limit(1);
        if (dup && dup.length > 0) {
          duplicateFlag = true;
          const warnRule = await isFinanceRuleEnabled(
            db,
            "duplicate_transaction_warning",
          );
          if (warnRule) {
            await createReconciliationIssueIfMissing(db, {
              issueCode: `DUP-PAY-${txRef}-${orderId}`,
              orderId,
              issueType: "duplicate_payment",
              expectedAmount: 0,
              actualAmount: amount,
              reason: `Duplicate transaction reference "${txRef}" already exists on Order ${dup[0].order_id}`,
            });
          }
        }
      }

      const paymentId = `PAY-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`;

      const { data: created, error } = await db
        .from("payments")
        .insert([
          {
            payment_id: paymentId,
            order_id: orderId,
            customer_name: order.name || "",
            customer_phone: order.number || "",
            payment_method: paymentMethod,
            payment_kind: paymentKind,
            transaction_reference: txRef,
            amount,
            payment_date: body.paymentDate || new Date().toISOString(),
            payment_status: "pending",
            verification_status: "unverified",
            receiving_account_id: receivingAccountId,
            duplicate_flag: duplicateFlag,
            notes,
            created_by: operator,
          },
        ])
        .select()
        .single();

      if (error) throw error;

      return NextResponse.json({
        success: true,
        payment: created,
        duplicateWarning: duplicateFlag,
        message: duplicateFlag
          ? "পেমেন্ট রেকর্ড হয়েছে, তবে একই Transaction Reference আগে পাওয়া গেছে (Duplicate Flagged)!"
          : "পেমেন্ট রেকর্ড হয়েছে (Verification Pending)। ভেরিফাই করার পর লেজারে যোগ হবে।",
      });
    }

    if (action === "verify_payment") {
      const paymentId = String(body.paymentId || "").trim();
      const decision = String(body.decision || "verified");
      const notes = String(body.notes || "").trim();

      const { data: payment } = await db
        .from("payments")
        .select("*")
        .eq("payment_id", paymentId)
        .maybeSingle();

      if (!payment) {
        return NextResponse.json(
          { success: false, message: "Payment record not found" },
          { status: 404 },
        );
      }

      const perm = checkFinancePermission({
        actorEmail,
        actorName: operator,
        action: "verify_payment",
        createdBy: payment.created_by,
      });
      if (!perm.allowed) {
        return NextResponse.json(
          { success: false, message: perm.reason },
          { status: 403 },
        );
      }

      if (payment.verification_status === "verified") {
        return NextResponse.json(
          {
            success: false,
            message: "এই পেমেন্টটি ইতিমধ্যে ভেরিফাই করা হয়েছে।",
          },
          { status: 409 },
        );
      }

      const isVerified = decision === "verified";
      const { error: updErr } = await db
        .from("payments")
        .update({
          payment_status: isVerified
            ? "verified"
            : decision === "failed"
              ? "failed"
              : "rejected",
          verification_status: isVerified ? "verified" : "rejected",
          verified_by: operator,
          verification_timestamp: new Date().toISOString(),
          notes: notes ? `${payment.notes} | ${notes}`.trim() : payment.notes,
          updated_at: new Date().toISOString(),
        })
        .eq("payment_id", paymentId);

      if (updErr) throw updErr;

      if (isVerified) {
        const autoLedger = await isFinanceRuleEnabled(
          db,
          "payment_verified_to_ledger",
        );
        if (autoLedger) {
          await postImmutableLedgerEntry(db, {
            idempotencyKey: `pay_verified_${paymentId}`,
            orderId: payment.order_id,
            paymentId,
            category: "customer_payment",
            direction: "credit",
            amount: roundMoney(payment.amount),
            destinationAccountId: payment.receiving_account_id || null,
            reference: payment.transaction_reference || paymentId,
            description: `Verified ${payment.payment_method.toUpperCase()} (${payment.payment_kind}) payment for Order ${payment.order_id}`,
            createdBy: operator,
          });
        }

        const { data: order } = await db
          .from("orders")
          .select("*")
          .eq("order_id", payment.order_id)
          .maybeSingle();

        if (order) {
          const nextAdvance = roundMoney(
            Number(order.advance_paid || 0) + roundMoney(payment.amount),
          );
          const calc = computeOrderFinancials({
            ...order,
            advance_paid: nextAdvance,
          });

          await db
            .from("orders")
            .update({
              advance_paid: nextAdvance,
              due_amount: calc.customerDue,
              expected_settlement: calc.expectedSettlement,
              remaining_settlement: calc.remainingSettlement,
              cod_collection_status: calc.codStatus,
              payment_status:
                calc.customerDue <= 0.01
                  ? "paid"
                  : nextAdvance > 0
                    ? "partial"
                    : "unpaid",
              updated_at: new Date().toISOString(),
            })
            .eq("id", order.id);
        }
      }

      return NextResponse.json({
        success: true,
        message: isVerified
          ? "পেমেন্ট ভেরিফাই হয়েছে এবং লেজার ও অর্ডার ব্যালেন্স আপডেট হয়েছে।"
          : `পেমেন্ট স্ট্যাটাস আপডেট হয়েছে: ${decision}`,
      });
    }

    if (action === "update_cod_order") {
      const orderId = String(body.orderId || "").trim();
      const { data: order } = await db
        .from("orders")
        .select("*")
        .eq("order_id", orderId)
        .maybeSingle();

      if (!order) {
        return NextResponse.json(
          { success: false, message: "Order not found" },
          { status: 404 },
        );
      }

      const courierCharge =
        body.courierCharge !== undefined
          ? Math.max(0, roundMoney(body.courierCharge))
          : roundMoney(order.courier_charge);
      const returnCharge =
        body.returnCharge !== undefined
          ? Math.max(0, roundMoney(body.returnCharge))
          : roundMoney(order.return_charge);
      const otherDeductions =
        body.otherDeductions !== undefined
          ? Math.max(0, roundMoney(body.otherDeductions))
          : roundMoney(order.other_deductions);

      const calc = computeOrderFinancials({
        ...order,
        courier_charge: courierCharge,
        return_charge: returnCharge,
        other_deductions: otherDeductions,
        cod_collection_status:
          body.codCollectionStatus || order.cod_collection_status,
      });

      const finalCodStatus = body.codCollectionStatus || calc.codStatus;

      await db
        .from("orders")
        .update({
          courier_charge: courierCharge,
          return_charge: returnCharge,
          other_deductions: otherDeductions,
          expected_settlement: calc.expectedSettlement,
          remaining_settlement: calc.remainingSettlement,
          cod_collection_status: finalCodStatus,
          updated_at: new Date().toISOString(),
        })
        .eq("id", order.id);

      return NextResponse.json({
        success: true,
        message: "COD চার্জ ও স্ট্যাটাস আপডেট হয়েছে।",
      });
    }

    if (action === "create_settlement_batch") {
      const perm = checkFinancePermission({
        actorEmail,
        actorName: operator,
        action: "approve_settlement",
      });
      if (!perm.allowed) {
        return NextResponse.json(
          { success: false, message: perm.reason },
          { status: 403 },
        );
      }

      const courierName = String(body.courierName || "Steadfast").trim();
      const settlementDate = String(
        body.settlementDate || new Date().toISOString().slice(0, 10),
      );
      const txRef = String(body.transactionReference || "").trim();
      const receivingAccountId = body.receivingAccountId
        ? Number(body.receivingAccountId)
        : null;
      const notes = String(body.notes || "").trim();
      const allowOverSettlement = Boolean(body.allowOverSettlement);
      const items: Array<{
        orderId: string;
        settledAmount: number;
        courierCharge?: number;
        returnCharge?: number;
        otherDeductions?: number;
      }> = Array.isArray(body.items) ? body.items : [];

      if (items.length === 0) {
        return NextResponse.json(
          { success: false, message: "কমপক্ষে একটি অর্ডার সিলেক্ট করুন।" },
          { status: 400 },
        );
      }

      if (txRef) {
        const { data: dupBatch } = await db
          .from("settlement_batches")
          .select("batch_id")
          .eq("transaction_reference", txRef)
          .eq("courier_name", courierName)
          .neq("verification_status", "rejected")
          .limit(1);

        if (dupBatch && dupBatch.length > 0) {
          await createReconciliationIssueIfMissing(db, {
            issueCode: `DUP-BATCH-${courierName}-${txRef}`,
            settlementBatchId: dupBatch[0].batch_id,
            issueType: "duplicate_settlement",
            expectedAmount: 0,
            actualAmount: items.reduce(
              (s, i) => s + roundMoney(i.settledAmount),
              0,
            ),
            reason: `Duplicate settlement reference "${txRef}" for ${courierName} (matches ${dupBatch[0].batch_id})`,
          });

          return NextResponse.json(
            {
              success: false,
              message: `ডুপ্লিকেট সেটেলমেন্ট! রেফারেন্স "${txRef}" ইতিমধ্যে ব্যাচ ${dupBatch[0].batch_id}-এ ব্যবহৃত হয়েছে।`,
            },
            { status: 409 },
          );
        }
      }

      const batchId = `BATCH-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`;
      let totalExpected = 0;
      let totalReceived = 0;
      let totalCourierFee = 0;
      let totalReturnFee = 0;
      let totalOtherDed = 0;

      const preparedItems: any[] = [];

      for (const rawItem of items) {
        const oid = String(rawItem.orderId || "").trim();
        const { data: order } = await db
          .from("orders")
          .select("*")
          .eq("order_id", oid)
          .maybeSingle();

        if (!order) continue;

        const cFee =
          rawItem.courierCharge !== undefined
            ? Math.max(0, roundMoney(rawItem.courierCharge))
            : roundMoney(order.courier_charge);
        const rFee =
          rawItem.returnCharge !== undefined
            ? Math.max(0, roundMoney(rawItem.returnCharge))
            : roundMoney(order.return_charge);
        const oDed =
          rawItem.otherDeductions !== undefined
            ? Math.max(0, roundMoney(rawItem.otherDeductions))
            : roundMoney(order.other_deductions);

        const calc = computeOrderFinancials({
          ...order,
          courier_charge: cFee,
          return_charge: rFee,
          other_deductions: oDed,
        });

        const settledNow = Math.max(0, roundMoney(rawItem.settledAmount));
        if (settledNow > calc.remainingSettlement + 0.01 && !allowOverSettlement) {
          return NextResponse.json(
            {
              success: false,
              message: `Order ${oid}-এর বকেয়া সেটেলমেন্ট ৳${calc.remainingSettlement}, কিন্তু ৳${settledNow} দেওয়া হয়েছে। অনুমোদিত অ্যাডজাস্টমেন্ট ছাড়া বকেয়ার বেশি সেটেল করা যাবে না।`,
            },
            { status: 400 },
          );
        }

        const nextSettledTotal = roundMoney(calc.settledTotal + settledNow);
        const nextRemaining = Math.max(
          0,
          roundMoney(calc.expectedSettlement - nextSettledTotal),
        );

        totalExpected = roundMoney(totalExpected + calc.remainingSettlement);
        totalReceived = roundMoney(totalReceived + settledNow);
        totalCourierFee = roundMoney(totalCourierFee + cFee);
        totalReturnFee = roundMoney(totalReturnFee + rFee);
        totalOtherDed = roundMoney(totalOtherDed + oDed);

        preparedItems.push({
          order,
          oid,
          cFee,
          rFee,
          oDed,
          codCollection: calc.codCollectionAmount,
          expectedSettlement: calc.expectedSettlement,
          settledNow,
          nextSettledTotal,
          nextRemaining,
        });
      }

      const difference = roundMoney(totalReceived - totalExpected);
      const settlementMode =
        Math.abs(difference) < 0.01
          ? "full"
          : totalReceived < totalExpected
            ? "partial"
            : "discrepancy";

      const { error: batchErr } = await db.from("settlement_batches").insert([
        {
          batch_id: batchId,
          courier_name: courierName,
          settlement_date: settlementDate,
          included_order_ids: preparedItems.map((p) => p.oid),
          expected_amount: totalExpected,
          received_amount: totalReceived,
          courier_charges_total: totalCourierFee,
          return_charges_total: totalReturnFee,
          other_deductions_total: totalOtherDed,
          difference,
          settlement_mode: settlementMode,
          transaction_reference: txRef,
          receiving_account_id: receivingAccountId,
          verification_status: "verified",
          verified_by: operator,
          verification_timestamp: new Date().toISOString(),
          created_by: operator,
          notes,
        },
      ]);

      if (batchErr) throw batchErr;

      for (const item of preparedItems) {
        await db.from("settlement_batch_items").insert([
          {
            batch_id: batchId,
            order_id: item.oid,
            consignment_id: item.order.tracking_id || "",
            courier_name: courierName,
            collection_amount: item.codCollection,
            courier_charge: item.cFee,
            return_charge: item.rFee,
            other_deductions: item.oDed,
            expected_settlement: item.expectedSettlement,
            settled_amount: item.settledNow,
            remaining_settlement: item.nextRemaining,
            item_status: item.nextRemaining <= 0.01 ? "settled" : "partial",
          },
        ]);

        const nextCodStatus =
          item.nextRemaining <= 0.01
            ? "fully_settled"
            : item.nextSettledTotal > 0
              ? "partially_settled"
              : item.order.cod_collection_status;

        const nextDue = Math.max(
          0,
          roundMoney(
            Number(item.order.collection_amount || 0) -
              Number(item.order.advance_paid || 0) -
              item.nextSettledTotal,
          ),
        );

        await db
          .from("orders")
          .update({
            courier_charge: item.cFee,
            return_charge: item.rFee,
            other_deductions: item.oDed,
            expected_settlement: item.expectedSettlement,
            actual_settlement: item.nextSettledTotal,
            settled_amount_total: item.nextSettledTotal,
            remaining_settlement: item.nextRemaining,
            cod_collection_status: nextCodStatus,
            settlement_status:
              item.nextRemaining <= 0.01 ? "settled" : "partial",
            settlement_date: new Date().toISOString(),
            due_amount: nextDue,
            payment_status:
              nextDue <= 0.01 ? "paid" : item.order.payment_status,
            updated_at: new Date().toISOString(),
          })
          .eq("id", item.order.id);
      }

      const autoSettleLedger = await isFinanceRuleEnabled(
        db,
        "settlement_received_to_ledger",
      );
      if (autoSettleLedger && totalReceived > 0) {
        await postImmutableLedgerEntry(db, {
          idempotencyKey: `batch_settle_${batchId}`,
          settlementBatchId: batchId,
          orderId: preparedItems.map((p) => p.oid).join(", "),
          category: "courier_settlement_received",
          direction: "credit",
          amount: totalReceived,
          destinationAccountId: receivingAccountId,
          reference: txRef || batchId,
          description: `${courierName} COD Settlement Batch ${batchId} (${preparedItems.length} orders)`,
          createdBy: operator,
        });
      }

      if (Math.abs(difference) >= 0.01) {
        const diffAlert = await isFinanceRuleEnabled(
          db,
          "settlement_difference_alert",
        );
        if (diffAlert) {
          await createReconciliationIssueIfMissing(db, {
            issueCode: `DIFF-${batchId}`,
            settlementBatchId: batchId,
            issueType:
              totalReceived < totalExpected
                ? "partial_settlement"
                : "incorrect_settlement_amount",
            expectedAmount: totalExpected,
            actualAmount: totalReceived,
            reason: `Batch ${batchId} (${courierName}) expected ৳${totalExpected} but received ৳${totalReceived} (Variance: ৳${difference})`,
          });
        }
      }

      return NextResponse.json({
        success: true,
        batchId,
        message: `Settlement Batch ${batchId} সফলভাবে তৈরি ও লেজারে পোস্ট হয়েছে!`,
      });
    }

    if (action === "create_account") {
      const accountName = String(body.accountName || "").trim();
      const accountType = String(body.accountType || "other").toLowerCase();
      const providerName = String(body.providerName || "").trim();
      const accountNumber = String(body.accountNumber || "").trim();
      const openingBalance = roundMoney(body.openingBalance);

      if (!accountName) {
        return NextResponse.json(
          { success: false, message: "Account Name আবশ্যক।" },
          { status: 400 },
        );
      }

      const accountCode = `ACC-${Date.now().toString().slice(-6)}`;
      const { data, error } = await db
        .from("financial_accounts")
        .insert([
          {
            account_code: accountCode,
            account_name: accountName,
            account_type: accountType,
            provider_name: providerName,
            account_number: accountNumber,
            opening_balance: openingBalance,
            current_balance: openingBalance,
            notes: String(body.notes || "").trim(),
          },
        ])
        .select()
        .single();

      if (error) throw error;
      return NextResponse.json({
        success: true,
        account: data,
        message: "নতুন ফাইন্যান্সিয়াল অ্যাকাউন্ট যুক্ত হয়েছে।",
      });
    }

    if (action === "account_transfer") {
      const sourceAccountId = Number(body.sourceAccountId);
      const destinationAccountId = Number(body.destinationAccountId);
      const amount = roundMoney(body.amount);
      const reference = String(body.reference || "").trim();
      const description =
        String(body.description || "").trim() || "Internal account transfer";

      if (
        !sourceAccountId ||
        !destinationAccountId ||
        sourceAccountId === destinationAccountId
      ) {
        return NextResponse.json(
          {
            success: false,
            message:
              "ভিন্ন দুটি সোর্স এবং ডেস্টিনেশন অ্যাকাউন্ট সিলেক্ট করুন।",
          },
          { status: 400 },
        );
      }
      if (amount <= 0) {
        return NextResponse.json(
          { success: false, message: "সঠিক ট্রান্সফার অ্যামাউন্ট দিন।" },
          { status: 400 },
        );
      }

      const category =
        body.transferCategory === "bank_deposit"
          ? "bank_deposit"
          : body.transferCategory === "cash_withdrawal"
            ? "cash_withdrawal"
            : "account_transfer";

      const res = await postImmutableLedgerEntry(db, {
        idempotencyKey: `transfer_${sourceAccountId}_${destinationAccountId}_${amount}_${reference || Date.now()}`,
        category,
        direction: "credit",
        amount,
        sourceAccountId,
        destinationAccountId,
        reference,
        description,
        createdBy: operator,
      });

      if (!res.success) {
        return NextResponse.json(
          { success: false, message: res.error },
          { status: 400 },
        );
      }

      return NextResponse.json({
        success: true,
        message:
          "অ্যাকাউন্ট ট্রান্সফার সফলভাবে সম্পন্ন ও লেজারে পোস্ট হয়েছে।",
      });
    }

    if (action === "reconcile_or_adjust_account") {
      const perm = checkFinancePermission({
        actorEmail,
        actorName: operator,
        action: "financial_adjustment",
      });
      if (!perm.allowed) {
        return NextResponse.json(
          { success: false, message: perm.reason },
          { status: 403 },
        );
      }

      const accountId = Number(body.accountId);
      const actualBalance = roundMoney(body.actualBalance);
      const reason = String(body.reason || "").trim();

      if (!accountId || !reason) {
        return NextResponse.json(
          {
            success: false,
            message:
              "অ্যাকাউন্ট এবং রিকনসিলিয়েশন/অ্যাডজাস্টমেন্টের কারণ দিন।",
          },
          { status: 400 },
        );
      }

      const { data: acc } = await db
        .from("financial_accounts")
        .select("*")
        .eq("id", accountId)
        .maybeSingle();

      if (!acc) {
        return NextResponse.json(
          { success: false, message: "Account not found" },
          { status: 404 },
        );
      }

      const systemBalance = roundMoney(acc.current_balance);
      const diff = roundMoney(actualBalance - systemBalance);

      if (Math.abs(diff) >= 0.01) {
        await postImmutableLedgerEntry(db, {
          idempotencyKey: `adj_${accountId}_${actualBalance}_${Date.now()}`,
          category: "financial_adjustment",
          direction: diff > 0 ? "credit" : "debit",
          amount: Math.abs(diff),
          sourceAccountId: diff < 0 ? accountId : null,
          destinationAccountId: diff > 0 ? accountId : null,
          reference: `RECON-${acc.account_code}`,
          description: `Manual balance reconciliation (${acc.account_name}): ${reason}`,
          createdBy: operator,
        });
      }

      await db
        .from("financial_accounts")
        .update({
          last_reconciled_at: new Date().toISOString(),
          last_reconciled_by: operator,
          updated_at: new Date().toISOString(),
        })
        .eq("id", accountId);

      return NextResponse.json({
        success: true,
        message:
          Math.abs(diff) >= 0.01
            ? `ব্যালেন্স রিকনসাইল হয়েছে এবং ৳${diff} অ্যাডজাস্টমেন্ট লেজারে রেকর্ড হয়েছে।`
            : "অ্যাকাউন্ট ব্যালেন্স শতভাগ মিলেছে (Verified Reconciled)।",
      });
    }

    if (action === "reverse_ledger_entry") {
      const perm = checkFinancePermission({
        actorEmail,
        actorName: operator,
        action: "financial_adjustment",
      });
      if (!perm.allowed) {
        return NextResponse.json(
          { success: false, message: perm.reason },
          { status: 403 },
        );
      }

      const transactionId = String(body.transactionId || "").trim();
      const reason = String(body.reason || "").trim();
      if (!transactionId || !reason) {
        return NextResponse.json(
          {
            success: false,
            message: "Transaction ID এবং রিভার্সালের কারণ আবশ্যক।",
          },
          { status: 400 },
        );
      }

      const { data: orig } = await db
        .from("financial_ledger")
        .select("*")
        .eq("transaction_id", transactionId)
        .maybeSingle();

      if (!orig) {
        return NextResponse.json(
          { success: false, message: "Ledger entry not found" },
          { status: 404 },
        );
      }

      const revRes = await postImmutableLedgerEntry(db, {
        idempotencyKey: `rev_${transactionId}`,
        orderId: orig.order_id,
        paymentId: orig.payment_id,
        settlementBatchId: orig.settlement_batch_id,
        refundId: orig.refund_id,
        category: "reversal",
        direction: orig.direction === "credit" ? "debit" : "credit",
        amount: roundMoney(orig.amount),
        sourceAccountId: orig.destination_account_id || null,
        destinationAccountId: orig.source_account_id || null,
        reference: `REV-${transactionId}`,
        description: `Reversal of ${transactionId}: ${reason}`,
        isReversal: true,
        reversedTransactionId: transactionId,
        createdBy: operator,
      });

      if (!revRes.success) {
        return NextResponse.json(
          { success: false, message: revRes.error },
          { status: 400 },
        );
      }

      return NextResponse.json({
        success: true,
        message: revRes.duplicate
          ? "এই এন্ট্রিটি ইতিমধ্যে রিভার্স করা হয়েছে।"
          : `Reversal Entry (${revRes.transactionId}) পোস্ট হয়েছে।`,
      });
    }

    if (action === "create_refund") {
      const orderId = String(body.orderId || "").trim();
      const refundAmount = roundMoney(body.refundAmount);
      const refundType = String(body.refundType || "partial");
      const refundMethod = String(body.refundMethod || "bkash");
      const reason = String(body.reason || "").trim();

      if (!orderId || refundAmount <= 0 || !reason) {
        return NextResponse.json(
          {
            success: false,
            message: "Order ID, রিফান্ড অ্যামাউন্ট এবং কারণ আবশ্যক।",
          },
          { status: 400 },
        );
      }

      const { data: order } = await db
        .from("orders")
        .select("*")
        .eq("order_id", orderId)
        .maybeSingle();

      if (!order) {
        return NextResponse.json(
          { success: false, message: "Order not found" },
          { status: 404 },
        );
      }

      const refundId = `REF-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`;
      const { data, error } = await db
        .from("refunds")
        .insert([
          {
            refund_id: refundId,
            order_id: orderId,
            original_payment_id: String(body.originalPaymentId || ""),
            customer_name: order.name || "",
            customer_phone: order.number || "",
            refund_type: refundType,
            refund_amount: refundAmount,
            refund_method: refundMethod,
            reason,
            approval_status: "pending",
            refund_status: "requested",
            payout_account_id: body.payoutAccountId
              ? Number(body.payoutAccountId)
              : null,
            requested_by: operator,
            notes: String(body.notes || "").trim(),
          },
        ])
        .select()
        .single();

      if (error) throw error;
      return NextResponse.json({
        success: true,
        refund: data,
        message: `Refund Request ${refundId} তৈরি হয়েছে (Approval Pending)।`,
      });
    }

    if (action === "update_refund_status") {
      const refundId = String(body.refundId || "").trim();
      const nextStatus = String(body.refundStatus || "").trim();
      const refundReference = String(body.refundReference || "").trim();
      const payoutAccountId = body.payoutAccountId
        ? Number(body.payoutAccountId)
        : null;
      const notes = String(body.notes || "").trim();

      const { data: ref } = await db
        .from("refunds")
        .select("*")
        .eq("refund_id", refundId)
        .maybeSingle();

      if (!ref) {
        return NextResponse.json(
          { success: false, message: "Refund not found" },
          { status: 404 },
        );
      }

      if (["approved", "rejected", "paid", "completed"].includes(nextStatus)) {
        const perm = checkFinancePermission({
          actorEmail,
          actorName: operator,
          action: "approve_refund",
          createdBy: ref.requested_by,
        });
        if (!perm.allowed) {
          return NextResponse.json(
            { success: false, message: perm.reason },
            { status: 403 },
          );
        }
      }

      if (
        (nextStatus === "paid" || nextStatus === "completed") &&
        !refundReference &&
        !ref.refund_reference
      ) {
        return NextResponse.json(
          {
            success: false,
            message:
              "রিফান্ড Paid করার আগে পেমেন্ট রেফারেন্স / ট্রানজেকশন আইডি দিতে হবে।",
          },
          { status: 400 },
        );
      }

      const patch: Record<string, any> = {
        refund_status: nextStatus,
        updated_at: new Date().toISOString(),
      };

      if (notes) patch.notes = `${ref.notes} | ${notes}`.trim();
      if (refundReference) patch.refund_reference = refundReference;
      if (payoutAccountId) patch.payout_account_id = payoutAccountId;

      if (nextStatus === "approved") {
        patch.approval_status = "approved";
        patch.approved_by = operator;
        patch.approved_at = new Date().toISOString();
      } else if (nextStatus === "rejected" || nextStatus === "cancelled") {
        patch.approval_status = nextStatus;
        patch.approved_by = operator;
        patch.approved_at = new Date().toISOString();
      } else if (nextStatus === "paid" || nextStatus === "completed") {
        if (ref.approval_status !== "approved") {
          patch.approval_status = "approved";
          patch.approved_by = operator;
          patch.approved_at = new Date().toISOString();
        }
        patch.actual_payment_date =
          ref.actual_payment_date || new Date().toISOString();
      }

      const { error: updErr } = await db
        .from("refunds")
        .update(patch)
        .eq("refund_id", refundId);

      if (updErr) throw updErr;

      if (nextStatus === "paid" || nextStatus === "completed") {
        const autoRefundLedger = await isFinanceRuleEnabled(
          db,
          "refund_paid_to_ledger",
        );
        if (autoRefundLedger) {
          await postImmutableLedgerEntry(db, {
            idempotencyKey: `refund_paid_${refundId}`,
            orderId: ref.order_id,
            refundId,
            category: ref.refund_type === "partial" ? "partial_refund" : "refund",
            direction: "debit",
            amount: roundMoney(ref.refund_amount),
            sourceAccountId: payoutAccountId || ref.payout_account_id || null,
            reference: refundReference || ref.refund_reference || refundId,
            description: `Refund (${ref.refund_type}) paid for Order ${ref.order_id}`,
            createdBy: operator,
          });
        }

        const { data: order } = await db
          .from("orders")
          .select("*")
          .eq("order_id", ref.order_id)
          .maybeSingle();

        if (order) {
          const nextRefunded = roundMoney(
            Number(order.refunded_amount || 0) + roundMoney(ref.refund_amount),
          );
          await db
            .from("orders")
            .update({
              refunded_amount: nextRefunded,
              payment_status:
                nextRefunded >= Number(order.advance_paid || 0)
                  ? "refunded"
                  : "partially_refunded",
              updated_at: new Date().toISOString(),
            })
            .eq("id", order.id);
        }
      }

      return NextResponse.json({
        success: true,
        message: `Refund ${refundId} স্ট্যাটাস আপডেট হয়েছে: ${nextStatus.toUpperCase()}`,
      });
    }

    if (action === "run_reconciliation") {
      const { data: orders } = await db.from("orders").select("*");
      const { data: payments } = await db.from("payments").select("*");
      let detectedCount = 0;

      for (const o of (orders || []).filter((x: any) => !x?.is_deleted)) {
        const oid = String(o.order_id || o.id);
        const calc = computeOrderFinancials(o);
        const stage = String(o.oms_stage || o.status || "").toLowerCase();

        if (
          ["shipped", "in_transit", "delivered", "completed"].includes(stage) &&
          calc.courierCharge <= 0
        ) {
          await createReconciliationIssueIfMissing(db, {
            issueCode: `MISS-CFEE-${oid}`,
            orderId: oid,
            issueType: "missing_courier_charges",
            expectedAmount: 70,
            actualAmount: 0,
            reason: `Order ${oid} is ${stage} but Courier Charge is ৳0`,
          });
          detectedCount++;
        }

        if (
          calc.settledTotal > 0 &&
          Math.abs(calc.settledTotal - calc.expectedSettlement) >= 0.01
        ) {
          await createReconciliationIssueIfMissing(db, {
            issueCode: `SET-VAR-${oid}`,
            orderId: oid,
            issueType:
              calc.settledTotal < calc.expectedSettlement
                ? "partial_settlement"
                : "incorrect_settlement_amount",
            expectedAmount: calc.expectedSettlement,
            actualAmount: calc.settledTotal,
            reason: `Order ${oid} expected settlement ৳${calc.expectedSettlement}, settled ৳${calc.settledTotal}`,
          });
          detectedCount++;
        }

        const pendingOrderPays = (payments || []).filter(
          (p: any) =>
            p.order_id === oid && p.verification_status === "unverified",
        );
        if (pendingOrderPays.length > 0) {
          await createReconciliationIssueIfMissing(db, {
            issueCode: `UNVER-PAY-${oid}`,
            orderId: oid,
            paymentId: pendingOrderPays[0].payment_id,
            issueType: "unmatched_transaction",
            expectedAmount: roundMoney(pendingOrderPays[0].amount),
            actualAmount: 0,
            reason: `Order ${oid} has ${pendingOrderPays.length} unverified payment(s) awaiting manual verification`,
          });
          detectedCount++;
        }
      }

      return NextResponse.json({
        success: true,
        message: `রিকনসিলিয়েশন স্ক্যান সম্পন্ন হয়েছে (${detectedCount}টি আইটেম যাচাই করা হয়েছে)।`,
      });
    }

    if (action === "resolve_reconciliation_issue") {
      const issueCode = String(body.issueCode || "").trim();
      const resolutionStatus = String(body.resolutionStatus || "resolved");
      const resolutionNotes = String(body.resolutionNotes || "").trim();

      await db
        .from("reconciliation_issues")
        .update({
          resolution_status: resolutionStatus,
          resolved_by: operator,
          resolved_at: new Date().toISOString(),
          resolution_notes: resolutionNotes,
          updated_at: new Date().toISOString(),
        })
        .eq("issue_code", issueCode);

      return NextResponse.json({
        success: true,
        message: `Discrepancy ${issueCode} আপডেট হয়েছে: ${resolutionStatus}`,
      });
    }

    if (action === "save_courier_setting") {
      const courierName = String(body.courierName || "").trim();
      if (!courierName) {
        return NextResponse.json(
          { success: false, message: "Courier Name required" },
          { status: 400 },
        );
      }
      await db.from("courier_charge_settings").upsert(
        [
          {
            courier_name: courierName,
            inside_dhaka_charge: roundMoney(body.insideDhakaCharge),
            outside_dhaka_charge: roundMoney(body.outsideDhakaCharge),
            return_charge: roundMoney(body.returnCharge),
            exchange_charge: roundMoney(body.exchangeCharge),
            cod_handling_percent: roundMoney(body.codHandlingPercent),
            additional_charge: roundMoney(body.additionalCharge),
            is_active: body.isActive !== false,
            updated_by: operator,
            updated_at: new Date().toISOString(),
          },
        ],
        { onConflict: "courier_name" },
      );

      return NextResponse.json({
        success: true,
        message: `${courierName} চার্জ সেটিংস সেভ হয়েছে।`,
      });
    }

    if (action === "toggle_automation_rule") {
      const ruleKey = String(body.ruleKey || "").trim();
      const isEnabled = Boolean(body.isEnabled);

      await db
        .from("finance_automation_rules")
        .update({
          is_enabled: isEnabled,
          updated_by: operator,
          updated_at: new Date().toISOString(),
        })
        .eq("rule_key", ruleKey);

      return NextResponse.json({
        success: true,
        message: `Automation Rule (${ruleKey}) ${isEnabled ? "চালু" : "বন্ধ"} করা হয়েছে।`,
      });
    }

    return NextResponse.json(
      { success: false, message: `Unsupported action: ${action}` },
      { status: 400 },
    );
  } catch (err: any) {
    console.error("Finance POST Error:", err);
    return NextResponse.json(
      { success: false, message: err?.message || "Internal Server Error" },
      { status: 500 },
    );
  }
}