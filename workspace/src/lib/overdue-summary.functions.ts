import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { overdueFigures } from "./overdue-summary";
import { writeOverdueSummary } from "./overdue-summary.server";

export const summariseOverdue = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => overdueFigures.parse(d))
  .handler(async ({ data, context }) => {
    const staff = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "staff" });
    if (staff.error || !staff.data) throw new Error("FORBIDDEN: Only staff can read this summary");
    return { text: await writeOverdueSummary(data) };
  });
