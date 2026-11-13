import { OnboardingView } from "@/features/onboarding/view";
import { activeFounder, readSession } from "@/lib/session";
import { redirect } from "next/navigation";

export default async function Page() {
  const session = await readSession();
  const founder = session ? activeFounder(session) : null;
  if (!founder) redirect("/");
  return <OnboardingView email={founder.email} company={founder.company} />;
}
