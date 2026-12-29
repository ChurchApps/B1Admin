import { useQuery } from "@tanstack/react-query";
import { DateHelper, Locale } from "@churchapps/apphelper";
import { Box, Stack, Typography } from "@mui/material";
import { StatusBadge, type StatusTone } from "../../components/ui";
import { AdminPanel } from "./AdminPanel";

interface JobProblem {
  job: string;
  runsOn: "AWS" | "GitHub";
  lastSuccess?: string;
}

interface TodayResponse {
  jobs?: { problems: JobProblem[]; recorded: boolean; githubUnknown: boolean };
}

const label = (key: string, fallback: string) => Locale.label("serverAdmin.todayTab." + key, fallback);

const Tile = ({ title, value, tone }: { title: string; value: string; tone: StatusTone }) => (
  <Box sx={{ p: 2, border: "1px solid var(--b1-border)", borderRadius: "var(--b1-radius-control)" }}>
    <Typography variant="body2" sx={{ color: "text.secondary", mb: 1 }}>{title}</Typography>
    <StatusBadge variant="dot" tone={tone}>{value}</StatusBadge>
  </Box>
);

// Harm first, then what needs a person. A part nothing fills yet says so, so it is never read as good news.
export const TodayTab = () => {
  const { data, isLoading } = useQuery<TodayResponse>({ queryKey: ["/serverHealth/today", "MembershipApi"], refetchInterval: 5 * 60 * 1000 });
  const jobs = data?.jobs;
  const problems = jobs?.problems ?? [];

  const jobsTile = (): { value: string; tone: StatusTone } => {
    if (isLoading) return { value: Locale.label("common.loading"), tone: "neutral" };
    if (!jobs) return { value: label("unknown", "Couldn't check"), tone: "warning" };
    if (problems.length > 0) return { value: label("jobsStopped", "{} need attention").replace("{}", problems.length.toString()), tone: "danger" };
    if (jobs.githubUnknown) return { value: label("githubUnknown", "Couldn't check GitHub"), tone: "warning" };
    if (!jobs.recorded) return { value: label("noRuns", "No runs recorded yet"), tone: "neutral" };
    return { value: label("jobsOk", "All ran on time"), tone: "success" };
  };

  const notYet = { value: label("notWatched", "Not watched yet"), tone: "neutral" as const };

  return (
    <AdminPanel headerText={label("title", "Today")} subtitle={label("subtitle", "What needs a person now.")}>
      <Stack spacing={3}>
        <Box data-testid="today-tiles" sx={{ display: "grid", gap: 2, gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr", lg: "1fr 1fr 1fr" } }}>
          <Tile title={label("harm", "Harm happening now")} {...notYet} />
          <Tile title={label("needsPerson", "Needs a person")} {...notYet} />
          <Tile title={label("waiting", "Waiting more than a day")} {...notYet} />
          <Tile title={label("switchedOff", "Parts switched off")} {...notYet} />
          <Tile title={label("jobs", "Scheduled jobs")} {...jobsTile()} />
          <Tile title={label("releases", "Releases")} {...notYet} />
        </Box>
        {problems.length > 0 && (
          <Box data-testid="today-job-problems">
            <Typography variant="h3" component="h3" sx={{ mb: 1 }}>{label("jobsHeading", "Jobs that stopped or keep failing")}</Typography>
            <Stack spacing={1}>
              {problems.map((p) => (
                <Box key={p.runsOn + p.job} sx={{ p: 1.5, bgcolor: "var(--b1-canvas)", borderRadius: "var(--b1-radius-control)" }}>
                  <Typography variant="body2" sx={{ fontWeight: 600 }}>{p.job} ({p.runsOn})</Typography>
                  <Typography variant="body2" sx={{ color: "text.secondary" }}>
                    {p.lastSuccess
                      ? label("lastSuccess", "Last success: {}").replace("{}", DateHelper.prettyDateTime(DateHelper.toDate(p.lastSuccess)))
                      : label("noSuccess", "No success on record")}
                  </Typography>
                </Box>
              ))}
            </Stack>
          </Box>
        )}
      </Stack>
    </AdminPanel>
  );
};
