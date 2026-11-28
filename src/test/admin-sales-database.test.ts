import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const db = new PGlite();
const customer = "00000000-0000-4000-8000-000000000002";
beforeAll(async () => {
  await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated;
    CREATE SCHEMA auth;
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('test.uid',true),'')::uuid $$;
    CREATE FUNCTION has_role(uuid,text) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT $1='00000000-0000-4000-8000-000000000001'::uuid AND $2='admin' $$;
    CREATE TABLE auth.users(id uuid,email text,phone text,phone_confirmed_at timestamptz,created_at timestamptz,banned_until timestamptz,deleted_at timestamptz);
    CREATE TABLE customers(id uuid,user_id uuid,full_name text);
    CREATE TABLE orders(id uuid,customer_id uuid,order_number text,created_at timestamptz,total numeric,status text,coupon_payment_method text,stock_deducted boolean);
    CREATE TABLE payments(id uuid,order_id uuid,razorpay_order_id text,status text,amount numeric,created_at timestamptz);
    CREATE TABLE refunds(order_id uuid,status text,kind text,amount numeric);
    CREATE TABLE order_items(order_id uuid,product_name text,quantity integer,variant_id uuid);
    CREATE TABLE product_variants(id uuid,size text,colour text);
    CREATE TABLE cancellation_requests(order_id uuid,status text);
    CREATE TABLE return_requests(order_id uuid,status text);
    INSERT INTO auth.users VALUES ('${customer}','fixture@example.com','+919876543210',null,'2026-11-28T00:00:00Z',null,null);
    INSERT INTO customers VALUES ('${customer}','${customer}','Fixture customer');
    INSERT INTO orders VALUES
    ('00000000-0000-4000-8000-000000000010','${customer}','FIX-1','2026-11-27T19:00:00Z',5899,'confirmed',null,true),
    ('00000000-0000-4000-8000-000000000011','${customer}','FIX-2','2026-11-28T08:00:00Z',4799,'delivered','cod',true),
    ('00000000-0000-4000-8000-000000000012','${customer}','FIX-3','2026-11-28T09:00:00Z',3999,'cancelled','razorpay',true),
    ('00000000-0000-4000-8000-000000000013','${customer}','FIX-4','2026-11-28T10:00:00Z',1000,'pending',null,false);
    INSERT INTO payments VALUES ('00000000-0000-4000-8000-000000000020','00000000-0000-4000-8000-000000000010','order_fixture','captured',5899,now());
    INSERT INTO order_items VALUES ('00000000-0000-4000-8000-000000000010','Jaguar Noir',1,null);
    GRANT USAGE ON SCHEMA public,auth TO authenticated,anon;
    GRANT SELECT ON ALL TABLES IN SCHEMA public TO authenticated;`);
  await db.exec(readFileSync("drizzle/migrations/0013_admin_customers_sales_readonly.sql", "utf8"));
}, 30000);
afterAll(async () => { await db.close(); });

const admin = async () => { await db.exec("SET ROLE authenticated; SELECT set_config('test.uid','00000000-0000-4000-8000-000000000001',false)"); };
describe("Read-only Customers & Sales database security", () => {
  it("refuses anonymous execution", async () => {
    await db.exec("SET ROLE anon");
    await expect(db.query("SELECT admin_sales_report()" )).rejects.toThrow("permission denied");
  });
  it("refuses an ordinary customer, including direct RPC access", async () => {
    await db.exec(`SET ROLE authenticated; SELECT set_config('test.uid','${customer}',false)`);
    await expect(db.query("SELECT admin_sales_report()" )).rejects.toThrow("Forbidden");
    await expect(db.query("SELECT * FROM admin_customer_identities()" )).rejects.toThrow("Forbidden");
  });
  it("reports complete sales totals and never treats pending COD as collected revenue", async () => {
    await admin();
    const row = (await db.query<{ report: { stats: Record<string,number>; customers: { verified_phone: string | null }[] } }>("SELECT admin_sales_report() AS report")).rows[0];
    expect(row?.report.stats).toMatchObject({ customers: 1,activeCustomers: 1,orders: 4,successfulSales: 2,salesValue: 10698,razorpayPayments: 1,codOrders: 1,pendingOrders: 1,cancelledOrders: 1 });
    expect(row?.report.customers[0]?.verified_phone).toBeNull();
  });
  it("includes early-morning IST orders in the selected calendar date", async () => {
    await admin();
    const row = (await db.query<{ report: { stats: { orders: number } } }>("SELECT admin_sales_report(p_date_from=>'2026-11-28',p_date_to=>'2026-11-28') AS report")).rows[0];
    expect(row?.report.stats.orders).toBe(4);
  });
  it("returns customer history with stored product quantities and exact order values", async () => {
    await admin();
    const row = (await db.query<{ report: { customer: { totalOrders: number; purchaseValue: number }; orders: { order_number:string;items:{ name:string;quantity:number }[] }[] } }>(`SELECT admin_sales_report(p_customer_id=>'${customer}') AS report`)).rows[0];
    expect(row?.report.customer).toMatchObject({ totalOrders:4,purchaseValue:10698 });
    expect(row?.report.orders.find((order) => order.order_number==='FIX-1')?.items[0]).toMatchObject({ name:'Jaguar Noir',quantity:1 });
  });
  it("only reports verified phones and excludes banned accounts from active counts", async () => {
    await db.exec(`RESET ROLE; UPDATE auth.users SET phone_confirmed_at=now(),banned_until=now()+interval '1 day' WHERE id='${customer}';`);
    await admin();
    const row = (await db.query<{ report: { stats:{ activeCustomers:number };customers:{ verified_phone:string }[] } }>("SELECT admin_sales_report() AS report")).rows[0];
    expect(row?.report.stats.activeCustomers).toBe(0);
    expect(row?.report.customers[0]?.verified_phone).toBe('+919876543210');
  });
});