import { Request, Response, NextFunction } from "express";
import { canEmailReports } from "../services/AuthService";

// Must be chained after authenticate, which is what sets req.userId.
export function requireCanEmailReports(req: Request, res: Response, next: NextFunction): void {
  if (!canEmailReports(req.userId)) {
    res.status(403).json({ error: "This account cannot receive report emails" });
    return;
  }
  next();
}
