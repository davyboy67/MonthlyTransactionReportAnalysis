// SES rejections can name the recipient in their message, so AWS service errors, the ones with
// $fault, are logged by name and status only.
export function describeSendError(err: unknown): unknown {
  const { name, $fault, $metadata, message } = err as {
    name?: string;
    $fault?: string;
    $metadata?: { httpStatusCode?: number };
    message?: string;
  };
  return $fault ? { name, httpStatusCode: $metadata?.httpStatusCode } : message;
}
