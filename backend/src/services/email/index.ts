import { env } from '../../config/env';
import { logger } from '../../config/logger';
import { AppError } from '../../utils/errors';
import { consoleProvider } from './consoleProvider';
import { resendProvider } from './resendProvider';
import { smtpProvider } from './smtpProvider';
import type { EmailProvider } from './types';

export type { MailParams, EmailProvider } from './types';

let active: EmailProvider | null = null;

function pickProvider(): EmailProvider {
  switch (env.EMAIL_PROVIDER) {
    case 'resend':
      if (!env.RESEND_API_KEY) {
        if (env.isProd) {
          throw new AppError(
            'EMAIL_PROVIDER=resend requires RESEND_API_KEY in production',
            500,
            'EMAIL_CONFIG_ERROR'
          );
        }
        logger.warn('EMAIL_PROVIDER=resend but RESEND_API_KEY missing — using console provider');
        return consoleProvider;
      }
      return resendProvider;
    case 'smtp':
      if (!env.SMTP_HOST || !env.SMTP_PORT) {
        if (env.isProd) {
          throw new AppError(
            'EMAIL_PROVIDER=smtp requires SMTP_HOST and SMTP_PORT in production',
            500,
            'EMAIL_CONFIG_ERROR'
          );
        }
        logger.warn('EMAIL_PROVIDER=smtp but SMTP_HOST or SMTP_PORT missing — using console provider');
        return consoleProvider;
      }
      return smtpProvider;
    case 'console':
    default:
      return consoleProvider;
  }
}

export function getEmail(): EmailProvider {
  if (!active) {
    active = pickProvider();
    logger.info({ provider: active.name }, 'Email provider initialized');
  }
  return active;
}
