import { redirect } from "next/navigation";
import { SignInView } from "@/features/session/view";
import { readSeat } from "@/lib/session";

export default async function HomePage() {
  if (await readSeat()) redirect("/profile");
  return <SignInView />;
}
