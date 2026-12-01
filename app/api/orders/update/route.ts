/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextResponse } from "next/server";
import { supabase } from "@/lib/supabase"; // Supabase ক্লায়েন্ট ইমপোর্ট

export async function POST(request: Request) {
  try {
    const body = await request.json();

    // বডি থেকে প্রয়োজনীয় ফিল্ডগুলো সংগ্রহ করা
    const targetOrderId = String(
      body.orderId || body.order_id || body.id || "",
    ).trim();
    const trackingCode =
      body.trackingCode !== undefined && body.trackingCode !== null
        ? String(body.trackingCode).trim()
        : body.tracking_id !== undefined && body.tracking_id !== null
          ? String(body.tracking_id).trim()
          : null;
    const status =
      body.status !== undefined && body.status !== null
        ? String(body.status).trim()
        : null;
    const courierAction =
      body.courierAction !== undefined && body.courierAction !== null
        ? String(body.courierAction).trim()
        : body.courier_action !== undefined && body.courier_action !== null
          ? String(body.courier_action).trim()
          : null;

    if (!targetOrderId) {
      return NextResponse.json(
        { success: false, error: "Order ID is required" },
        { status: 400 },
      );
    }

    // আপডেটের জন্য অবজেক্ট তৈরি
    const updateData: Record<string, any> = {};
    if (status) updateData.status = status;
    if (trackingCode) updateData.tracking_id = trackingCode;
    if (courierAction) updateData.courier_action = courierAction;

    if (Object.keys(updateData).length === 0) {
      return NextResponse.json(
        {
          success: false,
          error:
            "At least one field (status, trackingCode, courierAction) is required",
        },
        { status: 400 },
      );
    }

    // প্রথমে order_id কলাম দিয়ে Supabase-এর orders টেবিলে ডেটা আপডেট করা
    const { data, error } = await supabase
      .from("orders")
      .update(updateData)
      .eq("order_id", targetOrderId)
      .select();

    if (error) {
      throw error;
    }

    // order_id দিয়ে কোনো রো না পাওয়া গেলে id (primary key) দিয়ে ফলব্যাক চেষ্টা করা
    if (!data || data.length === 0) {
      const { data: fallbackData, error: fallbackError } = await supabase
        .from("orders")
        .update(updateData)
        .eq("id", targetOrderId)
        .select();

      if (fallbackError) {
        throw fallbackError;
      }

      if (!fallbackData || fallbackData.length === 0) {
        return NextResponse.json(
          { success: false, error: "Order not found for update", result: [] },
          { status: 404 },
        );
      }

      return NextResponse.json({ success: true, result: fallbackData });
    }

    return NextResponse.json({ success: true, result: data });
  } catch (error: any) {
    console.error("Order Update API error:", error);
    return NextResponse.json(
      { success: false, error: error.message || error.toString() },
      { status: 500 },
    );
  }
}
