import { memo, useCallback } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link as RouterLink, useNavigate } from "react-router-dom";
import { ArrowBack as BackIcon } from "@mui/icons-material";
import { type SearchCondition } from "@churchapps/helpers";
import { GlobalStyles, Grid } from "@mui/material";
import { Loading, Locale } from "@churchapps/apphelper";
import { ErrorState, HeaderTextButton, PageContainer, PageHeader } from "../../components/ui";
import { AgeChart } from "./components/AgeChart";
import { DonutChart } from "./components/DonutChart";
import { genderLabel, maritalStatusLabel } from "../../helpers/enumLabels";
import { membershipStatusLabel } from "../helpers/MembershipStatusOptions";

interface DemographicsData {
  total: number;
  ageGroups: { group: string; female: number; male: number; unassigned: number }[];
  membershipStatus: { name: string; count: number }[];
  gender: { name: string; count: number }[];
  maritalStatus: { name: string; count: number }[];
  campus: { name: string; count: number; id: string }[];
}

const googleChartTooltipStyles = { ".google-visualization-tooltip, .google-visualization-tooltip *": { pointerEvents: "none" } };

export const DemographicsPage = memo(() => {
  const query = useQuery<DemographicsData>({ queryKey: ["/people/demographics", "MembershipApi"] });
  const data = query.data;
  const navigate = useNavigate();

  const valueFor = (name: string) => (name === "Unassigned" ? "" : name);

  const labelWith = (label: (value?: string) => string) => (name: string) => (name === "Unassigned" ? Locale.label("people.demographics.unassigned") : label(name));

  const drillTo = useCallback((conditions: SearchCondition[]) => {
    navigate("/people", { state: { searchConditions: conditions } });
  }, [navigate]);

  const drillToField = (field: string) => (name: string) => drillTo([{ field, operator: "equals", value: valueFor(name) }]);

  // Campus drills by id (the slice label is the campus name, not the stored
  // value), so map the clicked name back to its campusId. "Unassigned" -> "".
  const drillToCampus = (name: string) => {
    const id = name === "Unassigned" ? "" : (data?.campus.find((c) => c.name === name)?.id ?? "");
    drillTo([{ field: "campusId", operator: "equals", value: id }]);
  };

  const drillToAge = (group: string, series: "female" | "male" | "unassigned") => {
    const conditions: SearchCondition[] = [];
    if (group.endsWith("+")) {
      conditions.push({ field: "age", operator: "greaterThanEqual", value: group.replace("+", "") });
    } else {
      const [min, max] = group.split("-");
      conditions.push({ field: "age", operator: "greaterThanEqual", value: min });
      conditions.push({ field: "age", operator: "lessThanEqual", value: max });
    }
    const gender = series === "female" ? "Female" : series === "male" ? "Male" : "";
    conditions.push({ field: "gender", operator: "equals", value: gender });
    drillTo(conditions);
  };

  return (
    <>
      <GlobalStyles styles={googleChartTooltipStyles} />
      <PageHeader
        title={Locale.label("people.demographics.title")}
        subtitle={data ? `${Locale.label("people.demographics.total")}: ${data.total.toLocaleString()}` : Locale.label("people.demographics.subtitle")}>
        <HeaderTextButton component={RouterLink} to="/people" startIcon={<BackIcon />} data-testid="demographics-back">{Locale.label("components.wrapper.ppl", "People")}</HeaderTextButton>
      </PageHeader>

      <PageContainer>
        {query.isLoadingError ? <ErrorState onRetry={() => query.refetch()} /> : query.isLoading ? (
          <Loading />
        ) : data ? (
          <Grid container spacing={3}>
            <Grid size={{ xs: 12, lg: 8 }}>
              <AgeChart title={Locale.label("people.demographics.age")} data={data.ageGroups} onSelect={drillToAge} />
            </Grid>
            <Grid size={{ xs: 12, md: 6, lg: 4 }}>
              <DonutChart title={Locale.label("people.demographics.membershipStatus")} data={data.membershipStatus} onSelect={drillToField("membershipStatus")} labelFor={labelWith(membershipStatusLabel)} />
            </Grid>
            <Grid size={{ xs: 12, md: 6, lg: 4 }}>
              <DonutChart title={Locale.label("people.demographics.gender")} data={data.gender} onSelect={drillToField("gender")} labelFor={labelWith(genderLabel)} />
            </Grid>
            <Grid size={{ xs: 12, md: 6, lg: 4 }}>
              <DonutChart title={Locale.label("people.demographics.maritalStatus")} data={data.maritalStatus} onSelect={drillToField("maritalStatus")} labelFor={labelWith(maritalStatusLabel)} />
            </Grid>
            {data.campus && data.campus.length > 0 && (
              <Grid size={{ xs: 12, md: 6, lg: 4 }}>
                <DonutChart title={Locale.label("people.demographics.campus")} data={data.campus.map((c) => ({ name: c.name, count: c.count }))} onSelect={drillToCampus} labelFor={labelWith((name) => name || "")} />
              </Grid>
            )}
          </Grid>
        ) : null}
      </PageContainer>
    </>
  );
});

DemographicsPage.displayName = "DemographicsPage";
