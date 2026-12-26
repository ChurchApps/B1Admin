import { useQuery } from "@tanstack/react-query";

const useTextingStatus = () => useQuery<{ enabled?: boolean; channel?: "sms" | "whatsapp" }>({ queryKey: ["/texting/status", "MessagingApi"], placeholderData: {} }).data;

// True when the church has an enabled texting provider, so "Text" options only show where texts can actually go out.
export const useTextingEnabled = (): boolean => !!useTextingStatus()?.enabled;

// True when the church's texts go out over WhatsApp, which only takes wording Meta has approved.
export const useTextsAreWhatsApp = (): boolean => {
  const status = useTextingStatus();
  return !!status?.enabled && status.channel === "whatsapp";
};
