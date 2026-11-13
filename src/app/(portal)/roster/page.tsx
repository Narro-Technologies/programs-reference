import { RosterView } from "@/features/roster/view";
import { activeFounder, readSession } from "@/lib/session";
import { redirect } from "next/navigation";

export default async function Page() {
  const session = await readSession();
  const founder = session ? activeFounder(session) : null;
  if (!founder) redirect("/");
  return <RosterView email={founder.email} memberId={founder.memberId} />;
}
