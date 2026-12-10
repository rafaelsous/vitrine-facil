export const migrations = {
  journal: {
    version: "1",
    dialect: "sqlite",
    entries: [
      {
        idx: 0,
        version: "1",
        when: 1765065600000,
        tag: "0000_simple_firelord",
        breakpoints: true,
      },
    ],
  },
  migrations: {
    m0000: `CREATE TABLE IF NOT EXISTS users (id text PRIMARY KEY NOT NULL, name text NOT NULL, email text NOT NULL UNIQUE, created_at text NOT NULL)
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS stores (id text PRIMARY KEY NOT NULL, owner_id text NOT NULL REFERENCES users(id), name text NOT NULL, created_at text NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS store_members (id text PRIMARY KEY NOT NULL, store_id text NOT NULL REFERENCES stores(id), user_id text NOT NULL REFERENCES users(id), role text DEFAULT 'owner' NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS products (id text PRIMARY KEY NOT NULL, store_id text NOT NULL REFERENCES stores(id), name text NOT NULL, category text NOT NULL, price real NOT NULL, cost real NOT NULL, stock integer DEFAULT 0 NOT NULL, low_stock_at integer DEFAULT 3 NOT NULL, color text, size text, created_at text NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS sales (id text PRIMARY KEY NOT NULL, store_id text NOT NULL REFERENCES stores(id), user_id text NOT NULL REFERENCES users(id), total real NOT NULL, payment text NOT NULL, date text NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS sale_items (id text PRIMARY KEY NOT NULL, sale_id text NOT NULL REFERENCES sales(id), product_id text NOT NULL REFERENCES products(id), quantity integer NOT NULL, unit_price real NOT NULL, total real NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS finance_entries (id text PRIMARY KEY NOT NULL, store_id text NOT NULL REFERENCES stores(id), user_id text NOT NULL REFERENCES users(id), type text NOT NULL, description text NOT NULL, amount real NOT NULL, date text NOT NULL);`,
  },
};
