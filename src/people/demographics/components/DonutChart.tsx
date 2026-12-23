import type { GoogleChartWrapper } from "react-google-charts";
import { ResponsiveChart } from "../../../components/ui/ResponsiveChart";
import { Card, CardContent, Typography, useTheme } from "@mui/material";
import { Locale } from "@churchapps/apphelper";
import { CHART_PALETTE, getChartTheme, getSelectableChart } from "./chartTheme";

interface Props {
  title: string;
  data: { name: string; count: number }[];
  onSelect?: (name: string) => void;
  // Display text for a slice; onSelect still gets the stored name.
  labelFor?: (name: string) => string;
}

export const DonutChart = ({ title, data, onSelect, labelFor }: Props) => {
  const theme = useTheme();
  const chartTheme = getChartTheme(theme.palette.mode === "dark");
  const total = data.reduce((sum, d) => sum + d.count, 0);

  const chartData: (string | number)[][] = [[Locale.label("people.demographics.type"), Locale.label("people.demographics.count")]];
  data.forEach((d) => chartData.push([labelFor ? labelFor(d.name) : d.name, d.count]));

  const options = {
    pieHole: 0.6,
    // A one-line bottom legend pages its entries in a narrow card ("1/2"), hiding slices you drill into by
    // clicking the legend. Wrap instead; Google Charts only honors maxLines for a top legend.
    legend: { position: "top", maxLines: 4, textStyle: chartTheme.textStyle },
    backgroundColor: chartTheme.backgroundColor,
    colors: CHART_PALETTE,
    chartArea: { top: 64, width: "90%", height: "70%" },
    pieSliceText: "none"
  };

  const chartEvents = onSelect
    ? [
      {
        eventName: "select" as const,
        callback: ({ chartWrapper }: { chartWrapper: GoogleChartWrapper | null }) => {
          const chart = getSelectableChart(chartWrapper);
          const selection = chart.getSelection();
          if (selection.length > 0 && selection[0].row != null) {
            const item = data[selection[0].row];
            if (item) onSelect(item.name);
            chart.setSelection([]);
          }
        }
      }
    ]
    : undefined;

  return (
    <Card sx={{ height: "100%" }}>
      <CardContent>
        <Typography variant="h3" component="h2" sx={{ mb: 2 }}>{title}</Typography>
        {total > 0 ? (
          <>
            <ResponsiveChart chartType="PieChart" data={chartData} height="320px" options={options} chartEvents={chartEvents} />
            <Typography variant="subtitle1" component="p" align="center">{Locale.label("people.demographics.total")}: {total.toLocaleString()}</Typography>
          </>
        ) : (
          <Typography color="text.secondary">{Locale.label("people.demographics.noData")}</Typography>
        )}
      </CardContent>
    </Card>
  );
};
