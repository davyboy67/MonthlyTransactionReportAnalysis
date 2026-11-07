// TypeORM's QueryFailedError carries the query's parameters, which include email addresses and
// password hashes, so only the stack is kept for logging.
export function describeError(err: unknown): string {
  return err instanceof Error ? (err.stack ?? err.message) : String(err);
}
