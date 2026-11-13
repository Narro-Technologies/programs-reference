import { InvestorRecord } from "@/components/investor-record";
import { activeFounder, readSession } from "@/lib/session";
import { redirect } from "next/navigation";

export default async function InvestorPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await readSession();
  const founder = session ? activeFounder(session) : null;
  if (!founder) redirect("/");
  const { id } = await params;
  return <InvestorRecord id={id} company={founder.company} />;
}
