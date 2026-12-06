import { env } from '../../config/env.ts';
import { logger } from '../../common/logger.ts';

// Sends one message to a patient. Drivers for real gateways (an SMS aggregator, the WhatsApp
// Business API, SMTP) are added here; nothing else changes. Decision 0021.
export interface MessagingDriver {
  readonly enabled: boolean;
  send(message: { channel: 'SMS' | 'WHATSAPP' | 'EMAIL'; recipient: string; body: string }): Promise<{ providerRef: string }>;
}

const none: MessagingDriver = {
  enabled: false,
  async send() {
    throw new Error('Messaging is off');
  },
};

// For development: says a message was sent, without its content or recipient (patient data).
const consoleDriver: MessagingDriver = {
  enabled: true,
  async send(message) {
    const providerRef = `console-${Date.now()}`;
    logger.info({ channel: message.channel, providerRef }, 'Outbound message sent (console driver)');
    return { providerRef };
  },
};

export const messaging: MessagingDriver = env.MESSAGING_PROVIDER === 'console' ? consoleDriver : none;
