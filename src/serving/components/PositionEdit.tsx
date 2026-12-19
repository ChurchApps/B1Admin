import React, { useEffect } from "react";
import { useForm, Controller, useFormState } from "react-hook-form";
import { Checkbox, FormControl, FormControlLabel, Grid, FormHelperText, InputLabel, MenuItem, Select, TextField } from "@mui/material";
import { type GroupInterface, type PositionInterface } from "@churchapps/helpers";
import { ApiHelper, ErrorMessages, Locale } from "@churchapps/apphelper";
import { FormCard } from "../../components/ui";
import { useConfirmDelete } from "../../hooks";
import ReactSelect, { type CSSObjectWithLabel } from "react-select";

interface Props {
  position: PositionInterface;
  categoryNames: string[];
  updatedFunction: () => void;
}

interface PositionFormValues {
  categoryName: string;
  name: string;
  count: number | string;
  groupId: string;
  description: string;
}

type OptionType = {
  value: string;
  label: string;
};

// react-select renders outside the MUI theme, so it needs the theme css variables directly.
const selectStyles = {
  menuPortal: (base: CSSObjectWithLabel) => ({ ...base, zIndex: 9999 }),
  menu: (base: CSSObjectWithLabel) => ({ ...base, zIndex: 9999, backgroundColor: "var(--bg-card)", border: "1px solid var(--border-main)" }),
  control: (base: CSSObjectWithLabel) => ({ ...base, backgroundColor: "var(--bg-card)", borderColor: "var(--border-main)" }),
  singleValue: (base: CSSObjectWithLabel) => ({ ...base, color: "var(--text-main)" }),
  input: (base: CSSObjectWithLabel) => ({ ...base, color: "var(--text-main)" }),
  placeholder: (base: CSSObjectWithLabel) => ({ ...base, color: "var(--text-muted)" }),
  option: (base: CSSObjectWithLabel, state: { isSelected: boolean; isFocused: boolean }) => ({
    ...base,
    backgroundColor: state.isSelected ? "var(--c1)" : state.isFocused ? "var(--bg-sub)" : "transparent",
    color: state.isSelected ? "var(--b1-on-primary)" : "var(--text-main)"
  })
};

export const PositionEdit = (props: Props) => {
  const initialOptions: OptionType[] = props.categoryNames.map((n) => ({ value: n, label: n }));

  const [categoryOptions, setCategoryOptions] = React.useState<OptionType[]>(initialOptions);
  const [categoryInput, setCategoryInput] = React.useState("");
  const [allowSelfSignup, setAllowSelfSignup] = React.useState<boolean>(props.position?.allowSelfSignup ?? false);
  const [groups, setGroups] = React.useState<GroupInterface[]>([]);
  const { confirm, ConfirmDialogElement } = useConfirmDelete();

  const { control, register, handleSubmit, setValue, watch } = useForm<PositionFormValues>({
    defaultValues: {
      categoryName: props.position?.categoryName ?? "",
      name: props.position?.name ?? "",
      count: props.position?.count ?? 0,
      groupId: props.position?.groupId ?? "",
      description: props.position?.description ?? ""
    }
  });

  const { errors } = useFormState({ control });
  const e = errors;

  const summaryErrors: string[] = React.useMemo(() => {
    const errs: string[] = [];
    if (e.categoryName?.message) errs.push(e.categoryName.message);
    if (e.name?.message) errs.push(e.name.message);
    return errs;
  }, [errors]);

  const watchedCategory = watch("categoryName");
  const categoryOption = !watchedCategory && categoryOptions.length > 0
    ? categoryOptions[0]
    : { value: watchedCategory, label: watchedCategory };

  const handleCategoryChange = (newValue: OptionType | null) => {
    setValue("categoryName", newValue?.value ?? "", { shouldValidate: true });
    setCategoryInput("");
  };

  const handleCategoryBlur = () => {
    if (categoryInput) {
      const opts = [...categoryOptions, { value: categoryInput, label: categoryInput }];
      setCategoryOptions(opts);
      setValue("categoryName", categoryInput, { shouldValidate: true });
    }
  };

  const getGroupOptions = () => [
    <MenuItem key="none" value="">{Locale.label("plans.positionEdit.noGroup")}</MenuItem>,
    ...groups.map((g, i) => (
      <MenuItem key={i} value={g.id}>{g.name}</MenuItem>
    ))
  ];

  const onValid = (values: PositionFormValues) => {
    const p: PositionInterface = {
      ...props.position,
      categoryName: values.categoryName,
      name: values.name,
      count: parseInt(String(values.count)),
      groupId: values.groupId,
      description: values.description,
      allowSelfSignup
    };
    ApiHelper.post("/positions", [p], "DoingApi").then(props.updatedFunction);
  };

  const handleDelete = async () => {
    if (!(await confirm(Locale.label("plans.positionEdit.confirmDelete")))) return;
    ApiHelper.delete("/positions/" + props.position.id, "DoingApi").then(props.updatedFunction);
  };

  useEffect(() => {
    ApiHelper.get("/groups/tag/team", "MembershipApi").then((data: GroupInterface[]) => setGroups(data));
  }, []);

  return (
    <>
      {ConfirmDialogElement}
      <ErrorMessages errors={summaryErrors} />
      <FormCard
        title={props.position?.id ? Locale.label("plans.positionEdit.posEdit") : Locale.label("plans.positionEdit.posAdd")}
        icon="assignment"
        onSave={handleSubmit(onValid)}
        onCancel={props.updatedFunction}
        onDelete={props.position?.id ? handleDelete : undefined}>
        <FormControl fullWidth sx={{ position: "relative", zIndex: 10 }}>
          <div style={{ fontSize: 12, color: "var(--text-muted)", position: "absolute", top: -8, left: 10, backgroundColor: "var(--bg-card)", zIndex: 999 }}>
            {Locale.label("plans.positionEdit.catName")}
          </div>
          <Controller name="categoryName" control={control} rules={{ required: Locale.label("plans.positionEdit.catNameReq") }} render={() => (
            <ReactSelect
              onInputChange={(v: string) => setCategoryInput(v)}
              value={categoryOption}
              onChange={handleCategoryChange}
              options={categoryOptions}
              onBlur={handleCategoryBlur}
              className="comboBox"
              menuPortalTarget={document.body}
              styles={selectStyles}
            />
          )} />
        </FormControl>
        <Grid container spacing={2}>
          <Grid size={{ xs: 12, sm: 6 }}>
            <TextField fullWidth label={Locale.label("common.name")} id="name" type="text" placeholder={Locale.label("placeholders.position.name")} error={!!e.name} helperText={e.name?.message} {...register("name", { required: Locale.label("plans.positionEdit.nameReq") })} />
          </Grid>
          <Grid size={{ xs: 12, sm: 6 }}>
            <TextField fullWidth label={Locale.label("plans.positionEdit.volCount")} id="count" type="number" placeholder={Locale.label("placeholders.position.count")} {...register("count")} />
          </Grid>
        </Grid>
        <FormControl fullWidth>
          <InputLabel>{Locale.label("plans.positionEdit.volGroup")}</InputLabel>
          <Controller name="groupId" control={control} render={({ field }) => (
            <Select inputProps={{ "aria-label": Locale.label("plans.positionEdit.volGroup") }} {...field} value={field.value ?? ""} label={Locale.label("plans.positionEdit.volGroup")}>
              {getGroupOptions()}
            </Select>
          )} />
          <FormHelperText>{Locale.label("plans.positionEdit.volGroupHelper")}</FormHelperText>
        </FormControl>
        <FormControlLabel
          control={<Checkbox checked={allowSelfSignup} onChange={(ev) => setAllowSelfSignup(ev.target.checked)} />}
          label={Locale.label("plans.positionEdit.allowSelfSignup")}
        />
        <TextField fullWidth label={Locale.label("plans.positionEdit.description")} id="description" type="text" multiline rows={2} placeholder="" helperText={Locale.label("plans.positionEdit.descriptionHelper")} {...register("description")} />
      </FormCard>
    </>
  );
};
