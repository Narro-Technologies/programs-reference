import { bindMember } from "@/features/bind-route";
import { runDeliverables } from "@/features/deliverables/server";

export const POST = bindMember(runDeliverables);
