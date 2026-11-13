import { bindMember } from "@/features/bind-route";
import { runNetwork } from "@/features/network/server";

export const POST = bindMember(runNetwork);
