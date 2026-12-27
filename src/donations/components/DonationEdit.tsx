import { Alert, FormControl, Grid, InputLabel, MenuItem, Select, TextField, Box } from "@mui/material";
import React, { memo, useCallback, useMemo } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { useNavigate } from "react-router-dom";
import { PersonAdd } from "../../components";
import { ApiHelper, CurrencyHelper, DateHelper, UniqueIdHelper, PersonHelper, Locale, Permissions, UserHelper } from "@churchapps/apphelper";
import { FormCard, LoadingButton, TextAction } from "../../components/ui";
import { useConfirmDelete } from "../../hooks";
import { FundDonations } from "@churchapps/apphelper/donations";
import { type DonationBatchInterface, type DonationInterface, type FundDonationInterface, type FundInterface, type PersonInterface } from "@churchapps/helpers";
import { AppDatePicker } from "../../components";
import { batchOptionLabel, batchOptions } from "./batchOptions";
import { type DonationDraft } from "./BulkDonationEntry";
import { isRefundRow } from "../types";
import { isNoAmountInKind } from "./inKindGift";
import { CustomSlot, useEditScreenFields, useFormCustomization, requiredOverrideErrors, useCustomValuesSaver } from "../../customizations";

interface Props {
  donationId: string;
  // A new gift opened from the quick entry panel starts with the donor and values already keyed there.
  draft?: DonationDraft;
  batchId: string;
  // A new gift starts on the batch date, like the quick entry panel.
  batchDate?: string;
  // Reports the date a new gift was saved with, so the next one starts on it.
  onDateChange?: (date: string) => void;
  funds: FundInterface[];
  updatedFunction: () => void;
  currency?: string;
}

interface DonationFormValues {
  date: string;
  method: string;
  methodDetails: string;
  memo: string;
  notes: string;
}

// The Api also returns the gateway transaction id for online gifts.
type EditableDonation = DonationInterface & { transactionId?: string };

export const DonationEdit = memo((props: Props) => {
  "use no memo"; // compiler caches register() results, breaking RHF field re-registration after reset()
  const [donation, setDonation] = React.useState<EditableDonation>({});
  const [fundDonations, setFundDonations] = React.useState<FundDonationInterface[]>([]);
  // Rows the gateway refund wrote. They are shown, never edited, and still count toward the gift's amount.
  const [refundRows, setRefundRows] = React.useState<FundDonationInterface[]>([]);
  const [showSelectPerson, setShowSelectPerson] = React.useState(false);
  const [refunding, setRefunding] = React.useState(false);
  const [refundError, setRefundError] = React.useState("");
  const [refundPending, setRefundPending] = React.useState(false);
  const [saveError, setSaveError] = React.useState("");
  const [batches, setBatches] = React.useState<DonationBatchInterface[]>([]);

  const { register, handleSubmit, reset, control, watch } = useForm<DonationFormValues>({ defaultValues: { date: "", method: "Check", methodDetails: "", memo: "", notes: "" } });
  const method = watch("method");
  const methodDetails = watch("methodDetails");

  const { confirm, ConfirmDialogElement } = useConfirmDelete();
  const navigate = useNavigate();

  const donationId = UniqueIdHelper.isMissing(props.donationId) ? null : props.donationId;
  const extra = useEditScreenFields({ screenId: "donation.edit", entityId: donationId, record: donation });
  const saveCustomValues = useCustomValuesSaver(extra);
  // showIf sees the signed-in user, the gift as typed and the custom values being edited.
  const dv = useWatch({ control });
  const fc = useFormCustomization("donation.edit", { ...extra.scope, donation: { ...((extra.scope.donation as object) || {}), ...(dv.date ? { donationDate: dv.date } : {}), method: dv.method, methodDetails: dv.methodDetails, notes: dv.notes } });
  const personO = fc.field("donation.personId");
  const dateO = fc.field("donation.donationDate");
  const methodO = fc.field("donation.method");
  const detailsO = fc.field("donation.methodDetails");
  const memoO = fc.field("donation.memo");
  const notesO = fc.field("donation.notes");

  const handleCancel = useCallback(() => props.updatedFunction(), [props.updatedFunction]);

  const handleDelete = useCallback(async () => {
    if (await confirm(Locale.label("donations.donationEdit.confirmMsg"))) {
      ApiHelper.delete("/donations/" + donation.id, "GivingApi").then(() => props.updatedFunction());
    }
  }, [donation.id, props.updatedFunction, confirm]);

  const handleRefund = useCallback(async () => {
    const ok = await confirm(Locale.label("donations.donationEdit.refundConfirm"), { confirmLabel: Locale.label("donations.donationEdit.refundConfirmLabel"), "data-testid": "refund-confirm" });
    if (!ok) return;
    setRefunding(true);
    setRefundError("");
    try {
      const result = await ApiHelper.post("/donate/refund/" + donation.id, {}, "GivingApi");
      // The gateway is still sending the money back; the gift changes to refunded once it confirms.
      if (result?.pending) setRefundPending(true);
      else props.updatedFunction();
    } catch (e) {
      // ApiHelper rethrows the raw JSON body as the message, so dig the gateway error out of it.
      let message = e instanceof Error ? e.message : "";
      try { message = JSON.parse(message).error || message; } catch { /* not JSON */ }
      setRefundError(message || Locale.label("donations.donationEdit.refundFailed"));
    }
    setRefunding(false);
  }, [donation.id, props.updatedFunction, confirm]);

  const refundButton = useMemo(() => {
    if (!UserHelper.checkAccess(Permissions.givingApi.donations.edit) || donation.status !== "complete" || !donation.transactionId || refundPending) return null;
    return (
      <LoadingButton color="warning" loading={refunding} onClick={handleRefund} data-testid="refund-donation">
        {Locale.label("donations.donationEdit.refund")}
      </LoadingButton>
    );
  }, [donation, refunding, refundPending, handleRefund]);

  const footerActions = useMemo(() => {
    if (UniqueIdHelper.isMissing(props.donationId)) return refundButton;
    return (
      <>
        <TextAction data-testid="donation-receipt-link" onClick={() => navigate("/donations/receipt/" + props.donationId)}>{Locale.label("donations.donations.receipt")}</TextAction>
        {refundButton}
      </>
    );
  }, [props.donationId, refundButton, navigate]);

  const getDeleteFunction = useCallback(() => (UniqueIdHelper.isMissing(props.donationId) ? undefined : handleDelete), [props.donationId, handleDelete]);

  const onValid = async (values: DonationFormValues) => {
    // donation.amount follows the fund rows (handleFundDonationsChange), so a gift with nothing in any fund is caught here.
    const noAmount = isNoAmountInKind(values.method, donation.amount) && fundDonations.every((fd) => !fd.amount);
    if (!noAmount && !((donation.amount || 0) > 0)) {
      setSaveError(Locale.label("donations.logGift.amountError", "Enter an amount greater than zero, such as 25.00."));
      return;
    }
    if (noAmount && !values.methodDetails.trim()) {
      setSaveError(Locale.label("donations.logGift.itemRequired", "Describe the item, or enter an amount."));
      return;
    }
    const errs = [
      ...requiredOverrideErrors([
        { override: dateO, value: values.date, label: dateO.label ?? Locale.label("donations.donationEdit.date") },
        { override: methodO, value: values.method, label: methodO.label ?? Locale.label("donations.donationEdit.method") },
        { override: method === "Cash" ? { hidden: true } : detailsO, value: values.methodDetails, label: detailsO.label ?? Locale.label("donations.donationEdit.methodDetails", "Method details") },
        { override: memoO, value: values.memo, label: memoO.label ?? Locale.label("donations.donationEdit.memo") },
        { override: notesO, value: values.notes, label: notesO.label ?? Locale.label("donations.donationEdit.notesInternal") }
      ]),
      ...extra.validate()
    ];
    if (errs.length) {
      setSaveError(errs.join(" "));
      return;
    }
    // New gifts are stamped with the church currency; edited gifts keep the currency they were entered in.
    const currency = (donation.currency || props.currency || "usd").toLowerCase();
    const donationToSave: DonationInterface & { memo?: string } = extra.applyNative({
      ...donation,
      ...(noAmount ? { amount: 0 } : {}),
      currency,
      donationDate: values.date ? DateHelper.formatHtml5Date(values.date) : undefined,
      method: values.method,
      methodDetails: values.methodDetails,
      memo: values.memo,
      notes: values.notes
    });
    setSaveError("");
    try {
      // A new gift carries its fund rows so a Donation trigger sees the funds when it fires.
      const isNew = UniqueIdHelper.isMissing(donation.id);
      // Statements are built from fund rows, so an In-Kind gift with no amount keeps its first row at zero.
      const rows: FundDonationInterface[] = noAmount ? [{ ...(fundDonations[0] || { fundId: props.funds[0]?.id }), amount: 0 }, ...fundDonations.slice(1).map((fd) => ({ ...fd, amount: 0 }))] : fundDonations;
      const newFunds = rows.filter((fd, i) => fd.amount || (noAmount && i === 0)).map((fd) => ({ fundId: fd.fundId, amount: fd.amount, currency: fd.currency || currency }));
      const data = await ApiHelper.post("/donations", [isNew ? { ...donationToSave, fundDonations: newFunds } : donationToSave], "GivingApi");
      const id = data[0].id;
      setDonation((prev) => ({ ...prev, id }));
      if (isNew) {
        await saveCustomValues(id);
        if (donationToSave.donationDate) props.onDateChange?.(donationToSave.donationDate);
        props.updatedFunction();
        return;
      }
      const promises = [];
      const fDonations: FundDonationInterface[] = [];
      rows.forEach((fd, i) => {
        if ((fd.amount === undefined || fd.amount === 0) && !(noAmount && i === 0)) {
          if (!UniqueIdHelper.isMissing(fd.id)) promises.push(ApiHelper.delete("/funddonations/" + fd.id, "GivingApi"));
        } else fDonations.push({ ...fd, donationId: id, currency: fd.currency || currency });
      });
      if (fDonations.length > 0) promises.push(ApiHelper.post("/funddonations", fDonations, "GivingApi"));
      await Promise.all(promises);
      await saveCustomValues(id);
      props.updatedFunction();
    } catch {
      setSaveError(Locale.label("common.saveError"));
    }
  };

  const loadData = useCallback(() => {
    if (UniqueIdHelper.isMissing(props.donationId)) {
      const draft = props.draft;
      const initial: EditableDonation = { donationDate: draft?.date || props.batchDate || DateHelper.formatHtml5Date(new Date()), batchId: props.batchId, amount: draft?.amount || 0, method: draft?.method || "Check" };
      if (draft?.person) { initial.person = draft.person; initial.personId = draft.person.id; }
      setDonation(initial);
      reset({ date: initial.donationDate as string, method: initial.method, methodDetails: draft?.methodDetails || "", memo: draft?.memo || "", notes: draft?.notes || "" });
      const fd: FundDonationInterface = { amount: draft?.amount || 0, fundId: draft?.fundId || props.funds[0]?.id };
      setFundDonations([fd]);
      setRefundRows([]);
      // The quick entry panel already asked who gave; opened any other way, a new gift asks before it can be saved as Anonymous unnoticed.
      setShowSelectPerson(!draft);
    } else {
      setRefundRows([]);
      setShowSelectPerson(false);
      ApiHelper.get("/donations/" + props.donationId, "GivingApi").then(async (data: EditableDonation) => {
        if (!UniqueIdHelper.isMissing(data.personId)) data.person = await ApiHelper.get("/people/" + data.personId!.toString(), "MembershipApi");
        if (data.donationDate) data.donationDate = DateHelper.formatHtml5Date(data.donationDate);
        setDonation(data);
        reset({ date: (data.donationDate as string) || "", method: data.method || "Check", methodDetails: data.methodDetails || "", memo: data.memo || "", notes: data.notes || "" });
      });
      ApiHelper.get("/funddonations?donationId=" + props.donationId, "GivingApi").then((data: FundDonationInterface[]) => {
        setFundDonations(data.filter((fd) => !isRefundRow(fd)));
        setRefundRows(data.filter(isRefundRow));
      });
      ApiHelper.get("/donationbatches", "GivingApi").then((data: DonationBatchInterface[]) => setBatches(data || [])).catch(() => setBatches([]));
    }
  }, [props.donationId, props.draft, props.batchId, props.batchDate, props.funds, reset]);

  const methodDetailsField = useMemo(() => {
    if (method === "Cash" || detailsO.hidden) return null;
    const label = method === "Check" ? Locale.label("donations.donationEdit.checkNum") : method === "In-Kind" ? Locale.label("donations.donationEdit.item") : method === "Mobile Money" ? Locale.label("donations.donationEdit.mobileDetails") : Locale.label("donations.donationEdit.lastDig");
    const placeholder = method === "Check" ? Locale.label("placeholders.donation.checkNumber") : method === "In-Kind" ? Locale.label("placeholders.donation.item") : method === "Mobile Money" ? "" : Locale.label("placeholders.donation.lastDigits");
    return <TextField fullWidth label={detailsO.label ?? label} InputLabelProps={{ shrink: !!methodDetails }} placeholder={detailsO.placeholder ?? placeholder} helperText={detailsO.helperText} inputProps={detailsO.readOnly ? { readOnly: true } : undefined} {...register("methodDetails")} />;
  }, [method, methodDetails, register, detailsO]);

  // Moving a gift to another batch is an edit, so it fires no Donation workflow trigger the way re-entering it would.
  const batchField = useMemo(() => {
    if (UniqueIdHelper.isMissing(props.donationId)) return null;
    return (
      <Grid size={{ xs: 12 }}>
        <FormControl fullWidth>
          <InputLabel id="batch">{Locale.label("donations.donationEdit.batch")}</InputLabel>
          <Select labelId="batch" label={Locale.label("donations.donationEdit.batch")} data-testid="donation-batch-select" value={batches.length > 0 ? donation.batchId || "" : ""} onChange={(e) => setDonation({ ...donation, batchId: e.target.value as string })}>
            {batchOptions(batches, donation.batchId).map((b) => (
              <MenuItem key={b.id} value={b.id}>{batchOptionLabel(b, (d) => DateHelper.prettyDate(d))}</MenuItem>
            ))}
          </Select>
        </FormControl>
      </Grid>
    );
  }, [props.donationId, batches, donation]);

  // Offer "Add New Person" only to staff who may create people.
  const canCreatePerson = UserHelper.checkAccess(Permissions.membershipApi.people.edit);

  const handlePersonAdd = useCallback((p: PersonInterface | null) => {
    const d = { ...donation } as DonationInterface;
    if (p === null) { d.person = undefined; d.personId = ""; } else { d.person = p; d.personId = p.id; }
    setDonation(d);
    setShowSelectPerson(false);
  }, [donation]);

  const handleFundDonationsChange = useCallback((fd: FundDonationInterface[]) => {
    setFundDonations(fd);
    let totalAmount = 0;
    for (const row of [...fd, ...refundRows]) totalAmount += row.amount || 0;
    // Adding fund rows in floating point drifts (10.10 + 20.20 = 30.299999999999997). Four places clears the drift in any currency.
    totalAmount = Math.round(totalAmount * 10000) / 10000;
    if (totalAmount !== donation.amount) setDonation({ ...donation, amount: totalAmount });
  }, [donation, refundRows]);

  const handlePersonSelect = useCallback((ev: React.MouseEvent) => { ev.preventDefault(); setShowSelectPerson(true); }, []);
  const handleAnonymousSelect = useCallback((ev: React.MouseEvent) => { ev.preventDefault(); handlePersonAdd(null); }, [handlePersonAdd]);

  const personSection = useMemo(() => {
    if (showSelectPerson) {
      return (
        <>
          <PersonAdd getPhotoUrl={PersonHelper.getPhotoUrl} addFunction={handlePersonAdd} onCreate={canCreatePerson ? handlePersonAdd : undefined} showCreatePersonOnNotFound={canCreatePerson} />
          <hr />
          <button type="button" className="text-decoration" onClick={handleAnonymousSelect} style={{ background: "none", border: 0, padding: 0, color: "var(--link)", cursor: "pointer" }}>
            {Locale.label("donations.donationEdit.anon")}
          </button>
        </>
      );
    }
    const personText = donation.person === undefined || donation.person === null ? Locale.label("donations.donationEdit.anon") : (donation.person.name?.display || Locale.label("donations.donationEdit.anon"));
    return (
      <div>
        <button type="button" className="text-decoration" data-cy="donating-person" onClick={handlePersonSelect} style={{ background: "none", border: 0, padding: 0, color: "var(--link)", cursor: "pointer" }}>
          {personText}
        </button>
      </div>
    );
  }, [showSelectPerson, donation.person, handlePersonAdd, handlePersonSelect, handleAnonymousSelect]);

  React.useEffect(loadData, [loadData]);

  return (
    <>
      {ConfirmDialogElement}
      <FormCard id="donationBox" icon="volunteer_activism" title={Locale.label("common.edit")} onCancel={handleCancel} onDelete={getDeleteFunction()} onSave={handleSubmit(onValid)} footerActions={footerActions} help="docs/b1-admin/donations/">
        {refundPending && <Alert severity="info" data-testid="refund-pending">{Locale.label("donations.donationEdit.refundPending")}</Alert>}
        {refundError && <Alert severity="error" data-testid="refund-error">{refundError}</Alert>}
        {saveError && <Alert severity="error">{saveError}</Alert>}
        <Box>
          <label>{personO.label ?? Locale.label("common.person")}</label>
          {personSection}
        </Box>
        <Grid container spacing={2}>
          {!dateO.hidden && (
            <Grid size={{ xs: 12, sm: 6 }}>
              <Controller name="date" control={control} render={({ field }) => (
                <AppDatePicker fullWidth label={dateO.label ?? Locale.label("donations.donationEdit.date")} helperText={dateO.helperText} data-testid="donation-date-input" aria-label={Locale.label("donations.donationEdit.ariaDate")} {...field} disabled={dateO.readOnly ?? field.disabled} />
              )} />
            </Grid>
          )}
          {!methodO.hidden && <Grid size={{ xs: 12, sm: 6 }}>
            <Controller
              control={control}
              name="method"
              render={({ field }) => (
                <FormControl fullWidth>
                  <InputLabel id="method">{methodO.label ?? Locale.label("donations.donationEdit.method")}</InputLabel>
                  <Select {...field} labelId="method" label={methodO.label ?? Locale.label("donations.donationEdit.method")} data-testid="payment-method-select" aria-label={Locale.label("donations.donationEdit.ariaMethod")} readOnly={methodO.readOnly}>
                    <MenuItem value="Check">{Locale.label("donations.donationEdit.check")}</MenuItem>
                    <MenuItem value="Cash">{Locale.label("donations.donationEdit.cash")}</MenuItem>
                    <MenuItem value="Card">{Locale.label("donations.donationEdit.card")}</MenuItem>
                    <MenuItem value="Mobile Money">{Locale.label("donations.donationEdit.mobileMoney")}</MenuItem>
                    <MenuItem value="In-Kind">{Locale.label("donations.donationEdit.inKind")}</MenuItem>
                  </Select>
                </FormControl>
              )}
            />
          </Grid>}
          {batchField}
        </Grid>
        {methodDetailsField}
        <FundDonations fundDonations={fundDonations} funds={props.funds} updatedFunction={handleFundDonationsChange} currency={props?.currency} />
        {refundRows.length > 0 && (
          <Alert severity="info" data-testid="donation-refunded-amount">
            {Locale.label("donations.donationEdit.partlyRefunded")
              .replace("{refunded}", CurrencyHelper.formatCurrencyWithLocale(-refundRows.reduce((sum, fd) => sum + (fd.amount || 0), 0), donation.currency || props.currency || "usd"))
              .replace("{amount}", CurrencyHelper.formatCurrencyWithLocale(donation.amount || 0, donation.currency || props.currency || "usd"))}
          </Alert>
        )}
        {!memoO.hidden && <TextField fullWidth label={memoO.label ?? Locale.label("donations.donationEdit.memo")} placeholder={memoO.placeholder} helperText={memoO.helperText} inputProps={memoO.readOnly ? { readOnly: true } : undefined} data-testid="donation-memo-input" {...register("memo")} />}
        {!notesO.hidden && <TextField fullWidth label={notesO.label ?? Locale.label("donations.donationEdit.notesInternal")} data-cy="note" multiline placeholder={notesO.placeholder ?? Locale.label("placeholders.donation.notes")} helperText={notesO.helperText} inputProps={notesO.readOnly ? { readOnly: true } : undefined} data-testid="donation-notes-input" aria-label={Locale.label("donations.donationEdit.ariaNotes")} {...register("notes")} />}
        <CustomSlot screenId="donation.edit" slot="fields.extra" layout="grid" context={extra.slotContext} wrap={(c) => <Grid container spacing={2}>{c}</Grid>} />
      </FormCard>
    </>
  );
});
