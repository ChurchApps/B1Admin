import { useChurchCurrency } from "../../hooks/useChurchCurrency";
import React from "react";
import { type DonationBatchInterface, type DonationInterface, type FundDonationInterface, type FundInterface, type PersonInterface } from "@churchapps/helpers";
import { ApiHelper, DateHelper, Locale } from "@churchapps/apphelper";
import { FormControl, FormHelperText, Grid, InputAdornment, InputLabel, MenuItem, Select, TextField, Typography } from "@mui/material";
import { Sheet } from "../../components/ui";
import { isNoAmountInKind } from "./inKindGift";
import { CustomSlot, useEditScreenFields, useFormCustomization, requiredOverrideErrors, useCustomValuesSaver } from "../../customizations";

interface Props {
  open: boolean;
  person: PersonInterface;
  onClose: () => void;
  onSaved: () => void;
}

// Same write path as BulkDonationEntry: one /donations post carrying the fund row.
export const LogGiftDialog: React.FC<Props> = ({ open, person, onClose, onSaved }) => {
  const [funds, setFunds] = React.useState<FundInterface[]>([]);
  const { currency } = useChurchCurrency(open);
  const [date, setDate] = React.useState(DateHelper.formatHtml5Date(new Date()));
  const [amount, setAmount] = React.useState("");
  const [fundId, setFundId] = React.useState("");
  const [method, setMethod] = React.useState("Check");
  const [methodDetails, setMethodDetails] = React.useState("");
  const [notes, setNotes] = React.useState("");
  const [amountError, setAmountError] = React.useState("");
  const [saveError, setSaveError] = React.useState("");

  // The gift as entered so far, for donation.edit inputs and fieldOverrides showIf.
  const draft = React.useMemo<DonationInterface>(() => ({ personId: person.id, amount: Number(amount.replace(/[^0-9.]/g, "")) || undefined, donationDate: date, method, methodDetails, notes }), [person.id, amount, date, method, methodDetails, notes]);
  const extra = useEditScreenFields({ screenId: "donation.edit", entityId: null, record: draft });
  const saveCustomValues = useCustomValuesSaver(extra);
  const fc = useFormCustomization("donation.edit", extra.scope);
  const dateO = fc.field("donation.donationDate");
  const amountO = fc.field("donation.amount");
  const methodO = fc.field("donation.method");
  const detailsO = fc.field("donation.methodDetails");
  const notesO = fc.field("donation.notes");

  React.useEffect(() => {
    if (!open) return;
    setDate(DateHelper.formatHtml5Date(new Date()));
    setAmount("");
    setMethod("Check");
    setMethodDetails("");
    setNotes("");
    setAmountError("");
    setSaveError("");
    extra.reset();
    ApiHelper.get("/funds", "GivingApi")
      .then((data: FundInterface[]) => {
        setFunds(data || []);
        setFundId((data || [])[0]?.id || "");
      })
      .catch(() => setFunds([]));
  }, [open]);

  const resolveBatch = async (): Promise<{ id?: string; created: boolean }> => {
    const batches: DonationBatchInterface[] = await ApiHelper.get("/donationbatches?startDate=" + date, "GivingApi").catch((): DonationBatchInterface[] => []);
    const existing = (batches || []).find((b) => b.batchDate && DateHelper.formatHtml5Date(DateHelper.toDate(b.batchDate)) === date);
    if (existing?.id) return { id: existing.id, created: false };
    const created: DonationBatchInterface[] = await ApiHelper.post("/donationbatches", [{ name: date, batchDate: date }], "GivingApi");
    return { id: created[0]?.id, created: true };
  };

  const handleSave = async () => {
    const amt = Number(amount.replace(/[^0-9.]/g, ""));
    const noAmount = amt === 0 && isNoAmountInKind(method, amt);
    if (!noAmount && !(amt > 0)) {
      setAmountError(Locale.label("donations.logGift.amountError", "Enter an amount greater than zero, such as 25.00."));
      return;
    }
    setAmountError("");
    setSaveError("");
    if (noAmount && !methodDetails.trim()) {
      setSaveError(Locale.label("donations.logGift.itemRequired", "Describe the item, or enter an amount."));
      return;
    }
    const errs = [
      ...requiredOverrideErrors([
        { override: method === "Cash" ? { hidden: true } : detailsO, value: methodDetails, label: detailsO.label ?? detailsLabel },
        { override: notesO, value: notes, label: notesO.label ?? Locale.label("donation.page.notes") }
      ]),
      ...extra.validate()
    ];
    if (errs.length) {
      setSaveError(errs.join(" "));
      return;
    }
    let batch: { id?: string; created: boolean } = { created: false };
    let donationId = "";
    try {
      batch = await resolveBatch();
      // The fund row rides with the gift so a Donation trigger sees the fund when it fires.
      const fundDonation: FundDonationInterface = { fundId, amount: amt, currency };
      const donation = extra.applyNative({ personId: person.id, batchId: batch.id, amount: amt, currency, donationDate: date, method, methodDetails: methodDetails || undefined, notes: notes || undefined, fundDonations: [fundDonation] });
      const saved: DonationInterface[] = await ApiHelper.post("/donations", [donation], "GivingApi");
      donationId = saved[0].id || "";
      // Reports its own failure: the gift is saved, so it isn't rolled back for a custom value.
      await saveCustomValues(donationId);
      onSaved();
    } catch {
      if (donationId) await ApiHelper.delete("/donations/" + donationId, "GivingApi").catch(() => { /* best effort */ });
      if (batch.created && batch.id) await ApiHelper.delete("/donationbatches/" + batch.id, "GivingApi").catch(() => { /* best effort */ });
      setSaveError(Locale.label("common.saveError"));
    }
  };

  const detailsLabel = method === "Check" ? Locale.label("donations.donationEdit.checkNum") : method === "Card" ? Locale.label("donations.donationEdit.lastDig") : method === "In-Kind" ? Locale.label("donations.donationEdit.item") : method === "Mobile Money" ? Locale.label("donations.donationEdit.mobileDetails") : "";
  const currencyCode = (currency || "usd").toUpperCase();

  return (
    <Sheet
      open={open}
      title={Locale.label("donations.logGift.title", "Log a gift")}
      onClose={onClose}
      onSubmit={handleSave}
      error={saveError}
      saveDisabled={!fundId}
      data-testid="log-gift-form"
      saveTestId="log-gift-save">
      <Typography variant="body2" color="text.secondary">{person.name?.display}</Typography>
      {!dateO.hidden && (
        <TextField
          label={dateO.label ?? Locale.label("donations.donationEdit.date")}
          type="date"
          value={date}
          onChange={(e) => setDate(e.target.value)}
          required
          helperText={dateO.helperText}
          disabled={dateO.readOnly}
          slotProps={{ inputLabel: { shrink: true } }}
        />
      )}
      <TextField
        label={amountO.label ?? Locale.label("donation.page.amount")}
        placeholder={amountO.placeholder}
        value={amount}
        onChange={(e) => setAmount(e.target.value)}
        required={method !== "In-Kind"}
        autoFocus
        error={!!amountError}
        helperText={amountError || amountO.helperText || undefined}
        slotProps={{
          htmlInput: { inputMode: "decimal", "data-testid": "log-gift-amount" },
          input: { endAdornment: <InputAdornment position="end">{currencyCode}</InputAdornment> }
        }}
      />
      <FormControl fullWidth>
        <InputLabel id="log-gift-fund-label">{Locale.label("donations.donationEdit.fund")}</InputLabel>
        <Select labelId="log-gift-fund-label" label={Locale.label("donations.donationEdit.fund")} value={fundId} onChange={(e) => setFundId(e.target.value)}>
          {funds.map((f) => <MenuItem key={f.id} value={f.id}>{f.name}</MenuItem>)}
        </Select>
      </FormControl>
      {!methodO.hidden && (
        <FormControl fullWidth>
          <InputLabel id="log-gift-method-label">{methodO.label ?? Locale.label("donations.donationEdit.method")}</InputLabel>
          <Select labelId="log-gift-method-label" label={methodO.label ?? Locale.label("donations.donationEdit.method")} value={method} onChange={(e) => setMethod(e.target.value)} readOnly={methodO.readOnly}>
            <MenuItem value="Check">{Locale.label("donations.donationEdit.check")}</MenuItem>
            <MenuItem value="Cash">{Locale.label("donations.donationEdit.cash")}</MenuItem>
            <MenuItem value="Card">{Locale.label("donations.donationEdit.card")}</MenuItem>
            <MenuItem value="Mobile Money">{Locale.label("donations.donationEdit.mobileMoney")}</MenuItem>
            <MenuItem value="In-Kind">{Locale.label("donations.donationEdit.inKind")}</MenuItem>
          </Select>
          {methodO.helperText && <FormHelperText>{methodO.helperText}</FormHelperText>}
        </FormControl>
      )}
      {detailsLabel && !detailsO.hidden && (
        <TextField label={detailsO.label ?? detailsLabel} placeholder={detailsO.placeholder} helperText={detailsO.helperText} value={methodDetails} onChange={(e) => setMethodDetails(e.target.value)} disabled={detailsO.readOnly} />
      )}
      {!notesO.hidden && (
        <TextField
          label={notesO.label ?? Locale.label("donation.page.notes")}
          placeholder={notesO.placeholder}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          disabled={notesO.readOnly}
          helperText={notesO.helperText ?? Locale.label("donations.logGift.batchHint", "Saved to the batch for this date; one is created if needed.")}
        />
      )}
      <CustomSlot screenId="donation.edit" slot="fields.extra" layout="grid" context={extra.slotContext} wrap={(c) => <Grid container spacing={2}>{c}</Grid>} />
    </Sheet>
  );
};
