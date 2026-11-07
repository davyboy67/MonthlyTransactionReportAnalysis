import { Router, Request, Response } from "express";
import {
  PasswordResetService,
  ResetLinkNotFoundError,
  ResetLinkUnusableError,
} from "../services/PasswordResetService";
import { describeError } from "../services/describeError";
import { isValidEmail } from "@transaction-report/shared";
import { passwordError } from "./accountValidation";

export const RESET_REQUESTED_MESSAGE =
  "If an account exists for that email, we've sent a reset link.";

function respondToLinkError(error: unknown, res: Response): boolean {
  if (error instanceof ResetLinkNotFoundError) {
    res.status(404).json({ error: error.message });
    return true;
  }
  if (error instanceof ResetLinkUnusableError) {
    res.status(410).json({ error: error.message });
    return true;
  }
  return false;
}

// Public, and never 401: the client treats any 401 as a forced logout.
export function createPasswordResetRouter(resetService: PasswordResetService): Router {
  const router = Router();

  router.post("/ForgotPassword", async (req: Request, res: Response) => {
    try {
      const { email } = req.body as { email?: unknown };
      if (!isValidEmail(email)) {
        return res.status(400).json({ error: "A valid email address is required" });
      }

      await resetService.requestReset(email);
      res.json({ message: RESET_REQUESTED_MESSAGE });
    } catch (error) {
      console.error("Password reset request failed:", describeError(error));
      res.status(500).json({ error: "Internal server error" });
    }
  });

  router.post("/ValidatePasswordReset", async (req: Request, res: Response) => {
    try {
      const { token } = req.body as { token?: unknown };
      if (typeof token !== "string" || !token) {
        return res.status(400).json({ error: "token is required" });
      }

      res.json(await resetService.validateReset(token));
    } catch (error) {
      if (respondToLinkError(error, res)) return;
      console.error("Password reset validation failed:", describeError(error));
      res.status(500).json({ error: "Internal server error" });
    }
  });

  router.post("/ResetPassword", async (req: Request, res: Response) => {
    try {
      const { token, password } = req.body as { token?: unknown; password?: unknown };
      if (typeof token !== "string" || !token) {
        return res.status(400).json({ error: "token is required" });
      }
      if (typeof password !== "string") {
        return res.status(400).json({ error: "password is required" });
      }
      const passwordProblem = passwordError(password);
      if (passwordProblem) {
        return res.status(400).json({ error: passwordProblem });
      }

      await resetService.resetPassword(token, password);
      res.status(204).send();
    } catch (error) {
      if (respondToLinkError(error, res)) return;
      console.error("Password reset failed:", describeError(error));
      res.status(500).json({ error: "Internal server error" });
    }
  });

  return router;
}
