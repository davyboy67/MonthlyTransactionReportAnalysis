import { Entity, PrimaryColumn, Column } from "typeorm";
import { ReportSendPeriod } from "@transaction-report/shared";

@Entity("report_config")
export class ReportConfig {
  @PrimaryColumn({ type: "integer" })
  user_id!: number;

  @Column({ type: "boolean", default: false })
  auto_send!: boolean;

  @Column({ type: "smallint", default: ReportSendPeriod.StartOfMonth })
  send_period!: ReportSendPeriod;
}
