import { ConnectPanel } from "@/components/connect-panel";
import { readSession } from "@/lib/session";
import { redirect } from "next/navigation";

export default async function ConnectPage() {
  const session = await readSession();
  if (!session) redirect("/");
  return <ConnectPanel incubator={session.role === "incubator"} />;
}
