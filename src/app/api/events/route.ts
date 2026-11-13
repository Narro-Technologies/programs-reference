import { bindMember } from "@/features/bind-route";
import { runEvents } from "@/features/events/server";

export const POST = bindMember(runEvents);
