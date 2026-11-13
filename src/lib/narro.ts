// App-level error for this example's own routes (sample mode, missing seat, bad action).
// Narro calls go through the one client in /narro.ts; its NarroError carries the API's code, category and next step.
export class NarroError extends Error {
  status: number;
  code: string;
  /** What to do next, from the API's next_step or the client's per-status fix. */
  hint: string | null = null;
  requestId: string | null = null;
  category: string | null = null;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}
