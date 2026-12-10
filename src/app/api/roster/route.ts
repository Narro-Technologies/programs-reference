import { bindKey } from "@/features/bind-route";
import { runRoster } from "@/features/roster/server";

export const POST = bindKey(runRoster);
