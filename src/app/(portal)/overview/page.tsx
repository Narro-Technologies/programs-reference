import { OverviewBoard } from "@/components/overview-board";
import { activeFounder, readSession } from "@/lib/session";
import { redirect } from "next/navigation";

export default async function OverviewPage() {
  const session = await readSession();
  const founder = session ? activeFounder(session) : null;
  if (!founder) redirect("/");
  return <OverviewBoard firstName={founder.firstName} company={founder.company} raising={founder.raising} focus={founder.focus} />;
}
