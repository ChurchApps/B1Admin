import { useEffect, useState } from "react";
import type { SelectChangeEvent } from "@mui/material";
import { Button, Chip, FormControl, Icon, InputAdornment, InputLabel, MenuItem, Select, TextField, Typography } from "@mui/material";
import { ApiHelper, CurrencyHelper, ErrorMessages, Locale } from "@churchapps/apphelper";
import type { FundInterface } from "@churchapps/helpers";

type DonateLinkAnswers = {
  url?: string;
  text?: string;
  fundId?: string;
  amounts?: string;
};

type Props = {
  parsedData: DonateLinkAnswers;
  onRealtimeChange: (parsedData: DonateLinkAnswers) => void;
};

export function DonateLinkEdit({ parsedData, onRealtimeChange }: Props) {
  const [funds, setFunds] = useState<FundInterface[] | null>(null);
  const [amounts, setAmounts] = useState<number[]>([]);
  const [amountValue, setAmountValue] = useState<number>();
  const [currency, setCurrency] = useState<string>("usd");
  const [errors, setErrors] = useState<string[]>([]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement> | SelectChangeEvent<string>) => {
    const data = { ...parsedData };
    const val = e.target.value;
    switch (e.target.name) {
      // case "alignment": data.alignment = val; break;
      case "url": data.url = val; break;
      case "text": data.text = val; break;
      case "fundId": data.fundId = val; break;
      case "amount": setAmountValue(+e.target.value); break;
    }
    onRealtimeChange(data);
  };

  const handleAmountAdd = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.preventDefault();
    const data = { ...parsedData };
    let a: number[] = [];
    if (data?.amounts) {
      a = JSON.parse(data?.amounts);
    }
    if (a.length < 5) {
      setErrors([]);
      a.push(amountValue ?? 0);
      setAmounts(a);
      data.amounts = JSON.stringify(a);
      onRealtimeChange(data);
      setAmountValue(0);
    } else {
      setErrors([Locale.label("site.donateLink.maxAmountsAlert")]);
      return;
    }
  };

  const handleAmountDelete = (amount: number) => {
    const data = { ...parsedData };
    const a = JSON.parse(data.amounts as string);
    const idx = a.indexOf(amount);
    a.splice(idx, 1);
    setAmounts(a);
    data.amounts = JSON.stringify(a);
    onRealtimeChange(data);
  };

  useEffect(() => {
    ApiHelper.get("/funds", "GivingApi").then((data: FundInterface[]) => setFunds(data));
    if (parsedData?.amounts) {
      setAmounts(JSON.parse(parsedData.amounts));
    }

    CurrencyHelper.loadCurrency().then((result) => {
      setCurrency(result);
    });
  }, []);

  return (
    <>
      <ErrorMessages errors={errors} />
      {/* <FormControl fullWidth>
        <InputLabel>Link Alignment</InputLabel>
        <Select
          fullWidth
          label="Link Alignment"
          name="alignment"
          value={parsedData.alignment}
          onChange={handleChange}
        >
          <MenuItem value="center">Center</MenuItem>
          <MenuItem value="left">Left</MenuItem>
          <MenuItem value="right">Right</MenuItem>
        </Select>
      </FormControl> */}
      <TextField fullWidth size="small" placeholder={Locale.label("site.donateLink.urlPlaceholder")} helperText={Locale.label("site.donateLink.urlHelper")} label={Locale.label("site.donateLink.urlLabel")} name="url" value={parsedData.url || ""} onChange={handleChange} data-testid="donate-link-url-input" aria-label={Locale.label("site.donateLink.urlAria")} />
      <TextField fullWidth size="small" helperText={Locale.label("site.donateLink.textHelper")} label={Locale.label("site.donateLink.textLabel")} name="text" value={parsedData.text || ""} onChange={handleChange} placeholder={Locale.label("placeholders.element.donateText")} data-testid="donate-link-text-input" aria-label={Locale.label("site.donateLink.textAria")} />

      {!funds || funds.length === 0
        ? (
          <>{Locale.label("site.donateLink.noFunds")}</>
        )
        : (
          <FormControl fullWidth>
            <InputLabel>{Locale.label("site.donateLink.funds")}</InputLabel>
            <Select fullWidth label={Locale.label("site.donateLink.funds")} name="fundId" value={parsedData.fundId} onChange={handleChange} data-testid="donate-link-fund-select" inputProps={{ "aria-label": Locale.label("site.donateLink.selectFund") }}>
              {funds.map((f) => (
                <MenuItem key={f.id} value={f.id} data-testid={`fund-option-${f.id}`} aria-label={f.name}>{f.name}</MenuItem>
              ))}
            </Select>
          </FormControl>
        )}

      <Typography marginTop={1.5}>{Locale.label("site.donateLink.donationAmounts")}</Typography>
      <Typography fontSize={12.5} marginTop={1}>
        {Locale.label("site.donateLink.donationAmountsHelper")}
      </Typography>
      <div>
        {amounts?.map((a) => (<Chip color="primary" size="small" label={`${CurrencyHelper.getCurrencySymbol(currency)} ${a}`} onDelete={() => { handleAmountDelete(a); }} sx={{ mr: 1, mt: 1, minWidth: 70, "& .MuiChip-deleteIcon": { float: "right", marginLeft: "auto" } }} deleteIcon={<Icon>cancel</Icon>} data-testid={`amount-chip-${a}`} aria-label={Locale.label("site.donateLink.removeAmountAria").replace("{amount}", () => `${CurrencyHelper.getCurrencySymbol(currency)} ${a}`)} />))}
      </div>
      <TextField
        fullWidth
        size="small"
        type="number"
        placeholder={Locale.label("site.donateLink.amountPlaceholder")}
        label={Locale.label("site.donateLink.amount")}
        name="amount"
        value={amountValue}
        onChange={handleChange}
        data-testid="donate-amount-input"
        aria-label={Locale.label("site.donateLink.donationAmount")}
        slotProps={{
          input: {
            startAdornment: <InputAdornment position="start">{CurrencyHelper.getCurrencySymbol(currency)}</InputAdornment>,
            endAdornment: <Button size="small" variant="contained" onClick={handleAmountAdd} disabled={!amountValue || amountValue === 0} data-testid="add-amount-button" aria-label={Locale.label("site.donateLink.addAmount")}>{Locale.label("site.donateLink.add")}</Button>,
            inputProps: { min: 0 }
          }
        }}
      />
    </>
  );
}
