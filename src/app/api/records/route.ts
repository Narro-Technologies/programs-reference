import { bindMember } from "@/features/bind-route";
import { runRecords } from "@/features/records/server";

export const POST = bindMember(runRecords);
