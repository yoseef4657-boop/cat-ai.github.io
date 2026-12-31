export interface WebSource {
  title: string;
  url: string;
}

export interface ChatAttachment {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  data?: string; // base64 without data: prefix for images
  previewUrl?: string; // object/data URL for local preview
  textContent?: string; // plain text for code/txt files
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: number;
  attachments?: ChatAttachment[];
  sources?: WebSource[];
  error?: string;
}

export interface Conversation {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  messages: ChatMessage[];
}

export interface ChatSettings {
  systemPrompt: string;
  profileName: string;
  profileRole: string;
}

export interface ArtifactItem {
  id: string;
  title: string;
  language: string;
  code: string;
}
