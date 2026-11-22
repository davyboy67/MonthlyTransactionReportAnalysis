import { Router, Request, Response } from "express";
import { isValidEmail } from "@transaction-report/shared";
import {
  EmailAlreadyVerifiedError,
  EmailVerificationService,
  VerificationCooldownError,
  VerificationEmailNotSentError,
  VerificationLinkNotFoundError,
  VerificationLinkUnusableError,
} from "../services/EmailVerificationService";
import {
  AuthService,
  EmailAlreadyRegisteredError,
  EmailChangeNotAllowedError,
  InvalidCredentialsError,
  SameEmailError,
  TooManyAttemptsError,
  UserNotFoundError,
} from "../services/AuthService";
import { authenticate } from "../middleware/authenticate";
import { describeError } from "../services/describeError";

export const EMAIL_TAKEN_SINCE_REQUEST_MESSAGE =
  "Another account has started using this email address since the link was sent, so it can't be moved to yours.";

function respondToSendError(error: unknown, res: Response): boolean {
  if (error instanceof EmailChangeNotAllowedError) {
    res.status(403).json({ error: error.message });
    return true;
  }
  if (error instanceof UserNotFoundError) {
    res.status(404).json({ error: error.message });
    return true;
  }
  if (error instanceof VerificationCooldownError || error instanceof TooManyAttemptsError) {
    res.status(429).json({ error: error.message });
    return true;
  }
  if (error instanceof VerificationEmailNotSentError) {
    res.status(502).json({ error: error.message });
    return true;
  }
  return false;
}

function respondToLinkError(error: unknown, res: Response): boolean {
  if (error instanceof VerificationLinkNotFoundError) {
    res.status(404).json({ error: error.message });
    return true;
  }
  if (error instanceof VerificationLinkUnusableError) {
    res.status(410).json({ error: error.message });
    return true;
  }
  return false;
}

// An unverified account needs every route here, so none sits behind requireVerifiedEmail.
export function createEmailVerificationRouter(
  verificationService: EmailVerificationService,
  authService: AuthService
): Router {
  const router = Router();

  router.post("/ResendVerification", authenticate, async (req: Request, res: Response) => {
    try {
      res.json(await verificationService.resend(req.userId));
    } catch (error) {
      if (respondToSendError(error, res)) return;
      if (error instanceof EmailAlreadyVerifiedError) {
        return res.status(400).json({ error: error.message });
      }
      console.error("Resending verification failed:", describeError(error));
      res.status(500).json({ error: "Internal server error" });
    }
  });

  router.post("/ChangeEmail", authenticate, async (req: Request, res: Response) => {
    try {
      const { email, password } = req.body as { email?: unknown; password?: unknown };
      if (!isValidEmail(email)) {
        return res.status(400).json({ error: "A valid email address is required" });
      }
      if (typeof password !== "string" || !password) {
        return res.status(400).json({ error: "Your current password is required" });
      }
      if (!req.ip) {
        return res.status(400).json({ error: "Could not determine the client address" });
      }

      res.json(await authService.requestEmailChange(req.userId, email, password, req.ip));
    } catch (error) {
      if (respondToSendError(error, res)) return;
      // 403, not 401: the client treats any 401 as a forced logout.
      if (error instanceof InvalidCredentialsError) {
        return res.status(403).json({ error: "Your current password is incorrect" });
      }
      if (error instanceof SameEmailError) {
        return res.status(400).json({ error: error.message });
      }
      if (error instanceof EmailAlreadyRegisteredError) {
        return res.status(409).json({ error: error.message });
      }
      console.error("Email change request failed:", describeError(error));
      res.status(500).json({ error: "Internal server error" });
    }
  });

  router.post("/ValidateEmailVerification", async (req: Request, res: Response) => {
    try {
      const { token } = req.body as { token?: unknown };
      if (typeof token !== "string" || !token) {
        return res.status(400).json({ error: "token is required" });
      }

      res.json(await verificationService.validateLink(token));
    } catch (error) {
      if (respondToLinkError(error, res)) return;
      console.error("Email verification check failed:", describeError(error));
      res.status(500).json({ error: "Internal server error" });
    }
  });

  router.post("/ConfirmEmail", async (req: Request, res: Response) => {
    try {
      const { token } = req.body as { token?: unknown };
      if (typeof token !== "string" || !token) {
        return res.status(400).json({ error: "token is required" });
      }

      await verificationService.confirm(token);
      res.status(204).send();
    } catch (error) {
      if (respondToLinkError(error, res)) return;
      if (error instanceof EmailAlreadyRegisteredError) {
        return res.status(409).json({ error: EMAIL_TAKEN_SINCE_REQUEST_MESSAGE });
      }
      console.error("Email confirmation failed:", describeError(error));
      res.status(500).json({ error: "Internal server error" });
    }
  });

  return router;
}
