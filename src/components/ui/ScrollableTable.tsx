import { Box, Table, type TableProps } from "@mui/material";
import { tableScrollSx } from "./tableStyles";

export function ScrollableTable({ label, ...props }: TableProps & { label: string }) {
  return (
    <Box role="region" aria-label={label} tabIndex={0} sx={{ ...tableScrollSx, "@media print": { overflow: "visible" } }}>
      <Table {...props} />
    </Box>
  );
}
