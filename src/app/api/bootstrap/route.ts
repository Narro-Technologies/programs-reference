import { NextResponse } from "next/server";
import { FOUNDERS } from "@/lib/founders";
import { jsonError } from "@/lib/http";
import { introIsOpen } from "@/lib/engagement";
import { listCustomers, listIntros, listInvestors, listPipeline } from "@/lib/portal";
import { activeFounder, actorFrom, readSession } from "@/lib/session";
import { dataMode } from "@/lib/store";

export async function GET() {
  try {
    const session = await readSession();
    if (!session) return NextResponse.json({ ok: false }, { status: 401 });
    const actor = actorFrom(session);
    const founder = activeFounder(session);
    let counts = { investors: 0, customers: 0, pipeline: 0, openIntros: 0 };
    if (founder) {
      const [investors, customers, pipeline, intros] = await Promise.all([
        listInvestors(founder, {}),
        listCustomers(founder),
        listPipeline(founder),
        listIntros(founder),
      ]);
      counts = {
        investors: investors.data.length,
        customers: customers.length,
        pipeline: pipeline.length,
        openIntros: intros.filter(introIsOpen).length,
      };
    }
    return NextResponse.json({
      ok: true,
      mode: dataMode(),
      actor,
      founder,
      founders: actor.role === "incubator" ? FOUNDERS : [],
      counts,
    });
  } catch (error) {
    return jsonError(error);
  }
}
