/* eslint-disable @typescript-eslint/no-explicit-any */

export type OmsStage =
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

export interface StageMeta {
  key: OmsStage;
  label: string;
  bnLabel: string;
  legacyStatus: string;
  color: string;
  allowedNext: OmsStage[];
}

export const OMS_STAGES: Record<OmsStage, StageMeta> = {
  new_order: {
    key: "new_order",
    label: "New Order",
    bnLabel: "নতুন অর্ডার",
    legacyStatus: "pending",
    color: "amber",
    allowedNext: ["verification", "confirmed", "on_hold", "cancelled"],
  },
  verification: {
    key: "verification",
    label: "Verification",
    bnLabel: "ভেরিফিকেশন চলছে",
    legacyStatus: "pending",
    color: "sky",
    allowedNext: ["confirmed", "on_hold", "cancelled"],
  },
  confirmed: {
    key: "confirmed",
    label: "Confirmed",
    bnLabel: "কনফার্মড",
    legacyStatus: "Confirmed",
    color: "indigo",
    allowedNext: ["processing", "ready_to_ship", "on_hold", "cancelled"],
  },
  processing: {
    key: "processing",
    label: "Processing",
    bnLabel: "প্যাকেজিং / প্রসেসিং",
    legacyStatus: "Processing",
    color: "purple",
    allowedNext: ["ready_to_ship", "on_hold", "cancelled"],
  },
  ready_to_ship: {
    key: "ready_to_ship",
    label: "Ready to Ship",
    bnLabel: "শিপমেন্টের জন্য প্রস্তুত",
    legacyStatus: "Ready to Ship",
    color: "cyan",
    allowedNext: ["shipped", "on_hold", "cancelled"],
  },
  shipped: {
    key: "shipped",
    label: "Shipped",
    bnLabel: "কুরিয়ারে বুকড / শিপড",
    legacyStatus: "Booked",
    color: "blue",
    allowedNext: ["in_transit", "delivered", "delivery_failed", "return_requested"],
  },
  in_transit: {
    key: "in_transit",
    label: "In Transit",
    bnLabel: "ডেলিভারি পথে (In Transit)",
    legacyStatus: "Booked",
    color: "blue",
    allowedNext: ["delivered", "delivery_failed", "return_requested"],
  },
  delivered: {
    key: "delivered",
    label: "Delivered",
    bnLabel: "ডেলিভারড",
    legacyStatus: "Delivered",
    color: "emerald",
    allowedNext: ["completed", "return_requested", "exchange"],
  },
  completed: {
    key: "completed",
    label: "Completed",
    bnLabel: "সম্পন্ন (Settled)",
    legacyStatus: "Completed",
    color: "emerald",
    allowedNext: ["return_requested", "exchange"],
  },
  on_hold: {
    key: "on_hold",
    label: "On Hold",
    bnLabel: "হোল্ড করা হয়েছে",
    legacyStatus: "On Hold",
    color: "orange",
    allowedNext: ["verification", "confirmed", "processing", "ready_to_ship", "cancelled"],
  },
  cancelled: {
    key: "cancelled",
    label: "Cancelled",
    bnLabel: "বাতিল (Cancelled)",
    legacyStatus: "Cancelled",
    color: "rose",
    allowedNext: [],
  },
  delivery_failed: {
    key: "delivery_failed",
    label: "Delivery Failed",
    bnLabel: "ডেলিভারি ব্যর্থ",
    legacyStatus: "Delivery Failed",
    color: "red",
    allowedNext: ["in_transit", "return_requested", "returned", "cancelled"],
  },
  return_requested: {
    key: "return_requested",
    label: "Return Requested",
    bnLabel: "রিটার্ন রিকোয়েস্ট",
    legacyStatus: "Return Requested",
    color: "amber",
    allowedNext: ["returned", "delivered"],
  },
  returned: {
    key: "returned",
    label: "Returned",
    bnLabel: "রিটার্ন এসেছে",
    legacyStatus: "Returned",
    color: "rose",
    allowedNext: ["exchange"],
  },
  exchange: {
    key: "exchange",
    label: "Exchange",
    bnLabel: "এক্সচেঞ্জ প্রসেস",
    legacyStatus: "Exchange",
    color: "violet",
    allowedNext: ["confirmed", "processing", "ready_to_ship", "completed"],
  },
};

export const OMS_STAGE_LIST: StageMeta[] = Object.values(OMS_STAGES);

export function resolveOmsStage(order: any): OmsStage {
  const raw = String(order?.oms_stage || "").trim().toLowerCase() as OmsStage;
  if (raw && OMS_STAGES[raw]) return raw;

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

export function validateStageTransition(
  order: any,
  nextStage: OmsStage,
  options?: { isReopen?: boolean; overrideUnverified?: boolean }
): { valid: boolean; error?: string } {
  const currentStage = resolveOmsStage(order);
  if (currentStage === nextStage) {
    return { valid: true };
  }

  if (currentStage === "cancelled") {
    if (!options?.isReopen || nextStage !== "verification") {
      return {
        valid: false,
        error: "বাতিল (Cancelled) অর্ডার সরাসরি পরিবর্তন করা যাবে না। প্রথমে 'Reopen Order' অনুমোদন দিন।",
      };
    }
    return { valid: true };
  }

  const meta = OMS_STAGES[currentStage];
  if (!meta || !meta.allowedNext.includes(nextStage)) {
    return {
      valid: false,
      error: `'${meta?.label || currentStage}' থেকে সরাসরি '${OMS_STAGES[nextStage]?.label || nextStage}' স্ট্যাটাসে যাওয়া অনুমোদিত নয়।`,
    };
  }

  if (nextStage === "confirmed" && !order?.is_verified && !options?.overrideUnverified) {
    return {
      valid: false,
      error: "অর্ডারটি এখনো ভেরিফাই করা হয়নি। আগে কাস্টমার ফোন ভেরিফিকেশন সম্পন্ন করুন।",
    };
  }

  if (nextStage === "completed") {
    if (currentStage !== "delivered") {
      return {
        valid: false,
        error: "ডেলিভারি সম্পন্ন হওয়ার আগে অর্ডার 'Completed' করা যাবে না।",
      };
    }
    const settlementStatus = String(order?.settlement_status || "pending");
    const paymentMethod = String(order?.payment_method || "COD");
    if (paymentMethod === "COD" && settlementStatus !== "settled" && settlementStatus !== "waived") {
      return {
        valid: false,
        error: "COD পেমেন্ট এখনো কুরিয়ার থেকে সেটেল (Received) হয়নি। আগে COD Settlement রেকর্ড করুন।",
      };
    }
  }

  return { valid: true };
}

export function normalizePhoneNumber(raw: unknown): string {
  let digits = String(raw ?? "").replace(/\D/g, "");
  if (digits.startsWith("880") && digits.length === 13) {
    digits = "0" + digits.slice(3);
  } else if (digits.length === 10 && !digits.startsWith("0")) {
    digits = "0" + digits;
  }
  return digits;
}

export interface RiskAssessment {
  score: number;
  reliabilityScore: number;
  level: "low" | "medium" | "high" | "critical";
  flags: string[];
  stats: {
    totalOrders: number;
    deliveredCount: number;
    cancelledCount: number;
    returnedCount: number;
    failedCount: number;
    pendingCount: number;
    totalSpent: number;
  };
}

export function evaluateCustomerRisk(
  targetOrder: any,
  allOrders: any[],
  manualProfile?: any
): RiskAssessment {
  const phone = normalizePhoneNumber(targetOrder?.number);
  const addr = String(targetOrder?.address || "").trim().toLowerCase();
  const amount = Number(targetOrder?.collection_amount || 0);
  const targetCreated = targetOrder?.created_at
    ? new Date(targetOrder.created_at).getTime()
    : Date.now();

  const phoneOrders = allOrders.filter(
    (o) => !o.is_deleted && normalizePhoneNumber(o.number) === phone && phone.length >= 10
  );

  let deliveredCount = 0;
  let cancelledCount = 0;
  let returnedCount = 0;
  let failedCount = 0;
  let pendingCount = 0;
  let totalSpent = 0;
  let rapidOrderCount = 0;

  for (const o of phoneOrders) {
    const st = resolveOmsStage(o);
    if (st === "delivered" || st === "completed") {
      deliveredCount++;
      totalSpent += Number(o.collection_amount || 0);
    } else if (st === "cancelled") {
      cancelledCount++;
    } else if (st === "returned" || st === "return_requested") {
      returnedCount++;
    } else if (st === "delivery_failed") {
      failedCount++;
    } else if (["new_order", "verification", "confirmed", "processing", "ready_to_ship"].includes(st)) {
      if (String(o.order_id) !== String(targetOrder?.order_id)) {
        pendingCount++;
      }
    }

    if (String(o.order_id) !== String(targetOrder?.order_id) && o.created_at) {
      const diffHours = Math.abs(targetCreated - new Date(o.created_at).getTime()) / (1000 * 60 * 60);
      if (diffHours <= 24) {
        rapidOrderCount++;
      }
    }
  }

  const sameAddressDifferentPhone =
    addr.length > 15
      ? allOrders.filter(
          (o) =>
            !o.is_deleted &&
            String(o.address || "").trim().toLowerCase() === addr &&
            normalizePhoneNumber(o.number) !== phone
        ).length
      : 0;

  let riskScore = 15;
  const flags: string[] = [];

  if (cancelledCount >= 2) {
    riskScore += 30;
    flags.push(`একাধিক বাতিল অর্ডার (${cancelledCount}টি Cancelled)`);
  } else if (cancelledCount === 1) {
    riskScore += 12;
    flags.push("পূর্বে ১টি অর্ডার বাতিল হয়েছে");
  }

  if (returnedCount >= 1) {
    riskScore += returnedCount * 22;
    flags.push(`পূর্ববর্তী রিটার্ন রেকর্ড (${returnedCount}টি Returned)`);
  }

  if (failedCount >= 1) {
    riskScore += failedCount * 18;
    flags.push(`ডেলিভারি ব্যর্থ হয়েছে (${failedCount} বার)`);
  }

  if (rapidOrderCount >= 1) {
    riskScore += 20;
    flags.push(`২৪ ঘণ্টার মধ্যে ডুপ্লিকেট/একাধিক অর্ডার (${rapidOrderCount + 1}টি)`);
  }

  if (pendingCount >= 1) {
    riskScore += 15;
    flags.push(`ইতিমধ্যে ${pendingCount}টি পেন্ডিং অর্ডার চলমান আছে`);
  }

  if (sameAddressDifferentPhone >= 1) {
    riskScore += 15;
    flags.push(`একই ঠিকানায় ভিন্ন ফোন নম্বর (${sameAddressDifferentPhone}টি)`);
  }

  if (amount >= 3000 && deliveredCount === 0) {
    riskScore += 18;
    flags.push(`নতুন কাস্টমারের উচ্চমূল্যের COD অর্ডার (৳${amount})`);
  }

  if (phone.length !== 11 || !phone.startsWith("01")) {
    riskScore += 35;
    flags.push("অস্বাভাবিক বা অসম্পূর্ণ ফোন নম্বর");
  }

  if (deliveredCount >= 3) {
    riskScore -= 25;
    flags.push(`বিশ্বস্ত নিয়মিত কাস্টমার (${deliveredCount}টি সফল ডেলিভারি)`);
  } else if (deliveredCount >= 1) {
    riskScore -= 12;
  }

  const manualTag = String(manualProfile?.manual_tag || targetOrder?.manual_risk_tag || "");
  if (manualTag === "Blocked" || manualTag === "High Risk") {
    riskScore = Math.max(riskScore, 85);
    flags.unshift(`ম্যানুয়াল রিস্ক ট্যাগ: ${manualTag}`);
  } else if (manualTag === "VIP" || manualTag === "Trusted") {
    riskScore = Math.min(riskScore, 10);
    flags.unshift(`ম্যানুয়াল ভেরিফায়েড: ${manualTag}`);
  }

  riskScore = Math.max(0, Math.min(100, riskScore));
  const level: RiskAssessment["level"] =
    riskScore >= 75
      ? "critical"
      : riskScore >= 50
        ? "high"
        : riskScore >= 28
          ? "medium"
          : "low";

  return {
    score: riskScore,
    reliabilityScore: 100 - riskScore,
    level,
    flags,
    stats: {
      totalOrders: phoneOrders.length,
      deliveredCount,
      cancelledCount,
      returnedCount,
      failedCount,
      pendingCount,
      totalSpent,
    },
  };
}