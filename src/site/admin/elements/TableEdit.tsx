
import type { SelectChangeEvent } from "@mui/material";
import { MarkdownPreviewLight } from "@churchapps/apphelper/markdown";
import { HtmlEditor } from "../../../components/ui/RichTextEditors";
import { Locale } from "@churchapps/apphelper";
import { Button, FormControl, FormHelperText, Grid, InputLabel, MenuItem, Select, Table, TableBody, TableCell, TableRow, TextField } from "@mui/material";
import React from "react";

type TableAnswers = {
  contents?: string[][];
  head?: boolean;
  markdown?: boolean;
  size?: string;
};

type Props = {
  parsedData: TableAnswers;
  onRealtimeChange: (parsedData: TableAnswers) => void;
};

export function TableEdit(props: Props) {
  const contents:string[][] = props.parsedData.contents || [["", ""], ["", ""], ["", ""], ["", ""]];
  const rows = contents.length;
  const cols = (contents.length > 0) ? contents[0].length : 0;
  const markdown = props.parsedData.markdown || false;
  const [editCellIdx, setEditCellIdx] = React.useState<number[] | null>(null);
  const [rowsText, setRowsText] = React.useState(rows.toString());
  const [colsText, setColsText] = React.useState(cols.toString());

  // Re-sync on the counts, not on props.contents — the parent re-parses answersJSON
  // every render, so that array's identity changes even while the grid is unchanged.
  React.useEffect(() => { setRowsText(rows.toString()); }, [rows]);
  React.useEffect(() => { setColsText(cols.toString()); }, [cols]);

  const updateRows = (newRows: number) => {
    const c = [...contents];
    if (newRows > rows) {
      for (let i = rows; i < newRows; i++) c.push(new Array(cols).fill(""));
    } else c.splice(newRows, rows - newRows);
    return c;
  };

  const updateCols = (newCols: number) => {
    const c = [...contents];
    for (let i = 0; i < c.length; i++) {
      if (newCols > cols) {
        for (let j = cols; j < newCols; j++) c[i].push("");
      } else c[i].splice(newCols, cols - newCols);
    }
    return c;
  };

  // Resizing on every keystroke would truncate the grid on the intermediate "1" of "12".
  const commit = (name: "rows" | "columns") => {
    const isRows = name === "rows";
    const current = isRows ? rows : cols;
    const n = Number(isRows ? rowsText : colsText);
    if (!Number.isInteger(n) || n < 1) {
      if (isRows) setRowsText(rows.toString()); else setColsText(cols.toString());
      return;
    }
    if (n === current) return;
    props.onRealtimeChange({ ...props.parsedData, contents: isRows ? updateRows(n) : updateCols(n) });
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement> | SelectChangeEvent<string>) => {
    e.preventDefault();
    const data = { ...props.parsedData };
    if (e.target.name === "head") data.head = (e.target.value === "true");
    if (e.target.name === "markdown") data.markdown = (e.target.value === "true");
    if (e.target.name === "size") data.size = e.target.value;
    if (e.target.name.startsWith("cell-")) {
      const parts = e.target.name.split("-");
      const row = parseInt(parts[1]);
      const col = parseInt(parts[2]);
      const c = [...contents];
      c[row][col] = e.target.value;
      data.contents = c;
    }
    props.onRealtimeChange(data);
  };

  const getMarkdownEditor = () => {
    const row = editCellIdx![0];
    const col = editCellIdx![1];
    return (<>
      <HtmlEditor value={contents[row][col]} onChange={val => {
        const c = [...contents];
        c[row][col] = val;
        const data = { ...props.parsedData };
        data.contents = c;
        props.onRealtimeChange({ ...props.parsedData, contents: c });
      }} />
      <Button style={{ float: "right" }} onClick={() => { setEditCellIdx(null); }} data-testid="table-cell-done-button">{Locale.label("common.done")}</Button>
      <br />
    </>);
  };

  const getGrid = () => {
    const result: React.ReactElement[] = [];
    for (let i = 0; i < rows; i++) {
      const row: React.ReactElement[] = [];
      for (let j = 0; j < cols; j++) {
        if (markdown) row.push(<TableCell key={j} style={{ cursor: "pointer" }} onClick={() => { setEditCellIdx([i, j]); }}><MarkdownPreviewLight value={contents[i][j] || Locale.label("site.tableEdit.empty")} /></TableCell>);
        else row.push(<TableCell key={j}><TextField fullWidth size="small" label="" style={{ margin: 0 }} name={"cell-" + i + "-" + j} value={contents[i][j]} onChange={handleChange} data-testid={`table-cell-${i}-${j}-input`} /></TableCell>);
      }
      result.push(<TableRow key={i}>{row}</TableRow>);
    }
    return (<Table size="small"><TableBody>{result}</TableBody></Table>);
  };

  return (
    <>
      <Grid container columnSpacing={3}>
        <Grid size={{ md: 6, xs: 12 }}>
          <TextField fullWidth size="small" label={Locale.label("site.tableEdit.rows")} name="rows" value={rowsText} onChange={e => setRowsText(e.target.value)} onBlur={() => commit("rows")} onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); commit("rows"); } }} data-testid="table-rows-input" />
        </Grid>
        <Grid size={{ md: 6, xs: 12 }}>
          <TextField fullWidth size="small" label={Locale.label("site.tableEdit.columns")} name="columns" value={colsText} onChange={e => setColsText(e.target.value)} onBlur={() => commit("columns")} onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); commit("columns"); } }} data-testid="table-columns-input" />
        </Grid>
        <Grid size={{ md: 6, xs: 12 }}>
          <FormControl fullWidth size="small">
            <InputLabel>{Locale.label("site.tableEdit.firstRowHeader")}</InputLabel>
            <Select inputProps={{ "aria-label": Locale.label("site.tableEdit.firstRowHeader") }} fullWidth label={Locale.label("site.tableEdit.firstRowHeader")} size="small" name="head" value={props.parsedData.head?.toString() || "false"} onChange={handleChange}>
              <MenuItem value="true">{Locale.label("site.tableEdit.yes")}</MenuItem>
              <MenuItem value="false">{Locale.label("site.tableEdit.no")}</MenuItem>
            </Select>
          </FormControl>

        </Grid>
        <Grid size={{ md: 6, xs: 12 }}>
          <FormControl fullWidth size="small">
            <InputLabel>{Locale.label("site.tableEdit.textFormatting")}</InputLabel>
            <Select inputProps={{ "aria-label": Locale.label("site.tableEdit.textFormatting") }} fullWidth label={Locale.label("site.tableEdit.textFormatting")} size="small" name="markdown" value={props.parsedData.markdown?.toString() || "false"} onChange={handleChange}>
              <MenuItem value="true">{Locale.label("site.tableEdit.yes")}</MenuItem>
              <MenuItem value="false">{Locale.label("site.tableEdit.no")}</MenuItem>
            </Select>
            <FormHelperText>{Locale.label("site.tableEdit.markdownHelper")}</FormHelperText>
          </FormControl>

        </Grid>
      </Grid>

      <FormControl fullWidth size="small">
        <InputLabel>{Locale.label("site.tableEdit.size")}</InputLabel>
        <Select inputProps={{ "aria-label": Locale.label("site.tableEdit.size") }} fullWidth label={Locale.label("site.tableEdit.size")} size="small" name="size" value={props.parsedData.size?.toString() || "medium"} onChange={handleChange}>
          <MenuItem value="medium">{Locale.label("site.tableEdit.medium")}</MenuItem>
          <MenuItem value="small">{Locale.label("site.tableEdit.sizeSmall")}</MenuItem>
        </Select>
      </FormControl>
      {editCellIdx && getMarkdownEditor()}
      {!editCellIdx && getGrid()}
    </>
  );

}
