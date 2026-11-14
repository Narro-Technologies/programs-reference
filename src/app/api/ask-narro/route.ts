import { bindMember } from "@/features/bind-route";
import { runAskNarro } from "@/features/ask-narro/server";

export const POST = bindMember(runAskNarro);
