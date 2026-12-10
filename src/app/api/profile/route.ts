import { bindMember } from "@/features/bind-route";
import { runProfile } from "@/features/profile/server";

export const POST = bindMember(runProfile);
