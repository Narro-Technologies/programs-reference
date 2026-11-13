import { InvestorsBoard } from "@/components/investors-board";
import { activeFounder, readSession } from "@/lib/session";
import { redirect } from "next/navigation";

export default async function InvestorsPage() {
  const session = await readSession();
  const founder = session ? activeFounder(session) : null;
  if (!founder) redirect("/");
  return <InvestorsBoard founderName={founder.name} company={founder.company} raising={founder.raising} />;
}
