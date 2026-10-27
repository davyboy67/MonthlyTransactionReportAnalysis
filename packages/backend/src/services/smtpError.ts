// SMTP errors, the ones with a code, list the sender's and recipient's addresses, so only the
// code is kept for logging.
export function describeSmtpError(err: unknown): unknown {
  const { code, responseCode, message } = err as {
    code?: string;
    responseCode?: number;
    message?: string;
  };
  return code ? { code, responseCode } : message;
}
