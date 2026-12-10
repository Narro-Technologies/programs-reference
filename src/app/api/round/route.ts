import { bindMember } from "@/features/bind-route";
import { runRound } from "@/features/round/server";

export const POST = bindMember(runRound);
