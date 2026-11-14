/**
 * Ask Narro for the signed-in seat: the founder's personalised answers from Narro's assistant. Read-only.
 * Auth: founder token (a partner key alone gets 403 founder_token_required). Scope on the minting key: queries.ask
 * POST /founders/{ref}/queries, GET /founders/{ref}/queries/{id}, GET /founders/{ref}/queries (history),
 * POST /founders/{ref}/queries/{id}:cancel | :retry | :regenerate, POST /founders/{ref}/query/{id}/feedback
 */
import {
  askNarro,
  cancelNarroAnswer,
  feedbackNarroAnswer,
  getAccount,
  getNarroAnswer,
  listNarroAnswers,
  regenerateNarroAnswer,
  retryNarroAnswer,
} from "../../../narro";
import { NarroError } from "@/lib/narro";
import { asRecord, withFounderToken } from "@/lib/portal";
import { dataMode } from "@/lib/store";
import type { Founder } from "@/lib/types";

const refs = new Map<string, string>(); // founder email -> account ref (acc_...). It never changes for a founder.

async function accountRef(founder: Founder, token: string): Promise<string> {
  const known = refs.get(founder.email);
  if (known) return known;
  const account = asRecord(await getAccount(token));
  const ref = String(account.account_ref ?? account.id ?? "");
  if (!/^acc_/.test(ref)) throw new NarroError(404, "not_found", "This founder has no account reference to ask against.");
  refs.set(founder.email, ref);
  return ref;
}

const text = (value: unknown) => (typeof value === "string" ? value : "");

export async function runAskNarro(founder: Founder, action: string, input: Record<string, unknown>) {
  if (dataMode() !== "live") throw new NarroError(409, "sample_mode", "Ask Narro goes to the programs API. Add a test key to try it.");
  return withFounderToken(founder, async (token) => {
    const ref = await accountRef(founder, token);
    const id = text(input.id);
    const needId = () => { if (!/^qry_/.test(id)) throw new NarroError(400, "missing_field", "Choose a question first."); return id; };
    switch (action) {
      case "ask": {
        const question = text(input.text).trim();
        if (question.length < 1) throw new NarroError(400, "missing_field", "Write a question.");
        const thread = text(input.thread_id);
        // 200 with the answer, or 202 with the id: the screen polls "get" until the question is answered, failed or cancelled.
        return askNarro(token, { ref, text: question.slice(0, 500), ...(thread ? { thread_id: thread } : {}) });
      }
      case "get": return getNarroAnswer(token, { ref, query_ref: needId() });
      case "list": return listNarroAnswers(token, { ref, limit: 20, thread_id: text(input.thread_id) || undefined, cursor: text(input.cursor) || undefined });
      case "cancel": return cancelNarroAnswer(token, { ref, query_ref: needId() });
      case "retry": return retryNarroAnswer(token, { ref, query_ref: needId() });
      case "regenerate": return regenerateNarroAnswer(token, { ref, query_ref: needId() });
      case "feedback": {
        const rating = text(input.rating);
        if (rating !== "up" && rating !== "down") throw new NarroError(400, "invalid_enum", "Rate the answer up or down.");
        return feedbackNarroAnswer(token, { ref, id: needId(), rating });
      }
      default: throw new NarroError(400, "invalid_enum", "Choose an Ask Narro action.");
    }
  });
}
