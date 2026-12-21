import type { SxProps, Theme } from "@mui/material";

// Row hover is theme-level for every tbody row; these remain for explicit use and the pointer cursor.
export const hoverRowSx: SxProps<Theme> = {
  "&:hover": { backgroundColor: "action.hover" },
  transition: "background-color 140ms"
};

export const clickableRowSx: SxProps<Theme> = {
  cursor: "pointer",
  "&:hover": { backgroundColor: "action.hover" },
  transition: "background-color 140ms"
};

// Money and aligned counts: right-aligned tabular numerals. Put on both the header and body cell.
export const numericCellSx: SxProps<Theme> = { textAlign: "right", fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" };

// Wrap a Table so narrow screens scroll the table, not the page. Add role="region", aria-label and tabIndex={0} on the wrapper.
export const tableScrollSx: SxProps<Theme> = { overflowX: "auto", width: "100%" };

// For short lists whose fields read naturally in order. Keep comparison tables scrollable.
export const stackedListSx: SxProps<Theme> = (theme) => ({
  [theme.breakpoints.down("sm")]: {
    "&, & > tbody, & > tbody > tr, & > tbody > tr > td": { display: "block", width: "100%", minWidth: 0, height: "auto" },
    "& > thead": { position: "absolute", width: "1px", height: "1px", overflow: "hidden", clipPath: "inset(50%)" },
    "& > tbody > tr": { paddingBlock: theme.spacing(1.5), borderBottom: "1px solid " + theme.palette.divider },
    "& > tbody > tr:last-child": { borderBottom: 0 },
    "& > tbody > tr > td": { border: 0, padding: theme.spacing(0.5, 0), textAlign: "left", whiteSpace: "normal", overflowWrap: "anywhere" },
    "& .rowActions": { opacity: 1 },
    "& td:last-child > div": { justifyContent: "flex-start", flexWrap: "wrap" }
  }
});
