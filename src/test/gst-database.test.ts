// Execute the actual migration in isolated PostgreSQL, never the live database.
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const db = new PGlite();
beforeAll(async () => {
  await db.exec(`CREATE TABLE products(id uuid PRIMARY KEY,material text,category text,price numeric);
    CREATE TABLE orders(id uuid PRIMARY KEY,subtotal numeric,discount numeric,shipping numeric,total numeric,status text);
    CREATE TABLE order_items(id uuid PRIMARY KEY,order_id uuid,product_id uuid,variant_id uuid,purchase_price numeric,quantity integer,product_name text);
    INSERT INTO orders VALUES ('00000000-0000-4000-8000-000000000001',1030,0,0,1030,'cancelled');`);
  const sql = readFileSync("drizzle/migrations/0012_inclusive_gst_tax_snapshots.sql", "utf8");
  const ids = sql.match(/ARRAY\[([^\]]+)\]::uuid\[\]/)?.[1];
  if (!ids) throw new Error("Migration scope missing");
  await db.exec(`INSERT INTO products SELECT unnest(ARRAY[${ids}]::uuid[]),'925 Sterling Silver','pendants',1030;`);
  await db.exec(sql);
}, 30000);
afterAll(async () => { await db.close(); });

describe("HSN and tax snapshot database safeguards", () => {
  it("sets all 20 scoped silver products to HSN 711311/rate 3 without changing price", async () => {
    const result = await db.query("SELECT hsn_code,gst_rate,price FROM products");
    expect(result.rows).toHaveLength(20);
    for (const row of result.rows) expect(row).toMatchObject({ hsn_code: "711311", gst_rate: "3.00", price: "1030" });
  });
  it("automatically defaults HSN and 3% only for new silver jewellery", async () => {
    const result = await db.query("INSERT INTO products(id,material,category,price) VALUES ('00000000-0000-4000-8000-000000000002','925 Sterling Silver','earrings',1030) RETURNING hsn_code,gst_rate,tax_category");
    expect(result.rows[0]).toEqual({ hsn_code: "711311", gst_rate: "3.00", tax_category: "silver_jewellery" });
  });
  it("does not overwrite unrelated product HSN/rate", async () => {
    const result = await db.query("INSERT INTO products(id,material,category,price,hsn_code,gst_rate,tax_category) VALUES ('00000000-0000-4000-8000-000000000003','Paper','stationery',10,'482010',12,'other') RETURNING hsn_code,gst_rate");
    expect(result.rows[0]).toEqual({ hsn_code: "482010", gst_rate: "12.00" });
  });
  it("rejects missing HSN on an applicable product even outside the admin form", async () => {
    await expect(db.query("UPDATE products SET hsn_code=NULL WHERE id='00000000-0000-4000-8000-000000000002'")).rejects.toThrow("HSN 711311");
  });
  it("leaves historical totals and snapshots unchanged and prevents backfilling guessed tax", async () => {
    const result = await db.query("SELECT total,status,tax_snapshot FROM orders WHERE id='00000000-0000-4000-8000-000000000001'");
    expect(result.rows[0]).toEqual({ total: "1030", status: "cancelled", tax_snapshot: null });
    await expect(db.query("UPDATE orders SET tax_snapshot='{}' WHERE id='00000000-0000-4000-8000-000000000001'")).rejects.toThrow("Historical orders");
  });
  it("rejects snapshot mutations but permits repeated payment/cancellation status processing", async () => {
    const snapshot = { version: 1, deliveryStateCode: "09", totals: { payablePaise: 103000 } };
    await db.query("INSERT INTO orders(id,subtotal,discount,shipping,total,status,delivery_state_code,gst_type,taxable_value,cgst_amount,sgst_amount,igst_amount,tax_snapshot) VALUES ('00000000-0000-4000-8000-000000000004',1030,0,0,1030,'pending','09','intrastate',1000,15,15,0,$1)", [JSON.stringify(snapshot)]);
    await db.exec("UPDATE orders SET status='confirmed' WHERE id='00000000-0000-4000-8000-000000000004'; UPDATE orders SET status='confirmed' WHERE id='00000000-0000-4000-8000-000000000004'; UPDATE orders SET status='cancelled' WHERE id='00000000-0000-4000-8000-000000000004';");
    expect((await db.query("SELECT total,tax_snapshot FROM orders WHERE id='00000000-0000-4000-8000-000000000004'")).rows[0]).toEqual({ total: "1030", tax_snapshot: snapshot });
    await expect(db.query("UPDATE orders SET total=1060 WHERE id='00000000-0000-4000-8000-000000000004'")).rejects.toThrow("immutable");
  });
  it("prevents recorded item tax and HSN mutations", async () => {
    await db.exec("INSERT INTO order_items(id,product_name,purchase_price,quantity,hsn_code,tax_snapshot) VALUES ('00000000-0000-4000-8000-000000000005','Fixture',1030,1,'711311','{\"hsnCode\":\"711311\"}');");
    await expect(db.query("UPDATE order_items SET hsn_code='123456' WHERE id='00000000-0000-4000-8000-000000000005'")).rejects.toThrow("immutable");
  });
});