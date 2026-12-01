import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

export const dynamic = "force-dynamic";

function getSupabaseClient() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseKey =
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!supabaseUrl || !supabaseKey) {
    throw new Error(
      "Supabase environment variables (NEXT_PUBLIC_SUPABASE_URL এবং KEY) সেট করা নেই।",
    );
  }

  return createClient(supabaseUrl, supabaseKey, {
    auth: { persistSession: false },
  });
}

export async function GET() {
  try {
    const supabase = getSupabaseClient();

    const { data, error } = await supabase
      .from("reviews")
      .select(
        "id, name, rating, comment, tags, image, date, verified, created_at",
      )
      .order("created_at", { ascending: false });

    if (error) {
      console.error("Supabase reviews fetch error:", error);
      return NextResponse.json(
        { success: false, error: "রিভিউ লোড করতে ব্যর্থ হয়েছে।" },
        { status: 500 },
      );
    }

    const reviews = Array.isArray(data) ? data : [];
    const total = reviews.length;
    const avg =
      total > 0
        ? (
            reviews.reduce(
              (acc: number, r: { rating?: number }) =>
                acc + Number(r.rating || 5),
              0,
            ) / total
          ).toFixed(1)
        : "5.0";

    return NextResponse.json({
      success: true,
      averageRating: avg,
      totalReviews: total,
      reviews,
    });
  } catch (error: any) {
    console.error("Reviews GET error:", error);
    return NextResponse.json(
      {
        success: false,
        error: error?.message || "রিভিউ লোড করতে ব্যর্থ হয়েছে।",
      },
      { status: 500 },
    );
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { name, rating, comment, tags, image } = body ?? {};

    const cleanName = String(name || "").trim();
    const cleanComment = String(comment || "").trim();
    const hasTags = Array.isArray(tags) && tags.length > 0;

    if (!cleanName || (!cleanComment && !hasTags)) {
      return NextResponse.json(
        { success: false, error: "নাম এবং মন্তব্য প্রদান করুন।" },
        { status: 400 },
      );
    }

    const numericRating = Math.min(5, Math.max(1, Number(rating) || 5));
    const newReview = {
      id: `rev-${Date.now()}`,
      name: cleanName,
      rating: numericRating,
      comment: cleanComment,
      tags: hasTags ? tags.map((t: unknown) => String(t)) : [],
      image: image || null,
      date: new Date().toISOString().split("T")[0],
      verified: true,
    };

    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from("reviews")
      .insert(newReview)
      .select("id, name, rating, comment, tags, image, date, verified")
      .single();

    if (error) {
      console.error("Supabase reviews insert error:", error);
      return NextResponse.json(
        { success: false, error: "রিভিউ সেভ করতে ব্যর্থ হয়েছে।" },
        { status: 500 },
      );
    }

    return NextResponse.json({ success: true, review: data || newReview });
  } catch (error: any) {
    console.error("Reviews save error:", error);
    return NextResponse.json(
      {
        success: false,
        error: error?.message || "রিভিউ সেভ করতে ব্যর্থ হয়েছে।",
      },
      { status: 500 },
    );
  }
}
