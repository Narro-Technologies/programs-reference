import { NetworkView } from "@/features/network/view";
import { activeFounder, readSession } from "@/lib/session";
import { redirect } from "next/navigation";

export default async function Page() {
  const session = await readSession();
  const founder = session ? activeFounder(session) : null;
  if (!founder) redirect("/");
  return <NetworkView company={founder.company} person={founder.firstName} />;
}
