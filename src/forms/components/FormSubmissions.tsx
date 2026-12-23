import React, { useContext, useRef, useState, memo, useCallback, useMemo } from "react";
import {
  type AnswerInterface,
  type FormSubmissionInterface,
  type MemberPermissionInterface,
  type QuestionInterface
} from "@churchapps/helpers";
import {
  DateHelper,
  Locale,
  Loading,
  Permissions,
  UserHelper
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

// A submission as /formsubmissions/formId returns it: with questions, answers and the name of who it is for or from.
type LoadedSubmission = Omit<FormSubmissionInterface, "id" | "submissionDate" | "questions" | "answers"> & {
  id: string;
  submissionDate: Date;
  questions: QuestionInterface[];
  answers: AnswerInterface[];
  personName?: string;
};

const getPersonId = (submission: LoadedSubmission) => (submission.contentType === "person" ? submission.contentId : submission.submittedBy);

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
  const canViewPeople = UserHelper.checkAccess(Permissions.membershipApi.people.view);
  const contentRef = useRef<HTMLDivElement>(null);
  const handleSummaryPrint = useReactToPrint({ contentRef });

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

  const formSubmissions = useQuery<LoadedSubmission[]>({
    queryKey: ["/formsubmissions/formId/" + props.formId, "MembershipApi"],
    placeholderData: []
  });

  React.useEffect(() => {
    if (formSubmissions.data) {
      const csv: Record<string, string>[] = [];
      const summaryData: SummaryResult[] = [];
      formSubmissions.data.forEach((formSubmission) => {
        const csvData: Record<string, string> = {};
        csvData["For"] = formSubmission.personName || Locale.label("forms.formSubmissions.anon");
        formSubmission.questions.filter(isAnswerable).forEach((question: QuestionInterface) => {
          let answer = formSubmission.answers.find((answer: AnswerInterface) => answer.questionId === question.id) || null;
          const answerValue = displayValue(question, answer);
          if (question.fieldType === "Yes/No" && answer?.value) answer = { ...answer, value: yesNoChoice[answer.value] ?? answer.value };
          csvData[question.title || ""] = answerValue;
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
  }, [formSubmissions.data, displayValue, setSummaryResultData, setSummaryResultDefault]);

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
      // Allow submissions even without a person ID (anonymous submissions)
      const personName = submission.personName || Locale.label("forms.formSubmissions.anon");
      const personId = submission.personName && canViewPeople ? getPersonId(submission) : null;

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
                onClick={() => setChangePersonId(submission.id)}
                data-testid={`submission-change-person-${submission.id}`}
              />
            </Stack>
          </TableCell>
          <TableCell key="subDate">
            <Typography variant="body2">{DateHelper.prettyDate(new Date(submission.submissionDate))}</Typography>
          </TableCell>
          {getAnswers(submission)}
        </TableRow>
      );
    });
    return rows;
  }, [formSubmissions.data, getAnswers, canViewPeople]);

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
  if (formSubmissions.isLoading || formSubmissions.isPlaceholderData) return <Loading />;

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
