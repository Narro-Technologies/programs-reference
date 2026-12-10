import { acceptAllDocumentProposals, acceptDocumentProposal, completeDocumentUpload, createDocumentUpload, declineDocumentProposal, deleteDocument, getDocument, listDocumentProposals, listDocuments, NarroError, paginate, uploadDocument } from "../../../narro";
import { withFounderToken } from "@/lib/founder-token";
import type { Seat } from "@/lib/types";

/** Files over 8 MB go through a signed URL; the API limit is 50 MB. */
export const DIRECT_LIMIT = 8 * 1024 * 1024;

async function all<T>(page: (cursor?: string) => Promise<unknown>, cap = 200): Promise<T[]> {
  const out: T[] = [];
  for await (const item of paginate<T>(page)) {
    out.push(item);
    if (out.length >= cap) break;
  }
  return out;
}

function id(input: Record<string, unknown>): string {
  const value = String(input.id ?? "");
  if (!value) throw new NarroError("missing_argument", "An id is required.", "Pass the document or proposal id.", 400, null);
  return value;
}

export async function runDocuments(seat: Seat, action: string, input: Record<string, unknown>) {
  switch (action) {
    case "list":
      return withFounderToken(seat, async (token) => ({ data: await all((cursor) => listDocuments(token, { limit: 100, cursor })) }));
    case "get":
      return withFounderToken(seat, (token) => getDocument(token, { id: id(input) }));
    case "proposals":
      return withFounderToken(seat, async (token) => ({ data: await all((cursor) => listDocumentProposals(token, { id: id(input), limit: 100, cursor })) }));
    case "accept":
      return withFounderToken(seat, (token) => acceptDocumentProposal(token, { id: id(input) }));
    case "decline":
      return withFounderToken(seat, (token) => declineDocumentProposal(token, { id: id(input) }));
    case "accept_all":
      return withFounderToken(seat, (token) => acceptAllDocumentProposals(token, { id: id(input) }));
    case "delete":
      return withFounderToken(seat, (token) => deleteDocument(token, { id: id(input) }));
    default:
      throw new NarroError("unknown_action", `Unknown documents action: ${action}`, "Use list, get, proposals, accept, decline, accept_all or delete.", 400, null);
  }
}

/** One file: multipart up to 8 MB; above that, a signed URL, a PUT of the bytes (here, on the server), then :complete. */
export async function runUpload(seat: Seat, file: File, kind: string, title: string, visibility: string) {
  const extra: Record<string, string> = {};
  if (title) extra.title = title;
  if (visibility) extra.visibility = visibility;
  return withFounderToken(seat, async (token) => {
    if (file.size <= DIRECT_LIMIT) return uploadDocument(token, { metadata: { kind, ...extra }, files: [file] });
    const created = (await createDocumentUpload(token, { kind, file_name: file.name, size_bytes: file.size, ...extra })) as { id: string; upload: { method?: string; url: string; headers?: { name: string; value: string }[] } };
    const headers: Record<string, string> = {};
    for (const h of created.upload.headers ?? []) headers[h.name] = h.value;
    const put = await fetch(created.upload.url, { method: created.upload.method ?? "PUT", headers, body: file });
    if (!put.ok) throw new NarroError("upload_failed", `The upload to the signed address answered ${put.status}.`, "Request a new upload address and send the file again.", 502, null);
    return completeDocumentUpload(token, { id: created.id });
  });
}
