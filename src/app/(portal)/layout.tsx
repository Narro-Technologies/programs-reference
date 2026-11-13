import { redirect } from "next/navigation";
import { Shell } from "@/components/shell";
import { FOUNDERS } from "@/lib/founders";
import { activeFounder, actorFrom, readSession } from "@/lib/session";

export default async function PortalLayout({ children }: { children: React.ReactNode }) {
  const session = await readSession();
  if (!session) redirect("/");
  return (
    <Shell actor={actorFrom(session)} founder={activeFounder(session)} roster={session.role === "incubator" ? FOUNDERS : []}>
      {children}
    </Shell>
  );
}
