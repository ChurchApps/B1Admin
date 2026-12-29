"use client";

import React from "react";
import type { ReportOutputInterface, ReportResultInterface } from "@churchapps/helpers";
import { Box, Table, TableBody, TableRow, TableCell, TableHead, Tooltip } from "@mui/material";
import { ReportHelper } from "./ReportHelper";
import { serverLabel } from "../../helpers/serverLabels";

interface Props {
  reportResult: ReportResultInterface;
  output: ReportOutputInterface;
}

export const TableReport = (props: Props) => {
  const getHeaders = () => {
    const result: React.ReactElement[] = [];
    props.output.columns.forEach((c, i) => {
      result.push(
        <TableCell key={i} style={{ fontWeight: "bold" }}>
          {serverLabel(c.header)}
        </TableCell>
      );
    });
    return result;
  };

  const getRows = () => {
    const result: React.ReactElement[] = [];
    props.reportResult.table.forEach((d, rowIdx) => {
      const row: React.ReactElement[] = [];
      props.output.columns.forEach((c, colIdx) => {
        const text = ReportHelper.getField(c, d);
        // A row can explain a value: "costPerChurchHow" says how costPerChurch was worked out.
        const how = text && d[c.value + "How"];
        row.push(
          <TableCell key={c.value || colIdx}>
            {how ? (
              <Tooltip title={<Box sx={{ whiteSpace: "pre-line" }}>{how}</Box>} enterTouchDelay={0} slotProps={{ tooltip: { sx: { maxWidth: 480 } } }}>
                <Box component="span" tabIndex={0} sx={{ textDecoration: "underline dotted", textUnderlineOffset: 3, cursor: "help" }}>{text}</Box>
              </Tooltip>
            ) : text}
          </TableCell>
        );
      });
      result.push(<TableRow key={rowIdx}>{row}</TableRow>);
    });
    return result;
  };

  return (
    <Table>
      <TableHead>
        <TableRow>{getHeaders()}</TableRow>
      </TableHead>
      <TableBody>{getRows()}</TableBody>
    </Table>
  );
};
