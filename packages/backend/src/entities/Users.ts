import { Entity, PrimaryGeneratedColumn, Column, OneToMany } from "typeorm";
import { ReportAnalysis } from "./ReportAnalysis";
import { Transaction } from "./Transaction";
import { Budget } from "./Budget";

@Entity("users")
export class Users {
  @PrimaryGeneratedColumn({ name: "user_id" })
  user_id!: number;

  @Column({ type: "varchar", length: 256 })
  first_name!: string;

  @Column({ type: "varchar", length: 256 })
  last_name!: string;

  @Column({ type: "varchar", length: 256 })
  email!: string;

  @Column({ type: "varchar", length: 255, nullable: true })
  password_hash!: string | null;

  @Column({ type: "boolean", default: true })
  is_active!: boolean;

  @Column({ type: "timestamptz", nullable: true })
  deletion_requested_at!: Date | null;

  @Column({ type: "timestamptz", nullable: true })
  last_login_at!: Date | null;

  @Column({ type: "timestamptz", nullable: true })
  password_changed_at!: Date | null;

  @Column({ type: "timestamptz", nullable: true })
  email_verified_at!: Date | null;

  @OneToMany(() => ReportAnalysis, (reportAnalysis) => reportAnalysis.user)
  reportAnalyses!: ReportAnalysis[];

  @OneToMany(() => Transaction, (transaction) => transaction.user)
  transactions!: Transaction[];

  @OneToMany(() => Budget, (budget) => budget.user)
  budgets!: Budget[];
}
