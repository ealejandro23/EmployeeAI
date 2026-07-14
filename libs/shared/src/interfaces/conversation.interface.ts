export interface IMessagePayload {
  conversationId: string;
  content: string;
  senderType: string;
  senderId?: string;
  messageType?: string;
  metadata?: Record<string, any>;
}

export interface IConversationMetadata {
  channel: string;
  customerPhone?: string;
  customerEmail?: string;
  customerName?: string;
  initialMessage?: string;
  referralSource?: string;
}

export interface IAIAgentResponse {
  content: string;
  confidence: number;
  intent?: string;
  entities?: Record<string, any>;
  action?: string;
  handoff?: boolean;
  handoffReason?: string;
}

export interface IKnowledgeSearchResult {
  chunkId: string;
  documentId: string;
  content: string;
  score: number;
  metadata: Record<string, any>;
}
