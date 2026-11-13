import { AskBoard } from "@/components/ask-board";
import { activeFounder, readSession } from "@/lib/session";
import { redirect } from "next/navigation";

export default async function AskPage() {
  const session = await readSession();
  const founder = session ? activeFounder(session) : null;
  if (!founder) redirect("/");
  return <AskBoard firstName={founder.firstName} />;
}
