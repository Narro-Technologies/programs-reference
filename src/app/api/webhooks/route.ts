import { bindKey } from "@/features/bind-route";
import { runWebhooks } from "@/features/webhooks/server";

export const POST = bindKey(runWebhooks);
