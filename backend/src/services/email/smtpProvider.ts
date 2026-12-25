import nodemailer, { type Transporter } from 'nodemailer';
import { env } from '../../config/env';
import { logger } from '../../config/logger';
import { AppError } from '../../utils/errors';
import type { EmailProvider } from './types';

let transporter: Transporter | null = null;

function getTransport() {
  if (transporter) return transporter;
  if (!env.SMTP_HOST || !env.SMTP_PORT) {
    throw new AppError(
      'SMTP_HOST and SMTP_PORT must be set for the smtp email provider',
      500,
      'EMAIL_CONFIG_ERROR'
    );
  }
  const useAuth = Boolean(env.SMTP_USER && env.SMTP_PASS);
  transporter = nodemailer.createTransport({
    host: env.SMTP_HOST,
    port: env.SMTP_PORT,
    secure: env.SMTP_SECURE,
    ignoreTLS: !env.SMTP_SECURE,
    auth: useAuth
      ? { user: env.SMTP_USER, pass: env.SMTP_PASS }
      : undefined,
  });
  return transporter;
}

export const smtpProvider: EmailProvider = {
  name: 'smtp',
  async send({ to, subject, html, text }) {
    const t = getTransport();
    try {
      const info = await t.sendMail({ from: env.SMTP_FROM, to, subject, html, text });
      if (Array.isArray(info.rejected) && info.rejected.length > 0) {
        logger.error(
          { host: env.SMTP_HOST, port: env.SMTP_PORT, rejectedCount: info.rejected.length },
          'SMTP server rejected recipient'
        );
        throw new AppError('Email delivery was rejected by the SMTP server', 502, 'EMAIL_DELIVERY_FAILED');
      }
      logger.debug({ messageId: info.messageId, to }, 'SMTP send ok');
    } catch (err) {
      if (err instanceof AppError) {
        throw err;
      }
      const code =
        err && typeof err === 'object' && 'code' in err ? String((err as { code?: unknown }).code) : undefined;
      const reason = err instanceof Error ? err.message : 'Unknown SMTP error';
      logger.error(
        { host: env.SMTP_HOST, port: env.SMTP_PORT, code, reason },
        'SMTP email delivery failed'
      );
      throw new AppError('Failed to send email via SMTP', 502, 'EMAIL_DELIVERY_FAILED');
    }
  },
};
