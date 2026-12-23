import React, { memo, useCallback, useMemo } from "react";
import { Grid, FormControlLabel, Checkbox, Dialog, DialogTitle, DialogActions, Button, DialogContent, Tabs, Tab, Box } from "@mui/material";
import { ViewColumn as ViewColumnIcon } from "@mui/icons-material";
import { ApiHelper, Locale } from "@churchapps/apphelper";
import type { FormInterface, QuestionInterface } from "@churchapps/helpers";
import type { PersonFieldInterface, WithId } from "../../helpers/Interfaces";
import { AppIconButton } from "../../components/ui/AppIconButton";

interface Props {
  columns: { key: string; label: string; shortName: string }[];
  selectedColumns: string[];
  toggleColumn: (key: string) => void;
}

export const PeopleColumns = memo(function PeopleColumns(props: Props) {
  const [open, setOpen] = React.useState(false);
  const [tabValue, setTabValue] = React.useState("standard");
  const [optionalColumns, setOptionalColumns] = React.useState<WithId<QuestionInterface>[]>([]);

  const handleClick = useCallback((e: React.MouseEvent<Element, MouseEvent>) => {
    e.preventDefault();
    setOpen(true);
  }, []);

  const handleClose = useCallback(() => {
    setOpen(false);
  }, []);

  const standardItems = useMemo(() => {
    const result: JSX.Element[] = [];
    props.columns.forEach((o, i) => {
      const option = o;
      const selectedClass = props.selectedColumns.indexOf(o.key) > -1 ? "checked" : "";
      result.push(
        <Grid key={i} size={{ xs: 12, sm: 6, md: 4 }}>
          <FormControlLabel
            control={
              <Checkbox
                size="small"
                checked={selectedClass === "checked"}
                disabled={option.key === "displayName" && props.selectedColumns.length === 1 && props.selectedColumns[0] === "displayName"}
                onChange={(e) => {
                  props.toggleColumn(e.target.name);
                }}
                name={option.key}
                data-testid={`column-checkbox-${option.key}`}
                slotProps={{ input: { "aria-label": Locale.label("people.peopleColumns.columnAria").replace("{name}", option.label) } }}
              />
            }
            label={option.label}
          />
        </Grid>
      );
    });
    return result;
  }, [props.columns, props.selectedColumns, props.toggleColumn]);

  const optionalItems = useMemo(() => {
    const result: JSX.Element[] = [];
    optionalColumns.forEach((oc, i) => {
      const optionalColumn = oc;
      const selectedClass = props.selectedColumns.indexOf(optionalColumn.id) > -1 ? "checked" : "";
      result.push(
        <Grid key={i} size={{ xs: 12, sm: 6, md: 4 }}>
          <FormControlLabel
            control={
              <Checkbox
                size="small"
                checked={selectedClass === "checked"}
                onChange={(e) => {
                  props.toggleColumn(e.target.name);
                }}
                name={optionalColumn.id}
                data-testid={`optional-column-checkbox-${optionalColumn.id}`}
                slotProps={{ input: { "aria-label": Locale.label("people.peopleColumns.optionalColumnAria").replace("{name}", optionalColumn.title || "") } }}
              />
            }
            label={optionalColumn.title}
          />
        </Grid>
      );
    });
    return result;
  }, [optionalColumns, props.selectedColumns, props.toggleColumn]);

  const currentTab = useMemo(() => {
    switch (tabValue) {
      case "standard":
        return (
          <Grid container spacing={0.5}>
            {standardItems}
          </Grid>
        );
      case "custom":
        return (
          <Box sx={{ minHeight: 323 }}>
            <Grid container spacing={0.5}>
              {optionalColumns.length > 0 ? <>{optionalItems}</> : <div>{Locale.label("people.peopleColumns.noFilt")}</div>}
            </Grid>
          </Box>
        );
      default: return null;
    }
  }, [tabValue, standardItems, optionalItems, optionalColumns.length]);

  React.useEffect(() => {
    ApiHelper.get("/forms?contentType=person", "MembershipApi").then((data: FormInterface[]) => {
      if (data.length > 0) {
        const personForms = data.filter((f) => f.contentType === "person");
        if (personForms.length > 0) {
          personForms.forEach((f) => {
            ApiHelper.get("/questions?formId=" + f.id, "MembershipApi").then((q: WithId<QuestionInterface>[]) => setOptionalColumns((prevState) => [...prevState, ...q]));
          });
        }
      }
    });
    ApiHelper.get("/personfields", "MembershipApi")
      .then((fields: PersonFieldInterface[] | null) => setOptionalColumns((prevState) => [...prevState, ...(fields || []).map((f) => ({ id: "personField_" + f.id, title: f.name }))]))
      .catch(() => { });
  }, []);

  return (
    <>
      <AppIconButton label={Locale.label("people.peopleColumns.selectColumns")} icon={<ViewColumnIcon />} tone="card" onClick={handleClick} data-testid="columns-button" />
      <Dialog id="fieldsMenu" open={open} onClose={handleClose} fullWidth maxWidth="md">
        <DialogTitle>{Locale.label("people.peopleColumns.filt")}</DialogTitle>
        <DialogContent>
          <Tabs value={tabValue} onChange={(_event: React.SyntheticEvent, newValue: string) => setTabValue(newValue)}>
            <Tab value="standard" label={Locale.label("people.peopleColumns.stand")} />
            <Tab value="custom" label={Locale.label("people.peopleColumns.cust")} />
          </Tabs>
          <Box sx={{ marginTop: 1 }}>{currentTab}</Box>
        </DialogContent>
        <DialogActions>
          <Button onClick={handleClose}>{Locale.label("common.close")}</Button>
          <Button onClick={handleClose} variant="contained">
            {Locale.label("people.peopleColumns.appFilt")}
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
});
