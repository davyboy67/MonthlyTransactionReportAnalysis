import nodemailer from 'nodemailer';
import { SESv2Client, SendEmailCommand } from '@aws-sdk/client-sesv2';
import { escapeHtml } from './escapeHtml';
import { formatMonthLabel, THEME } from '@transaction-report/shared';
import type { FeedbackSender } from '../repositories/feedbackRepository';

const transport = nodemailer.createTransport({
  SES: { sesClient: new SESv2Client({ region: 'eu-central-1' }), SendEmailCommand },
});

function sendingIdentity() {
  const address = process.env.SENDER_ADDRESS;
  if (!address) {
    throw new Error('SENDER_ADDRESS is not configured');
  }
  return {
    from: `Transaction Report <${address}>`,
    // Without this, SES is given the From header with its display name, and the Lambda role's
    // ses:FromAddress condition only matches the bare address.
    ses: { FromEmailAddress: address },
  };
}

const FEEDBACK_RECIPIENT = 'davidoduntan2@gmail.com';

export async function sendFeedbackEmail(
  userId: number,
  sender: FeedbackSender,
  message: string
): Promise<void> {
  const plainTextBody = [
    `From: ${sender.name} <${sender.email}>`,
    `User id: ${userId}`,
    `Sent: ${new Date().toISOString()}`,
    '',
    message,
  ].join('\n');

  await transport.sendMail({
    ...sendingIdentity(),
    to: FEEDBACK_RECIPIENT,
    replyTo: sender.email,
    subject: `Feedback from ${sender.name}`,
    text: plainTextBody,
  });
}

export async function sendPasswordResetEmail(
  to: string,
  firstName: string,
  link: string
): Promise<void> {
  const t = THEME.light;

  const html = `
<!DOCTYPE html>
<html>
<body style="font-family:Arial,Helvetica,sans-serif;color:${t.textPrimary};max-width:560px;margin:0 auto;padding:24px;background-color:${t.surfacePage}">
  <h2 style="color:${t.textPrimary};margin-bottom:8px">Hi ${escapeHtml(firstName)},</h2>
  <p style="color:${t.textSecondary};margin-top:0">We received a request to reset your Transaction Report password.</p>
  <p style="margin:24px 0"><a href="${escapeHtml(link)}" style="display:inline-block;padding:12px 20px;background-color:${t.textPrimary};color:${t.surfacePage};text-decoration:none;border-radius:6px;font-weight:bold">Reset your password</a></p>
  <p style="color:${t.textSecondary}">This link expires in 1 hour.</p>
  <hr style="border:none;border-top:1px solid ${t.borderHairline};margin:24px 0">
  <p style="font-size:12px;color:${t.textTertiary}">If you didn't ask for this, ignore this email. Your password won't change.</p>
</body>
</html>`.trim();

  await transport.sendMail({
    ...sendingIdentity(),
    to,
    subject: 'Reset your Transaction Report password',
    html,
    text: `Hi ${firstName},\n\nReset your password: ${link}\n\nThis link expires in 1 hour. If you didn't ask for this, ignore this email.`,
  });
}

export async function sendReportEmail(
  to: string,
  firstName: string,
  month: number,
  year: number,
  pdfBuffer: Buffer
): Promise<void> {
  const label = formatMonthLabel(month, year);
  const filename = `${year}-${String(month).padStart(2, '0')}-Report.pdf`;

  // Email clients cannot read CSS custom properties, so the token values are
  // interpolated as literals. Light theme: an email body is a white page.
  const t = THEME.light;

  const html = `
<!DOCTYPE html>
<html>
<body style="font-family:Arial,Helvetica,sans-serif;color:${t.textPrimary};max-width:560px;margin:0 auto;padding:24px;background-color:${t.surfacePage}">
  <h2 style="color:${t.textPrimary};margin-bottom:8px">Hi ${firstName},</h2>
  <p style="color:${t.textSecondary};margin-top:0">Your <strong>${label}</strong> financial report is attached.</p>
  <p style="color:${t.textSecondary}">It includes a summary of your income, expenses, savings, a breakdown of where your income came from, and how your spending compared to your budget this month.</p>
  <hr style="border:none;border-top:1px solid ${t.borderHairline};margin:24px 0">
  <p style="font-size:12px;color:${t.textTertiary}">This report was generated automatically by Transaction Report.</p>
</body>
</html>`.trim();

  await transport.sendMail({
    ...sendingIdentity(),
    to,
    subject: `Your ${label} Financial Report`,
    html,
    attachments: [{ filename, content: pdfBuffer, contentType: 'application/pdf' }],
  });
}
