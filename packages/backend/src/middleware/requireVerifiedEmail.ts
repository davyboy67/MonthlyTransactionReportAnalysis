import { Request, Response, NextFunction } from "express";

// Must be chained after authenticate, which is what sets req.emailVerified. 403, not 401: the
// client treats any 401 as a forced logout, which would hide the confirm-your-email screen.
export function requireVerifiedEmail(req: Request, res: Response, next: NextFunction): void {
  if (!req.emailVerified) {
    res.status(403).json({
      error: "Confirm your email address to continue",
      code: "EMAIL_NOT_VERIFIED",
    });
    return;
  }
  next();
}
