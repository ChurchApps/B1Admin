export interface WhatsAppTemplate {
  id: string;
  name: string;
  language: string;
  category: string;
  status: string;
  body: string;
  rejectedReason?: string;
}

export interface WhatsAppStarter { key: "notice" | "announcement"; name: string; category: string }

export interface WhatsAppTemplates {
  templates: WhatsAppTemplate[];
  starters: WhatsAppStarter[];
  languages: string[];
  error?: string;
}

// The Api matches the finished text to its template again, so text and template must stay word for word the same.
const BLANK = /\{\{\s*(\w+)\s*\}\}/g;

export const templateBlanks = (body: string): string[] => [...new Set([...body.matchAll(BLANK)].map((m) => m[1]))];

export const fillTemplate = (body: string, values: Record<string, string>): string => body.replace(BLANK, (_m, name) => values[name] || "____");
