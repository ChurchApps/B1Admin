import React from "react";
import { FormQuestionEdit } from ".";
import { type ConditionalQuestion, getConditionChoices } from "./FormQuestionEdit";
import { type FormInterface, type QuestionInterface } from "@churchapps/helpers";
import { ApiHelper, Permissions, Loading, UserHelper, Locale } from "@churchapps/apphelper";
import { Icon, Table, TableBody, TableCell, TableRow, TableHead, Box, Typography, Stack, Button } from "@mui/material";
import { ArrowUpward as ArrowUpwardIcon, ArrowDownward as ArrowDownwardIcon, ContentCopy as ContentCopyIcon } from "@mui/icons-material";
import { AppIconButton } from "../../components/ui/AppIconButton";
import { CardWithHeader, hoverRowSx, tableScrollSx } from "../../components/ui";
import { questionTypeLabel } from "../../helpers/enumLabels";

interface Props {
  id: string;
}

export const Form: React.FC<Props> = (props) => {
  const [form, setForm] = React.useState<FormInterface>({} as FormInterface);
  const [questions, setQuestions] = React.useState<ConditionalQuestion[] | null>(null);
  const [editQuestionId, setEditQuestionId] = React.useState("notset");
  const sortQueue = React.useRef<Promise<unknown>>(Promise.resolve());
  const questionList = questions || []; // Hoisted to avoid guard reads on closure deps while questions is undefined
  const formPermission = UserHelper.checkAccess(Permissions.membershipApi.forms.admin) || UserHelper.checkAccess(Permissions.membershipApi.forms.edit);
  const questionUpdated = () => {
    loadQuestions();
    setEditQuestionId("notset");
  };
  const loadData = () => {
    ApiHelper.get("/forms/" + props.id, "MembershipApi").then((data: FormInterface) => setForm(data));
    loadQuestions();
  };
  const loadQuestions = () => ApiHelper.get("/questions?formId=" + props.id, "MembershipApi").then((data: QuestionInterface[]) => setQuestions(data));
  const sendSort = (questionId: string, direction: "up" | "down") => {
    sortQueue.current = sortQueue.current.then(() => ApiHelper.get("/questions/sort/" + questionId + "/" + direction, "MembershipApi")).catch(() => loadQuestions());
  };
  const handleClick = (e: React.MouseEvent) => {
    e.preventDefault();
    const anchor = e.currentTarget as HTMLAnchorElement;
    const row = anchor.parentNode!.parentNode as HTMLElement;
    const idx = parseInt(row.getAttribute("data-index") || "");
    setEditQuestionId(questionList[idx].id || "");
  };
  const moveUp = (e: React.MouseEvent) => {
    e.preventDefault();
    const button = e.currentTarget as HTMLButtonElement;
    const row = button.closest("tr") as HTMLElement;
    const idx = parseInt(row.getAttribute("data-index") || "");
    const tmpQuestions = [...questionList];
    const question = tmpQuestions.splice(idx, 1)[0];
    tmpQuestions.splice(idx - 1, 0, question);
    setQuestions(tmpQuestions);
    sendSort(question.id || "", "up");
  };
  const moveDown = (e: React.MouseEvent) => {
    e.preventDefault();
    const button = e.currentTarget as HTMLButtonElement;
    const row = button.closest("tr") as HTMLElement;
    const idx = parseInt(row.getAttribute("data-index") || "");
    const tmpQuestions = [...questionList];
    const question = tmpQuestions.splice(idx, 1)[0];
    tmpQuestions.splice(idx + 1, 0, question);
    setQuestions(tmpQuestions);
    sendSort(question.id || "", "down");
  };
  const getConditionText = (q: ConditionalQuestion) => {
    const trigger = questionList.find((t) => t.id === q.showIf?.questionId);
    if (!trigger) return null;
    const answer = q.showIf?.value ? getConditionChoices(trigger).find((c) => c.value === q.showIf?.value)?.text || q.showIf.value : "";
    const text = answer
      ? Locale.label("forms.form.shownIfAnswer").replace("{question}", trigger.title || "").replace("{answer}", answer)
      : Locale.label("forms.form.shownIfAnswered").replace("{question}", trigger.title || "");
    return <Typography variant="caption" color="text.secondary" sx={{ display: "block" }}>{text}</Typography>;
  };
  // The Api appends new questions, so move the copy up until it sits right under the original.
  const duplicate = async (idx: number) => {
    const { id: _id, ...source } = questionList[idx] as QuestionInterface & { sort?: string };
    delete source.sort;
    const title = Locale.label("forms.form.copyTitle").replace("{}", source.title || "").substring(0, 255);
    const saved: QuestionInterface[] = await ApiHelper.post("/questions/", [{ ...source, title }], "MembershipApi");
    const copyId = saved?.[0]?.id;
    if (!copyId) return loadQuestions();
    for (let i = questionList.length; i > idx + 1; i--) sendSort(copyId, "up");
    await sortQueue.current;
    await loadQuestions();
    setEditQuestionId(copyId);
  };
  const getRows = () => {
    const rows: JSX.Element[] = [];
    if (questionList.length === 0) {
      rows.push(
        <TableRow key="0">
          <TableCell colSpan={4} sx={{ textAlign: "center", py: 4 }}>
            <Typography variant="body1" color="text.secondary">
              {Locale.label("forms.form.noCustomMsg")}
            </Typography>
          </TableCell>
        </TableRow>
      );
      return rows;
    }
    for (let i = 0; i < questionList.length; i++) {
      const upArrow =
        i === 0 ? (
          <span style={{ display: "inline-block", width: 20 }} />
        ) : (
          <AppIconButton label={Locale.label("forms.form.moveUpAria")} icon={<ArrowUpwardIcon />} onClick={moveUp} sx={{ p: 0.5, mr: 0.5 }} />
        );
      const downArrow =
        i === questionList.length - 1 ? (
          <></>
        ) : (
          <AppIconButton label={Locale.label("forms.form.moveDownAria")} icon={<ArrowDownwardIcon />} onClick={moveDown} sx={{ p: 0.5 }} />
        );
      rows.push(
        <TableRow
          key={i}
          data-index={i}
          sx={hoverRowSx}>
          <TableCell>
            <Box
              component="button"
              type="button"
              onClick={handleClick}
              sx={{ background: "none", border: 0, p: 0, color: "primary.main", cursor: "pointer", fontWeight: 600, font: "inherit", textAlign: "left" }}>
              {questionList[i].title}
            </Box>
            {getConditionText(questionList[i])}
          </TableCell>
          <TableCell>
            <Typography variant="body2">{questionTypeLabel(questionList[i].fieldType)}</Typography>
          </TableCell>
          <TableCell className="rowActions">
            <Stack direction="row" spacing={0.5} alignItems="center">
              <AppIconButton label={Locale.label("forms.form.duplicateAria")} icon={<ContentCopyIcon />} onClick={() => duplicate(i)} data-testid="question-duplicate-button" sx={{ p: 0.5 }} />
              {upArrow}
              {downArrow}
            </Stack>
          </TableCell>
          <TableCell>
            <Typography variant="body2">{questionList[i].required ? Locale.label("common.yes") : Locale.label("common.no")}</Typography>
          </TableCell>
        </TableRow>
      );
    }
    return rows;
  };
  const getTableHeader = () => {
    const rows: JSX.Element[] = [];
    if (questionList.length === 0) {
      return rows;
    }
    rows.push(
      <TableRow key="header">
        <TableCell>{Locale.label("forms.form.question")}</TableCell>
        <TableCell>{Locale.label("forms.form.type")}</TableCell>
        <TableCell>{Locale.label("forms.form.act")}</TableCell>
        <TableCell>{Locale.label("forms.form.req")}</TableCell>
      </TableRow>
    );
    return rows;
  };
  const getSidebarModules = () => {
    const result = [];
    if (editQuestionId !== "notset") result.push(<FormQuestionEdit key="form-questions" questionId={editQuestionId} questions={questionList} updatedFunction={questionUpdated} formId={form.id || ""} />);
    return result;
  };

  React.useEffect(loadData, []);

  if (!formPermission) return <></>;
  else {
    let contents = <Loading />;
    if (questions) {
      contents = (
        <Box sx={tableScrollSx} role="region" aria-label={Locale.label("forms.form.questions")} tabIndex={0}>
          <Table sx={{ minWidth: 650 }}>
            <TableHead>{getTableHeader()}</TableHead>
            <TableBody>{getRows()}</TableBody>
          </Table>
        </Box>
      );
    }
    return (
      <>
        {getSidebarModules()}

        <CardWithHeader
          title={Locale.label("forms.form.questions")}
          count={questionList.length}
          actions={formPermission && (
            <Button
              variant="contained"
              startIcon={<Icon>add</Icon>}
              onClick={() => {
                setEditQuestionId("");
              }}
              size="small"
              aria-label={Locale.label("forms.form.addQuestionAria")}>
              {Locale.label("forms.form.addQuestion")}
            </Button>
          )}>
          {contents}
        </CardWithHeader>
      </>
    );
  }
};
