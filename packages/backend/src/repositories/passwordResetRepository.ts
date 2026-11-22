import { DataSource } from 'typeorm';

export interface ResetUser {
  userId: number;
  firstName: string;
}

export interface NewPasswordReset {
  userId: number;
  tokenHash: string;
  expiresAt: Date;
}

export interface PasswordResetRecord {
  firstName: string;
  expiresAt: Date;
  usedAt: Date | null;
}

export interface IPasswordResetRepository {
  findUserForReset(email: string): Promise<ResetUser | null>;
  claimLink(reset: NewPasswordReset, cooldownMinutes: number): Promise<number | null>;
  releaseLink(resetId: number): Promise<void>;
  expireOlderLinks(userId: number, resetId: number): Promise<void>;
  findByTokenHash(tokenHash: string): Promise<PasswordResetRecord | null>;
  claimAndSetPassword(
    tokenHash: string,
    passwordHash: string,
    changedAt: Date
  ): Promise<number | null>;
}

export class PasswordResetRepository implements IPasswordResetRepository {
  constructor(private dataSource: DataSource) {}

  async findUserForReset(email: string): Promise<ResetUser | null> {
    const rows: Array<{ user_id: number; first_name: string }> = await this.dataSource.query(
      `SELECT user_id, first_name FROM users WHERE email = $1`,
      [email]
    );
    return rows[0] ? { userId: rows[0].user_id, firstName: rows[0].first_name.trim() } : null;
  }

  // Locking the user's row makes concurrent requests take turns, so each sees the link the
  // previous one created.
  claimLink(reset: NewPasswordReset, cooldownMinutes: number): Promise<number | null> {
    return this.dataSource.transaction(async manager => {
      await manager.query(`SELECT 1 FROM users WHERE user_id = $1 FOR UPDATE`, [reset.userId]);
      const [{ recent }]: Array<{ recent: boolean }> = await manager.query(
        `SELECT EXISTS (
           SELECT 1 FROM password_resets
            WHERE user_id = $1 AND created_at > NOW() - make_interval(mins => $2)
         ) AS recent`,
        [reset.userId, cooldownMinutes]
      );
      if (recent) {
        return null;
      }
      const [{ id }]: Array<{ id: number }> = await manager.query(
        `INSERT INTO password_resets (user_id, token_hash, expires_at) VALUES ($1, $2, $3)
         RETURNING id`,
        [reset.userId, reset.tokenHash, reset.expiresAt]
      );
      return id;
    });
  }

  async releaseLink(resetId: number): Promise<void> {
    await this.dataSource.query(`DELETE FROM password_resets WHERE id = $1`, [resetId]);
  }

  async expireOlderLinks(userId: number, resetId: number): Promise<void> {
    await this.dataSource.query(
      `UPDATE password_resets SET expires_at = NOW()
        WHERE user_id = $1 AND id < $2 AND used_at IS NULL AND expires_at > NOW()`,
      [userId, resetId]
    );
  }

  async findByTokenHash(tokenHash: string): Promise<PasswordResetRecord | null> {
    const rows: Array<{ first_name: string; expires_at: Date; used_at: Date | null }> =
      await this.dataSource.query(
        `SELECT u.first_name, r.expires_at, r.used_at
           FROM password_resets r JOIN users u ON u.user_id = r.user_id
          WHERE r.token_hash = $1`,
        [tokenHash]
      );
    return rows[0]
      ? {
          firstName: rows[0].first_name.trim(),
          expiresAt: rows[0].expires_at,
          usedAt: rows[0].used_at,
        }
      : null;
  }

  async claimAndSetPassword(
    tokenHash: string,
    passwordHash: string,
    changedAt: Date
  ): Promise<number | null> {
    // The reset link proves the account's current address, and cancelling outstanding email
    // links stops whoever held the account from moving it to an address of theirs afterwards.
    const rows: Array<{ user_id: number }> = await this.dataSource.query(
      `WITH claimed AS (
         UPDATE password_resets SET used_at = NOW()
          WHERE token_hash = $1 AND used_at IS NULL AND expires_at > NOW()
         RETURNING user_id
       ),
       updated AS (
         UPDATE users SET password_hash = $2, password_changed_at = $3,
                email_verified_at = COALESCE(email_verified_at, $3)
           FROM claimed WHERE users.user_id = claimed.user_id
         RETURNING users.user_id
       ),
       cancelled AS (
         UPDATE email_verifications SET expires_at = NOW()
           FROM claimed
          WHERE email_verifications.user_id = claimed.user_id
            AND used_at IS NULL AND expires_at > NOW()
       )
       SELECT user_id FROM updated`,
      [tokenHash, passwordHash, changedAt]
    );
    return rows[0]?.user_id ?? null;
  }
}
