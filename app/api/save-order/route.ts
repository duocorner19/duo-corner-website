/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextResponse } from "next/server";
import crypto from "crypto";
import { supabase } from "@/lib/supabase";

function normalizePhone(raw: unknown): string {
  let digits = String(raw ?? "").replace(/\D/g, "");
  if (digits.startsWith("880") && digits.length === 13) {
    digits = "0" + digits.slice(3);
  } else if (digits.length === 10 && !digits.startsWith("0")) {
    digits = "0" + digits;
  }
  return digits;
}

function buildPurchaseEventId(orderId: string | number): string {
  const cleanId = String(orderId ?? "").trim();
  return cleanId ? `purchase_${cleanId}` : `purchase_${Date.now()}`;
}

// ১. GET: Supabase থেকে রিয়েল-টাইম অর্ডার ফেচ করা
export async function GET() {
  try {
    const { data, error } = await supabase
      .from("orders")
      .select("*")
      .order("id", { ascending: false });

    if (error) throw error;

    return NextResponse.json(Array.isArray(data) ? data : []);
  } catch (error: any) {
    console.error("Orders API GET error:", error);
    return NextResponse.json([], { status: 500 });
  }
}

// ২. POST: ওয়েবসাইট থেকে কাস্টমার অর্ডার সরাসরি Supabase-এ সেভ করা
export async function POST(request: Request) {
  try {
    const body = await request.json();

    // কাস্টমারের নাম
    const customerName = String(
      body.fullName ||
        body.name ||
        body.customer_name ||
        body.customerName ||
        "Valued Customer",
    ).trim();

    // কাস্টমারের ফোন নম্বর ফরম্যাটিং
    const customerPhone = normalizePhone(
      body.phone || body.number || body.customerPhone || "",
    );

    if (!customerPhone) {
      return NextResponse.json(
        { status: "error", message: "ফোন নম্বর আবশ্যক।" },
        { status: 400 },
      );
    }

    // অর্ডার আইডি তৈরি (Unique Order ID)
    const targetOrderId = String(
      body.order_id || body.orderId || `ORD-${Date.now().toString().slice(-6)}`,
    );

    // সম্পূর্ণ ঠিকানা একত্রীকরণ (রোড + থানা + জেলা + বিভাগ + নোট)
    const rawAddress = String(
      body.address || body.customerAddress || "",
    ).trim();
    const thana = String(body.selectedThana || body.thana || "").trim();
    const district = String(
      body.selectedDistrict || body.district || "",
    ).trim();
    const division = String(
      body.selectedDivision || body.division || "",
    ).trim();
    const specialNote = String(body.specialNote || body.note || "").trim();

    const addressParts: string[] = [];
    if (rawAddress) addressParts.push(rawAddress);
    if (thana) addressParts.push(`থানা: ${thana}`);
    if (district) addressParts.push(`জেলা: ${district}`);
    if (division) addressParts.push(`বিভাগ: ${division}`);
    if (specialNote) addressParts.push(`(নোট: ${specialNote})`);

    const fullAddress =
      addressParts.length > 0 ? addressParts.join(", ") : rawAddress;

    // কালেকশন অ্যামাউন্ট (Total)
    const parsedAmount = Number(
      body.totalAmount ??
        body.total ??
        body.collection_amount ??
        body.totalPrice ??
        body.amount ??
        body.collectionAmount ??
        0,
    );
    const totalAmount = Number.isFinite(parsedAmount) ? parsedAmount : 0;

    // UTM / Attribution তথ্য
    const utmSource = String(
      body.utm_source ||
        body.utmSource ||
        body.attribution?.utm_source ||
        "Direct",
    ).trim();
    const utmCampaign = String(
      body.utm_campaign ||
        body.utmCampaign ||
        body.attribution?.utm_campaign ||
        "",
    ).trim();

    // Supabase-এর orders টেবিলে ডেটা ইনসার্ট
    const { data, error } = await supabase
      .from("orders")
      .insert([
        {
          order_id: targetOrderId,
          name: customerName,
          number: customerPhone,
          address: fullAddress,
          collection_amount: totalAmount,
          tracking_id: body.tracking_id || "",
          status: body.status || "pending",
          courier_action: body.courier_action || "",
          utm_source: utmSource || "Direct",
          utm_campaign: utmCampaign,
        },
      ])
      .select();

    if (error) {
      console.error("Supabase Database Insert Error:", error);
      throw error;
    }

    const savedRow = data?.[0] || null;
    const finalOrderId = String(savedRow?.order_id || targetOrderId);

    return NextResponse.json({
      status: "success",
      success: true,
      orderId: finalOrderId,
      eventId: buildPurchaseEventId(finalOrderId),
      data: savedRow,
    });
  } catch (error: any) {
    console.error("Orders API POST error:", error);
    return NextResponse.json(
      {
        status: "error",
        success: false,
        message: error?.message || "Order save failed",
      },
      { status: 500 },
    );
  }
}

// ৩. PUT: Steadfast কুরিয়ারে অর্ডার পাঠানো এবং বুকিং সফল হলে মেটা CAPI Purchase ফায়ার করা
export async function PUT(request: Request) {
  try {
    const body = await request.json();

    const API_KEY =
      process.env.STEADFAST_API_KEY || "nhebmum6ll3aeirxkoa0djqscqckyjn3";
    const SECRET_KEY =
      process.env.STEADFAST_SECRET_KEY || "9clfsi0vrhrbzwupeojrymau";

    const targetOrderId = String(
      body.order_id || body.orderId || body.id || "",
    ).trim();
    const targetPhone = normalizePhone(
      body.phone || body.customerPhone || body.number || "",
    );
    const customerName = String(
      body.name || body.customerName || body.fullName || "Valued Customer",
    ).trim();
    const parsedAmount = Number(
      body.totalPrice ??
        body.collectionAmount ??
        body.amount ??
        body.collection_amount ??
        body.totalAmount ??
        0,
    );
    const totalAmount = Number.isFinite(parsedAmount) ? parsedAmount : 0;

    if (!targetOrderId) {
      return NextResponse.json(
        { success: false, error: "Order ID is missing for booking!" },
        { status: 400 },
      );
    }

    const payload = {
      invoice: targetOrderId,
      recipient_name: customerName,
      recipient_phone: targetPhone,
      recipient_address: body.address || body.customerAddress || "Dhaka",
      cod_amount: totalAmount,
    };

    const steadfastRes = await fetch(
      "https://portal.packzy.com/api/v1/create_order",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Api-Key": API_KEY,
          "Secret-Key": SECRET_KEY,
        },
        body: JSON.stringify(payload),
      },
    );

    const result = await steadfastRes.json();

    if (
      steadfastRes.ok &&
      (result.status === 200 ||
        result.status === 201 ||
        result.success === true)
    ) {
      const consignmentId = String(
        result.consignment?.consignment_id || result.consignment_id || "",
      );

      let canonicalOrderId = targetOrderId;

      // Supabase-এ সঠিকভাবে স্ট্যাটাস ও ট্র্যাকিং আইডি আপডেট করা
      try {
        const updateRes = await supabase
          .from("orders")
          .update({
            status: "Booked",
            tracking_id: consignmentId,
            courier_action: "Steadfast Booked",
          })
          .eq("order_id", targetOrderId)
          .select();

        if (updateRes.data && updateRes.data.length > 0) {
          canonicalOrderId = String(
            updateRes.data[0].order_id || targetOrderId,
          );
        } else {
          // যদি order_id দিয়ে রো না পাওয়া যায়, তবে id (primary key) দিয়ে চেষ্টা করা হবে
          const byIdRes = await supabase
            .from("orders")
            .update({
              status: "Booked",
              tracking_id: consignmentId,
              courier_action: "Steadfast Booked",
            })
            .eq("id", targetOrderId)
            .select();

          if (byIdRes.data && byIdRes.data.length > 0) {
            canonicalOrderId = String(
              byIdRes.data[0].order_id || targetOrderId,
            );
          }
        }
      } catch (dbErr) {
        console.error("Supabase status update error:", dbErr);
      }

      // মেটা CAPI Purchase ইভেন্ট ট্রিগার
      const clientIp =
        request.headers.get("x-forwarded-for")?.split(",")[0].trim() ||
        "127.0.0.1";
      const userAgent = request.headers.get("user-agent") || "";
      const eventSourceUrl =
        request.headers.get("referer") ||
        "https://duocornerbd.com/admin/orders";

      await sendMetaCAPI({
        eventName: "Purchase",
        phone: targetPhone,
        name: customerName,
        value: totalAmount,
        orderId: canonicalOrderId,
        consignmentId: consignmentId,
        clientIp,
        userAgent,
        eventSourceUrl,
      });

      return NextResponse.json({
        success: true,
        orderId: canonicalOrderId,
        eventId: buildPurchaseEventId(canonicalOrderId),
        consignmentId: consignmentId,
      });
    } else {
      return NextResponse.json(
        {
          success: false,
          error: result.message || JSON.stringify(result),
        },
        { status: 400 },
      );
    }
  } catch (error: any) {
    console.error("Steadfast API proxy error:", error);
    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : String(error),
      },
      { status: 500 },
    );
  }
}

// ৪. DELETE: অ্যাডমিন প্যানেল থেকে ফেক বা অপ্রয়োজনীয় অর্ডার স্থায়ীভাবে ডিলিট করা
export async function DELETE(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    let body: any = {};
    try {
      body = await request.json();
    } catch {
      body = {};
    }

    const rowId =
      body?.rowId ??
      body?.id ??
      searchParams.get("rowId") ??
      searchParams.get("id");
    const orderId =
      body?.order_id ??
      body?.orderId ??
      searchParams.get("order_id") ??
      searchParams.get("orderId");

    if (!rowId && !orderId) {
      return NextResponse.json(
        {
          success: false,
          error: "ডিলিট করার জন্য Order ID বা Row ID প্রয়োজন।",
        },
        { status: 400 },
      );
    }

    let deletedData: any[] | null = null;

    if (rowId !== undefined && rowId !== null && String(rowId).trim() !== "") {
      const numericId = Number(rowId);
      const filterValue =
        Number.isFinite(numericId) && String(numericId) === String(rowId).trim()
          ? numericId
          : String(rowId).trim();

      const { data, error } = await supabase
        .from("orders")
        .delete()
        .eq("id", filterValue)
        .select();

      if (error) throw error;
      deletedData = data;
    }

    if ((!deletedData || deletedData.length === 0) && orderId) {
      const { data, error } = await supabase
        .from("orders")
        .delete()
        .eq("order_id", String(orderId).trim())
        .select();

      if (error) throw error;
      deletedData = data;
    }

    if (!deletedData || deletedData.length === 0) {
      return NextResponse.json(
        { success: false, error: "ডাটাবেজে এই অর্ডারটি খুঁজে পাওয়া যায়নি।" },
        { status: 404 },
      );
    }

    return NextResponse.json({
      success: true,
      deletedCount: deletedData.length,
      deleted: deletedData[0],
    });
  } catch (error: any) {
    console.error("Orders API DELETE error:", error);
    return NextResponse.json(
      {
        success: false,
        error: error?.message || "অর্ডার ডিলিট করতে ব্যর্থ হয়েছে।",
      },
      { status: 500 },
    );
  }
}

// ----------------------------------------------------
// ফেসবুক Conversion API (CAPI) হেল্পার ফাংশন (SHA-256 Hashing)
// ----------------------------------------------------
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

async function sendMetaCAPI({
  eventName,
  phone,
  name,
  value,
  orderId,
  consignmentId,
  clientIp,
  userAgent,
  eventSourceUrl,
}: any) {
  const PIXEL_ID = process.env.NEXT_PUBLIC_FB_PIXEL_ID;
  const ACCESS_TOKEN = process.env.FB_ACCESS_TOKEN;

  if (!PIXEL_ID || !ACCESS_TOKEN) return;

  try {
    const firstName =
      typeof name === "string" && name.trim()
        ? name.trim().split(/\s+/)[0]
        : undefined;

    await fetch(
      `https://graph.facebook.com/v19.0/${PIXEL_ID}/events?access_token=${ACCESS_TOKEN}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          data: [
            {
              event_name: eventName,
              event_time: Math.floor(Date.now() / 1000),
              action_source: "website",
              event_id: buildPurchaseEventId(orderId),
              event_source_url:
                eventSourceUrl || "https://duocornerbd.com/admin/orders",
              user_data: {
                ph: phone ? [hashPhoneForMeta(phone)] : undefined,
                fn: firstName ? [hashData(firstName)] : undefined,
                client_ip_address: clientIp,
                client_user_agent: userAgent,
              },
              custom_data: {
                currency: "BDT",
                value: Number(value) || 0,
                order_id: String(orderId),
                consignment_id: String(consignmentId),
              },
            },
          ],
        }),
      },
    );
  } catch (err) {
    console.error("Meta CAPI execution error:", err);
  }
}
