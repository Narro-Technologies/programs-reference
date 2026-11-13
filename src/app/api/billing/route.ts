import { bindKey } from "@/features/bind-route";
import { runBilling } from "@/features/billing/server";

export const POST = bindKey((action) => runBilling(action));
