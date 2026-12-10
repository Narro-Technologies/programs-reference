import { bindMember } from "@/features/bind-route";
import { runSandbox } from "@/features/sandbox/server";

export const POST = bindMember(runSandbox);
