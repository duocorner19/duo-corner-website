/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextResponse } from "next/server";
import { supabase } from "@/lib/supabase";
import {
  applyStockMovement,
  buildExtendedErpPayload,
  buildLegacyCorePayload,
  calculateFinancials,
  generateSlug,
  logProductAudit,
} from "@/lib/inventory-service";

function imageValue(value: unknown): string {
  return String(value ?? "").trim();
}

function normalizeProduct(product: any) {
  // আপনার সুপাবেসের নিখুঁত ৪টি ইমেজ কলাম থেকে ইমেজ সংগ্রহ
  const imageColumns = [
    product?.["Image URL1"],
    product?.["Image URL2"],
    product?.["Image URL3"],
    product?.["Image URL4"],
  ];

  let images = imageColumns.map(imageValue).filter(Boolean);

  if (images.length === 0) {
    images = ["/parl.jpg"];
  }

  images = images.map((image) =>
    /^https?:\/\//i.test(image) ? image : `/${image.replace(/^\/+/, "")}`,
  );

  const regularPrice = Number(product["Regular Price"] || 0);
  const offerPrice = Number(product["Offer Price"] || 0);
  const purchaseCost = Number(product.purchase_cost || 0);
  const stock = Number(product["Stock"] || 0);
  const reservedStock = Number(product.reserved_stock || 0);
  const availableStock = Math.max(0, stock - reservedStock);
  const minStock = Number(product.min_stock ?? 5);
  const reorderPoint = Number(product.reorder_point ?? 10);

  const financials = calculateFinancials(regularPrice, offerPrice, purchaseCost);

  return {
    ...product,
    id: product.id ?? product.product_id,
    productName: product["Product Name"] || "Product",
    regularPrice,
    offerPrice,
    category: product["Category"] || "Couple Item",
    subcategory: product.subcategory || "",
    description: product["Description"] || "",
    stock,
    reservedStock,
    availableStock,
    minStock,
    maxStock: Number(product.max_stock ?? 500),
    reorderPoint,
    soldQty: Number(product.sold_qty || 0),
    returnedQty: Number(product.returned_qty || 0),
    damagedQty: Number(product.damaged_qty || 0),
    purchaseCost,
    minSellingPrice: Number(product.min_selling_price || 0),
    ...financials,
    sku: product.sku || "",
    barcode: product.barcode || "",
    slug: product.slug || generateSlug(product["Product Name"] || "product", product.id),
    brand: product.brand || "Duo Corner",
    tags: Array.isArray(product.tags) ? product.tags : [],
    status: product.status || "active",
    isFeatured: Boolean(product.is_featured),
    isNewArrival: Boolean(product.is_new_arrival),
    isBestSeller: Boolean(product.is_best_seller),
    homepageVisible: product.homepage_visible ?? true,
    displayOrder: Number(product.display_order || 0),
    seoTitle: product.seo_title || "",
    seoDescription: product.seo_description || "",
    imageAlts: Array.isArray(product.image_alts) ? product.image_alts : [],
    variants: Array.isArray(product.variants) ? product.variants : [],
    relatedProductIds: Array.isArray(product.related_product_ids)
      ? product.related_product_ids
      : [],
    images,
    image: images[0] ?? "/parl.jpg",
    imageUrl: images[0] ?? "/parl.jpg",
    // অতিরিক্ত প্রপার্টিগুলো ম্যাপিং করা হলো যাতে কোনো ডাটা মিসিং না হয়
    videoUrl: product["Video URL"] || "",
    productSpecifications: product["⚡ PRODUCT SPECIFICATIONS"] || "",
    productType: product["product type"] || "",
    usableGender: product["usable gender"] || "Unisex",
    material: product["Material"] || "",
    color: product["Color"] || "",
    singlePackageSize: product["Single package size"] || "",
    singleGrossWeight: product["Single gross weight"] || "",
    value1: product["Value 1"] || "",
    value2: product["Value 2"] || "",
    value3: product["Value 3"] || "",
    value4: product["Value 4"] || "",
    value5: product["Value 5"] || "",
    value6: product["Value 6"] || "",
  };
}

// ১. GET: Supabase থেকে সমস্ত প্রোডাক্ট বা নির্দিষ্ট ERP মেটাডাটা (ledger, logs, categories, purchases) আনা
export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const resource = searchParams.get("resource");

    if (resource === "erp_meta") {
      const [movementsRes, logsRes, catsRes, purchasesRes, ordersRes] =
        await Promise.all([
          supabase
            .from("inventory_movements")
            .select("*")
            .order("created_at", { ascending: false })
            .limit(150),
          supabase
            .from("product_audit_logs")
            .select("*")
            .order("created_at", { ascending: false })
            .limit(150),
          supabase
            .from("product_categories")
            .select("*")
            .order("sort_order", { ascending: true }),
          supabase
            .from("supplier_purchases")
            .select("*")
            .order("created_at", { ascending: false })
            .limit(100),
          supabase
            .from("orders")
            .select("id, order_id, collection_amount, status, items, created_at")
            .order("id", { ascending: false })
            .limit(300),
        ]);

      return NextResponse.json({
        success: true,
        movements: movementsRes.data || [],
        auditLogs: logsRes.data || [],
        categories: catsRes.data || [],
        purchases: purchasesRes.data || [],
        orders: ordersRes.data || [],
      });
    }

    // ডিফল্ট: আগের মতোই সরাসরি normalizedData অ্যারে রিটার্ন করবে (100% Backward Compatible)
    const { data, error } = await supabase
      .from("products")
      .select("*")
      .order("id", { ascending: false });

    if (error) {
      throw error;
    }

    const normalizedData = (data || []).map(normalizeProduct);
    return NextResponse.json(normalizedData);
  } catch (error) {
    console.error("Products API GET error:", error);
    return NextResponse.json(
      { success: false, message: "প্রোডাক্ট লোড করা যায়নি।" },
      { status: 500 },
    );
  }
}

// ২. POST: নতুন প্রোডাক্ট সেভ এবং সমস্ত অ্যাডভান্সড ইনভেন্টরি/ERP অ্যাকশন
export async function POST(request: Request) {
  try {
    const body = await request.json();
    const action = String(body.action || "add_product");

    // ------------------------------------------------------------------
    // ACTION A: ডুপ্লিকেট SKU চেক হেল্পার
    // ------------------------------------------------------------------
    const checkDuplicateSku = async (sku?: string | null, excludeId?: number) => {
      const cleanSku = String(sku || "").trim();
      if (!cleanSku) return false;
      let query = supabase
        .from("products")
        .select("id")
        .ilike("sku", cleanSku);
      if (excludeId) {
        query = query.neq("id", excludeId);
      }
      const { data } = await query;
      return Array.isArray(data) && data.length > 0;
    };

    // ------------------------------------------------------------------
    // ACTION 1: ADD PRODUCT (ডিফল্ট এবং আগের ফর্মের সাথে ১০০% সামঞ্জস্যপূর্ণ)
    // ------------------------------------------------------------------
    if (action === "add_product") {
      const corePayload = buildLegacyCorePayload(body);
      if (!corePayload["Product Name"]) {
        return NextResponse.json(
          { success: false, message: "প্রোডাক্টের নাম আবশ্যক!" },
          { status: 400 },
        );
      }

      if (await checkDuplicateSku(body.sku)) {
        return NextResponse.json(
          { success: false, message: `ডুপ্লিকেট SKU (${body.sku})! অন্য SKU দিন।` },
          { status: 400 },
        );
      }

      const { data, error } = await supabase
        .from("products")
        .insert([corePayload])
        .select();

      if (error) throw error;
      const inserted = data?.[0];

      // এক্সটেন্ডেড ERP ফিল্ড আপডেট (মাইগ্রেশন SQL চালানো থাকলে সেভ হবে)
      if (inserted?.id) {
        const extPayload = buildExtendedErpPayload(
          body,
          corePayload["Product Name"],
        );
        try {
          const { data: updatedExt } = await supabase
            .from("products")
            .update(extPayload)
            .eq("id", inserted.id)
            .select();
          if (updatedExt?.[0]) {
            Object.assign(inserted, updatedExt[0]);
          }
        } catch {
          // এক্সটেন্ডেড কলাম না থাকলে মূল প্রোডাক্ট সেভ অক্ষত থাকবে
        }

        if (corePayload.Stock > 0) {
          try {
            await supabase.from("inventory_movements").insert([
              {
                product_id: inserted.id,
                product_name: corePayload["Product Name"],
                movement_type: "stock_in",
                quantity_change: corePayload.Stock,
                previous_stock: 0,
                new_stock: corePayload.Stock,
                unit_cost: Number(body.purchase_cost || body.purchaseCost || 0),
                reference_type: "initial",
                reason: "Initial product creation stock",
                operator: body.operator || "Admin",
              },
            ]);
          } catch {}
        }

        await logProductAudit({
          product_id: inserted.id,
          product_name: corePayload["Product Name"],
          action_type: "create",
          new_value: `Price: ৳${corePayload["Offer Price"] ?? corePayload["Regular Price"]}, Stock: ${corePayload.Stock}`,
          reason: "New product created",
          operator: body.operator || "Admin",
        });
      }

      return NextResponse.json({
        success: true,
        message: "Product added successfully",
        data: inserted ? [normalizeProduct(inserted)] : data,
      });
    }

    // ------------------------------------------------------------------
    // ACTION 2: UPDATE PRODUCT (সম্পূর্ণ প্রোডাক্ট এডিট ও অডিট ট্র্যাকিং)
    // ------------------------------------------------------------------
    if (action === "update_product") {
      const productId = Number(body.id);
      if (!productId) {
        return NextResponse.json(
          { success: false, message: "Product ID পাওয়া যায়নি।" },
          { status: 400 },
        );
      }

      if (await checkDuplicateSku(body.sku, productId)) {
        return NextResponse.json(
          { success: false, message: `ডুপ্লিকেট SKU (${body.sku}) বিদ্যমান রয়েছে!` },
          { status: 400 },
        );
      }

      const { data: prevRow } = await supabase
        .from("products")
        .select("*")
        .eq("id", productId)
        .single();

      const corePayload = buildLegacyCorePayload(body);
      const { data, error } = await supabase
        .from("products")
        .update(corePayload)
        .eq("id", productId)
        .select();

      if (error) throw error;
      const updated = data?.[0];

      const extPayload = buildExtendedErpPayload(
        body,
        corePayload["Product Name"],
      );
      try {
        const { data: extData } = await supabase
          .from("products")
          .update({ ...extPayload, updated_at: new Date().toISOString() })
          .eq("id", productId)
          .select();
        if (extData?.[0] && updated) Object.assign(updated, extData[0]);
      } catch {}

      // প্রাইস, স্টক বা ক্যাটাগরি পরিবর্তনের অডিট লগ
      if (prevRow) {
        if (Number(prevRow["Offer Price"]) !== Number(corePayload["Offer Price"])) {
          await logProductAudit({
            product_id: productId,
            product_name: corePayload["Product Name"],
            action_type: "price_change",
            field_changed: "Offer Price",
            previous_value: String(prevRow["Offer Price"]),
            new_value: String(corePayload["Offer Price"]),
            reason: body.reason || "Product price updated",
            operator: body.operator || "Admin",
          });
        }
        if (Number(prevRow["Stock"]) !== Number(corePayload["Stock"])) {
          await logProductAudit({
            product_id: productId,
            product_name: corePayload["Product Name"],
            action_type: "stock_change",
            field_changed: "Stock",
            previous_value: String(prevRow["Stock"]),
            new_value: String(corePayload["Stock"]),
            reason: body.reason || "Manual stock edit",
            operator: body.operator || "Admin",
          });
        }
        if (String(prevRow["Category"]) !== String(corePayload["Category"])) {
          await logProductAudit({
            product_id: productId,
            product_name: corePayload["Product Name"],
            action_type: "category_change",
            field_changed: "Category",
            previous_value: String(prevRow["Category"]),
            new_value: String(corePayload["Category"]),
            reason: body.reason || "Category updated",
            operator: body.operator || "Admin",
          });
        }
      }

      return NextResponse.json({
        success: true,
        message: "প্রোডাক্ট সফলভাবে আপডেট হয়েছে।",
        data: updated ? normalizeProduct(updated) : null,
      });
    }

    // ------------------------------------------------------------------
    // ACTION 3: ARCHIVE / RESTORE / STATUS CHANGE (কোনো রেকর্ড ডিলিট না করে)
    // ------------------------------------------------------------------
    if (action === "set_status") {
      const ids: number[] = Array.isArray(body.ids)
        ? body.ids.map(Number)
        : [Number(body.id)];
      const nextStatus = body.status || "archived";

      const { error } = await supabase
        .from("products")
        .update({ status: nextStatus, updated_at: new Date().toISOString() })
        .in("id", ids);

      if (error) throw error;

      for (const pid of ids) {
        await logProductAudit({
          product_id: pid,
          action_type: nextStatus === "archived" ? "archive" : "restore",
          field_changed: "status",
          new_value: nextStatus,
          reason: body.reason || `Status changed to ${nextStatus}`,
          operator: body.operator || "Admin",
        });
      }

      return NextResponse.json({
        success: true,
        message: `স্ট্যাটাস '${nextStatus}'-এ আপডেট হয়েছে।`,
      });
    }

    // ------------------------------------------------------------------
    // ACTION 4: DUPLICATE PRODUCT
    // ------------------------------------------------------------------
    if (action === "duplicate_product") {
      const productId = Number(body.id);
      const { data: orig, error: fetchErr } = await supabase
        .from("products")
        .select("*")
        .eq("id", productId)
        .single();

      if (fetchErr || !orig) {
        return NextResponse.json(
          { success: false, message: "মূল প্রোডাক্ট পাওয়া যায়নি।" },
          { status: 404 },
        );
      }

      const cloneCore = buildLegacyCorePayload({
        ...orig,
        "Product Name": `${orig["Product Name"]} (Copy)`,
      });

      const { data: created, error: insErr } = await supabase
        .from("products")
        .insert([cloneCore])
        .select();

      if (insErr) throw insErr;
      const clonedRow = created?.[0];

      if (clonedRow?.id) {
        try {
          await supabase
            .from("products")
            .update({
              sku: orig.sku ? `${orig.sku}-COPY-${clonedRow.id}` : null,
              slug: generateSlug(cloneCore["Product Name"], clonedRow.id),
              status: "draft",
              purchase_cost: orig.purchase_cost ?? 0,
              subcategory: orig.subcategory ?? null,
              brand: orig.brand ?? "Duo Corner",
              tags: orig.tags ?? [],
              variants: orig.variants ?? [],
            })
            .eq("id", clonedRow.id);
        } catch {}

        await logProductAudit({
          product_id: clonedRow.id,
          product_name: cloneCore["Product Name"],
          action_type: "duplicate",
          reference_id: String(productId),
          reason: `Duplicated from product #${productId}`,
          operator: body.operator || "Admin",
        });
      }

      return NextResponse.json({
        success: true,
        message: "প্রোডাক্ট সফলভাবে ডুপ্লিকেট (Draft) করা হয়েছে।",
      });
    }

    // ------------------------------------------------------------------
    // ACTION 5: STOCK MOVEMENT (Stock In, Out, Adjustment, Return, Damage)
    // ------------------------------------------------------------------
    if (action === "stock_movement") {
      const result = await applyStockMovement({
        productId: Number(body.productId),
        movementType: body.movementType,
        quantity: Number(body.quantity),
        variantSku: body.variantSku,
        unitCost: body.unitCost,
        referenceType: body.referenceType || "manual",
        referenceId: body.referenceId,
        idempotencyKey: body.idempotencyKey,
        reason: body.reason,
        operator: body.operator || "Admin",
      });

      if (!result.success) {
        return NextResponse.json(
          { success: false, message: result.error },
          { status: 400 },
        );
      }

      return NextResponse.json({
        success: true,
        message: "স্টক সফলভাবে আপডেট হয়েছে।",
        ...result,
      });
    }

    // ------------------------------------------------------------------
    // ACTION 6: BULK UPDATE (Price, Stock, Category, Status)
    // ------------------------------------------------------------------
    if (action === "bulk_update") {
      const ids: number[] = Array.isArray(body.ids) ? body.ids.map(Number) : [];
      if (ids.length === 0) {
        return NextResponse.json(
          { success: false, message: "কোনো প্রোডাক্ট সিলেক্ট করা হয়নি।" },
          { status: 400 },
        );
      }

      const updateType = String(body.updateType);

      if (updateType === "category" && body.category) {
        await supabase
          .from("products")
          .update({ Category: String(body.category) })
          .in("id", ids);
      } else if (updateType === "status" && body.status) {
        await supabase
          .from("products")
          .update({ status: String(body.status) })
          .in("id", ids);
      } else if (updateType === "stock_add") {
        const delta = Number(body.value || 0);
        for (const pid of ids) {
          await applyStockMovement({
            productId: pid,
            movementType: delta >= 0 ? "stock_in" : "stock_out",
            quantity: Math.abs(delta),
            reason: body.reason || "Bulk stock update",
            operator: body.operator || "Admin",
          });
        }
      } else if (updateType === "price_percent") {
        const pct = Number(body.value || 0);
        const { data: rows } = await supabase
          .from("products")
          .select("id, \"Product Name\", \"Offer Price\", \"Regular Price\"")
          .in("id", ids);

        for (const r of rows || []) {
          const currOffer = Number(r["Offer Price"] || r["Regular Price"] || 0);
          const nextOffer = Math.max(1, Math.round(currOffer * (1 + pct / 100)));
          await supabase
            .from("products")
            .update({ "Offer Price": nextOffer })
            .eq("id", r.id);

          await logProductAudit({
            product_id: r.id,
            product_name: r["Product Name"],
            action_type: "price_change",
            field_changed: "Offer Price",
            previous_value: String(currOffer),
            new_value: String(nextOffer),
            reason: `Bulk price ${pct >= 0 ? "+" : ""}${pct}%`,
            operator: body.operator || "Admin",
          });
        }
      }

      return NextResponse.json({
        success: true,
        message: `${ids.length}টি প্রোডাক্ট বাল্ক আপডেট সম্পন্ন হয়েছে।`,
      });
    }

    // ------------------------------------------------------------------
    // ACTION 7: BULK CSV IMPORT
    // ------------------------------------------------------------------
    if (action === "bulk_import") {
      const items: any[] = Array.isArray(body.items) ? body.items : [];
      if (items.length === 0) {
        return NextResponse.json(
          { success: false, message: "ইমপোর্ট করার জন্য কোনো ভ্যালিড রো নেই।" },
          { status: 400 },
        );
      }

      let importedCount = 0;
      const errors: string[] = [];

      for (let i = 0; i < items.length; i++) {
        const row = items[i];
        const core = buildLegacyCorePayload(row);
        if (!core["Product Name"]) {
          errors.push(`Row ${i + 1}: Product Name ফাঁকা`);
          continue;
        }
        if (await checkDuplicateSku(row.sku)) {
          errors.push(`Row ${i + 1}: ডুপ্লিকেট SKU (${row.sku})`);
          continue;
        }

        const { data: ins, error: insErr } = await supabase
          .from("products")
          .insert([core])
          .select();

        if (insErr) {
          errors.push(`Row ${i + 1} (${core["Product Name"]}): ${insErr.message}`);
          continue;
        }

        if (ins?.[0]?.id) {
          const ext = buildExtendedErpPayload(row, core["Product Name"]);
          try {
            await supabase.from("products").update(ext).eq("id", ins[0].id);
          } catch {}
        }
        importedCount++;
      }

      await logProductAudit({
        action_type: "bulk_import",
        new_value: `Imported: ${importedCount}, Failed: ${errors.length}`,
        reason: "CSV Bulk Import",
        operator: body.operator || "Admin",
      });

      return NextResponse.json({
        success: true,
        importedCount,
        errors,
        message: `${importedCount}টি প্রোডাক্ট সফলভাবে ইমপোর্ট হয়েছে।`,
      });
    }

    // ------------------------------------------------------------------
    // ACTION 8: CATEGORY MANAGEMENT
    // ------------------------------------------------------------------
    if (action === "category_action") {
      const subAction = String(body.subAction || "create");
      if (subAction === "create") {
        const { error } = await supabase.from("product_categories").insert([
          {
            name: String(body.name || "").trim(),
            parent_name: String(body.parent_name || "").trim(),
            image_url: String(body.image_url || "").trim(),
            sort_order: Number(body.sort_order || 0),
            status: "active",
          },
        ]);
        if (error) throw error;
      } else if (subAction === "update") {
        const { error } = await supabase
          .from("product_categories")
          .update({
            name: String(body.name || "").trim(),
            parent_name: String(body.parent_name || "").trim(),
            image_url: String(body.image_url || "").trim(),
            sort_order: Number(body.sort_order || 0),
            status: body.status || "active",
          })
          .eq("id", Number(body.id));
        if (error) throw error;
      } else if (subAction === "delete") {
        const { error } = await supabase
          .from("product_categories")
          .delete()
          .eq("id", Number(body.id));
        if (error) throw error;
      }

      return NextResponse.json({
        success: true,
        message: "ক্যাটাগরি আপডেট সম্পন্ন হয়েছে।",
      });
    }

    // ------------------------------------------------------------------
    // ACTION 9: SUPPLIER & PURCHASE RECORD + AUTO STOCK IN
    // ------------------------------------------------------------------
    if (action === "supplier_purchase") {
      const productId = Number(body.productId);
      const quantity = Number(body.quantity);
      const unitCost = Number(body.unitCost || 0);
      const totalCost = quantity * unitCost;

      if (!productId || quantity <= 0) {
        return NextResponse.json(
          { success: false, message: "সঠিক প্রোডাক্ট ও পরিমাণ দিন।" },
          { status: 400 },
        );
      }

      const { data: prod } = await supabase
        .from("products")
        .select("id, \"Product Name\"")
        .eq("id", productId)
        .single();

      const { error: purErr } = await supabase.from("supplier_purchases").insert([
        {
          supplier_name: String(body.supplierName || "Local Supplier").trim(),
          supplier_phone: String(body.supplierPhone || "").trim(),
          supplier_address: String(body.supplierAddress || "").trim(),
          invoice_no: String(body.invoiceNo || "").trim(),
          product_id: productId,
          product_name: prod?.["Product Name"] || "",
          quantity,
          unit_cost: unitCost,
          total_cost: totalCost,
          notes: String(body.notes || "").trim(),
        },
      ]);

      if (purErr) throw purErr;

      // ক্রয় মূল্য আপডেট ও অটোমেটিক স্টক-ইন
      if (unitCost > 0) {
        try {
          await supabase
            .from("products")
            .update({ purchase_cost: unitCost })
            .eq("id", productId);
        } catch {}
      }

      await applyStockMovement({
        productId,
        movementType: "stock_in",
        quantity,
        unitCost,
        referenceType: "purchase",
        referenceId: body.invoiceNo || "",
        reason: `Supplier Purchase (${body.supplierName || "Supplier"})`,
        operator: body.operator || "Admin",
      });

      return NextResponse.json({
        success: true,
        message: "পারচেজ এন্ট্রি সেভ এবং স্টক-ইন সম্পন্ন হয়েছে!",
      });
    }

    return NextResponse.json(
      { success: false, message: "অজানা অ্যাকশন।" },
      { status: 400 },
    );
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Unknown server error";
    console.error("Supabase Products API POST error:", error);
    return NextResponse.json({ success: false, message }, { status: 500 });
  }
}