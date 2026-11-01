import { Router, Request, Response } from "express";
import {
  EMAIL_PATTERN,
  MAX_EMAIL_LENGTH,
  MAX_NAME_LENGTH,
  passwordProblems,
} from "@transaction-report/shared";
import {
  AccountDeactivatedError,
  AccountNotDeletableError,
  AuthService,
  EmailAlreadyRegisteredError,
  InvalidCredentialsError,
  TooManyAttemptsError,
  UserNotFoundError,
} from "../services/AuthService";
import { authenticate } from "../middleware/authenticate";

function isValidEmail(email: unknown): email is string {
  return (
    typeof email === "string" &&
    email.trim().length <= MAX_EMAIL_LENGTH &&
    EMAIL_PATTERN.test(email.trim())
  );
}

function isValidName(name: unknown): name is string {
  return typeof name === "string" && name.trim() !== "" && name.trim().length <= MAX_NAME_LENGTH;
}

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

  // Public, and never 401: the client treats any 401 as a forced logout.
  router.post("/CheckEmail", async (req: Request, res: Response) => {
    try {
      const { email } = req.body as { email?: unknown };
      if (!isValidEmail(email)) {
        return res.status(400).json({ error: "A valid email address is required" });
      }
      if (!req.ip) {
        return res.status(400).json({ error: "Could not determine the client address" });
      }

      const available = await authService.isEmailAvailable(email, req.ip);
      res.json({ available });
    } catch (error) {
      if (error instanceof TooManyAttemptsError) {
        return res.status(429).json({ error: error.message });
      }
      console.error("Email check failed:", error);
      res.status(500).json({ error: "Internal server error" });
    }
  });

  router.post("/Register", async (req: Request, res: Response) => {
    try {
      const { firstName, lastName, email, password } = req.body as {
        firstName?: unknown;
        lastName?: unknown;
        email?: unknown;
        password?: unknown;
      };
      if (!isValidName(firstName) || !isValidName(lastName)) {
        return res
          .status(400)
          .json({ error: `First name and surname are required (at most ${MAX_NAME_LENGTH} characters)` });
      }
      if (!isValidEmail(email)) {
        return res.status(400).json({ error: "A valid email address is required" });
      }
      if (typeof password !== "string") {
        return res.status(400).json({ error: "password is required" });
      }
      const problems = passwordProblems(password);
      if (problems.length > 0) {
        return res.status(400).json({ error: `Password needs: ${problems.join(", ")}` });
      }
      if (!req.ip) {
        return res.status(400).json({ error: "Could not determine the client address" });
      }

      const result = await authService.register({ firstName, lastName, email, password }, req.ip);
      res.json(result);
    } catch (error) {
      if (error instanceof EmailAlreadyRegisteredError) {
        return res.status(409).json({ error: error.message });
      }
      if (error instanceof TooManyAttemptsError) {
        return res.status(429).json({ error: error.message });
      }
      console.error("Registration failed:", error);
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
