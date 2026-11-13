import { bindMember } from "@/features/bind-route";
import { runRounds } from "@/features/rounds/server";

export const POST = bindMember(runRounds);
