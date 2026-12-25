import { useQuery } from "@tanstack/react-query";
import { UserHelper } from "@churchapps/apphelper";
import type { PaymentGateway } from "@churchapps/apphelper/donations";
import { usePublicSettings } from "./usePublicSettings";

export function useGivingGateways(enabled = true) {
  const churchId = UserHelper.currentUserChurch?.church?.id;
  return useQuery<PaymentGateway[]>({
    staleTime: 5_000,
    queryKey: ["/gateways", "GivingApi", churchId],
    enabled: enabled && !!churchId,
    retry: false,
    refetchOnWindowFocus: false
  });
}

export function useChurchCurrency(enabled = true) {
  const churchId = UserHelper.currentUserChurch?.church?.id;
  const gateways = useGivingGateways(enabled);
  const needsSettings = enabled && gateways.data?.length === 0;
  const settings = usePublicSettings(churchId, needsSettings);
  const currency = needsSettings ? settings.data?.currency?.toLowerCase() : gateways.data?.[0]?.currency;
  const ready = !enabled || !churchId || (gateways.isFetched && (!needsSettings || settings.isFetched));
  return { currency: currency || "usd", ready, gateways: gateways.data || [] };
}
