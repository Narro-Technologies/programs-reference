import { bindMember } from "@/features/bind-route";
import { runOnboarding } from "@/features/onboarding/server";

export const POST = bindMember(runOnboarding);
