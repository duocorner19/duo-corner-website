/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

import React, { useState, useEffect, useMemo } from "react";
import {
  Package,
  Search,
  PlusCircle,
  RefreshCw,
  AlertTriangle,
  CheckCircle2,
  DollarSign,
  LayoutDashboard,
  Layers,
  History,
  Bell,
  Upload,
  Download,
  Copy,
  Archive,
  RotateCcw,
  Edit3,
  TrendingUp,
  ShoppingBag,
  Truck,
  Tag,
  Eye,
  SlidersHorizontal,
  ArrowUpRight,
  ArrowDownRight,
  Boxes,
  Sparkles,
  ShieldCheck,
  Smartphone,
  Monitor,
  Trash2,
  X,
  ChevronLeft,
  ChevronRight,
  Image as ImageIcon,
  FolderTree,
} from "lucide-react";

type MainTab =
  | "overview"
  | "products"
  | "editor"
  | "inventory"
  | "categories"
  | "suppliers"
  | "bulk"
  | "analytics"
  | "audit"
  | "alerts";

interface VariantRow {
  id: string;
  color: string;
  size: string;
  material: string;
  design: string;
  sku: string;
  price: number;
  stock: number;
  image: string;
}

const DEFAULT_CATEGORIES = [
  "ব্রেসলেট (Bracelet)",
  "নেকলেস (Necklace)",
  "স্মার্ট ওয়াচ (Smart Watch)",
  "গিফট বক্স (Gift Box)",
];

const emptyProductForm = {
  id: "",
  productName: "",
  sku: "",
  barcode: "",
  slug: "",
  category: "ব্রেসলেট (Bracelet)",
  subcategory: "",
  brand: "Duo Corner",
  tags: "",
  regularPrice: "",
  offerPrice: "",
  purchaseCost: "",
  minSellingPrice: "",
  stock: "",
  minStock: "5",
  maxStock: "500",
  reorderPoint: "10",
  status: "active" as "active" | "draft" | "archived",
  isFeatured: false,
  isNewArrival: false,
  isBestSeller: false,
  homepageVisible: true,
  displayOrder: "0",
  description: "",
  imageUrl1: "",
  imageUrl2: "",
  imageUrl3: "",
  imageUrl4: "",
  imageAlts: ["", "", "", ""],
  videoUrl: "",
  productSpecifications: "",
  productType: "",
  usableGender: "Unisex",
  material: "",
  color: "",
  singlePackageSize: "",
  singleGrossWeight: "",
  value1: "",
  value2: "",
  value3: "",
  value4: "",
  value5: "",
  value6: "",
  seoTitle: "",
  seoDescription: "",
  variants: [] as VariantRow[],
};

export default function InventoryManagementPage() {
  const [products, setProducts] = useState<any[]>([]);
  const [erpMeta, setErpMeta] = useState<{
    movements: any[];
    auditLogs: any[];
    categories: any[];
    purchases: any[];
    orders: any[];
  }>({
    movements: [],
    auditLogs: [],
    categories: [],
    purchases: [],
    orders: [],
  });

  const [loading, setLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [activeTab, setActiveTab] = useState<MainTab>("overview");
  const [toast, setToast] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  // সার্চ, ফিল্টার, সর্টিং ও পেজিনেশন স্টেট
  const [productSearch, setProductSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [stockFilter, setStockFilter] = useState("ALL");
  const [sortBy, setSortBy] = useState<
    "newest" | "stock_asc" | "stock_desc" | "price_asc" | "price_desc" | "profit_desc"
  >("newest");
  const [pageSize, setPageSize] = useState(10);
  const [currentPage, setCurrentPage] = useState(1);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [savedFilters, setSavedFilters] = useState<
    Array<{ name: string; category: string; status: string; stock: string }>
  >([]);
  const [visibleCols, setVisibleCols] = useState({
    sku: true,
    category: true,
    pricing: true,
    profit: true,
    stock: true,
    status: true,
  });

  // প্রোডাক্ট এডিটর ফর্ম ও প্রিভিউ মোড
  const [productForm, setProductForm] = useState({ ...emptyProductForm });
  const [editorSection, setEditorSection] = useState<
    "basic" | "media" | "variants" | "specs" | "seo"
  >("basic");
  const [previewDevice, setPreviewDevice] = useState<"desktop" | "mobile">(
    "desktop",
  );
  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});

  // স্টক মুভমেন্ট মডাল
  const [stockModal, setStockModal] = useState<{
    open: boolean;
    product: any | null;
    movementType:
      | "stock_in"
      | "stock_out"
      | "adjustment"
      | "order_return_restock"
      | "order_return_damaged";
    quantity: string;
    variantSku: string;
    reason: string;
  }>({
    open: false,
    product: null,
    movementType: "stock_in",
    quantity: "",
    variantSku: "",
    reason: "",
  });

  // বাল্ক আপডেট স্টেট
  const [bulkActionType, setBulkActionType] = useState<
    "category" | "status" | "stock_add" | "price_percent"
  >("status");
  const [bulkActionValue, setBulkActionValue] = useState("");

  // CSV ইমপোর্ট স্টেট
  const [csvRows, setCsvRows] = useState<any[]>([]);
  const [csvErrors, setCsvErrors] = useState<string[]>([]);

  // ক্যাটাগরি ফর্ম
  const [catForm, setCatForm] = useState({
    name: "",
    parent_name: "",
    image_url: "",
    sort_order: "0",
  });

  // সাপ্লায়ার পারচেজ ফর্ম
  const [purchaseForm, setPurchaseForm] = useState({
    supplierName: "",
    supplierPhone: "",
    supplierAddress: "",
    invoiceNo: "",
    productId: "",
    quantity: "",
    unitCost: "",
    notes: "",
  });

  const showNotice = (type: "success" | "error", text: string) => {
    setToast({ type, text });
    setTimeout(() => setToast(null), 4500);
  };

  const fetchAllData = async () => {
    setLoading(true);
    try {
      const [prodRes, metaRes] = await Promise.all([
        fetch("/api/products", { cache: "no-store" }),
        fetch("/api/products?resource=erp_meta", { cache: "no-store" }),
      ]);
      const prodData = await prodRes.json();
      if (Array.isArray(prodData)) setProducts(prodData);

      if (metaRes.ok) {
        const metaData = await metaRes.json();
        if (metaData?.success) {
          setErpMeta({
            movements: metaData.movements || [],
            auditLogs: metaData.auditLogs || [],
            categories: metaData.categories || [],
            purchases: metaData.purchases || [],
            orders: metaData.orders || [],
          });
        }
      }
    } catch (err) {
      console.error("Error fetching inventory data:", err);
      showNotice("error", "ইনভেন্টরি ডেটা লোড করতে সমস্যা হয়েছে।");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void fetchAllData();
    try {
      const stored = localStorage.getItem("dc_inv_saved_filters");
      if (stored) setSavedFilters(JSON.parse(stored));
    } catch {}
  }, []);

  // সমষ্টিগত KPI এবং অ্যানালিটিক্স ক্যালকুলেশন (শুধুমাত্র রিয়েল DB ডেটা থেকে)
  const metrics = useMemo(() => {
    let activeCount = 0;
    let draftCount = 0;
    let archivedCount = 0;
    let lowStockCount = 0;
    let outOfStockCount = 0;
    let totalQty = 0;
    let totalCostValue = 0;
    let potentialSellingValue = 0;
    let estimatedGrossProfit = 0;

    const categoryStats: Record<
      string,
      { count: number; stock: number; value: number }
    > = {};

    products.forEach((p) => {
      const st = String(p.status || "active");
      if (st === "active") activeCount++;
      else if (st === "draft") draftCount++;
      else if (st === "archived") archivedCount++;

      const stock = Number(p.Stock ?? p.stock ?? 0);
      const minSt = Number(p.minStock ?? p.min_stock ?? 5);
      const cost = Number(p.purchaseCost ?? p.purchase_cost ?? 0);
      const sellPrice =
        Number(p["Offer Price"] ?? p.offerPrice ?? 0) ||
        Number(p["Regular Price"] ?? p.regularPrice ?? 0);

      if (stock <= 0) outOfStockCount++;
      else if (stock <= minSt) lowStockCount++;

      if (st !== "archived") {
        totalQty += stock;
        totalCostValue += stock * cost;
        potentialSellingValue += stock * sellPrice;
        estimatedGrossProfit += stock * Math.max(0, sellPrice - cost);
      }

      const cat = String(p.Category || p.category || "General");
      if (!categoryStats[cat]) {
        categoryStats[cat] = { count: 0, stock: 0, value: 0 };
      }
      categoryStats[cat].count += 1;
      categoryStats[cat].stock += stock;
      categoryStats[cat].value += stock * sellPrice;
    });

    const bestSellers = [...products]
      .sort((a, b) => Number(b.soldQty || 0) - Number(a.soldQty || 0))
      .slice(0, 5);

    const slowMovers = [...products]
      .filter((p) => Number(p.Stock ?? p.stock ?? 0) > 0)
      .sort((a, b) => Number(a.soldQty || 0) - Number(b.soldQty || 0))
      .slice(0, 5);

    const healthyCount = Math.max(
      0,
      products.length - lowStockCount - outOfStockCount,
    );
    const healthScore =
      products.length > 0
        ? Math.round((healthyCount / products.length) * 100)
        : 100;

    return {
      totalProducts: products.length,
      activeCount,
      draftCount,
      archivedCount,
      lowStockCount,
      outOfStockCount,
      healthyCount,
      healthScore,
      totalQty,
      totalCostValue,
      potentialSellingValue,
      estimatedGrossProfit,
      categoryStats,
      bestSellers,
      slowMovers,
    };
  }, [products]);

  // স্মার্ট নোটিফিকেশন / অ্যালার্ট জেনারেটর
  const systemAlerts = useMemo(() => {
    const alerts: Array<{
      id: string;
      severity: "critical" | "warning" | "info";
      title: string;
      detail: string;
      productId?: number;
    }> = [];

    const skuSet = new Set<string>();

    products.forEach((p) => {
      const name = p["Product Name"] || p.productName || "Unnamed";
      const stock = Number(p.Stock ?? p.stock ?? 0);
      const minSt = Number(p.minStock ?? p.min_stock ?? 5);
      const sell = Number(p["Offer Price"] ?? p.offerPrice ?? 0);
      const cost = Number(p.purchaseCost ?? p.purchase_cost ?? 0);
      const img1 = String(p["Image URL1"] || "").trim();
      const sku = String(p.sku || "").trim().toLowerCase();

      if (stock <= 0) {
        alerts.push({
          id: `oos-${p.id}`,
          severity: "critical",
          title: `Out of Stock: ${name}`,
          detail: `স্টক ০ পিস হয়ে গেছে। দ্রুত রিস্টক প্রয়োজন।`,
          productId: p.id,
        });
      } else if (stock <= Math.max(1, Math.floor(minSt / 2))) {
        alerts.push({
          id: `crit-${p.id}`,
          severity: "critical",
          title: `Critical Stock: ${name}`,
          detail: `মাত্র ${stock} Pcs অবশিষ্ট আছে (Min: ${minSt})।`,
          productId: p.id,
        });
      } else if (stock <= minSt) {
        alerts.push({
          id: `low-${p.id}`,
          severity: "warning",
          title: `Low Stock Warning: ${name}`,
          detail: `বর্তমান স্টক ${stock} Pcs (Reorder Point: ${p.reorderPoint ?? 10})।`,
          productId: p.id,
        });
      }

      if (sku) {
        if (skuSet.has(sku)) {
          alerts.push({
            id: `dup-sku-${p.id}`,
            severity: "critical",
            title: `Duplicate SKU: ${p.sku}`,
            detail: `${name} প্রোডাক্টে ডুপ্লিকেট SKU পাওয়া গেছে।`,
            productId: p.id,
          });
        }
        skuSet.add(sku);
      }

      if (!img1 || img1 === "/parl.jpg") {
        alerts.push({
          id: `img-${p.id}`,
          severity: "warning",
          title: `Missing Primary Image: ${name}`,
          detail: `Image URL1 সেট করা নেই।`,
          productId: p.id,
        });
      }

      if (cost > 0 && sell > 0 && sell < cost) {
        alerts.push({
          id: `price-${p.id}`,
          severity: "critical",
          title: `Invalid Pricing (Loss): ${name}`,
          detail: `বিক্রয়মূল্য (৳${sell}) ক্রয়মূল্যের (৳${cost}) চেয়ে কম!`,
          productId: p.id,
        });
      }

      if (!p.Description && !p.description) {
        alerts.push({
          id: `inc-${p.id}`,
          severity: "info",
          title: `Incomplete Product Info: ${name}`,
          detail: `প্রোডাক্টের বিস্তারিত বিবরণ (Description) ফাঁকা।`,
          productId: p.id,
        });
      }
    });

    return alerts;
  }, [products]);

  // ফিল্টার ও সর্টিং লজিক
  const filteredProducts = useMemo(() => {
    const q = productSearch.toLowerCase().trim();
    const list = products.filter((p) => {
      const name = String(p["Product Name"] || p.productName || "").toLowerCase();
      const cat = String(p.Category || p.category || "");
      const sku = String(p.sku || "").toLowerCase();
      const barcode = String(p.barcode || "").toLowerCase();
      const pid = String(p.id || "");
      const st = String(p.status || "active");
      const stock = Number(p.Stock ?? p.stock ?? 0);
      const minSt = Number(p.minStock ?? p.min_stock ?? 5);

      const matchesSearch =
        !q ||
        name.includes(q) ||
        cat.toLowerCase().includes(q) ||
        sku.includes(q) ||
        barcode.includes(q) ||
        pid === q;

      const matchesCat = categoryFilter === "ALL" || cat === categoryFilter;
      const matchesStatus = statusFilter === "ALL" || st === statusFilter;
      const matchesStock =
        stockFilter === "ALL" ||
        (stockFilter === "OUT" && stock <= 0) ||
        (stockFilter === "LOW" && stock > 0 && stock <= minSt) ||
        (stockFilter === "IN" && stock > minSt);

      return matchesSearch && matchesCat && matchesStatus && matchesStock;
    });

    return list.sort((a, b) => {
      if (sortBy === "stock_asc")
        return Number(a.Stock ?? 0) - Number(b.Stock ?? 0);
      if (sortBy === "stock_desc")
        return Number(b.Stock ?? 0) - Number(a.Stock ?? 0);
      if (sortBy === "price_asc")
        return Number(a["Offer Price"] ?? 0) - Number(b["Offer Price"] ?? 0);
      if (sortBy === "price_desc")
        return Number(b["Offer Price"] ?? 0) - Number(a["Offer Price"] ?? 0);
      if (sortBy === "profit_desc")
        return Number(b.grossProfit ?? 0) - Number(a.grossProfit ?? 0);
      return Number(b.id ?? 0) - Number(a.id ?? 0);
    });
  }, [products, productSearch, categoryFilter, statusFilter, stockFilter, sortBy]);

  const totalPages = Math.max(1, Math.ceil(filteredProducts.length / pageSize));
  const paginatedProducts = filteredProducts.slice(
    (currentPage - 1) * pageSize,
    currentPage * pageSize,
  );

  const availableCategoryNames = useMemo(() => {
    const set = new Set<string>(DEFAULT_CATEGORIES);
    erpMeta.categories.forEach((c) => {
      if (c.status !== "archived" && c.name) set.add(c.name);
    });
    products.forEach((p) => {
      if (p.Category) set.add(p.Category);
    });
    return Array.from(set);
  }, [erpMeta.categories, products]);

  // এডিটর ওপেন (নতুন বা এডিট)
  const openProductEditor = (prod?: any) => {
    if (!prod) {
      setProductForm({ ...emptyProductForm });
      setEditorSection("basic");
      setActiveTab("editor");
      return;
    }

    setProductForm({
      id: String(prod.id || ""),
      productName: prod["Product Name"] || prod.productName || "",
      sku: prod.sku || "",
      barcode: prod.barcode || "",
      slug: prod.slug || "",
      category: prod.Category || prod.category || "ব্রেসলেট (Bracelet)",
      subcategory: prod.subcategory || "",
      brand: prod.brand || "Duo Corner",
      tags: Array.isArray(prod.tags) ? prod.tags.join(", ") : "",
      regularPrice: String(prod["Regular Price"] ?? prod.regularPrice ?? ""),
      offerPrice: String(prod["Offer Price"] ?? prod.offerPrice ?? ""),
      purchaseCost: String(prod.purchaseCost ?? prod.purchase_cost ?? ""),
      minSellingPrice: String(
        prod.minSellingPrice ?? prod.min_selling_price ?? "",
      ),
      stock: String(prod.Stock ?? prod.stock ?? ""),
      minStock: String(prod.minStock ?? prod.min_stock ?? "5"),
      maxStock: String(prod.maxStock ?? prod.max_stock ?? "500"),
      reorderPoint: String(prod.reorderPoint ?? prod.reorder_point ?? "10"),
      status: prod.status || "active",
      isFeatured: Boolean(prod.isFeatured ?? prod.is_featured),
      isNewArrival: Boolean(prod.isNewArrival ?? prod.is_new_arrival),
      isBestSeller: Boolean(prod.isBestSeller ?? prod.is_best_seller),
      homepageVisible: prod.homepageVisible ?? prod.homepage_visible ?? true,
      displayOrder: String(prod.displayOrder ?? prod.display_order ?? "0"),
      description: prod.Description || prod.description || "",
      imageUrl1: prod["Image URL1"] || "",
      imageUrl2: prod["Image URL2"] || "",
      imageUrl3: prod["Image URL3"] || "",
      imageUrl4: prod["Image URL4"] || "",
      imageAlts: Array.isArray(prod.imageAlts)
        ? [
            prod.imageAlts[0] || "",
            prod.imageAlts[1] || "",
            prod.imageAlts[2] || "",
            prod.imageAlts[3] || "",
          ]
        : ["", "", "", ""],
      videoUrl: prod["Video URL"] || prod.videoUrl || "",
      productSpecifications:
        prod["⚡ PRODUCT SPECIFICATIONS"] || prod.productSpecifications || "",
      productType: prod["product type"] || prod.productType || "",
      usableGender: prod["usable gender"] || prod.usableGender || "Unisex",
      material: prod.Material || prod.material || "",
      color: prod.Color || prod.color || "",
      singlePackageSize:
        prod["Single package size"] || prod.singlePackageSize || "",
      singleGrossWeight:
        prod["Single gross weight"] || prod.singleGrossWeight || "",
      value1: prod["Value 1"] || "",
      value2: prod["Value 2"] || "",
      value3: prod["Value 3"] || "",
      value4: prod["Value 4"] || "",
      value5: prod["Value 5"] || "",
      value6: prod["Value 6"] || "",
      seoTitle: prod.seoTitle || prod.seo_title || "",
      seoDescription: prod.seoDescription || prod.seo_description || "",
      variants: Array.isArray(prod.variants) ? prod.variants : [],
    });
    setEditorSection("basic");
    setActiveTab("editor");
  };

  // প্রোডাক্ট সেভ / আপডেট
  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!productForm.productName || !productForm.offerPrice) {
      showNotice("error", "দয়া করে প্রোডাক্টের নাম এবং অফার প্রাইস লিখুন!");
      return;
    }

    const offerNum = Number(productForm.offerPrice);
    const minSellNum = Number(productForm.minSellingPrice || 0);
    if (minSellNum > 0 && offerNum < minSellNum) {
      showNotice(
        "error",
        `অফার প্রাইস (৳${offerNum}) মিনিমাম সেলিং প্রাইসের (৳${minSellNum}) চেয়ে কম হতে পারবে না!`,
      );
      return;
    }

    setIsSubmitting(true);
    try {
      const isEditing = Boolean(productForm.id);
      const res = await fetch("/api/products", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: isEditing ? "update_product" : "add_product",
          id: isEditing ? Number(productForm.id) : undefined,
          "Product Name": productForm.productName,
          "Offer Price": Number(productForm.offerPrice),
          Category: productForm.category,
          Stock:
            productForm.stock !== "" ? Number(productForm.stock) : 100,
          Description: productForm.description,
          "Image URL1": productForm.imageUrl1,
          "Image URL2": productForm.imageUrl2 || null,
          "Image URL3": productForm.imageUrl3 || null,
          "Image URL4": productForm.imageUrl4 || null,
          "Regular Price": Number(productForm.regularPrice) || 0,
          "Video URL": productForm.videoUrl || null,
          "⚡ PRODUCT SPECIFICATIONS": productForm.productSpecifications || null,
          "product type": productForm.productType || null,
          "usable gender": productForm.usableGender || "Unisex",
          Material: productForm.material || null,
          Color: productForm.color || null,
          "Single package size": productForm.singlePackageSize || null,
          "Single gross weight": productForm.singleGrossWeight || null,
          "Value 1": productForm.value1 || null,
          "Value 2": productForm.value2 || null,
          "Value 3": productForm.value3 || null,
          "Value 4": productForm.value4 || null,
          "Value 5": productForm.value5 || null,
          "Value 6": productForm.value6 || null,
          sku: productForm.sku || null,
          barcode: productForm.barcode || null,
          slug: productForm.slug || null,
          subcategory: productForm.subcategory || null,
          brand: productForm.brand || "Duo Corner",
          tags: productForm.tags,
          purchase_cost: Number(productForm.purchaseCost || 0),
          min_selling_price: Number(productForm.minSellingPrice || 0),
          status: productForm.status,
          is_featured: productForm.isFeatured,
          is_new_arrival: productForm.isNewArrival,
          is_best_seller: productForm.isBestSeller,
          homepage_visible: productForm.homepageVisible,
          display_order: Number(productForm.displayOrder || 0),
          min_stock: Number(productForm.minStock || 5),
          max_stock: Number(productForm.maxStock || 500),
          reorder_point: Number(productForm.reorderPoint || 10),
          seo_title: productForm.seoTitle || null,
          seo_description: productForm.seoDescription || null,
          image_alts: productForm.imageAlts,
          variants: productForm.variants,
        }),
      });
      const data = await res.json();
      if (data.success || data.status === "success") {
        showNotice(
          "success",
          isEditing
            ? "✅ প্রোডাক্ট সফলভাবে আপডেট হয়েছে!"
            : "✅ প্রোডাক্ট সফলভাবে ইনভেন্টরিতে যুক্ত হয়েছে!",
        );
        await fetchAllData();
        setActiveTab("products");
        setProductForm({ ...emptyProductForm });
      } else {
        showNotice("error", data.message || "❌ প্রোডাক্ট সেভ করতে ব্যর্থ হয়েছে!");
      }
    } catch (err) {
      console.error(err);
      showNotice("error", "সার্ভার এরর!");
    } finally {
      setIsSubmitting(false);
    }
  };

  // ইমেজ রি-অর্ডার হেল্পার (Image URL1 - URL4)
  const swapImageSlot = (idxA: number, idxB: number) => {
    const keys = ["imageUrl1", "imageUrl2", "imageUrl3", "imageUrl4"] as const;
    const next = { ...productForm };
    const tempUrl = next[keys[idxA]];
    next[keys[idxA]] = next[keys[idxB]];
    next[keys[idxB]] = tempUrl;

    const nextAlts = [...next.imageAlts];
    const tempAlt = nextAlts[idxA];
    nextAlts[idxA] = nextAlts[idxB];
    nextAlts[idxB] = tempAlt;
    next.imageAlts = nextAlts;

    setProductForm(next);
  };

  // কুইক অ্যাকশন: আর্কাইভ / রিস্টোর / ডুপ্লিকেট
  const handleQuickAction = async (
    action: "set_status" | "duplicate_product",
    id: number,
    status?: string,
  ) => {
    try {
      const res = await fetch("/api/products", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, id, status }),
      });
      const data = await res.json();
      if (data.success) {
        showNotice("success", data.message || "সফল হয়েছে!");
        await fetchAllData();
      } else {
        showNotice("error", data.message || "অপারেশন ব্যর্থ!");
      }
    } catch {
      showNotice("error", "সার্ভার ত্রুটি!");
    }
  };

  // স্টক ইন / আউট / অ্যাডজাস্টমেন্ট সাবমিট
  const handleStockMovementSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!stockModal.product || stockModal.quantity === "") return;
    setIsSubmitting(true);
    try {
      const res = await fetch("/api/products", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "stock_movement",
          productId: stockModal.product.id,
          movementType: stockModal.movementType,
          quantity: Number(stockModal.quantity),
          variantSku: stockModal.variantSku || undefined,
          reason: stockModal.reason || stockModal.movementType,
        }),
      });
      const data = await res.json();
      if (data.success) {
        showNotice("success", "✅ স্টক লেজার ও ব্যালেন্স আপডেট হয়েছে!");
        setStockModal({ ...stockModal, open: false, quantity: "", reason: "" });
        await fetchAllData();
      } else {
        showNotice("error", data.message || "স্টক আপডেট ব্যর্থ!");
      }
    } catch {
      showNotice("error", "সার্ভার ত্রুটি!");
    } finally {
      setIsSubmitting(false);
    }
  };

  // বাল্ক আপডেট সাবমিট
  const handleBulkUpdate = async () => {
    if (selectedIds.length === 0 || !bulkActionValue) {
      showNotice("error", "প্রোডাক্ট সিলেক্ট করুন এবং মান দিন।");
      return;
    }
    setIsSubmitting(true);
    try {
      const payload: any = {
        action: "bulk_update",
        ids: selectedIds,
        updateType: bulkActionType,
      };
      if (bulkActionType === "category") payload.category = bulkActionValue;
      else if (bulkActionType === "status") payload.status = bulkActionValue;
      else payload.value = Number(bulkActionValue);

      const res = await fetch("/api/products", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (data.success) {
        showNotice("success", data.message);
        setSelectedIds([]);
        setBulkActionValue("");
        await fetchAllData();
      } else {
        showNotice("error", data.message || "বাল্ক আপডেট ব্যর্থ!");
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  // CSV এক্সপোর্ট (Native Browser Download - ১০০% ফ্রি)
  const handleExportCSV = () => {
    const headers = [
      "id",
      "Product Name",
      "sku",
      "barcode",
      "Category",
      "subcategory",
      "Regular Price",
      "Offer Price",
      "purchase_cost",
      "Stock",
      "status",
      "Image URL1",
      "Image URL2",
      "Image URL3",
      "Image URL4",
      "Video URL",
      "Description",
    ];
    const escapeCsv = (val: unknown) =>
      `"${String(val ?? "").replace(/"/g, '""')}"`;

    const lines = [
      headers.join(","),
      ...filteredProducts.map((p) =>
        headers.map((h) => escapeCsv(p[h])).join(","),
      ),
    ];

    const blob = new Blob(["\uFEFF" + lines.join("\n")], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `duo-corner-inventory-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showNotice("success", "✅ CSV ফাইল ডাউনলোড শুরু হয়েছে!");
  };

  // CSV ফাইল পার্স ও প্রিভিউ
  const handleCsvFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const text = String(ev.target?.result || "");
      const rawLines = text
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);
      if (rawLines.length < 2) {
        setCsvErrors(["CSV ফাইলে হেডার এবং অন্তত ১টি ডেটা রো থাকতে হবে।"]);
        return;
      }

      const headers = rawLines[0].split(",").map((h) => h.replace(/^"|"$/g, "").trim());
      const parsed: any[] = [];
      const errs: string[] = [];
      const existingSkus = new Set(
        products.map((p) => String(p.sku || "").toLowerCase()).filter(Boolean),
      );

      for (let i = 1; i < rawLines.length; i++) {
        const cols = rawLines[i]
          .split(/,(?=(?:(?:[^"]*"){2})*[^"]*$)/)
          .map((c) => c.replace(/^"|"$/g, "").replace(/""/g, '"').trim());
        const obj: any = {};
        headers.forEach((h, idx) => {
          obj[h] = cols[idx] ?? "";
        });

        const name = obj["Product Name"] || obj.productName || obj.name;
        const offer = Number(obj["Offer Price"] || obj.offerPrice || 0);
        const sku = String(obj.sku || "").trim();

        if (!name) errs.push(`Row ${i}: Product Name অনুপস্থিত`);
        if (offer <= 0) errs.push(`Row ${i} (${name || "N/A"}): Offer Price সঠিক নয়`);
        if (sku && existingSkus.has(sku.toLowerCase())) {
          errs.push(`Row ${i}: ডুপ্লিকেট SKU (${sku})`);
        }
        parsed.push({
          "Product Name": name,
          sku,
          barcode: obj.barcode || "",
          Category: obj.Category || obj.category || "ব্রেসলেট (Bracelet)",
          "Regular Price": Number(obj["Regular Price"] || obj.regularPrice || 0),
          "Offer Price": offer,
          purchase_cost: Number(obj.purchase_cost || 0),
          Stock: Number(obj.Stock || obj.stock || 0),
          status: obj.status || "active",
          "Image URL1": obj["Image URL1"] || obj.imageUrl1 || "",
          Description: obj.Description || obj.description || "",
        });
      }
      setCsvRows(parsed);
      setCsvErrors(errs);
    };
    reader.readAsText(file);
  };

  const handleConfirmCsvImport = async () => {
    if (csvRows.length === 0) return;
    setIsSubmitting(true);
    try {
      const res = await fetch("/api/products", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "bulk_import", items: csvRows }),
      });
      const data = await res.json();
      if (data.success) {
        showNotice("success", data.message);
        setCsvRows([]);
        setCsvErrors(data.errors || []);
        await fetchAllData();
      } else {
        showNotice("error", data.message || "CSV ইমপোর্ট ব্যর্থ!");
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  // সেভড ফিল্টার সংরক্ষণ
  const handleSaveCurrentFilter = () => {
    const label = prompt("এই ফিল্টারের একটি নাম দিন (যেমন: Low Stock Bracelets):");
    if (!label) return;
    const next = [
      ...savedFilters,
      {
        name: label,
        category: categoryFilter,
        status: statusFilter,
        stock: stockFilter,
      },
    ];
    setSavedFilters(next);
    try {
      localStorage.setItem("dc_inv_saved_filters", JSON.stringify(next));
    } catch {}
    showNotice("success", "ফিল্টার প্রিসেট সেভ করা হয়েছে!");
  };

  // প্রোডাক্ট এডিটর লাইভ প্রফিট ক্যালকুলেশন
  const editorProfit = useMemo(() => {
    const reg = Number(productForm.regularPrice || 0);
    const sell = Number(productForm.offerPrice || 0) || reg;
    const cost = Number(productForm.purchaseCost || 0);
    const discountAmt = reg > sell ? reg - sell : 0;
    const discountPct = reg > 0 ? Math.round((discountAmt / reg) * 100) : 0;
    const grossProfit = sell - cost;
    const margin = sell > 0 ? ((grossProfit / sell) * 100).toFixed(1) : "0.0";
    return { discountAmt, discountPct, grossProfit, margin };
  }, [productForm.regularPrice, productForm.offerPrice, productForm.purchaseCost]);

  const navTabs: Array<{ id: MainTab; label: string; icon: React.ReactNode; badge?: number }> = [
    { id: "overview", label: "Overview", icon: <LayoutDashboard size={15} /> },
    {
      id: "products",
      label: "Products",
      icon: <Package size={15} />,
      badge: products.length,
    },
    { id: "editor", label: productForm.id ? "Edit Product" : "Add Product", icon: <PlusCircle size={15} /> },
    { id: "inventory", label: "Stock & Ledger", icon: <Boxes size={15} /> },
    { id: "categories", label: "Categories", icon: <FolderTree size={15} /> },
    { id: "suppliers", label: "Purchases", icon: <Truck size={15} /> },
    { id: "bulk", label: "Bulk CSV", icon: <Upload size={15} /> },
    { id: "analytics", label: "Analytics", icon: <TrendingUp size={15} /> },
    { id: "audit", label: "Audit Logs", icon: <History size={15} /> },
    {
      id: "alerts",
      label: "Alerts",
      icon: <Bell size={15} />,
      badge: systemAlerts.length,
    },
  ];

  return (
    <div className="space-y-6 text-slate-100">
      {/* টোস্ট নোটিফিকেশন */}
      {toast && (
        <div
          className={`fixed bottom-5 right-5 z-50 px-5 py-3.5 rounded-2xl border shadow-2xl text-xs font-bold flex items-center gap-2.5 backdrop-blur-md transition-all ${
            toast.type === "success"
              ? "bg-emerald-950/90 border-emerald-500/40 text-emerald-300"
              : "bg-rose-950/90 border-rose-500/40 text-rose-300"
          }`}
        >
          {toast.type === "success" ? (
            <CheckCircle2 size={16} className="text-emerald-400" />
          ) : (
            <AlertTriangle size={16} className="text-rose-400" />
          )}
          <span>{toast.text}</span>
        </div>
      )}

      {/* LUXURY BLACK & GOLD HEADER */}
      <div className="bg-gradient-to-br from-[#0B0F17] via-slate-900 to-[#111827] border border-amber-500/20 p-6 rounded-3xl shadow-2xl relative overflow-hidden">
        <div className="absolute -right-16 -top-16 w-56 h-56 bg-amber-500/5 rounded-full blur-3xl pointer-events-none" />
        <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-[11px] font-extrabold uppercase tracking-widest text-amber-400 bg-amber-500/10 px-3 py-1 rounded-full border border-amber-500/30 flex items-center gap-1.5">
                <Sparkles size={12} /> DUO CORNER ERP • LUXURY EDITION
              </span>
              <span className="text-[11px] font-semibold text-emerald-400 bg-emerald-500/10 px-2.5 py-1 rounded-full border border-emerald-500/20 flex items-center gap-1">
                <ShieldCheck size={12} /> Data Safe & Synced
              </span>
            </div>
            <h1 className="text-xl sm:text-2xl font-black text-white mt-2.5 tracking-tight flex items-center gap-2.5">
              <Package className="text-amber-400" size={24} />
              Advanced Product & Inventory Control Center
            </h1>
            <p className="text-xs text-slate-400 mt-1">
              রিয়েল-টাইম স্টক লেজার, প্রফিট অ্যানালিটিক্স, ভেরিয়েন্ট কন্ট্রোল, বাল্ক CSV এবং অর্ডার স্টক অটোমেশন হাব।
            </p>
          </div>

          <div className="flex items-center gap-2.5 flex-wrap">
            <button
              onClick={() => void fetchAllData()}
              className="px-3.5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 text-xs font-bold flex items-center gap-1.5 transition cursor-pointer"
            >
              <RefreshCw size={14} className={loading ? "animate-spin text-amber-400" : "text-amber-400"} />
              Sync
            </button>
            <button
              onClick={handleExportCSV}
              className="px-3.5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-amber-500/30 text-amber-300 text-xs font-bold flex items-center gap-1.5 transition cursor-pointer"
            >
              <Download size={14} /> Export CSV
            </button>
            <button
              onClick={() => openProductEditor()}
              className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-yellow-600 hover:from-amber-400 hover:to-yellow-500 text-slate-950 font-black text-xs flex items-center gap-1.5 shadow-lg shadow-amber-500/20 transition cursor-pointer"
            >
              <PlusCircle size={15} /> নতুন প্রোডাক্ট যোগ করুন
            </button>
          </div>
        </div>

        {/* NAVIGATION PILLS */}
        <div className="flex items-center gap-1.5 overflow-x-auto pt-5 mt-5 border-t border-slate-800/80 pb-1">
          {navTabs.map((t) => {
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                onClick={() => setActiveTab(t.id)}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 whitespace-nowrap transition cursor-pointer ${
                  active
                    ? "bg-gradient-to-r from-amber-500/20 to-yellow-500/10 text-amber-300 border border-amber-500/40 shadow-sm"
                    : "text-slate-400 hover:text-white hover:bg-slate-800/60 border border-transparent"
                }`}
              >
                {t.icon}
                <span>{t.label}</span>
                {typeof t.badge === "number" && t.badge > 0 && (
                  <span
                    className={`px-1.5 py-0.2 rounded-full text-[10px] font-black ${
                      t.id === "alerts"
                        ? "bg-rose-500/20 text-rose-400"
                        : "bg-slate-800 text-amber-400"
                    }`}
                  >
                    {t.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* ===================================================================== */}
      {/* TAB 1: PRODUCT OVERVIEW DASHBOARD                                     */}
      {/* ===================================================================== */}
      {activeTab === "overview" && (
        <div className="space-y-6">
          {/* KPI CARDS GRID */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div className="bg-slate-900/90 border border-slate-800 hover:border-amber-500/30 p-5 rounded-2xl transition">
              <div className="flex justify-between items-center text-slate-400 text-xs font-bold">
                <span>Total Products</span>
                <Package size={16} className="text-amber-400" />
              </div>
              <div className="text-2xl font-black text-white mt-2">
                {metrics.totalProducts}
              </div>
              <div className="text-[11px] text-slate-400 mt-1.5 flex gap-2">
                <span className="text-emerald-400">{metrics.activeCount} Active</span>•
                <span className="text-amber-400">{metrics.draftCount} Draft</span>•
                <span className="text-slate-500">{metrics.archivedCount} Arch</span>
              </div>
            </div>

            <div className="bg-slate-900/90 border border-slate-800 hover:border-amber-500/30 p-5 rounded-2xl transition">
              <div className="flex justify-between items-center text-slate-400 text-xs font-bold">
                <span>Total Inventory Qty</span>
                <Boxes size={16} className="text-amber-400" />
              </div>
              <div className="text-2xl font-black text-white mt-2">
                {metrics.totalQty.toLocaleString()} <span className="text-xs font-normal text-slate-400">Pcs</span>
              </div>
              <div className="text-[11px] mt-1.5 flex gap-2">
                <span className="text-amber-400">{metrics.lowStockCount} Low Stock</span>•
                <span className="text-rose-400">{metrics.outOfStockCount} Out</span>
              </div>
            </div>

            <div className="bg-slate-900/90 border border-slate-800 hover:border-amber-500/30 p-5 rounded-2xl transition">
              <div className="flex justify-between items-center text-slate-400 text-xs font-bold">
                <span>Potential Selling Value</span>
                <DollarSign size={16} className="text-amber-400" />
              </div>
              <div className="text-2xl font-black text-amber-400 mt-2">
                ৳{metrics.potentialSellingValue.toLocaleString()}
              </div>
              <div className="text-[11px] text-slate-400 mt-1.5">
                Cost Value: <span className="text-slate-200 font-bold">৳{metrics.totalCostValue.toLocaleString()}</span>
              </div>
            </div>

            <div className="bg-slate-900/90 border border-slate-800 hover:border-emerald-500/30 p-5 rounded-2xl transition">
              <div className="flex justify-between items-center text-slate-400 text-xs font-bold">
                <span>Est. Gross Profit</span>
                <TrendingUp size={16} className="text-emerald-400" />
              </div>
              <div className="text-2xl font-black text-emerald-400 mt-2">
                ৳{metrics.estimatedGrossProfit.toLocaleString()}
              </div>
              <div className="text-[11px] text-slate-400 mt-1.5">
                Health Score:{" "}
                <span className="text-amber-400 font-bold">{metrics.healthScore}% Healthy</span>
              </div>
            </div>
          </div>

          {/* MIDDLE ROW: INVENTORY HEALTH BAR + CATEGORY BREAKDOWN */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="bg-slate-900 border border-slate-800 p-6 rounded-3xl space-y-4">
              <h3 className="text-sm font-black text-white flex items-center gap-2">
                <ShieldCheck size={16} className="text-amber-400" /> Inventory Health Status
              </h3>
              <div className="flex items-end justify-between">
                <div>
                  <div className="text-3xl font-black text-amber-400">{metrics.healthScore}%</div>
                  <p className="text-[11px] text-slate-400">Optimal Stock Readiness</p>
                </div>
                <span className="text-xs font-bold text-slate-300">
                  {metrics.healthyCount} / {metrics.totalProducts} SKUs OK
                </span>
              </div>

              <div className="w-full h-3 bg-slate-950 rounded-full overflow-hidden flex">
                <div
                  style={{
                    width: `${
                      metrics.totalProducts
                        ? (metrics.healthyCount / metrics.totalProducts) * 100
                        : 100
                    }%`,
                  }}
                  className="bg-emerald-500 h-full"
                />
                <div
                  style={{
                    width: `${
                      metrics.totalProducts
                        ? (metrics.lowStockCount / metrics.totalProducts) * 100
                        : 0
                    }%`,
                  }}
                  className="bg-amber-500 h-full"
                />
                <div
                  style={{
                    width: `${
                      metrics.totalProducts
                        ? (metrics.outOfStockCount / metrics.totalProducts) * 100
                        : 0
                    }%`,
                  }}
                  className="bg-rose-500 h-full"
                />
              </div>

              <div className="space-y-2 pt-2 text-xs">
                <div className="flex justify-between text-slate-300">
                  <span className="flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" /> In Stock (Healthy)
                  </span>
                  <span className="font-bold">{metrics.healthyCount}</span>
                </div>
                <div className="flex justify-between text-slate-300">
                  <span className="flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-amber-500" /> Low Stock Alert
                  </span>
                  <span className="font-bold text-amber-400">{metrics.lowStockCount}</span>
                </div>
                <div className="flex justify-between text-slate-300">
                  <span className="flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-rose-500" /> Out of Stock
                  </span>
                  <span className="font-bold text-rose-400">{metrics.outOfStockCount}</span>
                </div>
              </div>
            </div>

            <div className="lg:col-span-2 bg-slate-900 border border-slate-800 p-6 rounded-3xl">
              <div className="flex justify-between items-center mb-4">
                <h3 className="text-sm font-black text-white flex items-center gap-2">
                  <Layers size={16} className="text-amber-400" /> Category-Wise Valuation & Stock
                </h3>
                <button
                  onClick={() => setActiveTab("categories")}
                  className="text-xs text-amber-400 hover:underline font-bold cursor-pointer"
                >
                  Manage Categories →
                </button>
              </div>
              {Object.keys(metrics.categoryStats).length === 0 ? (
                <p className="text-xs text-slate-500 py-8 text-center">
                  এখনো কোনো ক্যাটাগরি ডেটা নেই।
                </p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {Object.entries(metrics.categoryStats).map(([cat, info]) => (
                    <div
                      key={cat}
                      className="bg-slate-950/90 border border-slate-800/90 p-4 rounded-2xl flex justify-between items-center"
                    >
                      <div>
                        <div className="text-xs font-bold text-white">{cat}</div>
                        <div className="text-[11px] text-slate-400 mt-0.5">
                          {info.count} Products • {info.stock} Pcs
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="text-xs font-black text-amber-400">
                          ৳{info.value.toLocaleString()}
                        </div>
                        <div className="text-[10px] text-slate-500">Retail Value</div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* BOTTOM ROW: BEST SELLERS & RECENT ACTIVITIES */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-slate-900 border border-slate-800 p-6 rounded-3xl">
              <h3 className="text-sm font-black text-white mb-4 flex items-center gap-2">
                <ShoppingBag size={16} className="text-amber-400" /> Top Selling & Fast Moving
              </h3>
              {metrics.bestSellers.length === 0 ? (
                <p className="text-xs text-slate-500 py-6 text-center">কোনো প্রোডাক্ট পাওয়া যায়নি।</p>
              ) : (
                <div className="space-y-3">
                  {metrics.bestSellers.map((p) => (
                    <div
                      key={p.id}
                      className="flex items-center justify-between bg-slate-950 border border-slate-800/80 p-3 rounded-2xl"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <img
                          src={p.image || "/parl.jpg"}
                          alt={p.productName}
                          className="w-10 h-10 rounded-xl object-cover border border-slate-800"
                        />
                        <div className="truncate">
                          <div className="text-xs font-bold text-white truncate">
                            {p["Product Name"] || p.productName}
                          </div>
                          <div className="text-[11px] text-slate-400">
                            Stock: {p.Stock ?? 0} Pcs • Sold: {p.soldQty ?? 0}
                          </div>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="text-xs font-black text-emerald-400">
                          ৳{p["Offer Price"] || p["Regular Price"] || 0}
                        </div>
                        <button
                          onClick={() => openProductEditor(p)}
                          className="text-[10px] text-amber-400 hover:underline cursor-pointer"
                        >
                          Edit
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="bg-slate-900 border border-slate-800 p-6 rounded-3xl">
              <div className="flex justify-between items-center mb-4">
                <h3 className="text-sm font-black text-white flex items-center gap-2">
                  <History size={16} className="text-amber-400" /> Recent Inventory & Audit Activity
                </h3>
                <button
                  onClick={() => setActiveTab("audit")}
                  className="text-xs text-amber-400 hover:underline font-bold cursor-pointer"
                >
                  Full Logs →
                </button>
              </div>
              {erpMeta.auditLogs.length === 0 ? (
                <div className="text-xs text-slate-500 py-8 text-center bg-slate-950 rounded-2xl border border-slate-800/60">
                  এখনো কোনো অ্যাক্টিভিটি লগ রেকর্ড হয়নি। প্রোডাক্ট আপডেট বা স্টক মুভমেন্ট করলে এখানে দেখাবে।
                </div>
              ) : (
                <div className="space-y-2.5 max-h-72 overflow-y-auto pr-1">
                  {erpMeta.auditLogs.slice(0, 8).map((log: any) => (
                    <div
                      key={log.id}
                      className="bg-slate-950 border border-slate-800/80 p-3 rounded-xl flex justify-between items-start gap-2 text-xs"
                    >
                      <div>
                        <span className="font-bold text-amber-400 uppercase text-[10px] mr-2">
                          [{log.action_type}]
                        </span>
                        <span className="font-bold text-white">{log.product_name}</span>
                        <div className="text-[11px] text-slate-400 mt-0.5">
                          {log.reason || `${log.previous_value} → ${log.new_value}`}
                        </div>
                      </div>
                      <span className="text-[10px] text-slate-500 whitespace-nowrap">
                        {new Date(log.created_at).toLocaleDateString()}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 2: ADVANCED PRODUCT MANAGEMENT TABLE                              */}
      {/* ===================================================================== */}
      {activeTab === "products" && (
        <div className="space-y-4">
          {/* FILTER & SEARCH BAR */}
          <div className="bg-slate-900 border border-slate-800 p-4 rounded-2xl space-y-3">
            <div className="flex flex-col lg:flex-row gap-3 justify-between">
              <div className="relative flex-1">
                <Search
                  className="absolute left-3.5 top-3 text-slate-500"
                  size={16}
                />
                <input
                  type="text"
                  placeholder="নাম, SKU, বারকোড, ID বা ক্যাটাগরি দিয়ে খুঁজুন..."
                  value={productSearch}
                  onChange={(e) => {
                    setProductSearch(e.target.value);
                    setCurrentPage(1);
                  }}
                  className="bg-slate-950 border border-slate-800 rounded-xl pl-10 pr-4 py-2.5 text-xs text-white focus:outline-none focus:border-amber-500 w-full"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={categoryFilter}
                  onChange={(e) => {
                    setCategoryFilter(e.target.value);
                    setCurrentPage(1);
                  }}
                  className="bg-slate-950 border border-slate-800 rounded-xl px-3 py-2.5 text-xs text-slate-200 focus:border-amber-500 focus:outline-none"
                >
                  <option value="ALL">All Categories</option>
                  {availableCategoryNames.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>

                <select
                  value={statusFilter}
                  onChange={(e) => {
                    setStatusFilter(e.target.value);
                    setCurrentPage(1);
                  }}
                  className="bg-slate-950 border border-slate-800 rounded-xl px-3 py-2.5 text-xs text-slate-200 focus:border-amber-500 focus:outline-none"
                >
                  <option value="ALL">All Status</option>
                  <option value="active">Active</option>
                  <option value="draft">Draft</option>
                  <option value="archived">Archived</option>
                </select>

                <select
                  value={stockFilter}
                  onChange={(e) => {
                    setStockFilter(e.target.value);
                    setCurrentPage(1);
                  }}
                  className="bg-slate-950 border border-slate-800 rounded-xl px-3 py-2.5 text-xs text-slate-200 focus:border-amber-500 focus:outline-none"
                >
                  <option value="ALL">All Stock</option>
                  <option value="IN">In Stock</option>
                  <option value="LOW">Low Stock</option>
                  <option value="OUT">Out of Stock</option>
                </select>

                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as any)}
                  className="bg-slate-950 border border-slate-800 rounded-xl px-3 py-2.5 text-xs text-slate-200 focus:border-amber-500 focus:outline-none"
                >
                  <option value="newest">Sort: Newest</option>
                  <option value="stock_asc">Stock: Low → High</option>
                  <option value="stock_desc">Stock: High → Low</option>
                  <option value="price_asc">Price: Low → High</option>
                  <option value="price_desc">Price: High → Low</option>
                  <option value="profit_desc">Highest Profit</option>
                </select>

                <button
                  onClick={handleSaveCurrentFilter}
                  className="px-3 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-amber-400 text-xs font-bold flex items-center gap-1 cursor-pointer"
                  title="Save Filter Preset"
                >
                  <SlidersHorizontal size={14} /> Save Filter
                </button>
              </div>
            </div>

            {/* SAVED FILTER CHIPS + COLUMN VISIBILITY */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-800/70 text-[11px]">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-slate-500 font-bold">Saved Presets:</span>
                {savedFilters.length === 0 ? (
                  <span className="text-slate-600">কোনো সেভড ফিল্টার নেই</span>
                ) : (
                  savedFilters.map((sf, idx) => (
                    <button
                      key={idx}
                      onClick={() => {
                        setCategoryFilter(sf.category);
                        setStatusFilter(sf.status);
                        setStockFilter(sf.stock);
                      }}
                      className="px-2.5 py-1 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-300 font-bold cursor-pointer"
                    >
                      {sf.name}
                    </button>
                  ))
                )}
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-slate-500 font-bold">Columns:</span>
                {(
                  [
                    ["sku", "SKU"],
                    ["category", "Category"],
                    ["pricing", "Price"],
                    ["profit", "Profit"],
                    ["stock", "Stock"],
                    ["status", "Status"],
                  ] as const
                ).map(([key, label]) => (
                  <label
                    key={key}
                    className="flex items-center gap-1 text-slate-300 cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={visibleCols[key]}
                      onChange={(e) =>
                        setVisibleCols({ ...visibleCols, [key]: e.target.checked })
                      }
                      className="accent-amber-500"
                    />
                    {label}
                  </label>
                ))}
              </div>
            </div>

            {/* BULK ACTION BAR (যখন ১ বা একাধিক প্রোডাক্ট সিলেক্টেড) */}
            {selectedIds.length > 0 && (
              <div className="bg-amber-500/10 border border-amber-500/30 p-3 rounded-xl flex flex-wrap items-center justify-between gap-3">
                <span className="text-xs font-black text-amber-300">
                  ✓ {selectedIds.length}টি প্রোডাক্ট সিলেক্ট করা হয়েছে
                </span>
                <div className="flex items-center gap-2 flex-wrap">
                  <select
                    value={bulkActionType}
                    onChange={(e) => {
                      setBulkActionType(e.target.value as any);
                      setBulkActionValue("");
                    }}
                    className="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white"
                  >
                    <option value="status">Change Status</option>
                    <option value="category">Assign Category</option>
                    <option value="stock_add">Add/Deduct Stock (+/-)</option>
                    <option value="price_percent">Adjust Price (%)</option>
                  </select>

                  {bulkActionType === "status" ? (
                    <select
                      value={bulkActionValue}
                      onChange={(e) => setBulkActionValue(e.target.value)}
                      className="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white"
                    >
                      <option value="">Select Status...</option>
                      <option value="active">Active</option>
                      <option value="draft">Draft</option>
                      <option value="archived">Archived</option>
                    </select>
                  ) : bulkActionType === "category" ? (
                    <select
                      value={bulkActionValue}
                      onChange={(e) => setBulkActionValue(e.target.value)}
                      className="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white"
                    >
                      <option value="">Select Category...</option>
                      {availableCategoryNames.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      type="number"
                      placeholder={
                        bulkActionType === "stock_add"
                          ? "যেমন: 20 বা -5"
                          : "যেমন: 10 বা -15"
                      }
                      value={bulkActionValue}
                      onChange={(e) => setBulkActionValue(e.target.value)}
                      className="bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-white w-36"
                    />
                  )}

                  <button
                    onClick={handleBulkUpdate}
                    disabled={isSubmitting}
                    className="px-3.5 py-1.5 rounded-lg bg-amber-500 text-slate-950 font-black text-xs cursor-pointer"
                  >
                    Apply Bulk
                  </button>
                  <button
                    onClick={() => setSelectedIds([])}
                    className="text-xs text-slate-400 hover:text-white px-2 cursor-pointer"
                  >
                    Clear
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* DATA TABLE */}
          <div className="bg-slate-900 border border-slate-800 rounded-3xl overflow-hidden shadow-xl">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="bg-slate-950 text-slate-400 uppercase tracking-wider border-b border-slate-800">
                    <th className="p-4 w-10">
                      <input
                        type="checkbox"
                        checked={
                          paginatedProducts.length > 0 &&
                          paginatedProducts.every((p) =>
                            selectedIds.includes(p.id),
                          )
                        }
                        onChange={(e) => {
                          if (e.target.checked) {
                            setSelectedIds(
                              Array.from(
                                new Set([
                                  ...selectedIds,
                                  ...paginatedProducts.map((p) => p.id),
                                ]),
                              ),
                            );
                          } else {
                            setSelectedIds(
                              selectedIds.filter(
                                (id) =>
                                  !paginatedProducts.some((p) => p.id === id),
                              ),
                            );
                          }
                        }}
                        className="accent-amber-500"
                      />
                    </th>
                    <th className="p-4">Product</th>
                    {visibleCols.sku && <th className="p-4">SKU / Variants</th>}
                    {visibleCols.category && <th className="p-4">Category</th>}
                    {visibleCols.pricing && <th className="p-4">Pricing</th>}
                    {visibleCols.profit && <th className="p-4">Gross Profit</th>}
                    {visibleCols.stock && <th className="p-4">Stock Level</th>}
                    {visibleCols.status && <th className="p-4">Status</th>}
                    <th className="p-4 text-right">Quick Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80">
                  {loading ? (
                    <tr>
                      <td
                        colSpan={9}
                        className="text-center py-12 text-slate-500"
                      >
                        ইনভেন্টরি ডাটা লোড হচ্ছে...
                      </td>
                    </tr>
                  ) : paginatedProducts.length === 0 ? (
                    <tr>
                      <td
                        colSpan={9}
                        className="text-center py-12 text-slate-500"
                      >
                        কোনো প্রোডাক্ট পাওয়া যায়নি!
                      </td>
                    </tr>
                  ) : (
                    paginatedProducts.map((p) => {
                      const stockNum = Number(p.Stock ?? p.stock ?? 0);
                      const minSt = Number(p.minStock ?? p.min_stock ?? 5);
                      const maxSt = Math.max(
                        1,
                        Number(p.maxStock ?? p.max_stock ?? 100),
                      );
                      const isOut = stockNum <= 0;
                      const isLow = stockNum > 0 && stockNum <= minSt;
                      const pct = Math.min(
                        100,
                        Math.round((stockNum / maxSt) * 100),
                      );
                      const st = String(p.status || "active");
                      const variantCount = Array.isArray(p.variants)
                        ? p.variants.length
                        : 0;

                      return (
                        <tr
                          key={p.id}
                          className="hover:bg-slate-800/40 transition group"
                        >
                          <td className="p-4">
                            <input
                              type="checkbox"
                              checked={selectedIds.includes(p.id)}
                              onChange={(e) => {
                                if (e.target.checked) {
                                  setSelectedIds([...selectedIds, p.id]);
                                } else {
                                  setSelectedIds(
                                    selectedIds.filter((id) => id !== p.id),
                                  );
                                }
                              }}
                              className="accent-amber-500"
                            />
                          </td>

                          <td className="p-4">
                            <div className="flex items-center gap-3">
                              <img
                                src={p.image || "/parl.jpg"}
                                alt={p.productName}
                                className="w-11 h-11 rounded-xl object-cover border border-slate-700 shrink-0"
                              />
                              <div>
                                <div className="font-bold text-white flex items-center gap-1.5 flex-wrap">
                                  <span>
                                    {p["Product Name"] || p.productName || "N/A"}
                                  </span>
                                  {p.isFeatured && (
                                    <span className="text-[10px] bg-amber-500/20 text-amber-300 px-1.5 py-0.5 rounded font-bold">
                                      ★ Featured
                                    </span>
                                  )}
                                </div>
                                <div className="text-[11px] text-slate-500 mt-0.5">
                                  ID: #{p.id}
                                  {p.barcode ? ` • BC: ${p.barcode}` : ""}
                                </div>
                              </div>
                            </div>
                          </td>

                          {visibleCols.sku && (
                            <td className="p-4">
                              <div className="font-mono text-[11px] text-slate-300">
                                {p.sku || `DC-${p.id}`}
                              </div>
                              {variantCount > 0 && (
                                <span className="inline-block mt-1 text-[10px] bg-indigo-500/15 text-indigo-300 border border-indigo-500/30 px-2 py-0.5 rounded-full font-bold">
                                  {variantCount} Variants
                                </span>
                              )}
                            </td>
                          )}

                          {visibleCols.category && (
                            <td className="p-4 text-slate-300">
                              <div>{p.Category || p.category || "General"}</div>
                              {p.subcategory && (
                                <div className="text-[10px] text-slate-500">
                                  ↳ {p.subcategory}
                                </div>
                              )}
                            </td>
                          )}

                          {visibleCols.pricing && (
                            <td className="p-4">
                              <div className="font-black text-amber-400">
                                ৳{p["Offer Price"] || p.offerPrice || 0}
                              </div>
                              <div className="text-[11px] text-slate-500 line-through">
                                ৳{p["Regular Price"] || p.regularPrice || 0}
                              </div>
                            </td>
                          )}

                          {visibleCols.profit && (
                            <td className="p-4">
                              <div className="font-bold text-emerald-400">
                                ৳{Number(p.grossProfit || 0).toLocaleString()}
                              </div>
                              <div className="text-[10px] text-slate-400">
                                Margin: {p.profitMargin || 0}%
                              </div>
                            </td>
                          )}

                          {visibleCols.stock && (
                            <td className="p-4 min-w-[140px]">
                              <div className="flex items-center justify-between text-[11px] font-bold mb-1">
                                <span
                                  className={
                                    isOut
                                      ? "text-rose-400"
                                      : isLow
                                        ? "text-amber-400"
                                        : "text-emerald-400"
                                  }
                                >
                                  {stockNum} Pcs
                                </span>
                                {Number(p.reservedStock || 0) > 0 && (
                                  <span className="text-[10px] text-slate-400">
                                    (Res: {p.reservedStock})
                                  </span>
                                )}
                              </div>
                              <div className="w-full h-1.5 bg-slate-950 rounded-full overflow-hidden">
                                <div
                                  style={{ width: `${pct}%` }}
                                  className={`h-full rounded-full ${
                                    isOut
                                      ? "bg-rose-500"
                                      : isLow
                                        ? "bg-amber-500"
                                        : "bg-emerald-500"
                                  }`}
                                />
                              </div>
                            </td>
                          )}

                          {visibleCols.status && (
                            <td className="p-4">
                              <span
                                className={`px-2.5 py-1 rounded-full text-[10px] font-black uppercase ${
                                  st === "active"
                                    ? "bg-emerald-500/10 text-emerald-400 border border-emerald-500/20"
                                    : st === "draft"
                                      ? "bg-amber-500/10 text-amber-400 border border-amber-500/20"
                                      : "bg-slate-800 text-slate-400 border border-slate-700"
                                }`}
                              >
                                {st}
                              </span>
                            </td>
                          )}

                          <td className="p-4 text-right">
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                onClick={() =>
                                  setStockModal({
                                    open: true,
                                    product: p,
                                    movementType: "stock_in",
                                    quantity: "",
                                    variantSku: "",
                                    reason: "",
                                  })
                                }
                                title="Quick Stock In / Out"
                                className="px-2.5 py-1.5 rounded-lg bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-400 border border-emerald-500/20 font-bold text-[11px] cursor-pointer"
                              >
                                ± Stock
                              </button>
                              <button
                                onClick={() => openProductEditor(p)}
                                title="Edit Product"
                                className="p-1.5 rounded-lg bg-slate-800 hover:bg-amber-500/20 text-amber-300 cursor-pointer"
                              >
                                <Edit3 size={14} />
                              </button>
                              <button
                                onClick={() =>
                                  void handleQuickAction(
                                    "duplicate_product",
                                    p.id,
                                  )
                                }
                                title="Duplicate Product"
                                className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
                              >
                                <Copy size={14} />
                              </button>
                              {st === "archived" ? (
                                <button
                                  onClick={() =>
                                    void handleQuickAction(
                                      "set_status",
                                      p.id,
                                      "active",
                                    )
                                  }
                                  title="Restore Product"
                                  className="p-1.5 rounded-lg bg-slate-800 hover:bg-emerald-500/20 text-emerald-400 cursor-pointer"
                                >
                                  <RotateCcw size={14} />
                                </button>
                              ) : (
                                <button
                                  onClick={() =>
                                    void handleQuickAction(
                                      "set_status",
                                      p.id,
                                      "archived",
                                    )
                                  }
                                  title="Archive Product (Safe)"
                                  className="p-1.5 rounded-lg bg-slate-800 hover:bg-rose-500/20 text-rose-400 cursor-pointer"
                                >
                                  <Archive size={14} />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {/* PAGINATION FOOTER */}
            <div className="bg-slate-950/90 px-5 py-3.5 border-t border-slate-800 flex flex-col sm:flex-row justify-between items-center gap-3 text-xs text-slate-400">
              <div className="flex items-center gap-2">
                <span>
                  Showing {paginatedProducts.length} of {filteredProducts.length}{" "}
                  products
                </span>
                <select
                  value={pageSize}
                  onChange={(e) => {
                    setPageSize(Number(e.target.value));
                    setCurrentPage(1);
                  }}
                  className="bg-slate-900 border border-slate-800 rounded-lg px-2 py-1 text-white"
                >
                  <option value={10}>10 / page</option>
                  <option value={25}>25 / page</option>
                  <option value={50}>50 / page</option>
                </select>
              </div>

              <div className="flex items-center gap-2">
                <button
                  disabled={currentPage <= 1}
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  className="p-1.5 rounded-lg bg-slate-900 border border-slate-800 disabled:opacity-40 cursor-pointer"
                >
                  <ChevronLeft size={14} />
                </button>
                <span className="font-bold text-white">
                  Page {currentPage} of {totalPages}
                </span>
                <button
                  disabled={currentPage >= totalPages}
                  onClick={() =>
                    setCurrentPage((p) => Math.min(totalPages, p + 1))
                  }
                  className="p-1.5 rounded-lg bg-slate-900 border border-slate-800 disabled:opacity-40 cursor-pointer"
                >
                  <ChevronRight size={14} />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 3: ADVANCED PRODUCT EDITOR (CREATE & EDIT WITH ALL DB COLUMNS)    */}
      {/* ===================================================================== */}
      {activeTab === "editor" && (
        <form
          onSubmit={handleSaveProduct}
          className="bg-slate-900 border border-slate-800 p-6 md:p-8 rounded-3xl space-y-6 shadow-2xl"
        >
          <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 border-b border-slate-800 pb-4">
            <div>
              <h3 className="text-base font-black text-white flex items-center gap-2">
                <Sparkles size={16} className="text-amber-400" />
                {productForm.id
                  ? `প্রোডাক্ট এডিট করুন (#${productForm.id})`
                  : "নতুন প্রোডাক্ট ও স্পেসিফিকেশন এন্ট্রি ফর্ম"}
              </h3>
              <p className="text-[11px] text-slate-400 mt-0.5">
                সব বিদ্যমান কলাম (Image URL1–4, Video URL, Value 1–6, Specifications) সংরক্ষিত থাকবে।
              </p>
            </div>
            <button
              type="button"
              onClick={() => setActiveTab("products")}
              className="text-xs text-slate-400 hover:text-white px-3 py-1.5 rounded-xl bg-slate-800 cursor-pointer"
            >
              ✕ তালিকায় ফিরে যান
            </button>
          </div>

          {/* PROGRESSIVE DISCLOSURE SUB-TABS */}
          <div className="flex gap-2 flex-wrap">
            {(
              [
                ["basic", "1. Basic, Pricing & Stock"],
                ["media", "2. Images (1–4) & Video"],
                ["variants", `3. Variants (${productForm.variants.length})`],
                ["specs", "4. Specs & Custom Attributes"],
                ["seo", "5. SEO & Storefront Preview"],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setEditorSection(key)}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer transition ${
                  editorSection === key
                    ? "bg-amber-500 text-slate-950"
                    : "bg-slate-950 text-slate-300 border border-slate-800 hover:border-amber-500/30"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {/* SECTION 1: BASIC, PRICING & PROFIT CALCULATOR */}
          {editorSection === "basic" && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                <div>
                  <label className="block text-xs font-bold text-slate-300 mb-2">
                    Product Name *
                  </label>
                  <input
                    type="text"
                    value={productForm.productName}
                    onChange={(e) =>
                      setProductForm({
                        ...productForm,
                        productName: e.target.value,
                      })
                    }
                    placeholder="যেমন: Magnetic Couple Bracelet"
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-3 text-xs text-white focus:border-amber-500 focus:outline-none"
                    required
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-300 mb-2">
                    SKU (Unique)
                  </label>
                  <input
                    type="text"
                    value={productForm.sku}
                    onChange={(e) =>
                      setProductForm({ ...productForm, sku: e.target.value })
                    }
                    placeholder="যেমন: DC-BRC-001"
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-3 text-xs text-white font-mono focus:border-amber-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-300 mb-2">
                    Barcode / EAN
                  </label>
                  <input
                    type="text"
                    value={productForm.barcode}
                    onChange={(e) =>
                      setProductForm({ ...productForm, barcode: e.target.value })
                    }
                    placeholder="যেমন: 8941234567890"
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-3 text-xs text-white font-mono focus:border-amber-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-300 mb-2">
                    Category
                  </label>
                  <select
                    value={productForm.category}
                    onChange={(e) =>
                      setProductForm({ ...productForm, category: e.target.value })
                    }
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-3 text-xs text-white focus:border-amber-500 focus:outline-none"
                  >
                    {availableCategoryNames.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-300 mb-2">
                    Subcategory
                  </label>
                  <input
                    type="text"
                    value={productForm.subcategory}
                    onChange={(e) =>
                      setProductForm({
                        ...productForm,
                        subcategory: e.target.value,
                      })
                    }
                    placeholder="যেমন: Couple Magnetic / Projection"
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-3 text-xs text-white focus:border-amber-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-300 mb-2">
                    Brand & Tags (Comma separated)
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={productForm.brand}
                      onChange={(e) =>
                        setProductForm({ ...productForm, brand: e.target.value })
                      }
                      placeholder="Duo Corner"
                      className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-3 text-xs text-white focus:border-amber-500 focus:outline-none"
                    />
                    <input
                      type="text"
                      value={productForm.tags}
                      onChange={(e) =>
                        setProductForm({ ...productForm, tags: e.target.value })
                      }
                      placeholder="gift, couple, eid"
                      className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-3 text-xs text-white focus:border-amber-500 focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              {/* PRICING & PROFIT PANEL */}
              <div className="bg-slate-950 border border-amber-500/20 p-5 rounded-2xl space-y-4">
                <div className="flex flex-wrap justify-between items-center gap-2">
                  <span className="text-xs font-black text-amber-400 uppercase tracking-wider">
                    💰 Pricing, Cost & Profit Engine
                  </span>
                  <div className="flex gap-4 text-xs">
                    <span>
                      Discount:{" "}
                      <strong className="text-amber-300">
                        ৳{editorProfit.discountAmt} ({editorProfit.discountPct}%)
                      </strong>
                    </span>
                    <span>
                      Gross Profit:{" "}
                      <strong
                        className={
                          editorProfit.grossProfit >= 0
                            ? "text-emerald-400"
                            : "text-rose-400"
                        }
                      >
                        ৳{editorProfit.grossProfit} ({editorProfit.margin}%)
                      </strong>
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-400 mb-1.5">
                      Regular Price (৳)
                    </label>
                    <input
                      type="number"
                      value={productForm.regularPrice}
                      onChange={(e) =>
                        setProductForm({
                          ...productForm,
                          regularPrice: e.target.value,
                        })
                      }
                      placeholder="999"
                      className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3.5 py-2.5 text-xs text-white focus:border-amber-500 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-400 mb-1.5">
                      Offer / Sale Price (৳) *
                    </label>
                    <input
                      type="number"
                      value={productForm.offerPrice}
                      onChange={(e) =>
                        setProductForm({
                          ...productForm,
                          offerPrice: e.target.value,
                        })
                      }
                      placeholder="799"
                      className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3.5 py-2.5 text-xs text-white focus:border-amber-500 focus:outline-none"
                      required
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-400 mb-1.5">
                      Purchase Cost (৳)
                    </label>
                    <input
                      type="number"
                      value={productForm.purchaseCost}
                      onChange={(e) =>
                        setProductForm({
                          ...productForm,
                          purchaseCost: e.target.value,
                        })
                      }
                      placeholder="380"
                      className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3.5 py-2.5 text-xs text-white focus:border-amber-500 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-400 mb-1.5">
                      Min Selling Price (৳)
                    </label>
                    <input
                      type="number"
                      value={productForm.minSellingPrice}
                      onChange={(e) =>
                        setProductForm({
                          ...productForm,
                          minSellingPrice: e.target.value,
                        })
                      }
                      placeholder="650"
                      className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3.5 py-2.5 text-xs text-white focus:border-amber-500 focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              {/* STOCK & VISIBILITY */}
              <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-300 mb-1.5">
                    Stock Quantity
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={productForm.stock}
                    onChange={(e) =>
                      setProductForm({ ...productForm, stock: e.target.value })
                    }
                    placeholder="100"
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 text-xs text-white focus:border-amber-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-300 mb-1.5">
                    Min Stock Alert
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={productForm.minStock}
                    onChange={(e) =>
                      setProductForm({ ...productForm, minStock: e.target.value })
                    }
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-300 mb-1.5">
                    Reorder Point
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={productForm.reorderPoint}
                    onChange={(e) =>
                      setProductForm({
                        ...productForm,
                        reorderPoint: e.target.value,
                      })
                    }
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-300 mb-1.5">
                    Max Stock Cap
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={productForm.maxStock}
                    onChange={(e) =>
                      setProductForm({ ...productForm, maxStock: e.target.value })
                    }
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-300 mb-1.5">
                    Product Status
                  </label>
                  <select
                    value={productForm.status}
                    onChange={(e) =>
                      setProductForm({
                        ...productForm,
                        status: e.target.value as any,
                      })
                    }
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 text-xs text-white"
                  >
                    <option value="active">Active (Live)</option>
                    <option value="draft">Draft (Hidden)</option>
                    <option value="archived">Archived</option>
                  </select>
                </div>
              </div>

              <div className="flex flex-wrap gap-5 pt-1 text-xs">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={productForm.isFeatured}
                    onChange={(e) =>
                      setProductForm({
                        ...productForm,
                        isFeatured: e.target.checked,
                      })
                    }
                    className="accent-amber-500"
                  />
                  <span>★ Featured Product</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={productForm.isNewArrival}
                    onChange={(e) =>
                      setProductForm({
                        ...productForm,
                        isNewArrival: e.target.checked,
                      })
                    }
                    className="accent-amber-500"
                  />
                  <span>✨ New Arrival</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={productForm.isBestSeller}
                    onChange={(e) =>
                      setProductForm({
                        ...productForm,
                        isBestSeller: e.target.checked,
                      })
                    }
                    className="accent-amber-500"
                  />
                  <span>🔥 Best Seller Badge</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={productForm.homepageVisible}
                    onChange={(e) =>
                      setProductForm({
                        ...productForm,
                        homepageVisible: e.target.checked,
                      })
                    }
                    className="accent-amber-500"
                  />
                  <span>🏠 Homepage Visible</span>
                </label>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-300 mb-2">
                  Description
                </label>
                <textarea
                  rows={3}
                  value={productForm.description}
                  onChange={(e) =>
                    setProductForm({
                      ...productForm,
                      description: e.target.value,
                    })
                  }
                  placeholder="প্রোডাক্টের বিস্তারিত বিবরণ..."
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-3 text-xs text-white focus:border-amber-500 focus:outline-none"
                />
              </div>
            </div>
          )}

          {/* SECTION 2: MULTIPLE IMAGES (1–4) + REORDER + BROKEN IMAGE CHECK + VIDEO */}
          {editorSection === "media" && (
            <div className="space-y-5">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {(
                  [
                    ["imageUrl1", "Image URL1 (Main Primary Image)"],
                    ["imageUrl2", "Image URL2"],
                    ["imageUrl3", "Image URL3"],
                    ["imageUrl4", "Image URL4"],
                  ] as const
                ).map(([field, label], idx) => {
                  const val = productForm[field];
                  const isBroken = Boolean(val && brokenImages[val]);
                  return (
                    <div
                      key={field}
                      className="bg-slate-950 border border-slate-800 p-4 rounded-2xl space-y-3"
                    >
                      <div className="flex justify-between items-center">
                        <span className="text-xs font-bold text-amber-400">
                          {label}
                        </span>
                        <div className="flex gap-1">
                          {idx > 0 && (
                            <button
                              type="button"
                              onClick={() => swapImageSlot(idx, 0)}
                              className="px-2 py-0.5 rounded bg-amber-500/10 text-amber-300 text-[10px] font-bold cursor-pointer"
                            >
                              Make Main
                            </button>
                          )}
                          {idx > 0 && (
                            <button
                              type="button"
                              onClick={() => swapImageSlot(idx, idx - 1)}
                              className="px-2 py-0.5 rounded bg-slate-800 text-slate-300 text-[10px] cursor-pointer"
                            >
                              ↑
                            </button>
                          )}
                          {idx < 3 && (
                            <button
                              type="button"
                              onClick={() => swapImageSlot(idx, idx + 1)}
                              className="px-2 py-0.5 rounded bg-slate-800 text-slate-300 text-[10px] cursor-pointer"
                            >
                              ↓
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="flex gap-3 items-center">
                        <div className="w-16 h-16 rounded-xl bg-slate-900 border border-slate-800 flex items-center justify-center overflow-hidden shrink-0">
                          {val && !isBroken ? (
                            <img
                              src={val}
                              alt={productForm.imageAlts[idx] || label}
                              onError={() =>
                                setBrokenImages((prev) => ({
                                  ...prev,
                                  [val]: true,
                                }))
                              }
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <ImageIcon size={20} className="text-slate-600" />
                          )}
                        </div>

                        <div className="flex-1 space-y-2">
                          <input
                            type="text"
                            value={val}
                            onChange={(e) => {
                              const nextUrl = e.target.value;
                              setBrokenImages((prev) => ({
                                ...prev,
                                [nextUrl]: false,
                              }));
                              setProductForm({
                                ...productForm,
                                [field]: nextUrl,
                              });
                            }}
                            placeholder="https://..."
                            className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white font-mono focus:border-amber-500 focus:outline-none"
                          />
                          <input
                            type="text"
                            value={productForm.imageAlts[idx] || ""}
                            onChange={(e) => {
                              const nextAlts = [...productForm.imageAlts];
                              nextAlts[idx] = e.target.value;
                              setProductForm({
                                ...productForm,
                                imageAlts: nextAlts,
                              });
                            }}
                            placeholder="SEO Image Alt Text..."
                            className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3 py-1.5 text-[11px] text-slate-300"
                          />
                        </div>
                      </div>

                      {isBroken && (
                        <div className="text-[11px] text-rose-400 font-bold flex items-center gap-1">
                          <AlertTriangle size={12} /> Broken Image URL detected!
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-300 mb-2">
                  Product Video URL (Video URL)
                </label>
                <input
                  type="text"
                  value={productForm.videoUrl}
                  onChange={(e) =>
                    setProductForm({ ...productForm, videoUrl: e.target.value })
                  }
                  placeholder="https://... বা /video.mp4"
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-3 text-xs text-white font-mono focus:border-amber-500 focus:outline-none"
                />
              </div>
            </div>
          )}

          {/* SECTION 3: PRODUCT VARIANTS */}
          {editorSection === "variants" && (
            <div className="space-y-4">
              <div className="flex justify-between items-center">
                <p className="text-xs text-slate-400">
                  কালার, সাইজ, ম্যাটেরিয়াল ও ডিজাইন অনুযায়ী আলাদা SKU, দাম ও স্টক যোগ করুন।
                </p>
                <button
                  type="button"
                  onClick={() =>
                    setProductForm({
                      ...productForm,
                      variants: [
                        ...productForm.variants,
                        {
                          id: `var-${Date.now()}`,
                          color: "",
                          size: "",
                          material: "",
                          design: "",
                          sku: `${productForm.sku || "DC"}-V${productForm.variants.length + 1}`,
                          price: Number(productForm.offerPrice || 0),
                          stock: 10,
                          image: productForm.imageUrl1 || "",
                        },
                      ],
                    })
                  }
                  className="px-3.5 py-2 rounded-xl bg-amber-500/15 border border-amber-500/40 text-amber-300 text-xs font-bold cursor-pointer"
                >
                  + Add Variant
                </button>
              </div>

              {productForm.variants.length === 0 ? (
                <div className="bg-slate-950 border border-slate-800 p-8 rounded-2xl text-center text-xs text-slate-500">
                  কোনো ভেরিয়েন্ট যুক্ত করা হয়নি। সিঙ্গেল প্রোডাক্ট হিসেবে চলবে।
                </div>
              ) : (
                <div className="space-y-3">
                  {productForm.variants.map((v, i) => (
                    <div
                      key={v.id}
                      className="bg-slate-950 border border-slate-800 p-4 rounded-2xl grid grid-cols-2 md:grid-cols-8 gap-2.5 items-end"
                    >
                      <div>
                        <label className="text-[10px] text-slate-400">Color</label>
                        <input
                          type="text"
                          value={v.color}
                          onChange={(e) => {
                            const next = [...productForm.variants];
                            next[i].color = e.target.value;
                            setProductForm({ ...productForm, variants: next });
                          }}
                          placeholder="Black/Gold"
                          className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-2 text-xs text-white"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] text-slate-400">Size</label>
                        <input
                          type="text"
                          value={v.size}
                          onChange={(e) => {
                            const next = [...productForm.variants];
                            next[i].size = e.target.value;
                            setProductForm({ ...productForm, variants: next });
                          }}
                          placeholder="Free / XL"
                          className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-2 text-xs text-white"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] text-slate-400">Material</label>
                        <input
                          type="text"
                          value={v.material}
                          onChange={(e) => {
                            const next = [...productForm.variants];
                            next[i].material = e.target.value;
                            setProductForm({ ...productForm, variants: next });
                          }}
                          placeholder="Steel/Leather"
                          className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-2 text-xs text-white"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] text-slate-400">Design</label>
                        <input
                          type="text"
                          value={v.design}
                          onChange={(e) => {
                            const next = [...productForm.variants];
                            next[i].design = e.target.value;
                            setProductForm({ ...productForm, variants: next });
                          }}
                          placeholder="Classic"
                          className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-2 text-xs text-white"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] text-slate-400">Variant SKU</label>
                        <input
                          type="text"
                          value={v.sku}
                          onChange={(e) => {
                            const next = [...productForm.variants];
                            next[i].sku = e.target.value;
                            setProductForm({ ...productForm, variants: next });
                          }}
                          className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-2 text-xs text-white font-mono"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] text-slate-400">Price (৳)</label>
                        <input
                          type="number"
                          value={v.price}
                          onChange={(e) => {
                            const next = [...productForm.variants];
                            next[i].price = Number(e.target.value);
                            setProductForm({ ...productForm, variants: next });
                          }}
                          className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-2 text-xs text-white"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] text-slate-400">Stock</label>
                        <input
                          type="number"
                          min={0}
                          value={v.stock}
                          onChange={(e) => {
                            const next = [...productForm.variants];
                            next[i].stock = Math.max(0, Number(e.target.value));
                            setProductForm({ ...productForm, variants: next });
                          }}
                          className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-2 text-xs text-white"
                        />
                      </div>
                      <div className="flex gap-1.5">
                        <input
                          type="text"
                          value={v.image}
                          onChange={(e) => {
                            const next = [...productForm.variants];
                            next[i].image = e.target.value;
                            setProductForm({ ...productForm, variants: next });
                          }}
                          placeholder="Image URL"
                          className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2 py-2 text-xs text-white font-mono"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setProductForm({
                              ...productForm,
                              variants: productForm.variants.filter(
                                (_, idx) => idx !== i,
                              ),
                            })
                          }
                          className="p-2 rounded-lg bg-rose-500/10 text-rose-400 cursor-pointer"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* SECTION 4: EXISTING LEGACY SPECIFICATIONS & VALUE 1-6 */}
          {editorSection === "specs" && (
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1.5">
                  ⚡ PRODUCT SPECIFICATIONS
                </label>
                <textarea
                  rows={2}
                  value={productForm.productSpecifications}
                  onChange={(e) =>
                    setProductForm({
                      ...productForm,
                      productSpecifications: e.target.value,
                    })
                  }
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-2.5 text-xs text-white"
                />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">
                    Product Type (`product type`)
                  </label>
                  <input
                    type="text"
                    value={productForm.productType}
                    onChange={(e) =>
                      setProductForm({
                        ...productForm,
                        productType: e.target.value,
                      })
                    }
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2.5 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">
                    Usable Gender (`usable gender`)
                  </label>
                  <input
                    type="text"
                    value={productForm.usableGender}
                    onChange={(e) =>
                      setProductForm({
                        ...productForm,
                        usableGender: e.target.value,
                      })
                    }
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2.5 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">
                    Material (`Material`)
                  </label>
                  <input
                    type="text"
                    value={productForm.material}
                    onChange={(e) =>
                      setProductForm({ ...productForm, material: e.target.value })
                    }
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2.5 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">
                    Color (`Color`)
                  </label>
                  <input
                    type="text"
                    value={productForm.color}
                    onChange={(e) =>
                      setProductForm({ ...productForm, color: e.target.value })
                    }
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2.5 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">
                    Single Package Size
                  </label>
                  <input
                    type="text"
                    value={productForm.singlePackageSize}
                    onChange={(e) =>
                      setProductForm({
                        ...productForm,
                        singlePackageSize: e.target.value,
                      })
                    }
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2.5 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">
                    Single Gross Weight
                  </label>
                  <input
                    type="text"
                    value={productForm.singleGrossWeight}
                    onChange={(e) =>
                      setProductForm({
                        ...productForm,
                        singleGrossWeight: e.target.value,
                      })
                    }
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2.5 text-xs text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 md:grid-cols-3 gap-3 pt-2">
                {(
                  [
                    ["value1", "Value 1"],
                    ["value2", "Value 2"],
                    ["value3", "Value 3"],
                    ["value4", "Value 4"],
                    ["value5", "Value 5"],
                    ["value6", "Value 6"],
                  ] as const
                ).map(([k, lbl]) => (
                  <div key={k}>
                    <label className="block text-[11px] text-slate-400 mb-1">
                      {lbl}
                    </label>
                    <input
                      type="text"
                      value={productForm[k]}
                      onChange={(e) =>
                        setProductForm({ ...productForm, [k]: e.target.value })
                      }
                      className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white"
                    />
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* SECTION 5: SEO & STOREFRONT PREVIEW */}
          {editorSection === "seo" && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-bold text-slate-300 mb-1.5">
                    Product Slug
                  </label>
                  <input
                    type="text"
                    value={productForm.slug}
                    onChange={(e) =>
                      setProductForm({ ...productForm, slug: e.target.value })
                    }
                    placeholder="magnetic-couple-bracelet"
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-2.5 text-xs text-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-300 mb-1.5">
                    SEO Meta Title
                  </label>
                  <input
                    type="text"
                    value={productForm.seoTitle}
                    onChange={(e) =>
                      setProductForm({ ...productForm, seoTitle: e.target.value })
                    }
                    placeholder="Buy Magnetic Couple Bracelet in Bangladesh | Duo Corner"
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-2.5 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-300 mb-1.5">
                    SEO Meta Description
                  </label>
                  <textarea
                    rows={3}
                    value={productForm.seoDescription}
                    onChange={(e) =>
                      setProductForm({
                        ...productForm,
                        seoDescription: e.target.value,
                      })
                    }
                    placeholder="সার্চ ইঞ্জিন ও সোশ্যাল মিডিয়া প্রিভিউ বিবরণ..."
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-2.5 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-300 mb-1.5">
                    Homepage Display Order
                  </label>
                  <input
                    type="number"
                    value={productForm.displayOrder}
                    onChange={(e) =>
                      setProductForm({
                        ...productForm,
                        displayOrder: e.target.value,
                      })
                    }
                    className="w-32 bg-slate-950 border border-slate-800 rounded-xl px-4 py-2.5 text-xs text-white"
                  />
                </div>
              </div>

              {/* LIVE DESKTOP / MOBILE PREVIEW */}
              <div className="bg-slate-950 border border-slate-800 p-5 rounded-2xl space-y-3">
                <div className="flex justify-between items-center">
                  <span className="text-xs font-black text-amber-400">
                    Storefront & Google Preview
                  </span>
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={() => setPreviewDevice("desktop")}
                      className={`p-1.5 rounded-lg cursor-pointer ${
                        previewDevice === "desktop"
                          ? "bg-amber-500 text-slate-950"
                          : "bg-slate-800 text-slate-400"
                      }`}
                    >
                      <Monitor size={14} />
                    </button>
                    <button
                      type="button"
                      onClick={() => setPreviewDevice("mobile")}
                      className={`p-1.5 rounded-lg cursor-pointer ${
                        previewDevice === "mobile"
                          ? "bg-amber-500 text-slate-950"
                          : "bg-slate-800 text-slate-400"
                      }`}
                    >
                      <Smartphone size={14} />
                    </button>
                  </div>
                </div>

                <div
                  className={`mx-auto bg-slate-900 border border-slate-800 rounded-2xl p-4 transition-all ${
                    previewDevice === "mobile" ? "max-w-[270px]" : "w-full"
                  }`}
                >
                  <div className="text-[11px] text-emerald-400 truncate">
                    https://duocornerbd.com/product/
                    {productForm.slug || "product-slug"}
                  </div>
                  <div className="text-sm font-bold text-sky-400 mt-0.5 line-clamp-1">
                    {productForm.seoTitle ||
                      productForm.productName ||
                      "Product Title"}
                  </div>
                  <p className="text-[11px] text-slate-400 mt-1 line-clamp-2">
                    {productForm.seoDescription ||
                      productForm.description ||
                      "Duo Corner এক্সক্লুসিভ গিফট আইটেম — ক্যাশ অন ডেলিভারিতে সারাদেশে ডেলিভারি।"}
                  </p>
                  <div className="mt-3 pt-3 border-t border-slate-800 flex items-center gap-3">
                    <img
                      src={productForm.imageUrl1 || "/parl.jpg"}
                      alt="Preview"
                      className="w-12 h-12 rounded-xl object-cover"
                    />
                    <div>
                      <div className="text-xs font-bold text-white">
                        {productForm.productName || "Sample Product"}
                      </div>
                      <div className="text-xs font-black text-amber-400">
                        ৳{productForm.offerPrice || 0}{" "}
                        {productForm.regularPrice && (
                          <span className="text-slate-500 line-through font-normal">
                            ৳{productForm.regularPrice}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full bg-gradient-to-r from-amber-500 via-yellow-500 to-amber-600 hover:from-amber-400 hover:to-yellow-500 text-slate-950 font-black py-4 rounded-xl text-xs transition shadow-xl shadow-amber-500/20 cursor-pointer"
          >
            {isSubmitting
              ? "প্রসেসিং হচ্ছে..."
              : productForm.id
                ? "💾 আপডেট সেভ করুন"
                : "💾 সেভ প্রোডাক্ট অ্যান্ড ইনভেন্টরি"}
          </button>
        </form>
      )}

      {/* ===================================================================== */}
      {/* TAB 4: ADVANCED INVENTORY & STOCK LEDGER                              */}
      {/* ===================================================================== */}
      {activeTab === "inventory" && (
        <div className="space-y-6">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl overflow-hidden shadow-xl">
            <div className="p-5 border-b border-slate-800 flex justify-between items-center">
              <h3 className="text-sm font-black text-white">
                Live Stock Levels (Reserved, Available, Sold, Returned & Damaged)
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="bg-slate-950 text-slate-400 uppercase">
                    <th className="p-4">Product</th>
                    <th className="p-4">Physical Stock</th>
                    <th className="p-4">Reserved</th>
                    <th className="p-4">Available</th>
                    <th className="p-4">Sold</th>
                    <th className="p-4">Returned / Damaged</th>
                    <th className="p-4">Valuation (Cost)</th>
                    <th className="p-4 text-right">Adjust</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800">
                  {products.map((p) => {
                    const phys = Number(p.Stock ?? p.stock ?? 0);
                    const resv = Number(p.reservedStock ?? 0);
                    const avail = Math.max(0, phys - resv);
                    const cost = Number(p.purchaseCost ?? 0);
                    return (
                      <tr key={p.id} className="hover:bg-slate-800/40">
                        <td className="p-4 font-bold text-white">
                          {p["Product Name"] || p.productName}
                        </td>
                        <td className="p-4 font-black text-white">{phys} Pcs</td>
                        <td className="p-4 text-amber-400">{resv} Pcs</td>
                        <td className="p-4 font-bold text-emerald-400">{avail} Pcs</td>
                        <td className="p-4 text-slate-300">{p.soldQty ?? 0}</td>
                        <td className="p-4 text-slate-400">
                          {p.returnedQty ?? 0} /{" "}
                          <span className="text-rose-400">{p.damagedQty ?? 0}</span>
                        </td>
                        <td className="p-4 font-bold text-amber-300">
                          ৳{(phys * cost).toLocaleString()}
                        </td>
                        <td className="p-4 text-right">
                          <button
                            onClick={() =>
                              setStockModal({
                                open: true,
                                product: p,
                                movementType: "stock_in",
                                quantity: "",
                                variantSku: "",
                                reason: "",
                              })
                            }
                            className="px-3 py-1.5 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-300 font-bold text-[11px] cursor-pointer"
                          >
                            Stock In / Out
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* STOCK LEDGER HISTORY */}
          <div className="bg-slate-900 border border-slate-800 rounded-3xl overflow-hidden shadow-xl">
            <div className="p-5 border-b border-slate-800">
              <h3 className="text-sm font-black text-white">
                Immutable Stock Ledger (Movement History)
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="bg-slate-950 text-slate-400 uppercase">
                    <th className="p-4">Date</th>
                    <th className="p-4">Product</th>
                    <th className="p-4">Type</th>
                    <th className="p-4">Change</th>
                    <th className="p-4">Before → After</th>
                    <th className="p-4">Reason / Ref</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800">
                  {erpMeta.movements.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="text-center py-8 text-slate-500">
                        এখনো কোনো স্টক লেজার এন্ট্রি তৈরি হয়নি।
                      </td>
                    </tr>
                  ) : (
                    erpMeta.movements.map((m: any) => (
                      <tr key={m.id}>
                        <td className="p-4 text-slate-400">
                          {new Date(m.created_at).toLocaleString()}
                        </td>
                        <td className="p-4 font-bold text-white">
                          {m.product_name}
                        </td>
                        <td className="p-4 uppercase text-[10px] font-black text-amber-400">
                          {m.movement_type}
                        </td>
                        <td className="p-4 font-black">
                          <span
                            className={
                              Number(m.quantity_change) >= 0
                                ? "text-emerald-400"
                                : "text-rose-400"
                            }
                          >
                            {Number(m.quantity_change) >= 0
                              ? `+${m.quantity_change}`
                              : m.quantity_change}
                          </span>
                        </td>
                        <td className="p-4 text-slate-300">
                          {m.previous_stock} → <strong>{m.new_stock}</strong>
                        </td>
                        <td className="p-4 text-slate-400">
                          {m.reason} {m.reference_id ? `(${m.reference_id})` : ""}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 5: CATEGORY MANAGEMENT                                            */}
      {/* ===================================================================== */}
      {activeTab === "categories" && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!catForm.name) return;
              const res = await fetch("/api/products", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  action: "category_action",
                  subAction: "create",
                  ...catForm,
                }),
              });
              const data = await res.json();
              if (data.success) {
                showNotice("success", "✅ নতুন ক্যাটাগরি যোগ হয়েছে!");
                setCatForm({ name: "", parent_name: "", image_url: "", sort_order: "0" });
                await fetchAllData();
              }
            }}
            className="bg-slate-900 border border-slate-800 p-6 rounded-3xl space-y-4 h-fit"
          >
            <h3 className="text-sm font-black text-white">
              + Create Category / Subcategory
            </h3>
            <div>
              <label className="block text-xs text-slate-400 mb-1">
                Category Name *
              </label>
              <input
                type="text"
                required
                value={catForm.name}
                onChange={(e) => setCatForm({ ...catForm, name: e.target.value })}
                placeholder="যেমন: রিং (Couple Ring)"
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 text-xs text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">
                Parent Category (Optional)
              </label>
              <input
                type="text"
                value={catForm.parent_name}
                onChange={(e) =>
                  setCatForm({ ...catForm, parent_name: e.target.value })
                }
                placeholder="যেমন: Jewelry"
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 text-xs text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">
                Category Image URL
              </label>
              <input
                type="text"
                value={catForm.image_url}
                onChange={(e) =>
                  setCatForm({ ...catForm, image_url: e.target.value })
                }
                placeholder="https://..."
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 text-xs text-white font-mono"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">
                Sort Order
              </label>
              <input
                type="number"
                value={catForm.sort_order}
                onChange={(e) =>
                  setCatForm({ ...catForm, sort_order: e.target.value })
                }
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 text-xs text-white"
              />
            </div>
            <button
              type="submit"
              className="w-full py-3 rounded-xl bg-amber-500 text-slate-950 font-black text-xs cursor-pointer"
            >
              Save Category
            </button>
          </form>

          <div className="lg:col-span-2 bg-slate-900 border border-slate-800 p-6 rounded-3xl">
            <h3 className="text-sm font-black text-white mb-4">
              Active Categories & Product Counts
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {availableCategoryNames.map((catName) => {
                const count = products.filter(
                  (p) => (p.Category || p.category) === catName,
                ).length;
                const dbCat = erpMeta.categories.find((c) => c.name === catName);
                return (
                  <div
                    key={catName}
                    className="bg-slate-950 border border-slate-800 p-4 rounded-2xl flex justify-between items-center"
                  >
                    <div>
                      <div className="text-xs font-bold text-white">{catName}</div>
                      <div className="text-[11px] text-slate-400 mt-0.5">
                        {count} Products
                        {dbCat?.parent_name ? ` • Parent: ${dbCat.parent_name}` : ""}
                      </div>
                    </div>
                    {dbCat && (
                      <button
                        onClick={async () => {
                          await fetch("/api/products", {
                            method: "POST",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({
                              action: "category_action",
                              subAction: "delete",
                              id: dbCat.id,
                            }),
                          });
                          await fetchAllData();
                        }}
                        className="p-1.5 rounded-lg bg-slate-900 hover:bg-rose-500/20 text-rose-400 cursor-pointer"
                      >
                        <Trash2 size={14} />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 6: SUPPLIER & PURCHASE RECORDS (AUTO STOCK-IN)                    */}
      {/* ===================================================================== */}
      {activeTab === "suppliers" && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setIsSubmitting(true);
              try {
                const res = await fetch("/api/products", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({
                    action: "supplier_purchase",
                    ...purchaseForm,
                  }),
                });
                const data = await res.json();
                if (data.success) {
                  showNotice("success", data.message);
                  setPurchaseForm({
                    supplierName: "",
                    supplierPhone: "",
                    supplierAddress: "",
                    invoiceNo: "",
                    productId: "",
                    quantity: "",
                    unitCost: "",
                    notes: "",
                  });
                  await fetchAllData();
                } else {
                  showNotice("error", data.message || "ব্যর্থ হয়েছে!");
                }
              } finally {
                setIsSubmitting(false);
              }
            }}
            className="bg-slate-900 border border-slate-800 p-6 rounded-3xl space-y-3.5 h-fit"
          >
            <h3 className="text-sm font-black text-white">
              + New Supplier Purchase (Auto Stock-In)
            </h3>
            <input
              type="text"
              required
              placeholder="Supplier / Wholesaler Name *"
              value={purchaseForm.supplierName}
              onChange={(e) =>
                setPurchaseForm({ ...purchaseForm, supplierName: e.target.value })
              }
              className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 text-xs text-white"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                placeholder="Supplier Phone"
                value={purchaseForm.supplierPhone}
                onChange={(e) =>
                  setPurchaseForm({
                    ...purchaseForm,
                    supplierPhone: e.target.value,
                  })
                }
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2.5 text-xs text-white"
              />
              <input
                type="text"
                placeholder="Invoice / Challan No"
                value={purchaseForm.invoiceNo}
                onChange={(e) =>
                  setPurchaseForm({ ...purchaseForm, invoiceNo: e.target.value })
                }
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2.5 text-xs text-white"
              />
            </div>
            <select
              required
              value={purchaseForm.productId}
              onChange={(e) =>
                setPurchaseForm({ ...purchaseForm, productId: e.target.value })
              }
              className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 text-xs text-white"
            >
              <option value="">Select Product *</option>
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  #{p.id} — {p["Product Name"] || p.productName}
                </option>
              ))}
            </select>
            <div className="grid grid-cols-2 gap-2">
              <input
                type="number"
                required
                min={1}
                placeholder="Purchase Qty *"
                value={purchaseForm.quantity}
                onChange={(e) =>
                  setPurchaseForm({ ...purchaseForm, quantity: e.target.value })
                }
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2.5 text-xs text-white"
              />
              <input
                type="number"
                required
                min={0}
                placeholder="Unit Cost (৳) *"
                value={purchaseForm.unitCost}
                onChange={(e) =>
                  setPurchaseForm({ ...purchaseForm, unitCost: e.target.value })
                }
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2.5 text-xs text-white"
              />
            </div>
            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full py-3 rounded-xl bg-amber-500 text-slate-950 font-black text-xs cursor-pointer"
            >
              Record Purchase & Add Stock
            </button>
          </form>

          <div className="lg:col-span-2 bg-slate-900 border border-slate-800 rounded-3xl overflow-hidden">
            <div className="p-5 border-b border-slate-800">
              <h3 className="text-sm font-black text-white">Purchase History</h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="bg-slate-950 text-slate-400 uppercase">
                    <th className="p-4">Date</th>
                    <th className="p-4">Supplier</th>
                    <th className="p-4">Product</th>
                    <th className="p-4">Qty</th>
                    <th className="p-4">Total Cost</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800">
                  {erpMeta.purchases.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="text-center py-8 text-slate-500">
                        কোনো সাপ্লায়ার পারচেজ রেকর্ড নেই।
                      </td>
                    </tr>
                  ) : (
                    erpMeta.purchases.map((pur: any) => (
                      <tr key={pur.id}>
                        <td className="p-4 text-slate-400">
                          {new Date(pur.created_at).toLocaleDateString()}
                        </td>
                        <td className="p-4 font-bold text-white">
                          {pur.supplier_name}
                        </td>
                        <td className="p-4 text-slate-300">{pur.product_name}</td>
                        <td className="p-4 text-emerald-400 font-bold">
                          +{pur.quantity} Pcs
                        </td>
                        <td className="p-4 text-amber-400 font-black">
                          ৳{Number(pur.total_cost || 0).toLocaleString()}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 7: BULK CSV IMPORT & EXPORT                                       */}
      {/* ===================================================================== */}
      {activeTab === "bulk" && (
        <div className="bg-slate-900 border border-slate-800 p-6 rounded-3xl space-y-5">
          <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
            <div>
              <h3 className="text-base font-black text-white">
                Bulk CSV Import & Export Center
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                কলাম হেডার: Product Name, sku, barcode, Category, Regular Price, Offer Price, purchase_cost, Stock, Image URL1, Description
              </p>
            </div>
            <button
              onClick={handleExportCSV}
              className="px-4 py-2.5 rounded-xl bg-amber-500 text-slate-950 font-black text-xs flex items-center gap-1.5 cursor-pointer"
            >
              <Download size={14} /> Download Current Catalog CSV
            </button>
          </div>

          <div className="border-2 border-dashed border-slate-700 rounded-2xl p-6 text-center bg-slate-950/60">
            <input
              type="file"
              accept=".csv"
              onChange={handleCsvFileUpload}
              className="text-xs text-slate-300 file:mr-4 file:py-2 file:px-4 file:rounded-xl file:border-0 file:text-xs file:font-bold file:bg-amber-500/20 file:text-amber-300 cursor-pointer"
            />
          </div>

          {csvErrors.length > 0 && (
            <div className="bg-rose-950/50 border border-rose-500/30 p-4 rounded-2xl space-y-1 text-xs text-rose-300">
              <div className="font-black">Validation Warnings / Errors:</div>
              {csvErrors.map((err, i) => (
                <div key={i}>• {err}</div>
              ))}
            </div>
          )}

          {csvRows.length > 0 && (
            <div className="space-y-3">
              <div className="flex justify-between items-center">
                <span className="text-xs font-bold text-emerald-400">
                  Preview: {csvRows.length} rows ready
                </span>
                <button
                  onClick={handleConfirmCsvImport}
                  disabled={isSubmitting}
                  className="px-5 py-2.5 rounded-xl bg-emerald-500 text-slate-950 font-black text-xs cursor-pointer"
                >
                  {isSubmitting ? "Importing..." : "Confirm & Import Products"}
                </button>
              </div>
              <div className="overflow-x-auto border border-slate-800 rounded-2xl">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-950 text-slate-400">
                    <tr>
                      <th className="p-3">Product Name</th>
                      <th className="p-3">SKU</th>
                      <th className="p-3">Category</th>
                      <th className="p-3">Offer Price</th>
                      <th className="p-3">Stock</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800">
                    {csvRows.slice(0, 20).map((r, idx) => (
                      <tr key={idx}>
                        <td className="p-3 text-white font-bold">
                          {r["Product Name"]}
                        </td>
                        <td className="p-3 font-mono">{r.sku || "-"}</td>
                        <td className="p-3">{r.Category}</td>
                        <td className="p-3 text-amber-400">৳{r["Offer Price"]}</td>
                        <td className="p-3">{r.Stock}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 8: PRODUCT PERFORMANCE & ANALYTICS                                */}
      {/* ===================================================================== */}
      {activeTab === "analytics" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-slate-900 border border-slate-800 p-6 rounded-3xl space-y-4">
            <h3 className="text-sm font-black text-white">
              Product Profit & Margin Ranking
            </h3>
            <div className="space-y-3">
              {[...products]
                .sort((a, b) => Number(b.grossProfit || 0) - Number(a.grossProfit || 0))
                .slice(0, 8)
                .map((p) => (
                  <div
                    key={p.id}
                    className="bg-slate-950 border border-slate-800 p-3.5 rounded-2xl flex justify-between items-center text-xs"
                  >
                    <div>
                      <div className="font-bold text-white">
                        {p["Product Name"] || p.productName}
                      </div>
                      <div className="text-[11px] text-slate-400">
                        Sell: ৳{p["Offer Price"] || 0} • Cost: ৳{p.purchaseCost || 0}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="font-black text-emerald-400">
                        +৳{p.grossProfit || 0} / unit
                      </div>
                      <div className="text-[10px] text-amber-400">
                        Margin: {p.profitMargin || 0}%
                      </div>
                    </div>
                  </div>
                ))}
            </div>
          </div>

          <div className="bg-slate-900 border border-slate-800 p-6 rounded-3xl space-y-4">
            <h3 className="text-sm font-black text-white">
              Slow-Moving & Inventory Aging Watchlist
            </h3>
            <div className="space-y-3">
              {metrics.slowMovers.map((p) => (
                <div
                  key={p.id}
                  className="bg-slate-950 border border-slate-800 p-3.5 rounded-2xl flex justify-between items-center text-xs"
                >
                  <div>
                    <div className="font-bold text-white">
                      {p["Product Name"] || p.productName}
                    </div>
                    <div className="text-[11px] text-slate-400">
                      Holding Stock: {p.Stock ?? 0} Pcs • Sold: {p.soldQty ?? 0}
                    </div>
                  </div>
                  <button
                    onClick={() => openProductEditor(p)}
                    className="px-3 py-1.5 rounded-xl bg-amber-500/15 text-amber-300 font-bold text-[11px] cursor-pointer"
                  >
                    Run Offer
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 9: COMPLETE AUDIT LOGS                                            */}
      {/* ===================================================================== */}
      {activeTab === "audit" && (
        <div className="bg-slate-900 border border-slate-800 rounded-3xl overflow-hidden">
          <div className="p-5 border-b border-slate-800">
            <h3 className="text-sm font-black text-white">
              System Audit Trail (Price, Stock, Image, Category & CRUD History)
            </h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="bg-slate-950 text-slate-400 uppercase">
                  <th className="p-4">Timestamp</th>
                  <th className="p-4">Action</th>
                  <th className="p-4">Product</th>
                  <th className="p-4">Previous → New</th>
                  <th className="p-4">Reason</th>
                  <th className="p-4">Operator</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800">
                {erpMeta.auditLogs.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="text-center py-8 text-slate-500">
                      কোনো অডিট লগ রেকর্ড নেই।
                    </td>
                  </tr>
                ) : (
                  erpMeta.auditLogs.map((l: any) => (
                    <tr key={l.id}>
                      <td className="p-4 text-slate-400">
                        {new Date(l.created_at).toLocaleString()}
                      </td>
                      <td className="p-4 font-black text-amber-400 uppercase text-[10px]">
                        {l.action_type}
                      </td>
                      <td className="p-4 font-bold text-white">
                        {l.product_name || `#${l.product_id || "-"}`}
                      </td>
                      <td className="p-4 text-slate-300">
                        {l.previous_value ? `${l.previous_value} → ` : ""}
                        <strong>{l.new_value}</strong>
                      </td>
                      <td className="p-4 text-slate-400">{l.reason}</td>
                      <td className="p-4 text-slate-300">{l.operator}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 10: SMART NOTIFICATIONS & HEALTH ALERTS                           */}
      {/* ===================================================================== */}
      {activeTab === "alerts" && (
        <div className="bg-slate-900 border border-slate-800 p-6 rounded-3xl space-y-4">
          <h3 className="text-sm font-black text-white">
            Active Inventory & Data Integrity Alerts ({systemAlerts.length})
          </h3>
          {systemAlerts.length === 0 ? (
            <div className="p-8 text-center text-xs text-emerald-400 bg-emerald-950/20 border border-emerald-500/20 rounded-2xl">
              ✓ সব প্রোডাক্ট ও স্টক ডেটা সম্পূর্ণ সুস্থ আছে! কোনো সতর্কতা নেই।
            </div>
          ) : (
            <div className="space-y-2.5">
              {systemAlerts.map((al) => (
                <div
                  key={al.id}
                  className={`p-4 rounded-2xl border flex justify-between items-center gap-3 text-xs ${
                    al.severity === "critical"
                      ? "bg-rose-950/30 border-rose-500/30 text-rose-200"
                      : al.severity === "warning"
                        ? "bg-amber-950/30 border-amber-500/30 text-amber-200"
                        : "bg-slate-950 border-slate-800 text-slate-300"
                  }`}
                >
                  <div>
                    <div className="font-black">{al.title}</div>
                    <div className="text-[11px] opacity-80 mt-0.5">
                      {al.detail}
                    </div>
                  </div>
                  {al.productId && (
                    <button
                      onClick={() => {
                        const target = products.find(
                          (p) => p.id === al.productId,
                        );
                        if (target) openProductEditor(target);
                      }}
                      className="px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-700 text-amber-300 font-bold text-[11px] shrink-0 cursor-pointer"
                    >
                      Fix Now
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ===================================================================== */}
      {/* QUICK STOCK IN / OUT / ADJUSTMENT / RETURN MODAL                      */}
      {/* ===================================================================== */}
      {stockModal.open && stockModal.product && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleStockMovementSubmit}
            className="bg-slate-900 border border-amber-500/30 w-full max-w-md rounded-3xl p-6 space-y-4 shadow-2xl"
          >
            <div className="flex justify-between items-center border-b border-slate-800 pb-3">
              <div>
                <h4 className="text-sm font-black text-white">
                  Stock Control: {stockModal.product["Product Name"]}
                </h4>
                <p className="text-[11px] text-amber-400">
                  Current Physical Stock: {stockModal.product.Stock ?? 0} Pcs
                </p>
              </div>
              <button
                type="button"
                onClick={() => setStockModal({ ...stockModal, open: false })}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-300 mb-1.5">
                Operation Type
              </label>
              <select
                value={stockModal.movementType}
                onChange={(e) =>
                  setStockModal({
                    ...stockModal,
                    movementType: e.target.value as any,
                  })
                }
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 text-xs text-white"
              >
                <option value="stock_in">+ Stock In (নতুন মাল যোগ)</option>
                <option value="stock_out">- Stock Out (ম্যানুয়াল আউট)</option>
                <option value="adjustment">= Exact Stock Adjustment</option>
                <option value="order_return_restock">
                  ↺ Customer Return (Good — Restock)
                </option>
                <option value="order_return_damaged">
                  ⚠ Damaged Return (Separate Count)
                </option>
              </select>
            </div>

            {Array.isArray(stockModal.product.variants) &&
              stockModal.product.variants.length > 0 && (
                <div>
                  <label className="block text-xs font-bold text-slate-300 mb-1.5">
                    Target Variant (Optional)
                  </label>
                  <select
                    value={stockModal.variantSku}
                    onChange={(e) =>
                      setStockModal({
                        ...stockModal,
                        variantSku: e.target.value,
                      })
                    }
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 text-xs text-white"
                  >
                    <option value="">All / Base Product</option>
                    {stockModal.product.variants.map((v: any) => (
                      <option key={v.sku} value={v.sku}>
                        {v.sku} ({v.color} / {v.size}) — Stock: {v.stock}
                      </option>
                    ))}
                  </select>
                </div>
              )}

            <div>
              <label className="block text-xs font-bold text-slate-300 mb-1.5">
                {stockModal.movementType === "adjustment"
                  ? "New Exact Stock Count *"
                  : "Quantity (Pcs) *"}
              </label>
              <input
                type="number"
                required
                min={stockModal.movementType === "adjustment" ? 0 : 1}
                value={stockModal.quantity}
                onChange={(e) =>
                  setStockModal({ ...stockModal, quantity: e.target.value })
                }
                placeholder="যেমন: 25"
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 text-xs text-white"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-300 mb-1.5">
                Reason / Order Reference
              </label>
              <input
                type="text"
                value={stockModal.reason}
                onChange={(e) =>
                  setStockModal({ ...stockModal, reason: e.target.value })
                }
                placeholder="যেমন: New shipment বা ORD-123456 return"
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 text-xs text-white"
              />
            </div>

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full py-3 rounded-xl bg-amber-500 text-slate-950 font-black text-xs cursor-pointer"
            >
              {isSubmitting ? "Updating..." : "Confirm Stock Movement"}
            </button>
          </form>
        </div>
      )}
    </div>
  );
}