/* eslint-disable @typescript-eslint/no-explicit-any */
import { supabase } from "@/lib/supabase";

export interface InventoryProductPayload {
  id?: number | string;
  "Product Name"?: string;
  productName?: string;
  "Regular Price"?: number | string;
  regularPrice?: number | string;
  "Offer Price"?: number | string | null;
  offerPrice?: number | string | null;
  Category?: string;
  category?: string;
  Stock?: number | string;
  stock?: number | string;
  Description?: string | null;
  description?: string | null;
  "Image URL1"?: string;
  imageUrl1?: string;
  "Image URL2"?: string | null;
  imageUrl2?: string | null;
  "Image URL3"?: string | null;
  imageUrl3?: string | null;
  "Image URL4"?: string | null;
  imageUrl4?: string | null;
  "Video URL"?: string | null;
  videoUrl?: string | null;
  "⚡ PRODUCT SPECIFICATIONS"?: string | null;
  productSpecifications?: string | null;
  "product type"?: string | null;
  productType?: string | null;
  "Value 1"?: string | null;
  value1?: string | null;
  "usable gender"?: string | null;
  usableGender?: string | null;
  "Value 2"?: string | null;
  value2?: string | null;
  Material?: string | null;
  material?: string | null;
  "Value 3"?: string | null;
  value3?: string | null;
  Color?: string | null;
  color?: string | null;
  "Value 4"?: string | null;
  value4?: string | null;
  "Single package size"?: string | null;
  singlePackageSize?: string | null;
  "Value 5"?: string | null;
  value5?: string | null;
  "Single gross weight"?: string | null;
  singleGrossWeight?: string | null;
  "Value 6"?: string | null;
  value6?: string | null;
  // Extended ERP fields
  sku?: string | null;
  barcode?: string | null;
  slug?: string | null;
  subcategory?: string | null;
  brand?: string | null;
  tags?: string[] | string | null;
  purchase_cost?: number | string;
  purchaseCost?: number | string;
  min_selling_price?: number | string;
  minSellingPrice?: number | string;
  status?: "active" | "draft" | "archived";
  is_featured?: boolean;
  isFeatured?: boolean;
  is_new_arrival?: boolean;
  isNewArrival?: boolean;
  is_best_seller?: boolean;
  isBestSeller?: boolean;
  homepage_visible?: boolean;
  homepageVisible?: boolean;
  display_order?: number | string;
  displayOrder?: number | string;
  min_stock?: number | string;
  minStock?: number | string;
  max_stock?: number | string;
  maxStock?: number | string;
  reorder_point?: number | string;
  reorderPoint?: number | string;
  reserved_stock?: number | string;
  reservedStock?: number | string;
  sold_qty?: number | string;
  soldQty?: number | string;
  returned_qty?: number | string;
  returnedQty?: number | string;
  damaged_qty?: number | string;
  damagedQty?: number | string;
  seo_title?: string | null;
  seoTitle?: string | null;
  seo_description?: string | null;
  seoDescription?: string | null;
  image_alts?: string[];
  imageAlts?: string[];
  variants?: any[];
  related_product_ids?: number[];
  relatedProductIds?: number[];
}

export function generateSlug(name: string, fallbackId?: string | number): string {
  const base = String(name || "product")
    .toLowerCase()
    .trim()
    .replace(/[^\w\s-]/g, "")
    .replace(/[\s_-]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return base || `duo-product-${fallbackId || Date.now().toString().slice(-6)}`;
}

export function calculateFinancials(
  regularPrice: number,
  offerPrice: number,
  purchaseCost: number,
) {
  const reg = Math.max(0, Number(regularPrice) || 0);
  const sell = offerPrice > 0 ? Number(offerPrice) : reg;
  const cost = Math.max(0, Number(purchaseCost) || 0);
  const discountAmount = reg > sell ? reg - sell : 0;
  const discountPercentage = reg > 0 ? Math.round((discountAmount / reg) * 100) : 0;
  const grossProfit = sell - cost;
  const profitMargin = sell > 0 ? Number(((grossProfit / sell) * 100).toFixed(1)) : 0;

  return {
    effectiveSellingPrice: sell,
    discountAmount,
    discountPercentage,
    grossProfit,
    profitMargin,
  };
}

export function buildLegacyCorePayload(body: InventoryProductPayload) {
  return {
    "Product Name": String(body["Product Name"] ?? body.productName ?? "").trim(),
    "Regular Price": Number(body["Regular Price"] ?? body.regularPrice ?? 0),
    "Offer Price":
      body["Offer Price"] !== undefined && body["Offer Price"] !== null
        ? Number(body["Offer Price"])
        : body.offerPrice !== undefined && body.offerPrice !== null
          ? Number(body.offerPrice)
          : null,
    Category: String(body["Category"] ?? body.category ?? "").trim(),
    Stock: Math.max(0, Number(body["Stock"] ?? body.stock ?? 0)),
    Description: body["Description"] ?? body.description ?? null,
    "Image URL1": String(body["Image URL1"] ?? body.imageUrl1 ?? "").trim(),
    "Image URL2": body["Image URL2"] ?? body.imageUrl2 ?? null,
    "Image URL3": body["Image URL3"] ?? body.imageUrl3 ?? null,
    "Image URL4": body["Image URL4"] ?? body.imageUrl4 ?? null,
    "Video URL": body["Video URL"] ?? body.videoUrl ?? null,
    "⚡ PRODUCT SPECIFICATIONS":
      body["⚡ PRODUCT SPECIFICATIONS"] ?? body.productSpecifications ?? null,
    "product type": body["product type"] ?? body.productType ?? null,
    "Value 1": body["Value 1"] ?? body.value1 ?? null,
    "usable gender": body["usable gender"] ?? body.usableGender ?? "Unisex",
    "Value 2": body["Value 2"] ?? body.value2 ?? null,
    Material: body["Material"] ?? body.material ?? null,
    "Value 3": body["Value 3"] ?? body.value3 ?? null,
    Color: body["Color"] ?? body.color ?? null,
    "Value 4": body["Value 4"] ?? body.value4 ?? null,
    "Single package size":
      body["Single package size"] ?? body.singlePackageSize ?? null,
    "Value 5": body["Value 5"] ?? body.value5 ?? null,
    "Single gross weight":
      body["Single gross weight"] ?? body.singleGrossWeight ?? null,
    "Value 6": body["Value 6"] ?? body.value6 ?? null,
  };
}

export function buildExtendedErpPayload(
  body: InventoryProductPayload,
  productName: string,
) {
  const rawTags = body.tags;
  const parsedTags = Array.isArray(rawTags)
    ? rawTags.map((t) => String(t).trim()).filter(Boolean)
    : typeof rawTags === "string"
      ? rawTags
          .split(",")
          .map((t) => t.trim())
          .filter(Boolean)
      : [];

  return {
    sku: body.sku ? String(body.sku).trim() : null,
    barcode: body.barcode ? String(body.barcode).trim() : null,
    slug: body.slug ? String(body.slug).trim() : generateSlug(productName),
    subcategory: body.subcategory ? String(body.subcategory).trim() : null,
    brand: body.brand ? String(body.brand).trim() : "Duo Corner",
    tags: parsedTags,
    purchase_cost: Math.max(0, Number(body.purchase_cost ?? body.purchaseCost ?? 0)),
    min_selling_price: Math.max(
      0,
      Number(body.min_selling_price ?? body.minSellingPrice ?? 0),
    ),
    status: body.status || "active",
    is_featured: Boolean(body.is_featured ?? body.isFeatured ?? false),
    is_new_arrival: Boolean(body.is_new_arrival ?? body.isNewArrival ?? false),
    is_best_seller: Boolean(body.is_best_seller ?? body.isBestSeller ?? false),
    homepage_visible: body.homepage_visible ?? body.homepageVisible ?? true,
    display_order: Number(body.display_order ?? body.displayOrder ?? 0),
    min_stock: Math.max(0, Number(body.min_stock ?? body.minStock ?? 5)),
    max_stock: Math.max(1, Number(body.max_stock ?? body.maxStock ?? 500)),
    reorder_point: Math.max(0, Number(body.reorder_point ?? body.reorderPoint ?? 10)),
    reserved_stock: Math.max(0, Number(body.reserved_stock ?? body.reservedStock ?? 0)),
    sold_qty: Math.max(0, Number(body.sold_qty ?? body.soldQty ?? 0)),
    returned_qty: Math.max(0, Number(body.returned_qty ?? body.returnedQty ?? 0)),
    damaged_qty: Math.max(0, Number(body.damaged_qty ?? body.damagedQty ?? 0)),
    seo_title: body.seo_title ?? body.seoTitle ?? null,
    seo_description: body.seo_description ?? body.seoDescription ?? null,
    image_alts: Array.isArray(body.image_alts ?? body.imageAlts)
      ? body.image_alts ?? body.imageAlts
      : [],
    variants: Array.isArray(body.variants) ? body.variants : [],
    related_product_ids: Array.isArray(
      body.related_product_ids ?? body.relatedProductIds,
    )
      ? body.related_product_ids ?? body.relatedProductIds
      : [],
  };
}

export async function logProductAudit(entry: {
  product_id?: number | null;
  product_name?: string;
  action_type: string;
  field_changed?: string;
  previous_value?: string;
  new_value?: string;
  reason?: string;
  reference_id?: string;
  operator?: string;
}) {
  try {
    await supabase.from("product_audit_logs").insert([
      {
        product_id: entry.product_id ?? null,
        product_name: entry.product_name || "",
        action_type: entry.action_type,
        field_changed: entry.field_changed || "",
        previous_value: entry.previous_value ?? "",
        new_value: entry.new_value ?? "",
        reason: entry.reason || "",
        reference_id: entry.reference_id || "",
        operator: entry.operator || "Admin",
      },
    ]);
  } catch {
    // অডিট টেবিল এখনো মাইগ্রেট না হলেও মূল ফ্লো ব্লক হবে না
  }
}

export async function applyStockMovement(params: {
  productId: number;
  movementType:
    | "stock_in"
    | "stock_out"
    | "adjustment"
    | "order_reserve"
    | "order_deduct"
    | "order_cancel_release"
    | "order_return_restock"
    | "order_return_damaged";
  quantity: number;
  variantSku?: string;
  unitCost?: number;
  referenceType?: string;
  referenceId?: string;
  idempotencyKey?: string;
  reason?: string;
  operator?: string;
}) {
  const qty = Math.abs(Math.floor(Number(params.quantity) || 0));
  if (qty <= 0) {
    return { success: false, error: "পরিমাণ অবশ্যই ০-এর বেশি হতে হবে।" };
  }

  // আইডেমপোটেন্সি চেক (একই অর্ডার বা রেফারেন্সে ডাবল ডিডাকশন প্রতিরোধ)
  if (params.idempotencyKey) {
    try {
      const { data: existing } = await supabase
        .from("inventory_movements")
        .select("id")
        .eq("idempotency_key", params.idempotencyKey)
        .maybeSingle();

      if (existing) {
        return {
          success: true,
          duplicatePrevented: true,
          message: "Already processed (idempotent)",
        };
      }
    } catch {
      // টেবিল না থাকলে স্কিপ
    }
  }

  const { data: product, error: fetchErr } = await supabase
    .from("products")
    .select("*")
    .eq("id", params.productId)
    .single();

  if (fetchErr || !product) {
    return { success: false, error: "প্রোডাক্ট খুঁজে পাওয়া যায়নি।" };
  }

  const currentStock = Number(product["Stock"] ?? 0);
  const currentReserved = Number(product.reserved_stock ?? 0);
  const currentSold = Number(product.sold_qty ?? 0);
  const currentReturned = Number(product.returned_qty ?? 0);
  const currentDamaged = Number(product.damaged_qty ?? 0);

  let newStock = currentStock;
  let newReserved = currentReserved;
  let newSold = currentSold;
  let newReturned = currentReturned;
  let newDamaged = currentDamaged;
  let delta = 0;

  switch (params.movementType) {
    case "stock_in":
      newStock = currentStock + qty;
      delta = qty;
      break;
    case "stock_out":
      if (currentStock < qty) {
        return {
          success: false,
          error: `পর্যাপ্ত স্টক নেই! বর্তমান স্টক: ${currentStock} Pcs`,
        };
      }
      newStock = currentStock - qty;
      delta = -qty;
      break;
    case "adjustment":
      // adjustment-এ quantity হলো নতুন সঠিক স্টক সংখ্যা
      newStock = Math.max(0, Number(params.quantity));
      delta = newStock - currentStock;
      break;
    case "order_reserve":
      if (currentStock - currentReserved < qty) {
        return {
          success: false,
          error: `পর্যাপ্ত এভেইলেবল স্টক নেই! (Available: ${Math.max(0, currentStock - currentReserved)})`,
        };
      }
      newReserved = currentReserved + qty;
      delta = 0;
      break;
    case "order_deduct":
      if (currentStock < qty) {
        return {
          success: false,
          error: `স্টক ঘাটতি! বর্তমান স্টক: ${currentStock}`,
        };
      }
      newStock = currentStock - qty;
      newReserved = Math.max(0, currentReserved - qty);
      newSold = currentSold + qty;
      delta = -qty;
      break;
    case "order_cancel_release":
      newReserved = Math.max(0, currentReserved - qty);
      newStock = currentStock + qty;
      delta = qty;
      break;
    case "order_return_restock":
      newStock = currentStock + qty;
      newReturned = currentReturned + qty;
      newSold = Math.max(0, currentSold - qty);
      delta = qty;
      break;
    case "order_return_damaged":
      // ড্যামেজ রিটার্ন ভালো স্টকে যোগ হবে না, আলাদা damaged_qty-তে যাবে
      newDamaged = currentDamaged + qty;
      newReturned = currentReturned + qty;
      delta = 0;
      break;
  }

  // ভেরিয়েন্ট স্টক আপডেট (যদি variantSku দেওয়া থাকে)
  let updatedVariants = Array.isArray(product.variants) ? [...product.variants] : [];
  if (params.variantSku && updatedVariants.length > 0) {
    updatedVariants = updatedVariants.map((v: any) => {
      if (String(v.sku).toLowerCase() === String(params.variantSku).toLowerCase()) {
        const vStock = Number(v.stock || 0);
        const nextVStock =
          params.movementType === "adjustment"
            ? Math.max(0, Number(params.quantity))
            : Math.max(0, vStock + delta);
        return { ...v, stock: nextVStock };
      }
      return v;
    });
  }

  // প্রথমে মূল Stock আপডেট (ব্যাকওয়ার্ড কম্প্যাটিবল)
  const { error: coreUpdErr } = await supabase
    .from("products")
    .update({ Stock: newStock })
    .eq("id", params.productId);

  if (coreUpdErr) {
    return { success: false, error: coreUpdErr.message };
  }

  // এরপর এক্সটেন্ডেড স্টক কাউন্টার আপডেট (কলাম থাকলে আপডেট হবে)
  try {
    await supabase
      .from("products")
      .update({
        reserved_stock: newReserved,
        sold_qty: newSold,
        returned_qty: newReturned,
        damaged_qty: newDamaged,
        variants: updatedVariants,
        updated_at: new Date().toISOString(),
      })
      .eq("id", params.productId);
  } catch {
    // এক্সটেন্ডেড কলাম না থাকলে ইগনোর
  }

  // ইনভেন্টরি লেজারে এন্ট্রি
  try {
    await supabase.from("inventory_movements").insert([
      {
        product_id: params.productId,
        product_name: product["Product Name"] || "",
        variant_sku: params.variantSku || null,
        movement_type: params.movementType,
        quantity_change: delta,
        previous_stock: currentStock,
        new_stock: newStock,
        unit_cost: Number(params.unitCost ?? product.purchase_cost ?? 0),
        reference_type: params.referenceType || "manual",
        reference_id: params.referenceId || "",
        idempotency_key: params.idempotencyKey || null,
        reason: params.reason || params.movementType,
        operator: params.operator || "Admin",
      },
    ]);
  } catch {
    // লেজার টেবিল না থাকলে ইগনোর
  }

  await logProductAudit({
    product_id: params.productId,
    product_name: product["Product Name"] || "",
    action_type: "stock_change",
    field_changed: "Stock",
    previous_value: String(currentStock),
    new_value: String(newStock),
    reason: params.reason || params.movementType,
    reference_id: params.referenceId,
    operator: params.operator || "Admin",
  });

  return {
    success: true,
    previousStock: currentStock,
    newStock,
    delta,
  };
}