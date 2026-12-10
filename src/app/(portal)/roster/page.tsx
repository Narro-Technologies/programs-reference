import { RosterView } from "@/features/roster/view";
import { readSeat } from "@/lib/session";

export default async function Page() {
  const seat = await readSeat();
  return <RosterView email={seat?.email ?? ""} memberId={(seat?.email ?? "").split("@")[0]} />;
}
