import type { Database, DbExecutor } from "./client.ts";

class RollbackResultSignal<F> extends Error {
  readonly failure: F;

  constructor(failure: F) {
    super("ROLLBACK_RESULT");
    this.name = "RollbackResultSignal";
    this.failure = failure;
  }
}

/**
 * Runs a use case inside a single PostgreSQL transaction (ADR-008) and guarantees
 * automatic ROLLBACK whenever the callback returns a failed Result (`ok: false`),
 * so partial writes (stock movements, frozen rates, invoice counters) are never leaked.
 */
export async function runInTransaction<R extends { readonly ok: boolean }>(
  db: Database,
  fn: (tx: DbExecutor) => Promise<R>,
): Promise<R> {
  try {
    return await db.transaction(async (tx) => {
      const result = await fn(tx);
      if (!result.ok) {
        throw new RollbackResultSignal(result);
      }
      return result;
    });
  } catch (error) {
    if (error instanceof RollbackResultSignal) {
      return error.failure as R;
    }
    throw error;
  }
}
