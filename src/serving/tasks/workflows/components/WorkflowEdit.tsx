import { Surface } from "../../../../components/ui";
import { Typography, Stack, Button, TextField, Switch, FormControlLabel, FormControl, InputLabel, Select, MenuItem, type SelectChangeEvent } from "@mui/material";
import React from "react";
import { ApiHelper, Locale } from "@churchapps/apphelper";
import { Save as SaveIcon, Cancel as CancelIcon, Delete as DeleteIcon, Check as CheckIcon, Edit as EditIcon } from "@mui/icons-material";
import { AppIconButton } from "../../../../components/ui/AppIconButton";
import { useConfirmDelete } from "../../../../hooks";
import "../types";
import { type WorkflowInterface, type WorkflowCategoryInterface } from "@churchapps/helpers";

const ADD_CATEGORY = "__add__";

interface Props {
  workflow: WorkflowInterface;
  categories?: WorkflowCategoryInterface[];
  onCancel: () => void;
  onSave: (workflow: WorkflowInterface) => void;
  onDelete?: () => void;
  onCategoriesChanged?: () => void;
}

export const WorkflowEdit = (props: Props) => {
  const [workflow, setWorkflow] = React.useState<WorkflowInterface | null>(null);
  const [categories, setCategories] = React.useState<WorkflowCategoryInterface[]>([]);
  const [addingCategory, setAddingCategory] = React.useState(false);
  const [editingCategory, setEditingCategory] = React.useState<WorkflowCategoryInterface | null>(null);
  const [newCategoryName, setNewCategoryName] = React.useState("");
  const { confirm, ConfirmDialogElement } = useConfirmDelete();
  // Hoisted: the compiler emits a non-optional guard read (workflow.id) for the
  // handleDelete closure dep, which crashes while workflow is still null.
  const workflowId = workflow ? workflow.id : null;

  React.useEffect(() => {
    setWorkflow(props.workflow);
  }, [props.workflow]);

  React.useEffect(() => {
    setCategories(props.categories || []);
  }, [props.categories]);

  const handleSave = async () => {
    const result = await ApiHelper.post("/workflows", [workflow], "DoingApi");
    props.onSave(result[0]);
  };

  const handleDelete = async () => {
    if (!(await confirm(Locale.label("tasks.workflowEdit.confirmDelete") || "Are you sure you want to delete this workflow?"))) return;
    await ApiHelper.delete("/workflows/" + workflowId, "DoingApi");
    props.onDelete?.();
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement> | SelectChangeEvent) => {
    if (!workflow) return;
    const w = { ...workflow };
    if (e.target.name === "name") w.name = e.target.value;
    else if (e.target.name === "categoryId") {
      if (e.target.value === ADD_CATEGORY) { setAddingCategory(true); return; }
      w.categoryId = e.target.value || undefined;
    }
    setWorkflow(w);
  };

  const handleAddCategory = async () => {
    const name = newCategoryName.trim();
    if (!name || !workflow) return;
    const result = await ApiHelper.post("/workflowCategories", [{ name }], "DoingApi");
    const category: WorkflowCategoryInterface = result[0];
    setCategories([...categories, category]);
    setWorkflow({ ...workflow, categoryId: category.id });
    setAddingCategory(false);
    setNewCategoryName("");
    props.onCategoriesChanged?.();
  };

  const handleRenameCategory = async () => {
    const name = newCategoryName.trim();
    if (!name || !editingCategory) return;
    const result = await ApiHelper.post("/workflowCategories", [{ id: editingCategory.id, name }], "DoingApi");
    const updated: WorkflowCategoryInterface = result[0];
    setCategories(categories.map((c) => (c.id === updated.id ? updated : c)));
    setEditingCategory(null);
    setNewCategoryName("");
    props.onCategoriesChanged?.();
  };

  const cancelAddCategory = () => {
    setAddingCategory(false);
    setEditingCategory(null);
    setNewCategoryName("");
  };

  return (
    <Surface>
      {ConfirmDialogElement}
      <Stack spacing={3}>
        <Typography variant="h3" component="h2">
          {Locale.label("tasks.workflowEdit.editWorkflow")}
        </Typography>

        <Stack spacing={2}>
          {!workflowId && <FormControl fullWidth>
            <InputLabel>{Locale.label("plans.confirmation.kind", "Workflow purpose")}</InputLabel>
            <Select inputProps={{ "aria-label": Locale.label("plans.confirmation.kind", "Workflow purpose") }} label={Locale.label("plans.confirmation.kind", "Workflow purpose")} value={workflow?.workflowType || ""} data-testid="workflow-purpose" onChange={(e) => { if (workflow) setWorkflow({ ...workflow, workflowType: e.target.value || null }); }}>
              <MenuItem value="">{Locale.label("plans.confirmation.people", "People follow-up")}</MenuItem>
              <MenuItem value="assignmentConfirmation">{Locale.label("plans.confirmation.purpose", "Serving assignment confirmation")}</MenuItem>
            </Select>
          </FormControl>}
          {workflow?.workflowType === "assignmentConfirmation" && <Typography variant="body2" color="text.secondary">{Locale.label("plans.confirmation.configureHelp", "Select this workflow in a plan's settings to opt in. New published requests get one card per assignment. Set a default assignee on the call step. App alerts remain enabled; email and text follow-up comes from this board. Accepted or declined requests close automatically; expired requests create a leader review task.")}</Typography>}
          <TextField
            fullWidth
            label={Locale.label("tasks.workflowEdit.name")}
            value={workflow?.name || ""}
            name="name"
            onChange={handleChange}
            data-testid="workflow-name-input"
            aria-label={Locale.label("tasks.workflowEdit.name")}
            variant="outlined"
          />

          {addingCategory || editingCategory ? (
            <Stack direction="row" spacing={1} alignItems="center">
              <TextField
                fullWidth
                autoFocus
                label={editingCategory ? Locale.label("tasks.workflowCategories.title") : Locale.label("tasks.workflowCategories.newCategory")}
                value={newCategoryName}
                onChange={(e) => setNewCategoryName(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); if (editingCategory) handleRenameCategory(); else handleAddCategory(); } }}
                data-testid="new-category-input"
                variant="outlined"
              />
              <AppIconButton label={Locale.label("common.save")} icon={<CheckIcon />} onClick={editingCategory ? handleRenameCategory : handleAddCategory} data-testid="new-category-save" />
              <AppIconButton label={Locale.label("common.cancel")} icon={<CancelIcon />} onClick={cancelAddCategory} data-testid="new-category-cancel" />
            </Stack>
          ) : (
            <FormControl fullWidth variant="outlined">
              <InputLabel>{Locale.label("tasks.workflowCategories.title")}</InputLabel>
              <Select inputProps={{ "aria-label": Locale.label("tasks.workflowCategories.title") }} displayEmpty label={Locale.label("tasks.workflowCategories.title")} value={workflow?.categoryId || ""} name="categoryId" onChange={handleChange} data-testid="workflow-category-select">
                <MenuItem value="">{Locale.label("tasks.workflowCategories.uncategorized")}</MenuItem>
                {categories.map((c) => (
                  <MenuItem key={c.id} value={c.id} sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 1 }}>
                    {c.name}
                    <AppIconButton
                      label={Locale.label("common.edit")}
                      icon={<EditIcon />}
                      onClick={(e) => { e.stopPropagation(); setEditingCategory(c); setNewCategoryName(c.name || ""); }}
                      data-testid={`workflow-category-edit-${c.id}`}
                    />
                  </MenuItem>
                ))}
                <MenuItem value={ADD_CATEGORY} data-testid="workflow-category-add">+ {Locale.label("tasks.workflowCategories.addCategory")}</MenuItem>
              </Select>
            </FormControl>
          )}

          <FormControlLabel
            control={<Switch checked={workflow?.active ?? true} onChange={(e) => { if (workflow) setWorkflow({ ...workflow, active: e.target.checked }); }} color="primary" />}
            label={<Typography variant="body1">{workflow?.active ?? true ? Locale.label("tasks.workflowEdit.active") : Locale.label("tasks.workflowEdit.inactive")}</Typography>}
          />
        </Stack>

        <Stack direction="row" spacing={2} justifyContent="flex-end">
          {workflowId && (
            <Button variant="outlined" startIcon={<DeleteIcon />} onClick={handleDelete} data-testid="workflow-delete-button">
              {Locale.label("common.delete")}
            </Button>
          )}
          <Button variant="outlined" startIcon={<CancelIcon />} onClick={props.onCancel}>
            {Locale.label("common.cancel")}
          </Button>
          <Button variant="contained" startIcon={<SaveIcon />} onClick={handleSave} data-testid="workflow-save-button">
            {Locale.label("common.save")}
          </Button>
        </Stack>
      </Stack>
    </Surface>
  );
};
