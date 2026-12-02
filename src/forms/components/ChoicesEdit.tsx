import React from "react";
import { type QuestionInterface } from "../../helpers";
import { Locale } from "@churchapps/apphelper";
import { Table, TableBody, TableRow, TableCell, TableHead, FormLabel, TextField, Button } from "@mui/material";
import { Delete as DeleteIcon, Add as AddIcon, ArrowUpward as ArrowUpwardIcon, ArrowDownward as ArrowDownwardIcon } from "@mui/icons-material";
import { AppIconButton } from "../../components/ui/AppIconButton";

interface Props {
  question: QuestionInterface;
  updatedFunction: (question: QuestionInterface) => void;
}

export const ChoicesEdit: React.FC<Props> = (props) => {
  const [choiceValue, setChoiceValue] = React.useState("");
  const [choiceText, setChoiceText] = React.useState("");

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
    switch (e.target.name) {
      case "choiceValue": setChoiceValue(e.target.value); break;
      case "choiceText": setChoiceText(e.target.value); break;
    }
  };

  const handleRemove = (e: React.MouseEvent) => {
    e.preventDefault();
    const anchor = e.currentTarget as HTMLAnchorElement;
    const idx = parseInt(anchor.getAttribute("data-index") || "");
    const q = { ...props.question };
    q.choices?.splice(idx, 1);
    props.updatedFunction(q);
  };

  const handleAdd = (e: React.MouseEvent) => {
    e.preventDefault();
    const q = { ...props.question };
    if (!q.choices) q.choices = [{ value: choiceValue, text: choiceText }];
    else q.choices.push({ value: choiceValue, text: choiceText });
    props.updatedFunction(q);
    setChoiceText("");
    setChoiceValue("");
  };

  const handleMove = (e: React.MouseEvent) => {
    e.preventDefault();
    const button = e.currentTarget as HTMLElement;
    const idx = parseInt(button.getAttribute("data-index") || "");
    const target = button.getAttribute("data-direction") === "up" ? idx - 1 : idx + 1;
    const choices = [...(props.question.choices || [])];
    if (isNaN(idx) || target < 0 || target >= choices.length) return;
    const [moved] = choices.splice(idx, 1);
    choices.splice(target, 0, moved);
    props.updatedFunction({ ...props.question, choices });
  };

  const handleSort = (e: React.MouseEvent) => {
    e.preventDefault();
    const choices = [...(props.question.choices || [])];
    choices.sort((a, b) => (a.text || "").localeCompare(b.text || "", undefined, { numeric: true, sensitivity: "base" }));
    props.updatedFunction({ ...props.question, choices });
  };

  const getRows = () => {
    const result = [];
    if (props.question.choices) {
      for (let i = 0; i < props.question.choices?.length; i++) {
        const c = props.question.choices[i];
        result.push(
          <TableRow key={i}>
            <TableCell>{c.value}</TableCell>
            <TableCell>{c.text}</TableCell>
            <TableCell className="rowActions" sx={{ whiteSpace: "nowrap" }}>
              {i === 0
                ? <span style={{ display: "inline-block", width: 20 }} />
                : <AppIconButton label={Locale.label("forms.form.moveUpAria")} icon={<ArrowUpwardIcon />} onClick={handleMove} data-index={i} data-direction="up" data-testid="choice-move-up" sx={{ p: 0.5, mr: 0.5 }} />}
              {i < props.question.choices.length - 1 && <AppIconButton label={Locale.label("forms.form.moveDownAria")} icon={<ArrowDownwardIcon />} onClick={handleMove} data-index={i} data-direction="down" data-testid="choice-move-down" sx={{ p: 0.5, mr: 0.5 }} />}
              <AppIconButton intent="remove" label={Locale.label("common.remove")} icon={<DeleteIcon />} onClick={handleRemove} data-index={i} />
            </TableCell>
          </TableRow>
        );
      }
    }
    return result;
  };

  return (
    <>
      <FormLabel>{Locale.label("forms.choicesEdit.choices")}</FormLabel>
      <Table size="small">
        <TableHead>
          <TableRow sx={{ textAlign: "left" }}>
            <th>{Locale.label("forms.choicesEdit.value")}</th>
            <th>{Locale.label("forms.choicesEdit.txt")}</th>
            <th>
              {(props.question.choices?.length || 0) > 1
                ? <Button size="small" variant="text" onClick={handleSort} data-testid="choice-sort-az">{Locale.label("forms.choicesEdit.sortAz")}</Button>
                : Locale.label("forms.choicesEdit.act")}
            </th>
          </TableRow>
        </TableHead>
        <TableBody>
          {getRows()}
          <TableRow>
            <TableCell>
              <TextField label={Locale.label("forms.choicesEdit.value")} fullWidth size="small" name="choiceValue" data-cy="value" value={choiceValue} onChange={handleChange} placeholder={Locale.label("placeholders.choices.value")} />
            </TableCell>
            <TableCell>
              <TextField label={Locale.label("forms.choicesEdit.txt")} fullWidth size="small" name="choiceText" data-cy="text" value={choiceText} onChange={handleChange} placeholder={Locale.label("placeholders.choices.text")} />
            </TableCell>
            <TableCell>
              <AppIconButton intent="add" id="addQuestionChoiceButton" data-cy="add-button" label={Locale.label("common.add")} icon={<AddIcon />} onClick={handleAdd} />
            </TableCell>
          </TableRow>
        </TableBody>
      </Table>
    </>
  );
};
