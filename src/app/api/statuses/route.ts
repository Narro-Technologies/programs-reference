import { bindMember } from "@/features/bind-route";
import { runStatuses } from "@/features/statuses/server";

export const POST = bindMember(runStatuses);
