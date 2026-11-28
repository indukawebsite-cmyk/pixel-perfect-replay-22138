import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { requireAdminResult, salesFiltersSchema, salesReportSchema } from "@/lib/admin/sales";

export const getSalesReport = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => salesFiltersSchema.parse(input))
  .handler(async ({ context, data }) => {
    const role = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
    requireAdminResult(role.data, role.error);
    const report = await context.supabase.rpc("admin_sales_report", {
      ...(data.customerId ? { p_customer_id: data.customerId } : {}),
      ...(data.dateFrom ? { p_date_from: data.dateFrom } : {}),
      ...(data.dateTo ? { p_date_to: data.dateTo } : {}),
      ...(data.status ? { p_status: data.status } : {}),
      ...(data.method ? { p_method: data.method } : {}),
      p_page: data.page, p_customer_page: data.customerPage,
    });
    if (report.error) throw new Error("Could not load customer and sales records.");
    return salesReportSchema.parse(report.data);
  });