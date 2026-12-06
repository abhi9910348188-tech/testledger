import nodemailer from 'nodemailer';
import env from '../config/env.js';

let transport = null;
if (env.smtp.host) {
  transport = nodemailer.createTransport({
    host: env.smtp.host,
    port: env.smtp.port,
    secure: env.smtp.port === 465,
    auth: env.smtp.user ? { user: env.smtp.user, pass: env.smtp.pass } : undefined,
  });
}

/**
 * Fire-and-forget email. Without SMTP settings we just log the message, so
 * assignment notifications still "work" locally without a mail server.
 */
export function sendMail({ to, subject, text }) {
  if (!to || env.isTest) return;

  if (!transport) {
    console.log(`[mail] (smtp not configured) to=${to} subject="${subject}"`);
    return;
  }

  transport
    .sendMail({ from: env.smtp.from, to, subject, text })
    .catch((err) => console.warn('[mail] failed to send:', err.message));
}

export function notifyAssignment({ to, assigneeName, assignerName, testCases, projectName }) {
  const list = testCases.map((tc) => `  - TC-${tc.id}: ${tc.title}`).join('\n');
  sendMail({
    to,
    subject: `[TestLedger] ${testCases.length} test case(s) assigned to you in ${projectName}`,
    text: `Hi ${assigneeName},\n\n${assignerName} assigned you the following test case(s) in "${projectName}":\n\n${list}\n\nHappy testing!\nTestLedger`,
  });
}
