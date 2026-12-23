import { Locale } from "@churchapps/apphelper";

const toKey = (text: string) => text.replace(/\+/g, " Plus ").replace(/[^A-Za-z0-9]+(.)?/g, (_m, c) => (c || "").toUpperCase()).replace(/^./, (c) => c.toLowerCase());

/**
 * Shows fixed English text from the Api (report titles and columns, workflow trigger events and fields) in the reader's
 * language. "Last Gift Date" looks up serverLabels.lastGiftDate; text with no entry shows as sent.
 */
export const serverLabel = (text?: string): string => (text ? Locale.label("serverLabels." + toKey(text), text) : "");
