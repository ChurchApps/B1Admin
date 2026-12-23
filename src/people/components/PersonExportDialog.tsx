import { ScrollableTable } from "../../components/ui/ScrollableTable";
import React, { memo, useEffect, useMemo, useState } from "react";
import { type AnswerInterface, type FormSubmissionInterface, type PersonInterface, type QuestionInterface } from "@churchapps/helpers";
import type { WithId } from "../../helpers/Interfaces";
import { ApiHelper, DateHelper, Loading, Locale } from "@churchapps/apphelper";
import {
  Alert,
  Box,
  Button,
  Checkbox,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  Grid,
  Paper,
  Stack,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
  Typography
} from "@mui/material";
import { genderLabel, maritalStatusLabel } from "../../helpers/enumLabels";
import { membershipStatusLabel } from "../helpers/MembershipStatusOptions";

interface Props {
  open: boolean;
  onClose: () => void;
  person: PersonInterface;
}

interface ResponseRow {
  formId: string;
  formName: string;
  questionId: string;
  questionTitle: string;
  answerValue: string;
}

interface DetailedSubmission extends FormSubmissionInterface {
  questions?: (WithId<QuestionInterface> & { fieldType: string })[];
  answers?: AnswerInterface[];
}

export const PersonExportDialog: React.FC<Props> = memo((props) => {
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [detailedSubmissions, setDetailedSubmissions] = useState<DetailedSubmission[]>([]);
  const [selectedFormIds, setSelectedFormIds] = useState<string[]>([]);
  const [searchText, setSearchText] = useState("");

  useEffect(() => {
    if (!props.open) return;

    let cancelled = false;

    const loadData = async () => {
      const personFormSubmissions = (props.person?.formSubmissions || []).filter((submission) => submission.form?.contentType === "person" || submission.contentType === "person");
      if (personFormSubmissions.length === 0) {
        setDetailedSubmissions([]);
        setSelectedFormIds([]);
        return;
      }

      setLoading(true);
      try {
        const data = await Promise.all(personFormSubmissions.map((submission) => ApiHelper.get(`/formsubmissions/${submission.id}/?include=questions,answers`, "MembershipApi")));
        if (!cancelled) {
          setDetailedSubmissions(data);
          setSelectedFormIds(data.map((submission) => submission.formId));
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    void loadData();

    return () => {
      cancelled = true;
    };
  }, [props.open, props.person]);

  useEffect(() => {
    if (!props.open) {
      setSearchText("");
      setSelectedFormIds([]);
    }
  }, [props.open]);

  const formNameMap = useMemo(() => {
    const result = new Map<string, string>();
    (props.person?.formSubmissions || []).forEach((submission) => {
      if (submission.formId && submission.form?.name) result.set(submission.formId, submission.form.name);
    });
    detailedSubmissions.forEach((submission) => {
      if (submission.formId && submission.form?.name) result.set(submission.formId, submission.form.name);
    });
    return result;
  }, [detailedSubmissions, props.person?.formSubmissions]);

  const formOptions = useMemo(() => {
    const seen = new Set<string>();
    return detailedSubmissions
      .map((submission) => ({ id: submission.formId || "", name: formNameMap.get(submission.formId || "") || submission.form?.name || Locale.label("people.personExport.form") }))
      .filter((option) => {
        if (!option.id || seen.has(option.id)) return false;
        seen.add(option.id);
        return true;
      });
  }, [detailedSubmissions, formNameMap]);

  const responseRows = useMemo(() => {
    const rows: ResponseRow[] = [];
    detailedSubmissions.forEach((submission) => {
      const answersByQuestionId = new Map((submission.answers || []).map((answer) => [answer.questionId, answer]));
      (submission.questions || []).forEach((question) => {
        if (question.fieldType === "Heading" || question.fieldType === "Payment" || question.fieldType === "File Upload") return;
        const answer = answersByQuestionId.get(question.id);
        rows.push({
          formId: submission.formId || "",
          formName: formNameMap.get(submission.formId || "") || submission.form?.name || Locale.label("people.personExport.form"),
          questionId: question.id,
          questionTitle: question.title || "",
          answerValue: formatAnswerValue(question.fieldType, answer?.value || "")
        });
      });
    });
    return rows;
  }, [detailedSubmissions, formNameMap]);

  const filteredRows = useMemo(() => {
    const search = searchText.trim().toLowerCase();
    return responseRows.filter((row) => {
      if (!selectedFormIds.includes(row.formId)) return false;
      if (!search) return true;
      return row.formName.toLowerCase().includes(search)
        || row.questionTitle.toLowerCase().includes(search)
        || row.answerValue.toLowerCase().includes(search);
    });
  }, [responseRows, searchText, selectedFormIds]);

  const allSelected = formOptions.length > 0 && selectedFormIds.length === formOptions.length;

  const toggleForm = (formId: string) => {
    setSelectedFormIds((current) => (current.includes(formId) ? current.filter((id) => id !== formId) : [...current, formId]));
  };

  const toggleAllForms = () => {
    setSelectedFormIds(allSelected ? [] : formOptions.map((option) => option.id));
  };

  const getBaseRows = () => [
    { section: Locale.label("common.person"), form: "", question: Locale.label("person.displayName"), answer: props.person?.name?.display || "" },
    { section: Locale.label("common.person"), form: "", question: Locale.label("person.firstName"), answer: props.person?.name?.first || "" },
    { section: Locale.label("common.person"), form: "", question: Locale.label("person.middleName"), answer: props.person?.name?.middle || "" },
    { section: Locale.label("common.person"), form: "", question: Locale.label("person.lastName"), answer: props.person?.name?.last || "" },
    { section: Locale.label("common.person"), form: "", question: Locale.label("person.nickName"), answer: props.person?.name?.nick || "" },
    { section: Locale.label("common.person"), form: "", question: Locale.label("person.email"), answer: props.person?.contactInfo?.email || "" },
    { section: Locale.label("common.person"), form: "", question: Locale.label("people.personEdit.nameNote"), answer: props.person?.nametagNotes || "" },
    { section: Locale.label("common.person"), form: "", question: Locale.label("people.personEdit.donorNumber"), answer: props.person?.donorNumber || "" },
    { section: Locale.label("common.person"), form: "", question: Locale.label("person.membershipStatus"), answer: membershipStatusLabel(props.person?.membershipStatus) },
    { section: Locale.label("common.person"), form: "", question: Locale.label("person.gender"), answer: genderLabel(props.person?.gender) },
    { section: Locale.label("common.person"), form: "", question: Locale.label("person.maritalStatus"), answer: maritalStatusLabel(props.person?.maritalStatus) },
    { section: Locale.label("common.person"), form: "", question: Locale.label("person.birthDate"), answer: DateHelper.formatHtml5Date(props.person?.birthDate) },
    { section: Locale.label("common.person"), form: "", question: Locale.label("person.anniversary"), answer: DateHelper.formatHtml5Date(props.person?.anniversary) },
    { section: Locale.label("common.person"), form: "", question: Locale.label("people.personExport.address1"), answer: props.person?.contactInfo?.address1 || "" },
    { section: Locale.label("common.person"), form: "", question: Locale.label("people.personExport.address2"), answer: props.person?.contactInfo?.address2 || "" },
    { section: Locale.label("common.person"), form: "", question: Locale.label("person.city"), answer: props.person?.contactInfo?.city || "" },
    { section: Locale.label("common.person"), form: "", question: Locale.label("person.state"), answer: props.person?.contactInfo?.state || "" },
    { section: Locale.label("common.person"), form: "", question: Locale.label("person.zip"), answer: props.person?.contactInfo?.zip || "" },
    { section: Locale.label("common.person"), form: "", question: Locale.label("people.export.phone"), answer: props.person?.contactInfo?.homePhone?.split("x")[0] || props.person?.contactInfo?.homePhone || "" },
    { section: Locale.label("common.person"), form: "", question: Locale.label("people.personExport.homeExtension"), answer: props.person?.contactInfo?.homePhone?.split("x")[1] || "" },
    { section: Locale.label("common.person"), form: "", question: Locale.label("people.export.workPhone"), answer: props.person?.contactInfo?.workPhone?.split("x")[0] || props.person?.contactInfo?.workPhone || "" },
    { section: Locale.label("common.person"), form: "", question: Locale.label("people.personExport.workExtension"), answer: props.person?.contactInfo?.workPhone?.split("x")[1] || "" },
    { section: Locale.label("common.person"), form: "", question: Locale.label("people.export.mobilePhone"), answer: props.person?.contactInfo?.mobilePhone?.split("x")[0] || props.person?.contactInfo?.mobilePhone || "" },
    { section: Locale.label("common.person"), form: "", question: Locale.label("people.personExport.mobileExtension"), answer: props.person?.contactInfo?.mobilePhone?.split("x")[1] || "" },
    { section: Locale.label("common.person"), form: "", question: Locale.label("people.personExport.hideFromDirectory"), answer: props.person?.optedOut ? (Locale.label("common.yes") || "Yes") : (Locale.label("common.no") || "No") }
  ];

  const buildCsvValue = (value: unknown) => {
    let normalized = String(value ?? "");
    // Neutralize CSV formula injection: a leading =,+,-,@ or control char can execute as a
    // formula when the export is opened in Excel/Sheets. Prefix with a quote to defuse it.
    if (/^[=+\-@\t\r]/.test(normalized)) normalized = "'" + normalized;
    if (normalized.includes(",") || normalized.includes("\"") || normalized.includes("\n") || normalized.includes("\r")) {
      return `"${normalized.replace(/"/g, "\"\"")}"`;
    }
    return normalized;
  };

  const exportButtonLabel = selectedFormIds.length === 0
    ? Locale.label("people.personExport.withoutForms")
    : (Locale.label("people.peoplePage.export") || "Export");

  const handleExport = () => {
    if (exporting) return;

    setExporting(true);
    try {
      const csvSections: string[][] = [];

      // 1. Person Section
      const personHeader = [Locale.label("people.personExport.section"), Locale.label("people.personExport.field"), Locale.label("people.personExport.value")];
      const personRows = getBaseRows().map((row) => [
        Locale.label("common.person"),
        row.question,
        row.answer
      ]);
      csvSections.push([
        personHeader.map(buildCsvValue).join(","),
        ...personRows.map((row) => row.map(buildCsvValue).join(","))
      ]);

      // 2. Form Sections
      const selectedFormsWithData = formOptions.filter((f) => selectedFormIds.includes(f.id));
      selectedFormsWithData.forEach((form) => {
        const formRows = filteredRows.filter((row) => row.formId === form.id);
        if (formRows.length > 0) {
          const formHeader = [Locale.label("people.personExport.form"), Locale.label("people.personExport.field"), Locale.label("people.personExport.value")];
          const formSectionRows = formRows.map((row) => [
            row.formName,
            row.questionTitle,
            row.answerValue
          ]);
          csvSections.push([
            formHeader.map(buildCsvValue).join(","),
            ...formSectionRows.map((row) => row.map(buildCsvValue).join(","))
          ]);
        }
      });

      // Join sections with one blank row containing empty columns (,,)
      const csv = csvSections.map((section) => section.join("\n")).join("\n,,\n");

      const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `${(props.person?.name?.display || "person").replace(/\s+/g, "_")}_details.csv`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.URL.revokeObjectURL(url);
      props.onClose();
    } finally {
      setExporting(false);
    }
  };

  return (
    <Dialog open={props.open} onClose={props.onClose} maxWidth="lg" fullWidth>
      <DialogTitle>{Locale.label("people.peoplePage.export") || "Export"}</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ pt: 1 }}>
          <Alert severity="info">
            {Locale.label("people.personExport.info")}
          </Alert>

          <Grid container spacing={2}>
            <Grid size={{ xs: 12, md: 4 }}>
              <Paper variant="outlined" sx={{ p: 2, maxHeight: 260, overflowY: "auto" }}>
                <Stack spacing={1}>
                  <Typography variant="subtitle2" sx={{ fontWeight: 600 }}>
                    {Locale.label("people.personNavigation.forms") || "Forms"}
                  </Typography>
                  <FormControlLabel
                    control={<Checkbox checked={allSelected} indeterminate={selectedFormIds.length > 0 && !allSelected} onChange={toggleAllForms} />}
                    label={Locale.label("people.personExport.allForms")}
                  />
                  {formOptions.map((option) => (
                    <FormControlLabel
                      key={option.id}
                      control={<Checkbox checked={selectedFormIds.includes(option.id)} onChange={() => toggleForm(option.id)} />}
                      label={option.name}
                    />
                  ))}
                </Stack>
              </Paper>
            </Grid>
            <Grid size={{ xs: 12, md: 8 }}>
              <TextField
                fullWidth
                label={Locale.label("common.search") || "Search"}
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                placeholder={Locale.label("people.personExport.searchPlaceholder")}
              />
            </Grid>
          </Grid>

          <Stack direction="row" spacing={1} alignItems="center">
            <Chip label={(filteredRows.length === 1 ? Locale.label("people.personExport.matchingOne") : Locale.label("people.personExport.matching")).replace("{count}", filteredRows.length.toString())} size="small" />
            <Chip label={(selectedFormIds.length === 1 ? Locale.label("people.personExport.selectedOne") : Locale.label("people.personExport.selected")).replace("{count}", selectedFormIds.length.toString())} size="small" variant="outlined" />
          </Stack>

          {loading ? (
            <Box sx={{ py: 8, display: "flex", justifyContent: "center" }}>
              <Loading />
            </Box>
          ) : (
            <ScrollableTable label={Locale.label("people.peoplePage.export")} size="small">
              <TableHead>
                <TableRow>
                  <TableCell>{Locale.label("people.personExport.form")}</TableCell>
                  <TableCell>{Locale.label("people.personExport.question")}</TableCell>
                  <TableCell>{Locale.label("people.personExport.answer")}</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {filteredRows.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={3} sx={{ textAlign: "center", py: 4 }}>
                      {Locale.label("people.personExport.noMatches")}
                    </TableCell>
                  </TableRow>
                ) : (
                  filteredRows.map((row) => (
                    <TableRow key={`${row.formId}-${row.questionId}`} hover>
                      <TableCell>{row.formName}</TableCell>
                      <TableCell>{row.questionTitle}</TableCell>
                      <TableCell>{row.answerValue}</TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </ScrollableTable>
          )}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={handleExport} disabled={loading || exporting}>
          {exporting ? (Locale.label("people.peoplePage.loading") || "Exporting...") : exportButtonLabel}
        </Button>
        <Button onClick={props.onClose}>{Locale.label("common.close") || "Close"}</Button>
      </DialogActions>
    </Dialog>
  );
});

function formatAnswerValue(fieldType: string, value: string) {
  if (!value) return "";
  if (fieldType === "Yes/No") {
    if (value === "True") return Locale.label("common.yes") || "Yes";
    if (value === "False") return Locale.label("common.no") || "No";
  }
  if (fieldType === "Date") {
    try {
      const parsed = DateHelper.toDate(value);
      if (!Number.isNaN(parsed.getTime())) return DateHelper.getShortDate(parsed);
    } catch {
      return value;
    }
  }
  return value;
}
