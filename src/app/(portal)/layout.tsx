import { redirect } from "next/navigation";
import { Shell } from "@/components/shell";
import { readSeat } from "@/lib/session";

export default async function PortalLayout({ children }: { children: React.ReactNode }) {
  const seat = await readSeat();
  if (!seat) redirect("/");
  return <Shell seat={seat}>{children}</Shell>;
}
