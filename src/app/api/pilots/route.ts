import { bindMember } from "@/features/bind-route";
import { runPilots } from "@/features/pilots/server";

export const POST = bindMember(runPilots);
