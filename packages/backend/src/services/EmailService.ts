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

const FEEDBACK_RECIPIENT = process.env.FEEDBACK_RECIPIENT;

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

function accountEmailHtml(firstName: string, content: string, footer: string): string {
  const t = THEME.light;
  return `
<!DOCTYPE html>
<html>
<body style="font-family:Arial,Helvetica,sans-serif;color:${t.textPrimary};max-width:560px;margin:0 auto;padding:24px;background-color:${t.surfacePage}">
  <h2 style="color:${t.textPrimary};margin-bottom:8px">Hi ${escapeHtml(firstName)},</h2>
  ${content}
  <hr style="border:none;border-top:1px solid ${t.borderHairline};margin:24px 0">
  <p style="font-size:12px;color:${t.textTertiary}">${footer}</p>
</body>
</html>`.trim();
}

function paragraph(html: string, first = false): string {
  const t = THEME.light;
  return `<p style="color:${t.textSecondary}${first ? ';margin-top:0' : ''}">${html}</p>`;
}

function linkButton(link: string, label: string): string {
  const t = THEME.light;
  return `<p style="margin:24px 0"><a href="${escapeHtml(link)}" style="display:inline-block;padding:12px 20px;background-color:${t.textPrimary};color:${t.surfacePage};text-decoration:none;border-radius:6px;font-weight:bold">${label}</a></p>`;
}

export async function sendPasswordResetEmail(
  to: string,
  firstName: string,
  link: string
): Promise<void> {
  const html = accountEmailHtml(
    firstName,
    [
      paragraph('We received a request to reset your Transaction Report password.', true),
      linkButton(link, 'Reset your password'),
      paragraph('This link expires in 1 hour.'),
    ].join(''),
    "If you didn't ask for this, ignore this email. Your password won't change."
  );

  await transport.sendMail({
    ...sendingIdentity(),
    to,
    subject: 'Reset your Transaction Report password',
    html,
    text: `Hi ${firstName},\n\nReset your password: ${link}\n\nThis link expires in 1 hour. If you didn't ask for this, ignore this email.`,
  });
}

export async function sendEmailVerificationEmail(
  to: string,
  firstName: string,
  link: string
): Promise<void> {
  const html = accountEmailHtml(
    firstName,
    [
      paragraph('Confirm that this is the email address for your Transaction Report account.', true),
      linkButton(link, 'Confirm your email'),
      paragraph('This link expires in 24 hours.'),
    ].join(''),
    "If you didn't ask for this, ignore this email. Nothing changes unless the link is used."
  );

  await transport.sendMail({
    ...sendingIdentity(),
    to,
    subject: 'Confirm your email for Transaction Report',
    html,
    text: `Hi ${firstName},\n\nConfirm your email: ${link}\n\nThis link expires in 24 hours. If you didn't ask for this, ignore this email.`,
  });
}

export async function sendEmailChangeNoticeEmail(
  to: string,
  firstName: string,
  newEmail: string
): Promise<void> {
  const html = accountEmailHtml(
    firstName,
    [
      paragraph(
        `Someone asked to change the email for your Transaction Report account to <strong>${escapeHtml(newEmail)}</strong>.`,
        true
      ),
      paragraph(
        'If that was you, click the link we sent to the new address. Until then, this address stays on the account.'
      ),
    ].join(''),
    "If this wasn't you, someone knows your password. Reset it now from the sign-in page with \"Forgot password?\"."
  );

  await transport.sendMail({
    ...sendingIdentity(),
    to,
    subject: 'Your Transaction Report email is being changed',
    html,
    text: `Hi ${firstName},\n\nSomeone asked to change the email for your Transaction Report account to ${newEmail}. If that was you, click the link we sent to the new address; until then this address stays on the account.\n\nIf this wasn't you, someone knows your password. Reset it now from the sign-in page with "Forgot password?".`,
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
