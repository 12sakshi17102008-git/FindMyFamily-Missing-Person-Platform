import crypto from 'node:crypto';
import nodemailer from 'nodemailer';
import { db } from '../db.js';
import { config } from '../config.js';

let smtpTransport = null;
function getTransport() {
  if (!config.smtp.host || !config.smtp.user || !config.smtp.pass) return null;
  if (!smtpTransport) {
    smtpTransport = nodemailer.createTransport({
      host: config.smtp.host,
      port: config.smtp.port,
      secure: config.smtp.secure,
      auth: {
        user: config.smtp.user,
        pass: config.smtp.pass,
      },
    });
  }
  return smtpTransport;
}

const insertNotification = db.prepare(`
  INSERT INTO notifications (id, user_id, report_id, type, title_en, title_hi, body_en, body_hi, email_status)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
`);

export async function createNotification({
  userId,
  reportId = null,
  type = 'status_update',
  titleEn,
  titleHi,
  bodyEn,
  bodyHi,
  sendEmail = false,
}) {
  let emailStatus = 'not_configured';

  if (sendEmail) {
    const transport = getTransport();
    if (transport) {
      const user = db.prepare('SELECT email, preferred_lang FROM users WHERE id = ?').get(userId);
      if (user?.email) {
        try {
          const subject = user.preferred_lang === 'hi' ? titleHi : titleEn;
          const text = user.preferred_lang === 'hi' ? bodyHi : bodyEn;
          await transport.sendMail({
            from: config.smtp.from,
            to: user.email,
            subject: `[FindMyFamily] ${subject}`,
            text: `${text}\n\nNote: For privacy and child protection, log in securely to view authorized updates. Never share child photos publicly.`,
          });
          emailStatus = 'sent';
        } catch (err) {
          console.error('[SMTP_ERROR]', err.message);
          emailStatus = 'failed';
        }
      }
    }
  }

  const id = crypto.randomUUID();
  insertNotification.run(id, userId, reportId, type, titleEn, titleHi, bodyEn, bodyHi, emailStatus);
  return { id, emailStatus };
}

export function isSmtpConfigured() {
  return Boolean(config.smtp.host && config.smtp.user && config.smtp.pass);
}
