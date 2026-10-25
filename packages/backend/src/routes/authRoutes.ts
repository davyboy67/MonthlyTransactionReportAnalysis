import { Router, Request, Response } from "express";
import {
  AccountDeactivatedError,
  AccountNotDeletableError,
  AuthService,
  InvalidCredentialsError,
  TooManyAttemptsError,
  UserNotFoundError,
} from "../services/AuthService";
import { authenticate } from "../middleware/authenticate";

export function createAuthRouter(authService: AuthService): Router {
  const router = Router();

  // POST /api/v1/Login
  router.post("/Login", async (req: Request, res: Response) => {
    try {
      const { email, password } = req.body as { email?: string; password?: string };
      if (!email || !password) {
        return res.status(400).json({ error: "email and password are required" });
      }
      if (!req.ip) {
        return res.status(400).json({ error: "Could not determine the client address" });
      }

      const result = await authService.login(email, password, req.ip);
      res.json(result);
    } catch (error) {
      if (error instanceof InvalidCredentialsError) {
        return res.status(401).json({ error: error.message });
      }
      if (error instanceof TooManyAttemptsError) {
        return res.status(429).json({ error: error.message });
      }
      // 403, not 401: the client treats any 401 as a forced logout, which would discard the
      // reactivation prompt.
      if (error instanceof AccountDeactivatedError) {
        return res.status(403).json({
          error: error.message,
          ...(error.retentionEndsAt && {
            code: "ACCOUNT_DEACTIVATED",
            retentionEndsAt: error.retentionEndsAt.toISOString(),
          }),
        });
      }
      console.error("Login failed:", error);
      res.status(500).json({ error: "Internal server error" });
    }
  });

  // Public: a deactivated account cannot hold a token.
  router.post("/ReactivateAccount", async (req: Request, res: Response) => {
    try {
      const { email, password } = req.body as { email?: string; password?: string };
      if (!email || !password) {
        return res.status(400).json({ error: "email and password are required" });
      }
      if (!req.ip) {
        return res.status(400).json({ error: "Could not determine the client address" });
      }

      const result = await authService.reactivate(email, password, req.ip);
      res.json(result);
    } catch (error) {
      if (error instanceof InvalidCredentialsError) {
        return res.status(401).json({ error: error.message });
      }
      if (error instanceof TooManyAttemptsError) {
        return res.status(429).json({ error: error.message });
      }
      console.error("Reactivation failed:", error);
      res.status(500).json({ error: "Internal server error" });
    }
  });

  router.get("/Me", authenticate, async (req: Request, res: Response) => {
    try {
      const profile = await authService.getProfile(req.userId);
      res.json({ user: profile });
    } catch (error) {
      if (error instanceof UserNotFoundError) {
        return res.status(404).json({ error: error.message });
      }
      console.error("Failed to load profile:", error);
      res.status(500).json({ error: "Internal server error" });
    }
  });

  // PUT /api/v1/Settings
  router.put("/Settings", authenticate, async (req: Request, res: Response) => {
    try {
      const payDay = parseInt(req.body?.payDay);
      if (!payDay || payDay < 1 || payDay > 31) {
        return res.status(400).json({ error: "payDay must be between 1 and 31" });
      }

      const profile = await authService.updatePayDay(req.userId, payDay);
      res.json({ user: profile });
    } catch (error) {
      if (error instanceof UserNotFoundError) {
        return res.status(404).json({ error: error.message });
      }
      console.error("Failed to update settings:", error);
      res.status(500).json({ error: "Internal server error" });
    }
  });

  router.delete("/Account", authenticate, async (req: Request, res: Response) => {
    try {
      await authService.requestDeletion(req.userId);
      res.status(204).send();
    } catch (error) {
      if (error instanceof AccountNotDeletableError) {
        return res.status(403).json({ error: error.message });
      }
      if (error instanceof UserNotFoundError) {
        return res.status(404).json({ error: error.message });
      }
      console.error("Failed to request account deletion:", error);
      res.status(500).json({ error: "Internal server error" });
    }
  });

  return router;
}
