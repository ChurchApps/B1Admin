import React, { useContext, useRef, useState, memo, useCallback, useMemo } from "react";
import {
  type AnswerInterface,
  type FormSubmissionInterface,
  type MemberPermissionInterface,
  type PersonInterface,
  type QuestionInterface
} from "@churchapps/helpers";
import {
  DateHelper,
  Locale,
  Loading
} from "@churchapps/apphelper";
import { CardWithHeader, ExportButton, hoverRowSx } from "../../components/ui";
import { AppIconButton } from "../../components/ui/AppIconButton";
import { SubmissionPersonDialog } from "../../components/SubmissionPersonDialog";
import { PrintStyles } from "../../components";
import { FormFileLink } from "../../components/FormFileLink";
import UserContext from "../../UserContext";
import { SwapHoriz as SwapHorizIcon } from "@mui/icons-material";
import { useReactToPrint } from "react-to-print";
import { Grid, Icon, Table, TableBody, TableRow, TableCell, TableHead, Box, Typography, Stack } from "@mui/material";
import { useQuery } from "@tanstack/react-query";
import { Link as RouterLink } from "react-router-dom";

const yesNoChoice: Record<string, string> = { True: "Yes", False: "No" };
const isAnswerable = (question: QuestionInterface) => question.fieldType !== "Heading";

// A submission as /formsubmissions/formId returns it (with questions and answers), plus the fields setFormSubmissionData adds.
type LoadedSubmission = Omit<FormSubmissionInterface, "id" | "submissionDate" | "questions" | "answers"> & {
  id: string;
  submissionDate: Date;
  questions: QuestionInterface[];
  answers: AnswerInterface[];
  person?: { name: string; id: string | null };
  mappedQA?: unknown[];
  csvData?: Record<string, string>[];
};

type ProcessedSubmission = LoadedSubmission & Required<Pick<LoadedSubmission, "person" | "mappedQA" | "csvData">>;

// One choice's tally, keyed by the choice value, plus its label.
type ChoiceCount = Record<string, number> & { text?: string };
type SummaryResult = { id?: string; title?: string; values: ChoiceCount[] };

interface Props {
  formId: string;
  memberPermissions: MemberPermissionInterface;
}

export const FormSubmissions: React.FC<Props> = memo((props) => {
  const [summary, setSummary] = useState<SummaryResult[]>([]);
  const [summaryCsv, setSummaryCsv] = useState<Record<string, string>[]>([]);
  const [changePersonId, setChangePersonId] = useState("");
  const churchName = useContext(UserContext)?.userChurch?.church?.name || "";
  const yesNoMap = useMemo(() => ({ True: Locale.label("common.yes"), False: Locale.label("common.no") }), []);
  const yesNoDefault = useMemo(
    () => [
      { value: "Yes", text: Locale.label("common.yes") },
      { value: "No", text: Locale.label("common.no") }
    ],
    []
  );
  const displayValue = useCallback((question: QuestionInterface, answer?: AnswerInterface | null) => {
    const value = answer?.value || "";
    if (question.fieldType === "Yes/No") return (yesNoMap as Record<string, string>)[value] ?? value;
    return value;
  }, [yesNoMap]);
  const contentRef = useRef<HTMLDivElement>(null);
  const handleSummaryPrint = useReactToPrint({ contentRef });

  const getPerson = useCallback((people: PersonInterface[], formSubmission: LoadedSubmission) => {
    let result = people.find((person: PersonInterface) => person.id === formSubmission.submittedBy);
    if (formSubmission.contentType === "person") result = people.find((person: PersonInterface) => person.id === formSubmission.contentId);
    return result;
  }, []);

  const setSummaryResultDefault = useCallback(
    (question: QuestionInterface, answer: AnswerInterface | null): SummaryResult => {
      const choices: ChoiceCount[] = [];
      const questionChoices = question.choices || yesNoDefault;
      questionChoices.forEach((choice: { value?: string; text?: string }) => {
        const choiceCount = { [choice.value as string]: 0, text: choice.text } as ChoiceCount;
        if (question.fieldType === "Checkbox") {
          if (answer && answer?.value) {
            const splitAnswer = answer.value?.split(",");
            if (splitAnswer.indexOf(choice.value as string) > -1) choiceCount[choice.value as string] = 1;
          }
        } else {
          if (answer && answer?.value && choice.value === answer.value) choiceCount[choice.value] = 1;
        }
        choices.push(choiceCount);
      });
      return { title: question.title, values: choices };
    },
    [yesNoDefault]
  );

  const setSummaryResultData = useCallback((summaryData: SummaryResult[], question: QuestionInterface, answer: AnswerInterface | null) => {
    const match = summaryData.find((result) => result.title === question.title);
    if (match) {
      match.values.forEach((resultValue) => {
        const key: string = Object.keys(resultValue)[0];
        if (question.fieldType === "Checkbox") {
          const splitAnswer = answer?.value?.split(",");
          if ((splitAnswer?.indexOf(key) ?? -1) > -1) resultValue[key] = resultValue[key] + 1;
        } else {
          if (key === answer?.value) resultValue[key] = resultValue[key] + 1;
        }
      });
    } else summaryData.push(setSummaryResultDefault(question, answer));
  }, [setSummaryResultDefault]);

  const setFormSubmissionData = useCallback(
    (people: PersonInterface[], formSubmission: LoadedSubmission) => {
      const submittedBy = getPerson(people, formSubmission);

      formSubmission.person = { name: submittedBy?.name?.display || Locale.label("forms.formSubmissions.anon"), id: submittedBy?.id || null };
      formSubmission.mappedQA = [];
      formSubmission.csvData = [];
      return formSubmission as ProcessedSubmission;
    },
    [getPerson]
  );

  const people = useQuery<PersonInterface[]>({
    queryKey: ["/people", "MembershipApi"],
    placeholderData: []
  });

  const formSubmissions = useQuery<LoadedSubmission[]>({
    queryKey: ["/formsubmissions/formId/" + props.formId, "MembershipApi"],
    placeholderData: []
  });

  // Process data when both queries are loaded
  React.useEffect(() => {
    if (people.data && formSubmissions.data) {
      const csv: Record<string, string>[] = [];
      const summaryData: SummaryResult[] = [];
      formSubmissions.data.forEach((loaded) => {
        const submittedBy = getPerson(people.data, loaded);
        const csvData: Record<string, string> = {};
        csvData["For"] = submittedBy?.name?.display || Locale.label("forms.formSubmissions.anon");
        const formSubmission = setFormSubmissionData(people.data, loaded);
        formSubmission.questions.filter(isAnswerable).forEach((question: QuestionInterface) => {
          let answer = formSubmission.answers.find((answer: AnswerInterface) => answer.questionId === question.id) || null;
          const answerValue = displayValue(question, answer);
          if (question.fieldType === "Yes/No" && answer?.value) answer = { ...answer, value: yesNoChoice[answer.value] ?? answer.value };
          csvData[question.title || ""] = answerValue;
          formSubmission.csvData.push({ [question.title || ""]: answerValue });
          if (question.fieldType === "Multiple Choice" || question.fieldType === "Yes/No" || question.fieldType === "Checkbox") {
            if (!summaryData.length) summaryData.push(setSummaryResultDefault(question, answer));
            else setSummaryResultData(summaryData, question, answer);
          }
        });
        csv.push(csvData);
      });
      setSummary(summaryData);
      setSummaryCsv(csv);
    }
  }, [people.data, formSubmissions.data, displayValue, getPerson, setFormSubmissionData, setSummaryResultData, setSummaryResultDefault]);

  const getResultCount = useCallback((summaryValues: ChoiceCount[]) => {
    const results: JSX.Element[] = [];
    summaryValues.forEach((sv, i: number) => {
      const key: string = Object.keys(sv)[0];
      results.push(<div key={sv.text + "-" + i}>{`${sv.text}: ${sv[key]}`}</div>);
    });
    return results;
  }, []);

  const summaryContent = useMemo(() => {
    const results: JSX.Element[] = [];
    summary.forEach((s, i: number) => {
      results.push(
        <Grid size={{ xs: 12, md: 6 }} key={s.id + "-" + i}>
          <Typography variant="body1" component="h3" sx={{ fontWeight: 600 }}>{s.title}</Typography>
          {getResultCount(s.values)}
        </Grid>
      );
    });
    return results;
  }, [summary, getResultCount]);

  const tableHeader = useMemo(() => {
    const result: JSX.Element[] = [];
    if (formSubmissions.data?.length) {
      result.push(
        <TableCell key="submittedBy">
          {formSubmissions.data[0].contentType === "person" ? Locale.label("forms.formSubmissions.subFor") : Locale.label("forms.formSubmissions.subBy")}
        </TableCell>
      );
      result.push(<TableCell key="submissionDate">{Locale.label("forms.formSubmissions.subDate")}</TableCell>);
      formSubmissions.data[0].questions.filter(isAnswerable).forEach((question: QuestionInterface) => result.push(<TableCell key={question.id}>{question.title}</TableCell>));
    }
    return result;
  }, [formSubmissions.data]);

  const getAnswers = useCallback((formSubmission: FormSubmissionInterface) => {
    const rows: JSX.Element[] = [];
    formSubmission.questions?.forEach((question: QuestionInterface) => {
      if (!question?.id || !isAnswerable(question)) return;
      const answer = formSubmission.answers?.find((answer: AnswerInterface) => answer.questionId === question.id);
      rows.push(
        <TableCell key={question.id}>
          <Typography variant="body2" component="div">
            {question.fieldType === "File Upload" && answer?.value
              ? <FormFileLink submissionId={formSubmission.id} questionId={question.id} fileName={answer.value} />
              : displayValue(question, answer) || "-"}
          </Typography>
        </TableCell>
      );
    });
    return rows;
  }, [displayValue]);

  const tableRows = useMemo(() => {
    const rows: JSX.Element[] = [];

    if (formSubmissions.data?.length === 0) {
      rows.push(
        <TableRow key="0">
          <TableCell colSpan={6} sx={{ textAlign: "center", py: 4 }}>
            <Typography variant="body1" color="text.secondary">
              {Locale.label("forms.formSubmissions.noSubmissions")}
            </Typography>
          </TableCell>
        </TableRow>
      );
      return rows;
    }

    formSubmissions.data?.forEach((submission, i: number) => {
      // Process the submission data inline
      const processedSubmission = people.data ? setFormSubmissionData(people.data, submission) : submission;

      // Allow submissions even without a person ID (anonymous submissions)
      const personName = processedSubmission.person?.name || Locale.label("forms.formSubmissions.anon");
      const personId = processedSubmission.person?.id;

      rows.push(
        <TableRow
          key={i}
          sx={hoverRowSx}>
          <TableCell key="personName">
            <Stack direction="row" spacing={0.5} alignItems="center">
              {personId ? (
                <Typography component={RouterLink} to={"/people/" + personId} variant="body2" sx={{ textDecoration: "none", color: "primary.main", fontWeight: 600 }}>
                  {personName}
                </Typography>
              ) : (
                <Typography variant="body2" sx={{ fontWeight: 500 }}>
                  {personName}
                </Typography>
              )}
              <AppIconButton
                className="no-print"
                label={Locale.label("forms.formSubmissions.changePerson")}
                icon={<SwapHorizIcon />}
                onClick={() => setChangePersonId(processedSubmission.id)}
                data-testid={`submission-change-person-${processedSubmission.id}`}
              />
            </Stack>
          </TableCell>
          <TableCell key="subDate">
            <Typography variant="body2">{DateHelper.prettyDate(new Date(processedSubmission.submissionDate))}</Typography>
          </TableCell>
          {getAnswers(processedSubmission)}
        </TableRow>
      );
    });
    return rows;
  }, [formSubmissions.data, people.data, getAnswers, setFormSubmissionData]);

  const editLinks = useMemo(() => {
    const formName = formSubmissions.data?.length ? formSubmissions.data[0].form?.name + ".csv" : "form_submissions.csv";
    return (
      <Stack direction="row" spacing={1} alignItems="center" className="no-print">
        <ExportButton data={summaryCsv} filename={formName} text={Locale.label("donations.donations.export")} />
        <button
          type="button"
          aria-label={Locale.label("forms.formSubmissions.printSummaryAria")}
          onClick={handleSummaryPrint}
          style={{ background: "none", border: 0, padding: 0, cursor: "pointer", color: "inherit" }}>
          <Icon>print</Icon>
        </button>
      </Stack>
    );
  }, [formSubmissions.data, summaryCsv, handleSummaryPrint]);

  const submissionCount = formSubmissions.data?.length || 0;

  const formSubmissionsTable = useMemo(
    () => (
      <CardWithHeader title={Locale.label("forms.formSubmissions.subRes")} count={submissionCount} actions={editLinks}>
        <Box className="form-submissions-scroll" sx={{ overflowX: "auto" }} role="region" aria-label={Locale.label("forms.formSubmissions.subRes")} tabIndex={0}>
          <Table sx={{ minWidth: 650 }}>
            <TableHead>
              <TableRow key="header">{tableHeader}</TableRow>
            </TableHead>
            <TableBody>{tableRows}</TableBody>
          </Table>
        </Box>
      </CardWithHeader>
    ),
    [tableHeader, tableRows, editLinks, submissionCount]
  );

  const refetchSubmissions = formSubmissions.refetch;
  const handlePersonChanged = useCallback(() => { void refetchSubmissions(); }, [refetchSubmissions]);

  // placeholderData keeps isLoading false, so wait for real data instead of flashing "No form submissions found".
  if (people.isLoading || formSubmissions.isLoading || people.isPlaceholderData || formSubmissions.isPlaceholderData) return <Loading />;

  return (
    <Grid container spacing={3}>
      <Grid size={{ xs: 12 }} className="form-submission-summary">
        <div ref={contentRef} className="form-submission-summary">
          <style>{`
            @media print {
              .no-print, #display-box-actions { display: none !important; }
              .form-submissions-scroll { overflow: visible !important; }
              .form-submissions-scroll table { min-width: 0 !important; }
            }
          `}</style>
          <PrintStyles />
          {churchName && <Box className="print-only" data-testid="print-church-name" sx={{ fontWeight: 600, mb: 1 }}>{churchName}</Box>}
          <Box sx={{ mb: 3 }}>
            <CardWithHeader title={Locale.label("forms.formSubmissions.subSum")} actions={editLinks}>
              <Grid container spacing={3}>
                {summaryContent}
              </Grid>
            </CardWithHeader>
          </Box>
          {formSubmissionsTable}
        </div>
        {changePersonId && <SubmissionPersonDialog formSubmissionId={changePersonId} onClose={() => setChangePersonId("")} onUpdated={handlePersonChanged} />}
      </Grid>
    </Grid>
  );
});
