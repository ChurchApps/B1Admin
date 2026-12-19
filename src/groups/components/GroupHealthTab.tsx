import { useQuery } from "@tanstack/react-query";
import { ResponsiveChart } from "../../components/ui/ResponsiveChart";
import { Box, Grid, Stack, Typography, useTheme } from "@mui/material";
import { DateHelper, Loading, Locale, UserHelper, Permissions } from "@churchapps/apphelper";
import { type GroupInterface } from "@churchapps/helpers";
import { RecordHeading } from "../../components/ui";
import { AgeChart } from "../../people/demographics/components/AgeChart";
import { DonutChart } from "../../people/demographics/components/DonutChart";
import { getChartTheme, CHART_PALETTE } from "../../people/demographics/components/chartTheme";

interface GroupHealthData {
  memberCount: number;
  averageAge: number | null;
  joins90: number;
  leaves90: number;
  churnRate90: number;
  monthly: { month: string; joins: number; leaves: number }[];
  demographics: {
    gender: { name: string; count: number }[];
    ageGroups: { group: string; female: number; male: number; unassigned: number }[];
  };
}

interface Props {
  group: GroupInterface;
}

const Stat = ({ label, value }: { label: string; value: string }) => (
  <Box>
    <Typography variant="h2" component="p" sx={{ fontVariantNumeric: "tabular-nums" }}>{value}</Typography>
    <Typography variant="body2" color="text.secondary">{label}</Typography>
  </Box>
);

export const GroupHealthTab = (props: Props) => {
  const theme = useTheme();
  const chartTheme = getChartTheme(theme.palette.mode === "dark");

  const health = useQuery<GroupHealthData>({
    queryKey: [`/groups/${props.group.id}/health`, "MembershipApi"],
    enabled: !!props.group?.id
  });

  const canViewAttendance = UserHelper.checkAccess(Permissions.attendanceApi.attendance.viewSummary);
  const trend = useQuery<{ week: string; visits: number }[]>({
    queryKey: [`/attendancerecords/trend?campusId=0&serviceId=0&serviceTimeId=0&groupId=${props.group.id}`, "AttendanceApi"],
    enabled: !!props.group?.id && !!props.group?.trackAttendance && canViewAttendance
  });

  if (health.isLoading) return <Loading />;
  const data = health.data;
  if (!data) return null;

  // Same order and colors as the Age chart's Female / Male / Unassigned series, whatever order the Api sends.
  const genderOrder = ["Female", "Male"];
  const genderLabels: Record<string, string> = { Female: Locale.label("people.demographics.female"), Male: Locale.label("people.demographics.male") };
  const genderData = [...(data.demographics?.gender || [])]
    .sort((a, b) => (genderOrder.indexOf(a.name) + 1 || 99) - (genderOrder.indexOf(b.name) + 1 || 99))
    .map((g) => ({ ...g, name: genderLabels[g.name] || g.name }));

  const monthlyData: (string | number)[][] = [[Locale.label("groups.groupHealth.month"), Locale.label("groups.groupHealth.joined"), Locale.label("groups.groupHealth.left")]];
  data.monthly?.forEach((m) => monthlyData.push([m.month, m.joins, m.leaves]));
  const hasChanges = data.monthly?.some((m) => m.joins > 0 || m.leaves > 0);

  const trendData: (string | number)[][] = [[Locale.label("groups.groupHealth.week"), Locale.label("groups.groupHealth.attendance")]];
  (trend.data || []).forEach((r) => trendData.push([DateHelper.toDate(r.week).toLocaleDateString(DateHelper.locale), Number(r.visits)]));

  const chartOptions = {
    legend: { position: "bottom", textStyle: chartTheme.textStyle },
    backgroundColor: chartTheme.backgroundColor,
    colors: CHART_PALETTE,
    chartArea: { width: "85%", height: "70%" },
    hAxis: { textStyle: chartTheme.textStyle },
    vAxis: { textStyle: chartTheme.textStyle, gridlines: { color: chartTheme.gridColor }, baselineColor: chartTheme.baselineColor, minValue: 0 }
  };

  return (
    <Box data-testid="group-health-tab">
      <Grid container spacing={3}>
        <Grid size={12}>
          <Stack direction="row" useFlexGap flexWrap="wrap" spacing={{ xs: 3, md: 6 }}>
            <Stat label={Locale.label("groups.groupHealth.members")} value={data.memberCount.toString()} />
            <Stat label={Locale.label("groups.groupHealth.joined90")} value={data.joins90.toString()} />
            <Stat label={Locale.label("groups.groupHealth.left90")} value={data.leaves90.toString()} />
            <Stat label={Locale.label("groups.groupHealth.churn90")} value={`${data.churnRate90}%`} />
          </Stack>
        </Grid>

        <Grid size={{ xs: 12, md: 6 }}>
          <Box component="section">
            <RecordHeading label={Locale.label("groups.groupHealth.membershipChanges")} />
            {hasChanges ? (
              <ResponsiveChart chartType="ColumnChart" data={monthlyData} height="320px" options={{ ...chartOptions, colors: [CHART_PALETTE[2], CHART_PALETTE[1]] }} />
            ) : (
              <Typography color="text.secondary">{Locale.label("people.demographics.noData")}</Typography>
            )}
          </Box>
        </Grid>

        {props.group?.trackAttendance && canViewAttendance && (
          <Grid size={{ xs: 12, md: 6 }}>
            <Box component="section">
              <RecordHeading label={Locale.label("groups.groupHealth.attendanceTrend")} />
              {trendData.length > 1 ? (
                <ResponsiveChart chartType="LineChart" data={trendData} height="320px" options={{ ...chartOptions, legend: { position: "none" } }} />
              ) : (
                <Typography color="text.secondary">{Locale.label("people.demographics.noData")}</Typography>
              )}
            </Box>
          </Grid>
        )}

        <Grid size={{ xs: 12, md: 6 }}>
          <AgeChart title={Locale.label("people.demographics.age")} data={data.demographics?.ageGroups || []} />
        </Grid>
        <Grid size={{ xs: 12, md: 6 }}>
          <DonutChart title={Locale.label("people.demographics.gender")} data={genderData} />
        </Grid>
      </Grid>
    </Box>
  );
};
