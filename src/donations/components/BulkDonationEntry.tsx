import { FormControl, InputAdornment, InputLabel, MenuItem, Select, TextField, Box, Typography, Button, type SelectChangeEvent } from "@mui/material";
import React, { memo, useCallback, useRef, useEffect } from "react";
import { PersonAdd } from "../../components";
import { ApiHelper, DateHelper, ErrorMessages, PersonHelper, Locale, Permissions, UserHelper } from "@churchapps/apphelper";
import { type DonationInterface, type FundDonationInterface, type FundInterface, type PersonInterface } from "@churchapps/helpers";
import { AppDatePicker } from "../../components";
import { Surface } from "../../components/ui";
import { isNoAmountInKind } from "./inKindGift";

// What was already keyed in the quick entry panel, handed to the full editor so the donor and gift are not lost.
export interface DonationDraft {
  person: PersonInterface | null;
  amount?: number;
  fundId?: string;
  date?: string;
  method?: string;
  methodDetails?: string;
  memo?: string;
  notes?: string;
}

interface Props {
  batchId: string;
  batchDate?: string;
  onDateChange?: (date: string) => void;
  funds: FundInterface[];
  currency?: string;
  updatedFunction: () => void;
  onOpenFullEditor?: (draft: DonationDraft) => void;
}

export const BulkDonationEntry = memo((props: Props) => {
  const [selectedPerson, setSelectedPerson] = React.useState<PersonInterface | null>(null);
  const [showPersonSearch, setShowPersonSearch] = React.useState(true);
  const [amount, setAmount] = React.useState("");
  const [methodDetails, setMethodDetails] = React.useState("");
  const searchInputRef = useRef<HTMLInputElement>(null);
  const amountInputRef = useRef<HTMLInputElement>(null);
  const savingRef = useRef(false);
  const [errors, setErrors] = React.useState<string[]>([]);
  const currency = (props.currency || "usd").toLowerCase();
  // Offer "Add New Person" only to staff who may create people; the donor search itself needs no more.
  const canCreatePerson = UserHelper.checkAccess(Permissions.membershipApi.people.edit);

  const [defaultValues, setDefaultValues] = React.useState({
    date: props.batchDate || DateHelper.formatHtml5Date(new Date()),
    method: "Check" as string,
    fundId: props.funds?.[0]?.id || "",
    memo: "",
    notes: ""
  });

  const handlePersonAdd = useCallback((p: PersonInterface | null) => {
    if (p === null) {
      setSelectedPerson(null);
      setShowPersonSearch(false);
      setTimeout(() => amountInputRef.current?.focus(), 100);
    } else {
      setSelectedPerson(p);
      setShowPersonSearch(false);
      setTimeout(() => amountInputRef.current?.focus(), 100);
    }
  }, []);

  const handleAnonymousSelect = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    handlePersonAdd(null);
  }, [handlePersonAdd]);

  const handleDefaultChange = useCallback((field: keyof typeof defaultValues, value: string) => {
    setDefaultValues(prev => ({ ...prev, [field]: value }));
  }, []);

  const handleSave = useCallback(async () => {
    const amt = parseFloat(amount) || 0;
    const noAmount = isNoAmountInKind(defaultValues.method, amt);
    if (!noAmount && !(amt > 0)) {
      setErrors([Locale.label("donations.logGift.amountError", "Enter an amount greater than zero, such as 25.00.")]);
      amountInputRef.current?.focus();
      return;
    }
    if (noAmount && !methodDetails.trim()) {
      setErrors([Locale.label("donations.logGift.itemRequired", "Describe the item, or enter an amount.")]);
      return;
    }
    if (savingRef.current) return;
    savingRef.current = true;
    setErrors([]);

    // The fund row rides with the gift so a Donation trigger sees the fund when it fires.
    const fundDonation: FundDonationInterface = { fundId: defaultValues.fundId, amount: amt, currency };
    const donation: DonationInterface & { memo?: string; fundDonations: FundDonationInterface[] } = {
      batchId: props.batchId,
      personId: selectedPerson?.id || "",
      amount: amt,
      donationDate: defaultValues.date,
      method: defaultValues.method,
      methodDetails: methodDetails || undefined,
      memo: defaultValues.memo || undefined,
      notes: defaultValues.notes || undefined,
      currency,
      fundDonations: [fundDonation]
    };

    try {
      await ApiHelper.post("/donations", [donation], "GivingApi");
    } catch {
      setErrors([Locale.label("common.saveError")]);
      return;
    } finally {
      savingRef.current = false;
    }

    setSelectedPerson(null);
    setShowPersonSearch(true);
    setAmount("");
    setMethodDetails("");
    props.updatedFunction();

    setTimeout(() => searchInputRef.current?.focus(), 100);
  }, [amount, methodDetails, selectedPerson, defaultValues, currency, props]);

  const handleOpenFullEditor = useCallback(() => {
    const amt = parseFloat(amount);
    props.onOpenFullEditor?.({
      person: selectedPerson,
      amount: amt > 0 ? amt : undefined,
      fundId: defaultValues.fundId,
      date: defaultValues.date,
      method: defaultValues.method,
      methodDetails: defaultValues.method === "Cash" ? "" : methodDetails,
      memo: defaultValues.memo,
      notes: defaultValues.notes
    });
  }, [amount, methodDetails, selectedPerson, defaultValues, props]);

  const handleKeyDown = useCallback((e: React.KeyboardEvent) => {
    if (e.key === "Enter") {
      e.preventDefault();
      handleSave();
    }
  }, [handleSave]);

  useEffect(() => {
    if (showPersonSearch) setTimeout(() => searchInputRef.current?.focus(), 100);
  }, [showPersonSearch]);

  useEffect(() => {
    if (props.funds?.[0]?.id && !defaultValues.fundId) setDefaultValues(prev => ({ ...prev, fundId: props.funds[0].id }));
  }, [props.funds, defaultValues.fundId]);

  const methodDetailsLabel = defaultValues.method === "Check" ? Locale.label("donations.donationEdit.checkNum") : defaultValues.method === "In-Kind" ? Locale.label("donations.donationEdit.item") : defaultValues.method === "Mobile Money" ? Locale.label("donations.donationEdit.mobileDetails") : Locale.label("donations.donationEdit.lastDig");

  if (showPersonSearch) {
    return (
      <Surface>
        <Typography variant="h3" component="h2" sx={{ mb: 2 }}>
          {Locale.label("donations.bulkEntry.selectPerson")}
        </Typography>
        <PersonAdd
          getPhotoUrl={PersonHelper.getPhotoUrl}
          addFunction={handlePersonAdd}
          onCreate={canCreatePerson ? handlePersonAdd : undefined}
          showCreatePersonOnNotFound={canCreatePerson}
          inputRef={searchInputRef as React.RefObject<HTMLInputElement>}
          autoSearch
        />
        <Box sx={{ mt: 2 }}>
          <Button variant="text" size="small" onClick={handleAnonymousSelect} data-testid="bulk-donation-anonymous">
            {Locale.label("donations.donationEdit.anon")}
          </Button>
        </Box>
      </Surface>
    );
  }

  return (
    <Surface>
      <ErrorMessages errors={errors} />
      <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", mb: 2 }}>
        <Typography variant="h3" component="h2">
          {selectedPerson?.name?.display || Locale.label("donations.donationEdit.anon")}
        </Typography>
        <Button variant="text" size="small" onClick={() => setShowPersonSearch(true)} data-testid="bulk-donation-change-person">
          {Locale.label("common.change")}
        </Button>
      </Box>

      <Box sx={{ display: "flex", flexDirection: "column", gap: 1.5, mb: 3 }}>
        <Box sx={{ display: "flex", gap: 2 }}>
          <AppDatePicker
            fullWidth
            label={Locale.label("donations.donationEdit.date")}

            value={defaultValues.date}
            onChange={(e) => { handleDefaultChange("date", e.target.value); props.onDateChange?.(e.target.value); }}
            onKeyDown={handleKeyDown}
            size="small"
            data-testid="bulk-donation-date"
          />
          <FormControl fullWidth size="small">
            <InputLabel>{Locale.label("donations.donationEdit.method")}</InputLabel>
            <Select inputProps={{ "aria-label": Locale.label("donations.donationEdit.method") }}
              value={defaultValues.method}
              label={Locale.label("donations.donationEdit.method")}
              onChange={(e: SelectChangeEvent) => handleDefaultChange("method", e.target.value)}
              onKeyDown={handleKeyDown}
              data-testid="bulk-donation-method">
              <MenuItem value="Check">{Locale.label("donations.donationEdit.check")}</MenuItem>
              <MenuItem value="Cash">{Locale.label("donations.donationEdit.cash")}</MenuItem>
              <MenuItem value="Card">{Locale.label("donations.donationEdit.card")}</MenuItem>
              <MenuItem value="Mobile Money">{Locale.label("donations.donationEdit.mobileMoney")}</MenuItem>
              <MenuItem value="In-Kind">{Locale.label("donations.donationEdit.inKind")}</MenuItem>
            </Select>
          </FormControl>
          {props.funds?.length > 1 && (
            <FormControl fullWidth size="small">
              <InputLabel>{Locale.label("donations.donationEdit.fund")}</InputLabel>
              <Select inputProps={{ "aria-label": Locale.label("donations.donationEdit.fund") }}
                value={defaultValues.fundId}
                label={Locale.label("donations.donationEdit.fund")}
                onChange={(e: SelectChangeEvent) => handleDefaultChange("fundId", e.target.value)}
                onKeyDown={handleKeyDown}
                data-testid="bulk-donation-fund">
                {props.funds.map((fund) => (<MenuItem key={fund.id} value={fund.id}>{fund.name}</MenuItem>))}
              </Select>
            </FormControl>
          )}
        </Box>
        <TextField
          fullWidth
          label={Locale.label("donations.donationEdit.memo")}
          value={defaultValues.memo}
          onChange={(e) => handleDefaultChange("memo", e.target.value)}
          onKeyDown={handleKeyDown}
          size="small"
          data-testid="bulk-donation-memo"
        />
        <TextField
          fullWidth
          label={Locale.label("donations.donationEdit.notesInternal")}
          value={defaultValues.notes}
          onChange={(e) => handleDefaultChange("notes", e.target.value)}
          onKeyDown={handleKeyDown}
          size="small"
          data-testid="bulk-donation-notes"
        />
      </Box>

      <Box sx={{ display: "flex", gap: 2, mb: 2 }}>
        <TextField
          inputRef={amountInputRef}
          label={Locale.label("common.amount")}
          type="number"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          onKeyDown={handleKeyDown}
          sx={{ flex: 1, "& .MuiInputBase-input": { typography: "h3", fontVariantNumeric: "tabular-nums" } }}
          autoFocus
          slotProps={{ input: { endAdornment: <InputAdornment position="end" data-testid="bulk-donation-currency">{currency.toUpperCase()}</InputAdornment> } }}
          data-testid="bulk-donation-amount"
        />
        {defaultValues.method !== "Cash" && (
          <TextField
            label={methodDetailsLabel}
            value={methodDetails}
            onChange={(e) => setMethodDetails(e.target.value)}
            onKeyDown={handleKeyDown}
            sx={{ flex: 1, "& .MuiInputBase-input": { typography: "h3", fontVariantNumeric: "tabular-nums" } }}
            data-testid="bulk-donation-method-details"
          />
        )}
      </Box>

      <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", mt: 2 }}>
        <Typography variant="caption" color="text.secondary">
          {Locale.label("donations.bulkEntry.pressEnter")}
        </Typography>
        <Button variant="contained" onClick={handleSave} data-testid="add-donation-submit">
          {Locale.label("donations.bulkEntry.addDonation")}
        </Button>
      </Box>

      {props.onOpenFullEditor && (
        <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 1 }}>
          {Locale.label("donations.bulkEntry.splitFundsHint")}{" "}
          <Button variant="text" size="small" onClick={handleOpenFullEditor} data-testid="bulk-donation-full-editor" sx={{ p: 0, minWidth: 0, verticalAlign: "baseline" }}>
            {Locale.label("donations.bulkEntry.fullEditor")}
          </Button>
        </Typography>
      )}
    </Surface>
  );
});
