import { MenuItem, Select, Table, TableBody, TableCell, TableHead, TableRow } from "@mui/material";
import type { SelectChangeEvent } from "@mui/material";
import React from "react";
import { Locale } from "@churchapps/apphelper";
import type { RowAnswers } from "../../types";

type Props = {
  cols: number[]
  parsedData: RowAnswers;
  onRealtimeChange: (parsedData: RowAnswers) => void;
};

export function RowMobileSizes(props: Props) {
  const mobileSizes: number[] = [];
  props.parsedData.columns?.split(",").forEach(() => mobileSizes.push(12));
  props.parsedData.mobileSizes?.split(",").forEach((c: string, idx:number) => mobileSizes[idx] = parseInt(c));

  const updateMobileSizes = () => {
    const data = { ...props.parsedData };
    data.mobileSizes = mobileSizes.toString();
    props.onRealtimeChange(data);
  };

  const handleColumnChange = (e: SelectChangeEvent<number>, idx: number) => {
    const val = parseInt(e.target.value.toString());
    mobileSizes[idx] = val;
    updateMobileSizes();
  };

  const getCustomSizes = () => {
    const result: React.ReactElement[] = [];
    props.cols.forEach((c:number, idx:number) => {
      const index = idx;
      const mobileSize = (mobileSizes.length > idx) ? mobileSizes[idx] || 12 : 12;
      result.push(<TableRow key={idx}>
        <TableCell>{c}</TableCell>
        <TableCell>
          <Select name="width" fullWidth size="small" value={mobileSize} onChange={(e) => handleColumnChange(e, index)} data-testid={`mobile-width-select-${index}`} inputProps={{ "aria-label": Locale.label("site.rowMobileSizes.selectAria").replace("{number}", String(index + 1)) }}>
            <MenuItem value="1" data-testid="mobile-width-1" aria-label={Locale.label("site.rowMobileSizes.widthAria1")}>{Locale.label("site.rowMobileSizes.size1")}</MenuItem>
            <MenuItem value="2" data-testid="mobile-width-2" aria-label={Locale.label("site.rowMobileSizes.widthAria2")}>{Locale.label("site.rowMobileSizes.size2")}</MenuItem>
            <MenuItem value="3" data-testid="mobile-width-3" aria-label={Locale.label("site.rowMobileSizes.widthAria3")}>{Locale.label("site.rowMobileSizes.size3")}</MenuItem>
            <MenuItem value="4" data-testid="mobile-width-4" aria-label={Locale.label("site.rowMobileSizes.widthAria4")}>{Locale.label("site.rowMobileSizes.size4")}</MenuItem>
            <MenuItem value="5" data-testid="mobile-width-5" aria-label={Locale.label("site.rowMobileSizes.widthAria5")}>{Locale.label("site.rowMobileSizes.size5")}</MenuItem>
            <MenuItem value="6" data-testid="mobile-width-6" aria-label={Locale.label("site.rowMobileSizes.widthAria6")}>{Locale.label("site.rowMobileSizes.size6")}</MenuItem>
            <MenuItem value="7" data-testid="mobile-width-7" aria-label={Locale.label("site.rowMobileSizes.widthAria7")}>{Locale.label("site.rowMobileSizes.size7")}</MenuItem>
            <MenuItem value="8" data-testid="mobile-width-8" aria-label={Locale.label("site.rowMobileSizes.widthAria8")}>{Locale.label("site.rowMobileSizes.size8")}</MenuItem>
            <MenuItem value="9" data-testid="mobile-width-9" aria-label={Locale.label("site.rowMobileSizes.widthAria9")}>{Locale.label("site.rowMobileSizes.size9")}</MenuItem>
            <MenuItem value="10" data-testid="mobile-width-10" aria-label={Locale.label("site.rowMobileSizes.widthAria10")}>{Locale.label("site.rowMobileSizes.size10")}</MenuItem>
            <MenuItem value="11" data-testid="mobile-width-11" aria-label={Locale.label("site.rowMobileSizes.widthAria11")}>{Locale.label("site.rowMobileSizes.size11")}</MenuItem>
            <MenuItem value="12" data-testid="mobile-width-12" aria-label={Locale.label("site.rowMobileSizes.widthAria12")}>{Locale.label("site.rowMobileSizes.size12")}</MenuItem>
          </Select>
        </TableCell>
      </TableRow>);
    });

    return (<>
      <div style={{ marginTop: 10 }}><b>{Locale.label("site.rowMobileSizes.customizeLayout")}</b></div>
      <p><i>{Locale.label("site.rowMobileSizes.mobileWidthsHelper")}</i></p>
      <Table size="small">
        <TableHead>
          <TableRow>
            <TableCell>{Locale.label("site.rowMobileSizes.desktopWidth")}</TableCell>
            <TableCell>{Locale.label("site.rowMobileSizes.mobileWidth")}</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {result}
        </TableBody>
      </Table><br /></>);
  };

  return (
    <>
      {getCustomSizes()}
    </>
  );


}
