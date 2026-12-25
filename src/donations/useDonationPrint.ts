import { useContext, useEffect, useRef } from "react";
import { useSearchParams } from "react-router-dom";
import UserContext from "../UserContext";
import { usePrintLogo } from "../components/PrintChurchHeader";
import { useChurchCurrency } from "../hooks/useChurchCurrency";

interface PrintOptions {
  currency?: string;
  stayAfterManualPrint?: boolean;
}

export function useDonationPrint(ready: boolean, options: PrintOptions = {}) {
  const [searchParams] = useSearchParams();
  const autoprint = searchParams.get("autoprint") === "1";
  const goBack = autoprint || !options.stayAfterManualPrint;
  const hasPrinted = useRef(false);
  const church = useContext(UserContext)?.userChurch?.church;
  const logo = usePrintLogo(church?.id);
  const fallback = useChurchCurrency(!options.currency);

  useEffect(() => {
    if (!goBack) return;
    const close = () => window.history.back();
    window.addEventListener("afterprint", close);
    return () => window.removeEventListener("afterprint", close);
  }, [goBack]);

  useEffect(() => {
    if (!autoprint || !ready || !logo.ready || !fallback.ready || hasPrinted.current) return;
    hasPrinted.current = true;
    window.print();
  }, [autoprint, ready, logo.ready, fallback.ready]);

  return { church, currency: options.currency || fallback.currency, logoUrl: logo.logoUrl };
}
