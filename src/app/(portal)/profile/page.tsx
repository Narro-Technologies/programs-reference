import { ProfileBoard } from "@/components/profile-board";
import { activeFounder, readSession } from "@/lib/session";
import { redirect } from "next/navigation";

export default async function ProfilePage() {
  const session = await readSession();
  const founder = session ? activeFounder(session) : null;
  if (!founder) redirect("/");
  return <ProfileBoard name={founder.name} company={founder.company} email={founder.email} />;
}
