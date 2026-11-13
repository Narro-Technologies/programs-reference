import { bindMember } from "@/features/bind-route";
import { runMatches } from "@/features/matches/server";

export const POST = bindMember((founder, action) => runMatches(founder, action));
