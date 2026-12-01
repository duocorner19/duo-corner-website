import { NextResponse } from "next/server";
import { supabase } from "@/lib/supabase";

export const dynamic = "force-dynamic";

const ALLOWED_SOURCES = ["facebook", "tiktok", "instagram", "youtube"] as const;
type SourceKey = (typeof ALLOWED_SOURCES)[number];

function detectSource(params: {
  rawSource?: unknown;
  referrer?: string;
  userAgent?: string;
}): SourceKey | null {
  const clean = String(params.rawSource || "")
    .trim()
    .toLowerCase();
  if (clean === "facebook" || clean === "fb") return "facebook";
  if (clean === "tiktok" || clean === "tt") return "tiktok";
  if (clean === "instagram" || clean === "ig") return "instagram";
  if (clean === "youtube" || clean === "yt") return "youtube";

  const ref = String(params.referrer || "")
    .trim()
    .toLowerCase();
  if (
    ref.includes("facebook.com") ||
    ref.includes("fb.com") ||
    ref.includes("m.facebook.com") ||
    ref.includes("l.facebook.com") ||
    ref.includes("lm.facebook.com")
  ) {
    return "facebook";
  }
  if (ref.includes("tiktok.com") || ref.includes("vm.tiktok.com")) {
    return "tiktok";
  }
  if (ref.includes("instagram.com") || ref.includes("l.instagram.com")) {
    return "instagram";
  }
  if (
    ref.includes("youtube.com") ||
    ref.includes("youtu.be") ||
    ref.includes("m.youtube.com")
  ) {
    return "youtube";
  }

  const ua = String(params.userAgent || "")
    .trim()
    .toLowerCase();
  if (ua.includes("instagram")) return "instagram";
  if (
    ua.includes("tiktok") ||
    ua.includes("bytedance") ||
    ua.includes("musical_ly")
  ) {
    return "tiktok";
  }
  if (
    ua.includes("fb_iab") ||
    ua.includes("fban") ||
    ua.includes("fbav") ||
    ua.includes("fbios")
  ) {
    return "facebook";
  }
  if (ua.includes("youtube") || ua.includes("com.google.android.youtube")) {
    return "youtube";
  }

  return null;
}

// GET: ৪টি সোর্সের মোট ভিজিট হিসাব আনা
export async function GET() {
  try {
    const { data, error } = await supabase
      .from("traffic_sources")
      .select("source, total_visits, updated_at");

    if (error) throw error;

    const counts: Record<SourceKey, number> = {
      facebook: 0,
      tiktok: 0,
      instagram: 0,
      youtube: 0,
    };

    for (const row of data || []) {
      const key = String(row.source || "").toLowerCase() as SourceKey;
      if (ALLOWED_SOURCES.includes(key)) {
        counts[key] = Number(row.total_visits || 0);
      }
    }

    const total =
      counts.facebook + counts.tiktok + counts.instagram + counts.youtube;

    return NextResponse.json({
      success: true,
      counts,
      total,
    });
  } catch (error: any) {
    console.error("Traffic analytics GET error:", error);
    return NextResponse.json(
      { success: false, error: "ভিজিট হিসাব লোড করা যায়নি।" },
      { status: 500 },
    );
  }
}

// POST: নতুন ভিজিটর আসলে সংশ্লিষ্ট সোর্সের কাউন্ট ১ বাড়ানো
export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const headerReferer = request.headers.get("referer") || "";
    const headerUa = request.headers.get("user-agent") || "";

    const source = detectSource({
      rawSource: body?.source,
      referrer: body?.referrer || headerReferer,
      userAgent: body?.userAgent || headerUa,
    });

    if (!source) {
      return NextResponse.json({
        success: true,
        tracked: false,
        reason: "Source could not be identified as fb/tt/ig/yt",
      });
    }

    const { error } = await supabase.rpc("increment_traffic_source", {
      p_source: source,
    });

    if (error) throw error;

    return NextResponse.json({
      success: true,
      tracked: true,
      source,
    });
  } catch (error: any) {
    console.error("Traffic analytics POST error:", error);
    return NextResponse.json(
      { success: false, error: "ভিজিট ট্র্যাক করা যায়নি।" },
      { status: 500 },
    );
  }
}
