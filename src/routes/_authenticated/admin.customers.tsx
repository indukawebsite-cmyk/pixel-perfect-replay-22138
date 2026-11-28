import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { queryOptions, useSuspenseQuery } from "@tanstack/react-query";
import { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AdminHeader, Field, inputClass } from "@/components/admin/AdminUi";
import { authHead } from "@/components/auth/AuthShell";
import { formatPrice } from "@/lib/catalog";
import { getSalesReport } from "@/lib/admin/sales.functions";
import { emptySalesFilters, salesFiltersSchema, SALES_STATUSES, type SalesFilters } from "@/lib/admin/sales";

const reportOptions = (filters: SalesFilters) => queryOptions({ queryKey: ["admin", "customers-sales", filters], queryFn: () => getSalesReport({ data: filters }), staleTime: 30000 });
export const Route = createFileRoute("/_authenticated/admin/customers")({
  staticData: { sitemap: false },
  head: () => authHead("Customers & Sales", "Customer accounts, purchase histories and sales for INDUKA administrators."),
  validateSearch: (input) => { const parsed = salesFiltersSchema.safeParse(input); return parsed.success ? parsed.data : emptySalesFilters; },
  loaderDeps: ({ search }) => search,
  loader: ({ context, deps }) => context.queryClient.ensureQueryData(reportOptions(deps)),
  pendingComponent: () => <p role="status">Loading customers and sales…</p>,
  errorComponent: () => <p role="alert">Customer and sales records could not be loaded. Please check your admin access and try again.</p>,
  component: CustomersSales,
});

function CustomersSales() {
  const filters = Route.useSearch();
  const navigate = useNavigate();
  const { data } = useSuspenseQuery(reportOptions(filters));
  const [error, setError] = useState("");
  const change = (next: SalesFilters) => { void navigate({ to: "/admin/customers", search: next }); };
  const date = (value: string) => new Date(value).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata" });
  const s = data.stats;
  const stats = [
    ["Registered customers", s.customers], ["Active accounts", s.activeCustomers], ["New registrations", s.newRegistrations],
    ["Total orders", s.orders], ["Successful sales", s.successfulSales], ["Sales value", formatPrice(s.salesValue)],
    ["Captured Razorpay payments", s.razorpayPayments], ["COD orders", s.codOrders], ["Pending orders", s.pendingOrders], ["Cancelled orders", s.cancelledOrders], ["Refunded orders", s.refundedOrders],
  ];
  return <>
    <AdminHeader eyebrow="Customer overview" title="Customers & Sales" />
    <form key={JSON.stringify(filters)} className="mb-8 grid gap-4 sm:grid-cols-2 xl:grid-cols-5" onSubmit={(event) => {
      event.preventDefault(); const form = new FormData(event.currentTarget);
      const parsed = salesFiltersSchema.safeParse({ ...filters, dateFrom: form.get("from") || null, dateTo: form.get("to") || null, status: form.get("status") || null, method: form.get("method") || null, customerId: form.get("customer") || null, page: 0 });
      if (!parsed.success) { setError(parsed.error.issues[0]?.message ?? "Check filters."); return; }
      setError(""); change(parsed.data);
    }}>
      <Field label="From date"><input className={inputClass} name="from" type="date" defaultValue={filters.dateFrom ?? ""} /></Field>
      <Field label="To date"><input className={inputClass} name="to" type="date" defaultValue={filters.dateTo ?? ""} /></Field>
      <Field label="Order status"><select className={inputClass} name="status" defaultValue={filters.status ?? ""}><option value="">All statuses</option>{SALES_STATUSES.map((status) => <option key={status} value={status}>{status}</option>)}</select></Field>
      <Field label="Payment method"><select className={inputClass} name="method" defaultValue={filters.method ?? ""}><option value="">All methods</option><option value="razorpay">Razorpay</option><option value="cod">COD</option><option value="unknown">Not established</option></select></Field>
      <Field label="Customer"><select className={inputClass} name="customer" defaultValue={filters.customerId ?? ""}><option value="">All customers</option>{data.customer && !data.customers.some((c) => c.id === data.customer?.id) && <option value={data.customer.id}>{data.customer.full_name || data.customer.email}</option>}{data.customers.map((customer) => <option key={customer.id} value={customer.id}>{customer.full_name || customer.email || customer.id}</option>)}</select></Field>
      <div className="flex flex-wrap gap-3 sm:col-span-2 xl:col-span-5"><Button variant="lux" type="submit">Apply filters</Button><Button variant="luxOutline" type="button" onClick={() => change(emptySalesFilters)}>Clear filters</Button></div>
      {error && <p role="alert" className="text-sm text-destructive sm:col-span-2 xl:col-span-5">{error}</p>}
    </form>
    <div className="grid grid-cols-2 gap-px bg-border lg:grid-cols-3">{stats.map(([label,value]) => <div key={label} className="min-w-0 bg-card p-4 sm:p-6"><p className="text-xs leading-relaxed text-muted-foreground">{label}</p><p className="mt-3 break-words font-display text-2xl sm:text-3xl">{value}</p></div>)}</div>
    <p className="mt-4 text-xs leading-relaxed text-muted-foreground">Active accounts are not banned or deleted. Successful sales exclude cancellations and processed refunds, and include captured prepaid payments or delivered COD orders. Dates use India Standard Time; new registrations use the selected date range.</p>
    <section className="mt-12">
      <h2 className="text-2xl">Customers</h2>
      <div className="mt-5 divide-y divide-border border-y border-border">{data.customers.map((customer) => <div key={customer.id} className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between"><div className="min-w-0 text-sm"><p className="font-medium">{customer.full_name || "Name not provided"}</p><p className="break-all text-muted-foreground">{customer.email || "Email not provided"}</p><p className="mt-1 text-xs text-muted-foreground">Registered {date(customer.registered_at)} · {customer.active ? "Active" : "Unavailable"} · {customer.verified_phone ? `Verified mobile ${customer.verified_phone}` : "No verified mobile"}</p></div><Button variant="luxOutline" size="sm" onClick={() => change({ ...filters, customerId: customer.id, page: 0 })}>Purchase history</Button></div>)}{!data.customers.length && <p className="py-6 text-sm text-muted-foreground">No customers registered.</p>}</div>
      <Pagination page={filters.customerPage} count={s.customers} label="customers" onChange={(customerPage) => change({ ...filters, customerPage })} />
    </section>
    {data.customer && <section className="mt-12 border-y border-border py-6"><h2 className="text-2xl">{data.customer.full_name || "Customer"}</h2><p className="mt-3 break-all text-sm">{data.customer.email} {data.customer.verified_phone && `· ${data.customer.verified_phone}`}</p><p className="mt-2 text-sm text-muted-foreground">{data.customer.totalOrders} lifetime orders · {formatPrice(data.customer.purchaseValue)} successful purchase value</p></section>}
    <section className="mt-12"><h2 className="text-2xl">{data.customer ? "Customer orders" : "Orders"}</h2>
      <div className="mt-5 divide-y divide-border border-y border-border">{data.orders.map((order) => <article key={order.id} className="space-y-3 py-5 text-sm"><div className="flex flex-wrap justify-between gap-2"><Link to="/admin/orders/$orderId" params={{ orderId: order.id }} className="font-medium underline underline-offset-4">{order.order_number}</Link><span>{formatPrice(order.total)} · {order.status}</span></div><p className="text-xs text-muted-foreground">{date(order.created_at)} · {order.customerName || "Customer"} · {order.method === "unknown" ? "Payment method not established" : order.method === "cod" ? "COD" : "Razorpay"}</p><ul className="space-y-1">{order.items.map((item,index) => <li key={index}>{item.name} × {item.quantity}{item.variantId && ` · ${item.variant || item.variantId}`}</li>)}</ul><p className="text-xs text-muted-foreground">Payment: {order.payments.map((payment) => payment.status).join(", ") || "No payment record"}</p>{order.cancellations.map((request,index) => <p key={index} className="text-xs">Cancellation: {request.status}</p>)}{order.returns.map((request,index) => <p key={index} className="text-xs">Return: {request.status}</p>)}{order.refunds.map((refund,index) => <p key={index} className="text-xs">{refund.kind} refund: {refund.status} · {formatPrice(refund.amount)}</p>)}</article>)}{!data.orders.length && <p className="py-6 text-sm text-muted-foreground">No orders match these filters.</p>}</div>
      <Pagination page={filters.page} count={s.orders} label="orders" onChange={(page) => change({ ...filters, page })} />
    </section>
  </>;
}

function Pagination({ page, count, label, onChange }: { page: number; count: number; label: string; onChange: (page: number) => void }) {
  return <div className="mt-5 flex items-center justify-between gap-3"><span className="text-xs text-muted-foreground">{count} {label} · Page {page+1}</span><div className="flex gap-2"><Button variant="luxOutline" size="icon" aria-label={`Previous ${label}`} title={`Previous ${label}`} disabled={page===0} onClick={() => onChange(page-1)}><ChevronLeft /></Button><Button variant="luxOutline" size="icon" aria-label={`Next ${label}`} title={`Next ${label}`} disabled={(page+1)*25>=count} onClick={() => onChange(page+1)}><ChevronRight /></Button></div></div>;
}