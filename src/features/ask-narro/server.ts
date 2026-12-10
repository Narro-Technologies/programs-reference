/**
 * Ask Narro for the signed-in seat: the founder's personalised answers from Narro's assistant (docs/partners/ASK_NARRO.md).
 * Auth: founder token (a partner key alone gets 403 founder_token_required). Scope on the minting key: queries.ask.
 * POST /founders/{ref}/queries, GET /founders/{ref}/queries/{id}, GET /founders/{ref}/queries (history),
 * POST /founders/{ref}/queries/{id}:cancel | :retry | :regenerate, POST /founders/{ref}/query/{id}/feedback
 */
import { createQuery, cancelQuery, getAccount, getQuery, listQueries, NarroError, queryFeedback, regenerateQuery, retryQuery } from "../../../narro";
import { withFounderToken } from "@/lib/founder-token";
import type { Seat } from "@/lib/types";

const refs = new Map<string, string>(); // seat email -> account ref (acc_...). It never changes for a founder.

async function accountRef(seat: Seat, token: string): Promise<string> {
  const known = refs.get(seat.email);
  if (known) return known;
  const account = (await getAccount(token)) as Record<string, unknown>;
  const ref = String(account.account_ref ?? account.id ?? "");
  if (!/^acc_/.test(ref)) throw new NarroError("not_found", "This founder has no account reference to ask against.", "Sign in again.", 404, null);
  refs.set(seat.email, ref);
  return ref;
}

const text = (value: unknown) => (typeof value === "string" ? value : "");

export async function runAskNarro(seat: Seat, action: string, input: Record<string, unknown>) {
  return withFounderToken(seat, async (token) => {
    const ref = await accountRef(seat, token);
    const id = text(input.id);
    const needId = () => {
      if (!/^qry_/.test(id)) throw new NarroError("missing_field", "Choose a question first.", "Pick one of the questions.", 400, null);
      return id;
    };
    switch (action) {
      case "ask": {
        const question = text(input.text).trim();
        if (question.length < 1) throw new NarroError("missing_field", "Write a question.", "Type a question.", 400, null);
        const thread = text(input.thread_id);
        // 200 with the answer, or 202 with the id: the screen polls "get" until the question is answered, failed or cancelled.
        return createQuery(token, { ref, text: question.slice(0, 500), ...(thread ? { thread_id: thread } : {}) });
      }
      case "get": return getQuery(token, { ref, query_ref: needId() });
      case "list": return listQueries(token, { ref, limit: 20, thread_id: text(input.thread_id) || undefined, cursor: text(input.cursor) || undefined });
      case "cancel": return cancelQuery(token, { ref, query_ref: needId() });
      case "retry": return retryQuery(token, { ref, query_ref: needId() });
      case "regenerate": return regenerateQuery(token, { ref, query_ref: needId() });
      case "feedback": {
        const rating = text(input.rating);
        if (rating !== "up" && rating !== "down") throw new NarroError("invalid_enum", "Rate the answer up or down.", "Send rating up or down.", 400, null);
        return queryFeedback(token, { ref, id: needId(), rating });
      }
      default: throw new NarroError("invalid_enum", "Choose an Ask Narro action.", "Use ask, get, list, cancel, retry, regenerate or feedback.", 400, null);
    }
  });
}
