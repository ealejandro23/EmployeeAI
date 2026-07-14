export const SERVICE_NAMES = {
  API_GATEWAY: 'api-gateway',
  AUTH: 'auth-service',
  USER: 'user-service',
  TENANT: 'tenant-service',
  AI_AGENT: 'ai-agent-service',
  WHATSAPP: 'whatsapp-service',
  VOICE: 'voice-service',
  CHAT: 'chat-service',
  CALENDAR: 'calendar-service',
  CRM: 'crm-service',
  KNOWLEDGE: 'knowledge-service',
  NOTIFICATION: 'notification-service',
  ANALYTICS: 'analytics-service',
  PAYMENT: 'payment-service',
  DOCUMENT: 'document-service',
} as const;

export const RABBITMQ_QUEUES = {
  CONVERSATION_EVENTS: 'conversation.events',
  MESSAGE_EVENTS: 'message.events',
  CUSTOMER_EVENTS: 'customer.events',
  NOTIFICATION_EVENTS: 'notification.events',
  ANALYTICS_EVENTS: 'analytics.events',
  AI_RESPONSE: 'ai.response',
} as const;

export const REDIS_KEYS = {
  SESSION_PREFIX: 'session:',
  RATE_LIMIT_PREFIX: 'ratelimit:',
  TENANT_CACHE_PREFIX: 'tenant:',
  USER_CACHE_PREFIX: 'user:',
  CONVERSATION_LOCK_PREFIX: 'conv_lock:',
} as const;

export const CACHE_TTL = {
  SHORT: 60,
  MEDIUM: 300,
  LONG: 3600,
  DAY: 86400,
} as const;
