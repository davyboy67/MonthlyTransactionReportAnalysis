import { DataSource } from 'typeorm';

export interface VerificationUser {
  userId: number;
  firstName: string;
  email: string;
  emailVerified: boolean;
}

export interface NewEmailVerification {
  userId: number;
  email: string;
  tokenHash: string;
  expiresAt: Date;
}

export interface EmailVerificationRecord {
  firstName: string;
  email: string;
  expiresAt: Date;
  usedAt: Date | null;
}

export interface IEmailVerificationRepository {
  findUser(userId: number): Promise<VerificationUser | null>;
  findOutstandingEmail(userId: number): Promise<string | null>;
  claimLink(verification: NewEmailVerification, cooldownMinutes: number): Promise<number | null>;
  releaseLink(verificationId: number): Promise<void>;
  expireOlderLinks(userId: number, verificationId: number): Promise<void>;
  findByTokenHash(tokenHash: string): Promise<EmailVerificationRecord | null>;
  claimAndApplyEmail(tokenHash: string): Promise<number | null>;
}

export class EmailVerificationRepository implements IEmailVerificationRepository {
  constructor(private dataSource: DataSource) {}

  async findUser(userId: number): Promise<VerificationUser | null> {
    const rows: Array<{
      first_name: string;
      email: string;
      email_verified_at: Date | null;
    }> = await this.dataSource.query(
      `SELECT first_name, email, email_verified_at FROM users WHERE user_id = $1`,
      [userId]
    );
    return rows[0]
      ? {
          userId,
          firstName: rows[0].first_name.trim(),
          email: rows[0].email,
          emailVerified: rows[0].email_verified_at !== null,
        }
      : null;
  }

  async findOutstandingEmail(userId: number): Promise<string | null> {
    const rows: Array<{ email: string }> = await this.dataSource.query(
      `SELECT email FROM email_verifications
        WHERE user_id = $1 AND used_at IS NULL AND expires_at > NOW()
        ORDER BY id DESC LIMIT 1`,
      [userId]
    );
    return rows[0]?.email ?? null;
  }

  // Locking the user's row makes concurrent requests take turns, so each sees the link the
  // previous one created. Links to the account's own address and links to a new address have
  // separate cooldowns, so the signup link doesn't block fixing a typo straight after signing up.
  claimLink(verification: NewEmailVerification, cooldownMinutes: number): Promise<number | null> {
    return this.dataSource.transaction(async manager => {
      await manager.query(`SELECT 1 FROM users WHERE user_id = $1 FOR UPDATE`, [
        verification.userId,
      ]);
      const [{ recent }]: Array<{ recent: boolean }> = await manager.query(
        `SELECT EXISTS (
           SELECT 1 FROM email_verifications v JOIN users u ON u.user_id = v.user_id
            WHERE v.user_id = $1 AND v.created_at > NOW() - make_interval(mins => $2)
              AND (v.email = u.email) = ($3 = u.email)
         ) AS recent`,
        [verification.userId, cooldownMinutes, verification.email]
      );
      if (recent) {
        return null;
      }
      const [{ id }]: Array<{ id: number }> = await manager.query(
        `INSERT INTO email_verifications (user_id, email, token_hash, expires_at)
         VALUES ($1, $2, $3, $4) RETURNING id`,
        [verification.userId, verification.email, verification.tokenHash, verification.expiresAt]
      );
      return id;
    });
  }

  async releaseLink(verificationId: number): Promise<void> {
    await this.dataSource.query(`DELETE FROM email_verifications WHERE id = $1`, [verificationId]);
  }

  async expireOlderLinks(userId: number, verificationId: number): Promise<void> {
    await this.dataSource.query(
      `UPDATE email_verifications SET expires_at = NOW()
        WHERE user_id = $1 AND id < $2 AND used_at IS NULL AND expires_at > NOW()`,
      [userId, verificationId]
    );
  }

  async findByTokenHash(tokenHash: string): Promise<EmailVerificationRecord | null> {
    const rows: Array<{
      first_name: string;
      email: string;
      expires_at: Date;
      used_at: Date | null;
    }> = await this.dataSource.query(
      `SELECT u.first_name, v.email, v.expires_at, v.used_at
         FROM email_verifications v JOIN users u ON u.user_id = v.user_id
        WHERE v.token_hash = $1`,
      [tokenHash]
    );
    return rows[0]
      ? {
          firstName: rows[0].first_name.trim(),
          email: rows[0].email,
          expiresAt: rows[0].expires_at,
          usedAt: rows[0].used_at,
        }
      : null;
  }

  // One statement ending in a SELECT: TypeORM returns [rows, rowCount] for a top-level UPDATE, not
  // the rows. A new address another account has taken since the link was sent fails the users
  // update on idx_users_email, which rolls the whole statement back, claim included.
  async claimAndApplyEmail(tokenHash: string): Promise<number | null> {
    const rows: Array<{ user_id: number }> = await this.dataSource.query(
      `WITH claimed AS (
         UPDATE email_verifications SET used_at = NOW()
          WHERE token_hash = $1 AND used_at IS NULL AND expires_at > NOW()
         RETURNING id, user_id, email
       ),
       updated AS (
         UPDATE users SET email = claimed.email, email_verified_at = NOW()
           FROM claimed WHERE users.user_id = claimed.user_id
         RETURNING users.user_id
       ),
       expired AS (
         UPDATE email_verifications v SET expires_at = NOW()
           FROM claimed
          WHERE v.user_id = claimed.user_id AND v.id <> claimed.id
            AND v.used_at IS NULL AND v.expires_at > NOW()
       )
       SELECT user_id FROM updated`,
      [tokenHash]
    );
    return rows[0]?.user_id ?? null;
  }
}
