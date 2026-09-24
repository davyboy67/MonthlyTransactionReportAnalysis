import { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";
import { AppDataSource } from "../database/dataSource";

interface TokenPayload {
  userId: number;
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
  // account is deactivated.
  let rows: Array<{ is_active: boolean }>;
  try {
    rows = await AppDataSource.query("SELECT is_active FROM users WHERE user_id = $1", [
      payload.userId,
    ]);
  } catch (error) {
    console.error("Failed to check account status:", error);
    res.status(500).json({ error: "Internal server error" });
    return;
  }

  if (!rows[0]?.is_active) {
    res.status(401).json({ error: "Account is not active" });
    return;
  }

  req.userId = payload.userId;
  next();
}
