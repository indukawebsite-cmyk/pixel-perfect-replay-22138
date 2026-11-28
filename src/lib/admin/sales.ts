import { z } from "zod";

export const SALES_STATUSES = ["pending", "confirmed", "processing", "shipped", "delivered", "cancelled", "refunded"] as const;
export const salesFiltersSchema = z.object({
  customerId: z.string().uuid().nullable().default(null),
  dateFrom: z.string().date().nullable().default(null),
  dateTo: z.string().date().nullable().default(null),
  status: z.enum(SALES_STATUSES).nullable().default(null),
  method: z.enum(["razorpay", "cod", "unknown"]).nullable().default(null),
  page: z.coerce.number().int().min(0).max(100000).default(0),
  customerPage: z.coerce.number().int().min(0).max(100000).default(0),
}).refine((value) => !value.dateFrom || !value.dateTo || value.dateFrom <= value.dateTo, "Start date must not follow end date.");
export type SalesFilters = z.infer<typeof salesFiltersSchema>;
export const emptySalesFilters: SalesFilters = salesFiltersSchema.parse({});
const person = z.object({ id: z.string(), user_id: z.string(), full_name: z.string().nullable(), email: z.string().nullable(), verified_phone: z.string().nullable(), registered_at: z.string(), active: z.boolean() });
const state = z.object({ status: z.string() });
export const salesReportSchema = z.object({
  stats: z.object({ customers: z.number(), activeCustomers: z.number(), newRegistrations: z.number(), orders: z.number(), successfulSales: z.number(), salesValue: z.number(), razorpayPayments: z.number(), codOrders: z.number(), pendingOrders: z.number(), cancelledOrders: z.number(), refundedOrders: z.number() }),
  customers: z.array(person),
  customer: person.extend({ totalOrders: z.number(), purchaseValue: z.number() }).nullable(),
  orders: z.array(z.object({ id: z.string(), customer_id: z.string(), order_number: z.string(), created_at: z.string(), total: z.number(), status: z.string(), method: z.string(), customerName: z.string().nullable(), items: z.array(z.object({ name: z.string(), quantity: z.number(), variantId: z.string().nullable(), variant: z.string() })), payments: z.array(state.extend({ amount: z.number() })), refunds: z.array(state.extend({ kind: z.string(), amount: z.number() })), cancellations: z.array(state), returns: z.array(state) })),
});

export function requireAdminResult(value: boolean | null, error: unknown) {
  if (error || value !== true) throw new Error("Forbidden");
}