import AsyncStorage from "@react-native-async-storage/async-storage";
import { and, asc, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/expo-sqlite";
import { migrate } from "drizzle-orm/expo-sqlite/migrator";
import { openDatabaseSync } from "expo-sqlite";

import { migrations } from "./migrations";
import * as schema from "./schema";

export const sqlite = openDatabaseSync("vitrine-facil.db");
export const db = drizzle(sqlite, { schema });

const id = (prefix: string) => `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const now = () => new Date().toISOString();

const seedProducts = [
  ["Vestido midi floral", "Roupas", 129.9, 64.9, 3, 4, "Azul", "M"],
  ["Vestido tubinho preto", "Roupas", 119.9, 58, 7, 3, "Preto", "G"],
  ["Blusa canelada", "Roupas", 69.9, 31, 12, 4, "Rosa", "M"],
  ["Calça wide leg", "Roupas", 149.9, 78, 5, 3, "Jeans", "42"],
  ["Cropped alça fina", "Roupas", 49.9, 21, 9, 4, "Branco", "P"],
  ["Saia midi plissada", "Roupas", 99.9, 45, 2, 3, "Verde", "M"],
  ["Conjunto alfaiataria", "Roupas", 189.9, 97, 4, 2, "Bege", "G"],
  ["Tênis casual branco", "Calçados", 179.9, 92, 8, 3, "Branco", "37"],
  ["Sandália rasteira", "Calçados", 79.9, 35, 6, 3, "Caramelo", "36"],
  ["Bota cano curto", "Calçados", 229.9, 128, 1, 2, "Preto", "38"],
  ["Mule confortável", "Calçados", 139.9, 66, 5, 3, "Nude", "37"],
  ["Bolsa tiracolo", "Bolsas", 89.9, 38, 2, 3, "Caramelo", undefined],
  ["Bolsa tote grande", "Bolsas", 159.9, 78, 10, 3, "Preto", undefined],
  ["Clutch festa", "Bolsas", 69.9, 29, 4, 2, "Dourado", undefined],
  ["Mochila urbana", "Bolsas", 129.9, 64, 6, 3, "Verde", undefined],
  ["Carteira compacta", "Bolsas", 39.9, 16, 15, 4, "Vermelho", undefined],
  ["Cinto fivela dourada", "Acessórios", 49.9, 20, 8, 3, "Marrom", "M"],
  ["Brinco argola", "Acessórios", 29.9, 9, 21, 5, "Dourado", undefined],
  ["Colar ponto de luz", "Acessórios", 39.9, 14, 11, 3, "Prata", undefined],
  ["Óculos de sol", "Acessórios", 59.9, 25, 3, 3, "Preto", undefined],
  ["Lenço estampado", "Acessórios", 34.9, 12, 14, 4, "Colorido", undefined],
  ["Necessaire", "Variedades", 44.9, 19, 8, 3, "Rosa", undefined],
  ["Vela aromática", "Variedades", 35.9, 15, 10, 3, "Baunilha", undefined],
  ["Garrafa térmica", "Variedades", 79.9, 38, 5, 2, "Lilás", undefined],
  ["Caderno pontilhado", "Variedades", 32.9, 13, 18, 5, "Azul", undefined],
  ["Kit presilhas", "Variedades", 24.9, 8, 24, 5, "Colorido", undefined],
] as const;

export async function seedDatabase() {
  const existing = await db.select({ id: schema.users.id }).from(schema.users).limit(1);
  if (existing.length) return;

  const userId = "user-demo";
  const storeId = "store-demo";
  const created = now();
  await db.insert(schema.users).values({
    id: userId,
    name: "Maria Oliveira",
    email: "demo@vitrinefacil.app",
    createdAt: created,
  });
  await db
    .insert(schema.stores)
    .values({ id: storeId, ownerId: userId, name: "Vitrine da Maria", createdAt: created });
  await db
    .insert(schema.storeMembers)
    .values({ id: "member-demo", storeId, userId, role: "owner" });

  const productRows = seedProducts.map((product, index) => ({
    id: `product-demo-${index + 1}`,
    storeId,
    name: product[0],
    category: product[1],
    price: product[2],
    cost: product[3],
    stock: product[4],
    lowStockAt: product[5],
    color: product[6],
    size: product[7],
    createdAt: created,
  }));
  await db.insert(schema.products).values(productRows);

  const payments = ["Pix", "Cartão", "Dinheiro", "Pix", "Cartão"];
  const saleRows = Array.from({ length: 18 }, (_, index) => {
    const product = productRows[(index * 3) % productRows.length];
    const quantity = (index % 3) + 1;
    const date = new Date(Date.now() - index * 86400000).toISOString();
    return {
      id: `sale-demo-${index + 1}`,
      storeId,
      userId,
      total: product.price * quantity,
      payment: payments[index % payments.length],
      date,
      productId: product.id,
      quantity,
      unitPrice: product.price,
    };
  });
  await db.insert(schema.sales).values(
    saleRows.map(({ id, storeId, userId, total, payment, date }) => ({
      id,
      storeId,
      userId,
      total,
      payment,
      date,
    })),
  );
  await db.insert(schema.saleItems).values(
    saleRows.map(({ id, productId, quantity, unitPrice, total }) => ({
      id: `item-${id}`,
      saleId: id,
      productId,
      quantity,
      unitPrice,
      total,
    })),
  );

  const entries = Array.from({ length: 28 }, (_, index) => ({
    id: `entry-demo-${index + 1}`,
    storeId,
    userId,
    type: index % 4 === 0 ? "expense" : "income",
    description:
      index % 4 === 0
        ? ["Compra de mercadorias", "Embalagens", "Taxa da maquininha"][index % 3]
        : `Venda #${String(index + 1).padStart(3, "0")}`,
    amount: index % 4 === 0 ? [180, 65, 32][index % 3] : 39.9 + (index % 6) * 20,
    date: new Date(Date.now() - index * 86400000).toISOString(),
  }));
  await db.insert(schema.financeEntries).values(entries);
}

export async function initializeDatabase() {
  await migrate(db, migrations);
  await seedDatabase();
}

export async function loadStoreData(storeId: string) {
  const [productRows, saleRows, itemRows, entryRows] = await Promise.all([
    db
      .select()
      .from(schema.products)
      .where(eq(schema.products.storeId, storeId))
      .orderBy(asc(schema.products.createdAt)),
    db
      .select()
      .from(schema.sales)
      .where(eq(schema.sales.storeId, storeId))
      .orderBy(asc(schema.sales.date)),
    db.select().from(schema.saleItems),
    db
      .select()
      .from(schema.financeEntries)
      .where(eq(schema.financeEntries.storeId, storeId))
      .orderBy(asc(schema.financeEntries.date)),
  ]);
  const products = productRows.map(
    ({ storeId: _storeId, createdAt: _createdAt, ...product }) => product,
  );
  const sales = saleRows.map((sale) => {
    const item = itemRows.find((row) => row.saleId === sale.id);
    return {
      id: sale.id,
      productId: item?.productId ?? "",
      quantity: item?.quantity ?? 1,
      total: sale.total,
      payment: sale.payment,
      date: sale.date,
    };
  });
  const entries = entryRows.map(({ storeId: _storeId, userId: _userId, ...entry }) => ({
    ...entry,
    type: entry.type as "income" | "expense",
  }));
  return { products, sales, entries };
}

export async function loadUsersAndStores() {
  const [userRows, storeRows] = await Promise.all([
    db.select().from(schema.users),
    db.select().from(schema.stores),
  ]);
  return {
    users: userRows,
    stores: storeRows.map((store) => ({ id: store.id, userId: store.ownerId, name: store.name })),
  };
}

export async function removeProduct(productId: string) {
  await db.delete(schema.products).where(eq(schema.products.id, productId));
}

export async function insertProduct(
  storeId: string,
  product: Omit<import("../store/AppStore").Product, "id">,
) {
  const row = { id: id("product"), storeId, ...product, createdAt: now() };
  await db.insert(schema.products).values(row);
  return row;
}

export async function insertSale(
  storeId: string,
  userId: string,
  sale: Omit<import("../store/AppStore").Sale, "id" | "date">,
) {
  const saleId = id("sale");
  const date = now();
  await db
    .insert(schema.sales)
    .values({ id: saleId, storeId, userId, total: sale.total, payment: sale.payment, date });
  await db.insert(schema.saleItems).values({
    id: id("item"),
    saleId,
    productId: sale.productId,
    quantity: sale.quantity,
    unitPrice: sale.total / sale.quantity,
    total: sale.total,
  });
  await db.insert(schema.financeEntries).values({
    id: id("entry"),
    storeId,
    userId,
    type: "income",
    description: "Venda registrada",
    amount: sale.total,
    date,
  });
  const product = await db
    .select()
    .from(schema.products)
    .where(eq(schema.products.id, sale.productId))
    .limit(1);
  if (product[0])
    await db
      .update(schema.products)
      .set({ stock: Math.max(0, product[0].stock - sale.quantity) })
      .where(eq(schema.products.id, sale.productId));
  return { id: saleId, ...sale, date };
}

export async function insertFinanceEntry(
  storeId: string,
  userId: string,
  entry: Omit<import("../store/AppStore").FinanceEntry, "id" | "date">,
) {
  const row = { id: id("entry"), storeId, userId, ...entry, date: now() };
  await db.insert(schema.financeEntries).values(row);
  return row;
}

export { and, AsyncStorage };
