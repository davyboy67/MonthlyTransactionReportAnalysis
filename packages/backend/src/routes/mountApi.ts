import { Application, Router } from 'express';
import { authenticate } from '../middleware/authenticate';
import { requireVerifiedEmail } from '../middleware/requireVerifiedEmail';

const API_PREFIXES = ['/api/v1', '/:stage/api/v1'];

export function mountApi(
  app: Application,
  publicRouters: Router[],
  protectedRouters: Router[]
): void {
  for (const prefix of API_PREFIXES) {
    app.use(prefix, ...publicRouters);
    // One chain per prefix, so authenticate's account lookup runs once per request.
    app.use(prefix, authenticate, requireVerifiedEmail, ...protectedRouters);
  }
}
