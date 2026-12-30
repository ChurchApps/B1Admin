import { Loading, Locale } from "@churchapps/apphelper";
import { Box, Grid, Typography } from "@mui/material";
import { useQuery } from "@tanstack/react-query";
import { type ReportInterface } from "@churchapps/helpers";
import { ReportOutput } from "../../components/reporting/ReportOutput";
import { ErrorState } from "../../components/ui";
import { SettingsPanel } from "../../settings/components/SettingsPanel";

const label = (key: string, fallback: string) => Locale.label("serverAdmin.scorecardTab." + key, fallback);

export const ScorecardTab = () => {
  const report = useQuery<ReportInterface>({ queryKey: ["/reports/scorecard", "ReportingApi"] });

  const notes = [
    { term: label("active", "Active churches"), text: label("activeNote", "Churches that signed in, plus FreeShow's estimate. A church that uses three products counts once, but one that uses FreeShow and another product counts twice, because FreeShow can't tell us which churches it has. Empty until Google Analytics is connected. Aim: higher each quarter.") },
    { term: label("signedIn", "Signed in"), text: label("signedInNote", "Someone from the church signed in to B1 Admin, B1, Lessons or FreePlay that month. This is a real count. People who stay signed in are missed, so the true number is higher.") },
    { term: label("freeshow", "FreeShow"), text: label("freeshowNote", "An estimate: computers that opened FreeShow that month, from Google Analytics, divided by 3 computers a church. FreeShow has no login, so this can't be counted.") },
    { term: label("countries", "Countries"), text: label("countriesNote", "Where the churches that signed in are, from their addresses. FreeShow isn't in it. Aim: higher than the first count.") },
    { term: label("stayed", "New that stayed"), text: label("stayedNote", "Of the churches that signed up that month, how many kept coming back: they signed in on 5 or more days in their first 90. \"15 of 26\" means 26 signed up and 15 stayed. Empty until all of them have had their 90 days. Aim: higher each quarter.") },
    { term: label("cost", "Cost per church"), text: label("costNote", "All of our 2025 spending, $14,364 a month, divided by active churches. Most of it is people, not hosting. Volunteer time is not in it.") },
    { term: label("equivalent", "Equivalent per church"), text: label("equivalentNote", "What an average active church would pay elsewhere each month, to compare with cost per church. $72 for B1 Admin (Tithely Church Management), $108 for B1 (Tithely's app and website), $85.25 for Lessons (Orange 252 Kids, 26 to 50 children), $19.99 for FreePlay (Playlister, one screen) and $55.58 for FreeShow (ProPresenter, 3 seats). It's an average, because most churches use one or two of these. Prices checked December 2026.") },
    { term: label("reserve", "Reserve"), text: label("reserveNote", "$5,990 at the end of 2025. Aim: $8,100 first, a year of hosting, then $43,100, three months of all spending.") }
  ];

  return (
    <Grid container spacing={3} alignItems="flex-start">
      <Grid size={12} sx={{ overflowX: "auto" }}>
        {report.data && <ReportOutput keyName="scorecard" report={report.data} />}
        {!report.data && (report.isError ? <ErrorState onRetry={() => report.refetch()} /> : <Loading />)}
      </Grid>
      <Grid size={12}>
        <SettingsPanel headerText={label("notes", "What the numbers mean")}>
          <Typography variant="body2" sx={{ mb: 1 }}>{label("hover", "Point at an underlined number to see how it's worked out.")}</Typography>
          <Box component="ul" sx={{ m: 0, pl: 3, typography: "body2", "& li": { mb: 1 } }}>
            {notes.map((n) => (
              <li key={n.term}>
                <Typography component="span" variant="body2" sx={{ fontWeight: 600 }}>{n.term}.</Typography> {n.text}
              </li>
            ))}
          </Box>
        </SettingsPanel>
      </Grid>
    </Grid>
  );
};
