import { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";
import { AppDataSource } from "../database/dataSource";

interface TokenPayload {
  userId: number;
  iat: number;
}

export async function authenticate(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    console.error("JWT_SECRET is not configured");
    res.status(500).json({ error: "Server auth misconfigured" });
    return;
  }

  const header = req.header("Authorization");
  if (!header || !header.startsWith("Bearer ")) {
    res.status(401).json({ error: "Authentication required" });
    return;
  }

  const token = header.slice("Bearer ".length).trim();
  let payload: TokenPayload;
  try {
    payload = jwt.verify(token, secret) as TokenPayload;
  } catch {
    res.status(401).json({ error: "Invalid or expired token" });
    return;
  }

  if (typeof payload.userId !== "number") {
    res.status(401).json({ error: "Invalid token" });
    return;
  }

  // A valid signature is not enough: tokens live 7 days and must stop working the moment the
  // account is deactivated or its password is reset.
  let rows: Array<{
    is_active: boolean;
    password_changed_at: Date | null;
    email_verified_at: Date | null;
  }>;
  try {
    rows = await AppDataSource.query(
      "SELECT is_active, password_changed_at, email_verified_at FROM users WHERE user_id = $1",
      [payload.userId],
    );
  } catch (error) {
    console.error("Failed to check account status:", error);
    res.status(500).json({ error: "Internal server error" });
    return;
  }

  if (!rows[0]?.is_active) {
    res.status(401).json({ error: "Account is not active" });
    return;
  }

  // iat has whole-second precision, so a token signed in the same second as the reset still counts.
  const changedAt = rows[0].password_changed_at;
  if (changedAt && payload.iat < Math.floor(changedAt.getTime() / 1000)) {
    res.status(401).json({ error: "Password has changed" });
    return;
  }

  req.userId = payload.userId;
  req.emailVerified = Boolean(rows[0].email_verified_at);
  next();
}
