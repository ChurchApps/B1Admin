import { ApiHelper, DateHelper, Locale, Permissions } from "@churchapps/apphelper";
import { type DonationBatchInterface, type DonationInterface, type FundDonationInterface, type FundInterface } from "@churchapps/helpers";
import { useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Box, CircularProgress, TextField, Typography } from "@mui/material";
import { BatchPrintDocument } from "./components/BatchPrintDocument";
import { useRequirePermission } from "../hooks";
import { populateDonationPeople } from "./loadPeopleNames";
import { DonationPrintToolbar } from "./components/DonationPrintToolbar";
import { useDonationPrint } from "./useDonationPrint";

const defaultStart = () => {
  const d = new Date();
  d.setDate(d.getDate() - 30);
  return DateHelper.formatHtml5Date(d);
};

// One request per batch adds up: a year of batches is a hundred-plus calls, and production saw them land all at once,
// again on every window focus. So: at most a few calls in flight, each batch cached on its own (a new range only
// fetches the batches it adds), and no refetch on focus, which also fires when the print dialog closes.
const BATCH_FETCH_CONCURRENCY = 4;
const PRINT_STALE_MS = 5 * 60 * 1000;
const printQueryOptions = { staleTime: PRINT_STALE_MS, refetchOnWindowFocus: false } as const;

async function mapWithLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      results[i] = await fn(items[i]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

// Prints every batch dated within [start, end] (inclusive), one batch per page.
export const PrintAllBatchesPage = () => {
  const denied = useRequirePermission(Permissions.givingApi.donations.view);
  const [searchParams] = useSearchParams();
  const [start, setStart] = useState(searchParams.get("start") || defaultStart());
  const [end, setEnd] = useState(searchParams.get("end") || DateHelper.formatHtml5Date(new Date()));
  const queryClient = useQueryClient();

  const batches = useQuery<DonationBatchInterface[]>({ queryKey: ["/donationbatches?startDate=" + start, "GivingApi"], placeholderData: [], ...printQueryOptions });
  const funds = useQuery<FundInterface[]>({ queryKey: ["/funds", "GivingApi"], placeholderData: [], ...printQueryOptions });
  const rates = useQuery<Record<string, number>>({
    queryKey: ["batchPrintRates"],
    queryFn: async () => (await ApiHelper.get("/donations/exchange-rates", "GivingApi").catch((): null => null))?.rates || {},
    placeholderData: {},
    ...printQueryOptions
  });

  const batchesInRange = useMemo(() => (batches.data || [])
    .filter((b) => {
      const date = b.batchDate ? b.batchDate.toString().split("T")[0] : "";
      return date && date >= start && date <= end;
    })
    .sort((a, b) => (a.batchDate || "").toString().localeCompare((b.batchDate || "").toString())), [batches.data, start, end]);

  const batchIds = useMemo(() => batchesInRange.map((b) => b.id || ""), [batchesInRange]);

  async function fetchBatches<T>(path: string) {
    const entries = await mapWithLimit(batchIds, BATCH_FETCH_CONCURRENCY, async (id) => {
      const rows = await queryClient.fetchQuery<T[]>({ queryKey: [path + "?batchId=" + id, "GivingApi"], staleTime: PRINT_STALE_MS });
      return [id, rows || []] as const;
    });
    return Object.fromEntries(entries);
  }

  const donationsByBatch = useQuery<Record<string, DonationInterface[]>>({
    queryKey: ["batchPrintDonations", batchIds],
    queryFn: async () => {
      // Same key as the batch page, so a batch opened there (or in an earlier range) is not fetched again.
      const cached = await fetchBatches<DonationInterface>("/donations");
      // Copies: names are attached below and must not leak into the shared cache entries.
      const result = Object.fromEntries(Object.entries(cached).map(([id, rows]) => [id, rows.map((donation) => ({ ...donation }))]));
      await populateDonationPeople(Object.values(result).flat());
      return result;
    },
    enabled: !batches.isPlaceholderData,
    ...printQueryOptions
  });

  const fundDonations = useQuery<Record<string, FundDonationInterface[]>>({
    queryKey: ["batchPrintFundDonations", batchIds],
    queryFn: () => fetchBatches<FundDonationInterface>("/fundDonations"),
    enabled: !batches.isPlaceholderData,
    ...printQueryOptions
  });

  const isLoading = batches.isPlaceholderData || funds.isPlaceholderData || !fundDonations.data || rates.isPlaceholderData || !donationsByBatch.data;
  const printable = batchesInRange.filter((b) => (donationsByBatch.data?.[b.id || ""] || []).length > 0);

  const { church, currency, logoUrl } = useDonationPrint(!denied && !isLoading && printable.length > 0, { stayAfterManualPrint: true });

  if (denied) return denied;

  return (
    <>
      <DonationPrintToolbar>
        <Typography variant="h6" sx={{ mr: 2 }}>{Locale.label("donations.printAllBatches.title")}</Typography>
        <TextField type="date" size="small" label={Locale.label("donations.printAllBatches.startDate")} value={start} onChange={(e) => { if (e.target.value) setStart(e.target.value); }} InputLabelProps={{ shrink: true }} data-testid="print-batches-start" />
        <TextField type="date" size="small" label={Locale.label("donations.printAllBatches.endDate")} value={end} onChange={(e) => { if (e.target.value) setEnd(e.target.value); }} InputLabelProps={{ shrink: true }} data-testid="print-batches-end" />
        <Box sx={{ flexGrow: 1 }} />
      </DonationPrintToolbar>
      {isLoading && (
        <Box display="flex" justifyContent="center" p={4}>
          <CircularProgress />
        </Box>
      )}
      {!isLoading && printable.length === 0 && (
        <Typography sx={{ p: 2 }} data-testid="print-batches-empty">{Locale.label("donations.printAllBatches.noBatches")}</Typography>
      )}
      {!isLoading && printable.map((batch, index) => (
        <Box key={batch.id} sx={{ p: 2, ...(index < printable.length - 1 ? { pageBreakAfter: "always", breakAfter: "page" } : {}) }}>
          <BatchPrintDocument
            churchName={church?.name}
            logoUrl={logoUrl}
            batch={batch}
            donations={donationsByBatch.data?.[batch.id || ""] || []}
            fundDonations={fundDonations.data?.[batch.id || ""] || []}
            funds={funds.data || []}
            currency={currency}
            rates={rates.data || {}}
          />
        </Box>
      ))}
    </>
  );
};
