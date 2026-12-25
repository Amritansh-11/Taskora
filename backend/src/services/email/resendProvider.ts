import { Resend } from 'resend';
import { env } from '../../config/env';
import { logger } from '../../config/logger';
import { AppError } from '../../utils/errors';
import type { EmailProvider } from './types';

let client: Resend | null = null;

export const resendProvider: EmailProvider = {
  name: 'resend',
  async send({ to, subject, html, text }) {
    if (!env.RESEND_API_KEY) {
      throw new AppError('RESEND_API_KEY is not configured', 500, 'EMAIL_CONFIG_ERROR');
    }
    if (!client) client = new Resend(env.RESEND_API_KEY);
    try {
      const { data, error } = await client.emails.send({
        from: env.RESEND_FROM,
        to,
        subject,
        html,
        text,
      });
      if (error) {
        logger.error(
          { errorName: error.name, errorMessage: error.message },
          'Resend rejected email delivery'
        );
        throw new AppError('Failed to send email via Resend', 502, 'EMAIL_DELIVERY_FAILED');
      }
      logger.debug({ messageId: data?.id }, 'Resend email queued');
    } catch (err) {
      if (err instanceof AppError) {
        throw err;
      }
      const reason = err instanceof Error ? err.message : 'Unknown Resend error';
      logger.error({ reason }, 'Resend email delivery failed');
      throw new AppError('Failed to send email via Resend', 502, 'EMAIL_DELIVERY_FAILED');
    }
  },
};
