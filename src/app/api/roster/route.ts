import { bindMember } from "@/features/bind-route";
import { runRoster } from "@/features/roster/server";

export const POST = bindMember(runRoster);
