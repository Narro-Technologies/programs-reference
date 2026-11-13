import { redirect } from "next/navigation";
import { SignIn } from "@/components/sign-in";
import { activeFounder, readSession } from "@/lib/session";

export default async function HomePage() {
  const session = await readSession();
  if (session && activeFounder(session)) redirect("/investors");
  return <SignIn />;
}
