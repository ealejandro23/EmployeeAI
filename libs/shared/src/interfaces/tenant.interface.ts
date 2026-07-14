export interface ITenantSettings {
  businessHours: Record<string, { start: string; end: string } | null>;
  autoReply: boolean;
  workingHoursOnly: boolean;
  welcomeMessage?: string;
  offlineMessage?: string;
  allowedFileTypes?: string[];
  maxFileSize?: number;
}

export interface ITenantAIConfig {
  defaultLanguage: string;
  tone: string;
  responseStyle: string;
  maxContextLength?: number;
  fallbackToHuman?: boolean;
  confidenceThreshold?: number;
}

export interface IBrandingConfig {
  primaryColor?: string;
  secondaryColor?: string;
  logoUrl?: string;
  fontFamily?: string;
  widgetTitle?: string;
  widgetSubtitle?: string;
  welcomeText?: string;
}
