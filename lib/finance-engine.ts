/* eslint-disable @typescript-eslint/no-explicit-any */
import { createClient, SupabaseClient } from "@supabase/supabase-js";

export function getFinanceDb(): SupabaseClient {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || (!serviceKey && !anonKey)) {
    throw new Error(
      "Supabase environment variables missing: NEXT_PUBLIC_SUPABASE_URL এবং SUPABASE_SERVICE_ROLE_KEY / NEXT_PUBLIC_SUPABASE_ANON_KEY সেট করুন।",
    );
  }

  return createClient(url, serviceKey || anonKey!, {
    auth: { persistSession: false },
  });
}

// Role & Permission Control (Super Admin vs Staff)
export const SUPER_ADMIN_EMAILS = [
  "mdimranatick@gmail.com",
  "copyvai1998@gmail.com",
];

export type FinanceActionPermission =
  | "verify_payment"
  | "approve_refund"
  | "approve_settlement"
  | "financial_adjustment"
  | "manage_accounts"
  | "manage_automation";

export function checkFinancePermission(params: {
  actorEmail?: string;
  actorName?: string;
  action: FinanceActionPermission;
  createdBy?: string;
}): { allowed: boolean; reason?: string } {
  const email = String(params.actorEmail || "")
    .trim()
    .toLowerCase();
  const actor = String(params.actorName || "")
    .trim()
    .toLowerCase();
  const creator = String(params.createdBy || "")
    .trim()
    .toLowerCase();

  const isSuperAdmin = email ? SUPER_ADMIN_EMAILS.includes(email) : true;

  if (
    !isSuperAdmin &&
    creator &&
    actor &&
    creator === actor &&
    (params.action === "approve_refund" ||
      params.action === "approve_settlement" ||
      params.action === "financial_adjustment" ||
      params.action === "verify_payment")
  ) {
    return {
      allowed: false,
      reason:
        "সিকিউরিটি পলিসি: স্টাফ নিজের তৈরি করা ফাইন্যান্সিয়াল এন্ট্রি নিজে অ্যাপ্রুভ বা ভেরিফাই করতে পারবেন না।",
    };
  }

  return { allowed: true };
}

export function roundMoney(val: unknown): number {
  const n = Number(val ?? 0);
  if (!Number.isFinite(n)) return 0;
  return Math.round(n * 100) / 100;
}

export function computeOrderFinancials(order: any) {
  const orderTotal = roundMoney(order?.collection_amount ?? 0);
  const advancePaid = roundMoney(order?.advance_paid ?? 0);
  const courierCharge = roundMoney(order?.courier_charge ?? 0);
  const returnCharge = roundMoney(order?.return_charge ?? 0);
  const otherDeductions = roundMoney(order?.other_deductions ?? 0);
  const settledTotal = roundMoney(
    order?.settled_amount_total ?? order?.actual_settlement ?? 0,
  );
  const refundedAmount = roundMoney(order?.refunded_amount ?? 0);

  const method = String(order?.payment_method || "COD").toLowerCase();
  const stage = String(order?.oms_stage || order?.status || "").toLowerCase();

  const codCollectionAmount = Math.max(0, roundMoney(orderTotal - advancePaid));

  const expectedSettlement =
    stage === "cancelled"
      ? 0
      : Math.max(
          0,
          roundMoney(codCollectionAmount - courierCharge - otherDeductions),
        );

  const remainingSettlement = Math.max(
    0,
    roundMoney(expectedSettlement - settledTotal),
  );

  const customerDue = Math.max(
    0,
    roundMoney(orderTotal - advancePaid - settledTotal),
  );

  let codStatus = String(order?.cod_collection_status || "not_applicable");
  if (method !== "cod" && codCollectionAmount <= 0) {
    codStatus = "not_applicable";
  } else if (stage === "cancelled") {
    codStatus = "cancelled";
  } else if (stage === "returned" || stage === "delivery_failed") {
    codStatus = "returned_failed";
  } else if (
    expectedSettlement > 0 &&
    Math.abs(settledTotal - expectedSettlement) < 0.01
  ) {
    codStatus = "fully_settled";
  } else if (settledTotal > expectedSettlement + 0.01) {
    codStatus = "settlement_discrepancy";
  } else if (settledTotal > 0 && remainingSettlement > 0) {
    codStatus = "partially_settled";
  } else if (stage === "delivered" || stage === "completed") {
    codStatus =
      codStatus === "collected_by_courier" || codStatus === "settlement_pending"
        ? codStatus
        : "delivered_collection_pending";
  } else if (order?.tracking_id) {
    codStatus = "awaiting_delivery";
  }

  return {
    orderTotal,
    advancePaid,
    codCollectionAmount,
    courierCharge,
    returnCharge,
    otherDeductions,
    expectedSettlement,
    settledTotal,
    remainingSettlement,
    refundedAmount,
    customerDue,
    codStatus,
  };
}

export async function isFinanceRuleEnabled(
  db: SupabaseClient,
  ruleKey: string,
): Promise<boolean> {
  try {
    const { data } = await db
      .from("finance_automation_rules")
      .select("is_enabled")
      .eq("rule_key", ruleKey)
      .maybeSingle();
    if (!data) return true;
    return Boolean(data.is_enabled);
  } catch {
    return true;
  }
}

export async function postImmutableLedgerEntry(
  db: SupabaseClient,
  params: {
    idempotencyKey: string;
    orderId?: string;
    paymentId?: string;
    settlementBatchId?: string;
    refundId?: string;
    category:
      | "customer_payment"
      | "cod_collection"
      | "courier_settlement_received"
      | "courier_delivery_charge"
      | "return_charge"
      | "refund"
      | "partial_refund"
      | "bank_deposit"
      | "cash_withdrawal"
      | "account_transfer"
      | "financial_adjustment"
      | "reversal";
    direction: "debit" | "credit";
    amount: number;
    sourceAccountId?: number | null;
    destinationAccountId?: number | null;
    reference?: string;
    description: string;
    createdBy: string;
    isReversal?: boolean;
    reversedTransactionId?: string;
    occurredAt?: string;
  },
): Promise<{
  success: boolean;
  duplicate?: boolean;
  transactionId?: string;
  error?: string;
}> {
  const amount = roundMoney(params.amount);
  if (amount <= 0) {
    return { success: false, error: "Amount must be greater than zero." };
  }

  const { data: existing } = await db
    .from("financial_ledger")
    .select("transaction_id")
    .eq("idempotency_key", params.idempotencyKey)
    .maybeSingle();

  if (existing?.transaction_id) {
    return {
      success: true,
      duplicate: true,
      transactionId: existing.transaction_id,
    };
  }

  const transactionId = `TXN-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`;

  const { error: insertErr } = await db.from("financial_ledger").insert([
    {
      transaction_id: transactionId,
      idempotency_key: params.idempotencyKey,
      order_id: params.orderId || "",
      payment_id: params.paymentId || "",
      settlement_batch_id: params.settlementBatchId || "",
      refund_id: params.refundId || "",
      category: params.category,
      direction: params.direction,
      amount,
      source_account_id: params.sourceAccountId || null,
      destination_account_id: params.destinationAccountId || null,
      reference: params.reference || "",
      description: params.description,
      is_reversal: Boolean(params.isReversal),
      reversed_transaction_id: params.reversedTransactionId || "",
      created_by: params.createdBy || "System",
      occurred_at: params.occurredAt || new Date().toISOString(),
    },
  ]);

  if (insertErr) {
    return { success: false, error: insertErr.message };
  }

  if (params.sourceAccountId) {
    const { data: srcAcc } = await db
      .from("financial_accounts")
      .select("current_balance, total_out")
      .eq("id", params.sourceAccountId)
      .maybeSingle();
    if (srcAcc) {
      await db
        .from("financial_accounts")
        .update({
          current_balance: roundMoney(
            Number(srcAcc.current_balance || 0) - amount,
          ),
          total_out: roundMoney(Number(srcAcc.total_out || 0) + amount),
          updated_at: new Date().toISOString(),
        })
        .eq("id", params.sourceAccountId);
    }
  }

  if (params.destinationAccountId) {
    const { data: dstAcc } = await db
      .from("financial_accounts")
      .select("current_balance, total_in")
      .eq("id", params.destinationAccountId)
      .maybeSingle();
    if (dstAcc) {
      await db
        .from("financial_accounts")
        .update({
          current_balance: roundMoney(
            Number(dstAcc.current_balance || 0) + amount,
          ),
          total_in: roundMoney(Number(dstAcc.total_in || 0) + amount),
          updated_at: new Date().toISOString(),
        })
        .eq("id", params.destinationAccountId);
    }
  }

  return { success: true, transactionId };
}

export async function createReconciliationIssueIfMissing(
  db: SupabaseClient,
  params: {
    issueCode: string;
    orderId?: string;
    paymentId?: string;
    settlementBatchId?: string;
    issueType:
      | "missing_payment"
      | "duplicate_payment"
      | "incorrect_settlement_amount"
      | "duplicate_settlement"
      | "missing_courier_charges"
      | "incorrect_deductions"
      | "partial_settlement"
      | "unmatched_transaction"
      | "incorrect_financial_adjustment";
    expectedAmount: number;
    actualAmount: number;
    reason: string;
  },
) {
  const variance = roundMoney(params.actualAmount - params.expectedAmount);
  await db.from("reconciliation_issues").upsert(
    [
      {
        issue_code: params.issueCode,
        order_id: params.orderId || "",
        payment_id: params.paymentId || "",
        settlement_batch_id: params.settlementBatchId || "",
        issue_type: params.issueType,
        expected_amount: roundMoney(params.expectedAmount),
        actual_amount: roundMoney(params.actualAmount),
        variance_amount: variance,
        reason: params.reason,
        updated_at: new Date().toISOString(),
      },
    ],
    { onConflict: "issue_code", ignoreDuplicates: true },
  );
}