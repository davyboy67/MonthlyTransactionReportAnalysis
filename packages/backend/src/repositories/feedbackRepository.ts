import { DataSource, Repository } from 'typeorm';
import { Users } from '../entities/Users';

export interface FeedbackSender {
  name: string;
  email: string;
}

export interface IFeedbackRepository {
  findSender(userId: number): Promise<FeedbackSender | null>;
  claimSend(userId: number, dailyLimit: number): Promise<number | null>;
  releaseClaim(claimId: number): Promise<void>;
}

export class FeedbackRepository implements IFeedbackRepository {
  private usersRepository: Repository<Users>;

  constructor(private dataSource: DataSource) {
    this.usersRepository = dataSource.getRepository(Users);
  }

  async findSender(userId: number): Promise<FeedbackSender | null> {
    const user = await this.usersRepository.findOne({ where: { user_id: userId } });
    return user
      ? { name: `${user.first_name.trim()} ${user.last_name.trim()}`, email: user.email }
      : null;
  }

  // Locking the user's row makes their concurrent submissions take turns, so each count sees
  // the rows the others inserted.
  claimSend(userId: number, dailyLimit: number): Promise<number | null> {
    return this.dataSource.transaction(async manager => {
      await manager.query(`SELECT 1 FROM users WHERE user_id = $1 FOR UPDATE`, [userId]);
      const [{ count }]: Array<{ count: number }> = await manager.query(
        `SELECT COUNT(*)::int AS count FROM feedback_log
          WHERE user_id = $1 AND sent_at > NOW() - INTERVAL '1 day'`,
        [userId]
      );
      if (count >= dailyLimit) {
        return null;
      }
      const [{ id }]: Array<{ id: number }> = await manager.query(
        `INSERT INTO feedback_log (user_id) VALUES ($1) RETURNING id`,
        [userId]
      );
      return id;
    });
  }

  async releaseClaim(claimId: number): Promise<void> {
    await this.dataSource.query(`DELETE FROM feedback_log WHERE id = $1`, [claimId]);
  }
}
