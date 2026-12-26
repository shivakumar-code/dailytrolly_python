"use strict";

const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const csvPath = path.join(root, "products_variants.csv");
const catalogPath = path.join(root, "static", "catalog.js");
const csvText = fs.readFileSync(csvPath, "utf8").replace(/^\uFEFF/, "");

function parseCsv(text) {
  const rows = [];
  let row = [];
  let value = "";
  let quoted = false;

  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') {
        value += '"';
        i += 1;
      } else if (char === '"') {
        quoted = false;
      } else {
        value += char;
      }
    } else if (char === '"') {
      quoted = true;
    } else if (char === ",") {
      row.push(value);
      value = "";
    } else if (char === "\n") {
      row.push(value.replace(/\r$/, ""));
      if (row.some((cell) => cell !== "")) rows.push(row);
      row = [];
      value = "";
    } else {
      value += char;
    }
  }

  if (quoted) throw new Error("Inventory CSV contains an unclosed quoted field.");
  if (value !== "" || row.length) {
    row.push(value.replace(/\r$/, ""));
    if (row.some((cell) => cell !== "")) rows.push(row);
  }
  return rows;
}

function slugify(value) {
  return value.toLowerCase().trim().replace(/&/g, "and").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

const records = parseCsv(csvText);
const headers = records.shift();
const requiredColumns = [
  "product_id", "variant_sku", "variant_id", "section", "name",
  "brand", "type", "unit", "price_inr", "price_source", "category",
  "status", "notes", "image_file_name", "sort_order",
];
const columnIndex = new Map(headers.map((header, index) => [header, index]));
const missingColumns = requiredColumns.filter((column) => !columnIndex.has(column));
if (missingColumns.length) throw new Error(`Missing CSV columns: ${missingColumns.join(", ")}`);

const productsBySourceId = new Map();
const variantIds = new Set();
const sections = new Set();
for (const row of records) {
  if (row.length !== headers.length) throw new Error(`Expected ${headers.length} columns; found ${row.length}.`);
  const get = (column) => row[columnIndex.get(column)].trim();
  const sourceId = get("product_id");
  const sortOrder = Number(get("sort_order"));
  if (!/^[A-Z]{2}\d{3,4}$/.test(sourceId) || !Number.isInteger(sortOrder) || sortOrder < 1) {
    throw new Error(`Invalid product ID or sort order in row: ${row.join(",")}`);
  }
  const record = {
    sourceId,
    sortOrder,
    section: get("section"),
    name: get("name"),
    brand: get("brand"),
    type: get("type"),
    sourceCategory: get("category"),
    sourceStatus: get("status"),
    notes: get("notes"),
    imageFileName: get("image_file_name"),
    variants: [],
  };
  if (!record.section || !record.name || !record.sourceStatus) {
    throw new Error(`Missing product details in row: ${row.join(",")}`);
  }
  let product = productsBySourceId.get(sourceId);
  if (!product) {
    product = record;
    productsBySourceId.set(sourceId, product);
  } else if (
    product.sortOrder !== record.sortOrder
    || product.section !== record.section
    || product.name !== record.name
    || product.brand !== record.brand
    || product.sourceCategory !== record.sourceCategory
    || product.sourceStatus !== record.sourceStatus
    || product.notes !== record.notes
    || product.imageFileName !== record.imageFileName
  ) {
    throw new Error(`Inconsistent product data for ${sourceId}.`);
  }

  const variantIdText = get("variant_id");
  const priceText = get("price_inr");
  if (Boolean(variantIdText) !== Boolean(priceText)) {
    throw new Error(`Variant ID and price must both be present or both be empty: ${row.join(",")}`);
  }
  if (variantIdText) {
    const sourceVariantId = Number(variantIdText);
    const price = Number(priceText);
    if (
      !Number.isInteger(sourceVariantId) || !Number.isFinite(price) || price <= 0
      || !get("variant_sku") || !get("unit")
    ) {
      throw new Error(`Invalid variant ID, unit, or price in row: ${row.join(",")}`);
    }
    if (variantIds.has(sourceVariantId)) throw new Error(`Duplicate variant_id: ${sourceVariantId}`);
    variantIds.add(sourceVariantId);
    product.variants.push({
      sourceVariantId,
      variantSku: get("variant_sku"),
      unit: get("unit"),
      price,
      priceSource: get("price_source"),
    });
  }
  sections.add(record.section);
}

const icons = {
  Rice: "🍚", Grains: "🌾", Atta: "🌾", Flour: "🌾", Rava: "🥣", Dal: "🫘",
  Pulses: "🫘", Staples: "🛒", Salt: "🧂", Jaggery: "🍯", Oil: "🫙",
  Ghee: "🧈", Spices: "🌶️", "Dry Fruits": "🥜", Vegetables: "🥬", Pasta: "🍝",
  Sauces: "🥫", Snacks: "🍿", Dairy: "🥛", Bakery: "🍞", Household: "🧹",
  "Personal Care": "🧴", Chips: "🥔",
  "Pulses & Grains": "🌾", "Atta & Flour": "🌾", "Dals & Pulses": "🫘",
  "Sugar, Salt & Jaggery": "🧂", "Oil, Ghee & Dairy Fats": "🫙",
  "Spices & Masala": "🌶️", "Dry Fruits & Nuts": "🥜",
  "Sauces, Noodles & Ready Food": "🍜", Pickles: "🥒",
  "Soap & Personal Care": "🧴", "Oral Care": "🪥", "Tea & Coffee": "☕",
  "Cleaning & Household": "🧹", Disposables: "🥤", "Pooja Needs": "🪔",
  Biscuits: "🍪", "Chocolates & Candy": "🍫", "Snacks & Drinks": "🍿",
  "Dairy & Bakery": "🥛", "Lay's Chips": "🥔",
};
const accents = ["#F0F6EC", "#EEF5EA", "#EAF4EE", "#E7F4F0", "#ECF5F1", "#F8F1E5"];
const categories = [...sections].map((section, index) => ({
  id: 101 + index,
  slug: slugify(section),
  name: section,
  short_name: section,
  icon: icons[section] || "🛍️",
  accent: accents[index % accents.length],
  sort_order: index + 1,
}));
const categoryBySection = new Map(categories.map((category) => [category.name, category.slug]));

function imageFor(product) {
  if (!product.imageFileName) return "";
  if (!/^[A-Za-z0-9_.-]+$/.test(product.imageFileName)) {
    throw new Error(`Invalid image filename for ${product.sourceId}.`);
  }
  const imagePath = path.join(root, "static", "assets", "images", "products", product.imageFileName);
  if (!fs.existsSync(imagePath)) throw new Error(`Missing image file: ${imagePath}`);
  return `static/assets/images/products/${product.imageFileName}`;
}

const products = [...productsBySourceId.values()]
  .sort((a, b) => a.sortOrder - b.sortOrder)
  .map((sourceProduct) => {
    const variants = sourceProduct.variants.map((variant) => ({
      id: 5000 + variant.sourceVariantId,
      source_variant_id: variant.sourceVariantId,
      sku: variant.variantSku,
      unit_label: variant.unit,
      mrp: variant.price,
      selling_price: variant.price,
      stock: null,
      price_source: variant.priceSource,
      is_default: false,
    }));
    const defaultIndex = sourceProduct.variants.findIndex((variant) => variant.unit === "500 g");
    const selectedDefault = defaultIndex >= 0 ? defaultIndex : 0;
    if (variants.length) variants[selectedDefault].is_default = true;
    const defaultVariant = variants[selectedDefault] || null;
    return {
      id: 1000 + sourceProduct.sortOrder,
      sku: sourceProduct.sourceId,
      source_product_id: sourceProduct.sourceId,
      name: sourceProduct.name,
      brand: sourceProduct.brand,
      category_slug: categoryBySection.get(sourceProduct.section),
      source_category: sourceProduct.sourceCategory,
      section: sourceProduct.section,
      type: sourceProduct.type,
      description: "Choose a pack size and price for this item.",
      image_url: imageFor(sourceProduct),
      emoji: icons[sourceProduct.section] || "🛍️",
      unit: defaultVariant ? defaultVariant.unit_label : "",
      mrp: defaultVariant ? defaultVariant.selling_price : 0,
      selling_price: defaultVariant ? defaultVariant.selling_price : 0,
      stock: null,
      is_deal: false,
      is_active: ["Ready", "Check"].includes(sourceProduct.sourceStatus) && variants.length > 0,
      source_status: sourceProduct.sourceStatus,
      source_notes: sourceProduct.notes,
      keywords: [sourceProduct.sourceId, sourceProduct.name, sourceProduct.brand, sourceProduct.type, sourceProduct.section, sourceProduct.sourceCategory].join(" "),
      variants,
    };
  });

const originalText = fs.readFileSync(catalogPath, "utf8");
const originalMatch = originalText.match(/window\.DT_CATALOG\s*=\s*(\{[\s\S]*\});?\s*$/);
if (!originalMatch) throw new Error("Could not read the existing catalog object.");
const originalCatalog = JSON.parse(originalMatch[1]);
const version = `catalog-${records.length}-${crypto.createHash("sha256").update(csvText).digest("hex").slice(0, 12)}`;
const catalog = {
  version,
  categories,
  products,
  coupons: originalCatalog.coupons || [],
};
fs.writeFileSync(catalogPath, `window.DT_CATALOG = ${JSON.stringify(catalog)};\n`);
console.log(`Built ${products.length} products, ${variantIds.size} variants, ${categories.length} sections (${version}).`);
