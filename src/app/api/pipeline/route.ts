import { bindMember } from "@/features/bind-route";
import { runPipeline } from "@/features/pipeline/server";

export const POST = bindMember(runPipeline);
