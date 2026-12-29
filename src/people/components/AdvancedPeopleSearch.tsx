import React, { memo, useState, useMemo, useEffect, useRef } from "react";
import { B1AdminPersonHelper } from ".";
import { useCampuses } from "../../hooks/useCampuses";
import type { SearchCondition, QuestionInterface, PersonInterface } from "@churchapps/helpers";
import { ApiHelper, Locale, DateHelper, Permissions, UserHelper } from "@churchapps/apphelper";
import { FormCard } from "../../components/ui";
import {
  Button,
  Box,
  Accordion,
  AccordionSummary,
  AccordionDetails,
  Typography,
  Checkbox,
  FormControl,
  InputLabel,
  Select,
  MenuItem,
  TextField,
  Stack,
  Chip,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Paper,
  ListItemText,
  alpha,
  type Theme
} from "@mui/material";
import {
  ExpandMore as ExpandMoreIcon,
  Settings as SettingsIcon,
  Close as CloseIcon,
  Person as PersonIcon,
  Cake as CakeIcon,
  Email as EmailIcon,
  Group as GroupIcon,
  EventAvailable as AttendanceIcon,
  Assignment as CustomFieldIcon
} from "@mui/icons-material";
import { useMembershipStatusOptions } from "../helpers/MembershipStatusOptions";
import { GRADE_OPTIONS, gradeLabel } from "../../helpers/GradeOptions";
import { getGroupCategories, isAnyFundOperator, isNotDonatedOperator, parseComplexValue } from "./listRules";
import { resolveSearchConditions } from "./searchConditions";
import { parseFieldChoices } from "../../helpers/PersonFieldHelper";
import { useAdvancedSearchOptions } from "./useAdvancedSearchOptions";
import { AppDatePicker } from "../../components";

interface Props {
  updateSearchResults: (people: PersonInterface[]) => void;
  toggleFunction?: () => void;
  updatedFunction?: () => void;
  resetSearchResults?: () => void;
  embedded?: boolean;
  // Seeds search with saved List filter spec.
  initialFilters?: Record<string, ActiveFilter>;
  // Reports activeFilters (not converted conditions) so saved lists re-resolve live on reopen.
  onReportCriteria?: (filters: Record<string, ActiveFilter> | null) => void;
}

interface FilterField {
  key: string;
  label: string;
  type: "text" | "select" | "number" | "date" | "complex";
  operators: string[];
  operatorLabels?: Record<string, string>;
  options?: Array<{ value: string; label: string }>;
  multiple?: boolean;
}

export type ActiveFilter = SearchCondition;

interface ActivityDraft {
  field: FilterField;
  operator: string;
  entity: { value: string; text: string };
  from: string;
  to: string;
}

const textOperators = ["contains", "equals", "startsWith", "endsWith"];
const numberOperators = ["equals", "greaterThan", "greaterThanEqual", "lessThan", "lessThanEqual"];
const anyEntity = { value: "any", text: "Any" };

const customFieldConfig = (fieldType?: string, choices?: QuestionInterface["choices"]): Pick<FilterField, "type" | "operators" | "options"> => {
  switch (fieldType) {
    case "Whole Number":
    case "Decimal":
      return { type: "number", operators: numberOperators };
    case "Date":
      return { type: "date", operators: ["equals", "greaterThan", "lessThan"] };
    case "Yes/No":
      return { type: "select", operators: ["equals"], options: [{ value: "True", label: Locale.label("common.yes") }, { value: "False", label: Locale.label("common.no") }] };
    case "Multiple Choice":
      return {
        type: "select",
        operators: ["equals", "contains"],
        options: (choices || []).map(c => ({ value: c.value || c.text || "", label: c.text || "" }))
      };
    default:
      return { type: "text", operators: textOperators };
  }
};

// Reusable style objects
const styles = {
  inputCommon: {
    "& .MuiInputBase-input": { fontSize: "0.8125rem", py: 0.5, px: 1 },
    "& .MuiSelect-select": { fontSize: "0.8125rem", py: 0.5, px: 1 },
    "& .MuiInputBase-root": { minHeight: 32 }
  },
  operatorSelect: {
    minWidth: 70,
    fontSize: "0.8125rem",
    "& .MuiSelect-select": { py: 0.5, px: 1 },
    "& .MuiInputBase-root": { minHeight: 32 }
  },
  menuItem: { fontSize: "0.875rem" },
  activeFiltersPaper: {
    p: 1.5,
    mb: 2,
    bgcolor: (theme: Theme) => alpha(theme.palette.primary.main, 0.05),
    borderRadius: 1
  },
  filterChip: {
    height: 24,
    fontSize: "0.75rem"
  },
  categoryChip: {
    height: 20,
    minWidth: 20,
    "& .MuiChip-label": { px: 0.75, fontSize: "0.7rem", fontWeight: 600 }
  },
  accordion: {
    mb: 1,
    "&:before": { display: "none" },
    "&&": { borderRadius: "4px" },
    overflow: "hidden",
    border: "1px solid",
    borderColor: "divider"
  },
  accordionSummary: {
    bgcolor: (theme: Theme) => alpha(theme.palette.primary.main, 0.02),
    minHeight: 42,
    "&.Mui-expanded": {
      minHeight: 42,
      borderBottom: 1,
      borderColor: "divider"
    },
    py: 0
  },
  accordionDetails: {
    p: 1,
    pt: 0.5
  },
  filterRow: {
    py: 0.75,
    px: 0.5,
    borderRadius: 0.5
  },
  filterRowActive: (theme: Theme) => ({ bgcolor: alpha(theme.palette.primary.main, 0.03) }),
  checkbox: { p: 0.5 },
  filterLabel: {
    fontSize: "0.8125rem",
    flex: 1
  },
  complexButton: {
    textTransform: "none",
    justifyContent: "flex-start",
    fontSize: "0.8125rem",
    py: 0.5
  }
};

export const AdvancedPeopleSearch = memo(function AdvancedPeopleSearch(props: Props) {
  const [activeFilters, setActiveFilters] = useState<Record<string, ActiveFilter>>({});
  const [expandedCategories, setExpandedCategories] = useState<string[]>(["names"]);
  const typeLabelId = React.useId();
  const entityLabelId = React.useId();
  const [activity, setActivity] = useState<ActivityDraft | null>(null);
  const searchSeqRef = useRef(0);
  const hadFiltersRef = useRef(false);

  // Membership campuses mastered in membership module; attendance copy is deprecated.
  const membershipCampuses = useCampuses();
  // Filtering keeps hidden statuses: people may still have them.
  const membershipStatusOptions = useMembershipStatusOptions({ includeHidden: true });
  const { groups, funds, services, serviceTimes, customFieldQuestions, personFields, customFieldsLoading } = useAdvancedSearchOptions(expandedCategories, activeFilters);

  const filterCategories = useMemo(() => {
    const monthOptions = [
      { value: "thisMonth", label: Locale.label("people.advancedSearch.thisMonth") },
      { value: "1", label: Locale.label("month.jan") },
      { value: "2", label: Locale.label("month.feb") },
      { value: "3", label: Locale.label("month.mar") },
      { value: "4", label: Locale.label("month.apr") },
      { value: "5", label: Locale.label("month.may") },
      { value: "6", label: Locale.label("month.june") },
      { value: "7", label: Locale.label("month.july") },
      { value: "8", label: Locale.label("month.aug") },
      { value: "9", label: Locale.label("month.sep") },
      { value: "10", label: Locale.label("month.oct") },
      { value: "11", label: Locale.label("month.nov") },
      { value: "12", label: Locale.label("month.dec") }
    ];
    const categories: Record<string, FilterField[]> = {
      names: [
        { key: "firstName", label: Locale.label("person.firstName"), type: "text", operators: textOperators },
        { key: "lastName", label: Locale.label("person.lastName"), type: "text", operators: textOperators },
        { key: "middleName", label: Locale.label("person.middleName"), type: "text", operators: textOperators },
        { key: "nickName", label: Locale.label("person.nickName"), type: "text", operators: textOperators },
        { key: "prefix", label: Locale.label("person.prefix"), type: "text", operators: ["contains", "equals"] },
        { key: "suffix", label: Locale.label("person.suffix"), type: "text", operators: ["contains", "equals"] }
      ],
      demographics: [
        {
          key: "gender",
          label: Locale.label("person.gender"),
          type: "select",
          operators: ["equals", "notEquals"],
          options: [
            { value: "Unspecified", label: Locale.label("person.unspecified") },
            { value: "Male", label: Locale.label("person.male") },
            { value: "Female", label: Locale.label("person.female") }
          ]
        },
        { key: "age", label: Locale.label("person.age"), type: "number", operators: numberOperators },
        { key: "birthDate", label: Locale.label("person.birthDate"), type: "date", operators: ["equals", "greaterThan", "lessThan", "lastDays"] },
        {
          key: "birthMonth",
          label: Locale.label("people.editCondition.bMonth"),
          type: "select",
          operators: ["equals"],
          options: monthOptions
        },
        {
          key: "maritalStatus",
          label: Locale.label("person.maritalStatus"),
          type: "select",
          operators: ["equals", "notEquals"],
          options: [
            { value: "Unknown", label: Locale.label("person.unknown") },
            { value: "Single", label: Locale.label("person.single") },
            { value: "Married", label: Locale.label("person.married") },
            { value: "Divorced", label: Locale.label("person.divorced") },
            { value: "Widowed", label: Locale.label("person.widowed") }
          ]
        },
        { key: "anniversary", label: Locale.label("person.anniversary"), type: "date", operators: ["equals", "greaterThan", "lessThan", "lastDays"] },
        {
          key: "anniversaryMonth",
          label: Locale.label("people.editCondition.anniMonth"),
          type: "select",
          operators: ["equals"],
          options: monthOptions
        },
        { key: "yearsMarried", label: Locale.label("people.editCondition.marYears"), type: "number", operators: numberOperators },
        {
          key: "grade",
          label: Locale.label("person.grade"),
          type: "select",
          operators: ["in", "notIn"],
          operatorLabels: { in: Locale.label("people.editCondition.isAnyOf"), notIn: Locale.label("people.editCondition.isNoneOf") },
          multiple: true,
          options: GRADE_OPTIONS.map((g) => ({ value: g, label: gradeLabel(g) }))
        },
        { key: "school", label: Locale.label("person.school"), type: "text", operators: textOperators }
      ],
      contact: [
        { key: "email", label: Locale.label("person.email"), type: "text", operators: textOperators },
        { key: "phone", label: Locale.label("person.phone"), type: "text", operators: textOperators },
        { key: "address", label: Locale.label("person.address"), type: "text", operators: textOperators },
        { key: "city", label: Locale.label("person.city"), type: "text", operators: textOperators },
        { key: "state", label: Locale.label("person.state"), type: "text", operators: ["contains", "equals"] },
        { key: "zip", label: Locale.label("person.zip"), type: "text", operators: ["contains", "equals", "startsWith"] }
      ],
      membership: [
        {
          key: "membershipStatus",
          label: Locale.label("person.membershipStatus"),
          type: "select",
          operators: ["in", "notIn"],
          operatorLabels: { in: Locale.label("people.editCondition.isAnyOf"), notIn: Locale.label("people.editCondition.isNoneOf") },
          multiple: true,
          options: membershipStatusOptions
        },
        {
          key: "campusId",
          label: Locale.label("person.campus"),
          type: "select",
          operators: ["equals", "notEquals"],
          options: membershipCampuses.map((c) => ({ value: c.id || "", label: c.name || "" }))
        },
        { key: "dateAdded", label: Locale.label("person.dateAdded"), type: "date", operators: ["lastDays", "greaterThan", "lessThan", "equals"] },
        // The Api answers this one for People View only, like the profile's "Has login" line.
        ...(UserHelper.checkAccess(Permissions.membershipApi.people.view)
          ? [
            {
              key: "hasLogin",
              label: Locale.label("person.hasLogin"),
              type: "select" as const,
              operators: ["equals"],
              options: [{ value: "true", label: Locale.label("common.yes") }, { value: "false", label: Locale.label("common.no") }]
            }
          ]
          : [])
      ],
      activity: [],
      customFields: [
        ...customFieldQuestions
          .filter((q) => q.fieldType !== "Heading" && q.fieldType !== "Payment" && q.fieldType !== "File Upload")
          .map(q => ({
            key: `customField_${q.id}`,
            label: q.title || "",
            ...customFieldConfig(q.fieldType === "Checkbox" ? "Multiple Choice" : q.fieldType, q.choices)
          })),
        ...personFields.map(f => ({
          key: `personField_${f.id}`,
          label: f.name || "",
          ...customFieldConfig(f.fieldType, parseFieldChoices(f.choices))
        }))
      ]
    };

    // Add group membership if permissions allow
    if (Permissions.membershipApi.groupMembers) {
      categories.membership.push({
        key: "groupMember",
        label: Locale.label("people.editCondition.groupMem"),
        type: "select",
        operators: ["in", "notIn"],
        options: groups.map((g) => ({ value: g.id || "", label: g.name || "" }))
      });
      const categoryOptions = getGroupCategories(groups).map((c) => ({ value: c, label: c }));
      if (categoryOptions.length > 0) {
        categories.membership.push({
          key: "groupCategory",
          label: Locale.label("people.editCondition.groupCategory"),
          type: "select",
          operators: ["in", "notIn"],
          options: categoryOptions
        });
      }
    }

    const addActivity = (key: string, label: string, operatorLabels: Record<string, string>) => {
      categories.activity.push({ key, label, type: "complex", operators: Object.keys(operatorLabels), operatorLabels });
    };

    if (UserHelper.checkAccess(Permissions.givingApi.donations.view)) {
      addActivity("memberDonations", Locale.label("people.editCondition.memDon"), {
        donatedToAny: Locale.label("people.editCondition.hasDon"),
        donatedTo: Locale.label("people.editCondition.donTo"),
        notDonatedToAny: Locale.label("people.editCondition.notDon", "has not donated (in general)"),
        notDonatedTo: Locale.label("people.editCondition.notDonTo", "has not donated to")
      });
    }

    if (Permissions.attendanceApi.attendance) {
      addActivity("memberAttendance", Locale.label("people.editCondition.memAtt"), {
        attendedAny: Locale.label("people.editCondition.attGen"),
        attendedCampus: Locale.label("people.editCondition.attCamp"),
        attendedService: Locale.label("people.editCondition.attServ"),
        attendedServiceTime: Locale.label("people.editCondition.attServTime"),
        attendedGroup: Locale.label("people.editCondition.attGroup")
      });
    }

    return categories;
  }, [groups, membershipCampuses, customFieldQuestions, personFields, membershipStatusOptions]);

  const handleCategoryExpand = (category: string) => (_event: React.SyntheticEvent, isExpanded: boolean) => {
    setExpandedCategories(previous => isExpanded ? [...previous, category] : previous.filter(c => c !== category));
  };

  const openActivity = (field: FilterField) => {
    const filter = activeFilters[field.key];
    const [entity, range] = parseComplexValue(filter?.value || "");
    const today = DateHelper.formatHtml5Date(new Date());
    setActivity({
      field,
      operator: filter?.operator || field.operators[0],
      entity: { value: entity.value || anyEntity.value, text: entity.text || anyEntity.text },
      from: range.from || today,
      to: range.to || today
    });
  };

  const toggleFilter = (field: FilterField) => {
    if (activeFilters[field.key]) return removeFilter(field.key);
    if (field.type === "complex") return openActivity(field);
    const operator = field.operators[0] || "equals";
    const value = field.type === "select" ? field.options?.[0]?.value || "" : operator === "lastDays" ? "30" : "";
    setActiveFilters({ ...activeFilters, [field.key]: { field: field.key, operator, value } });
  };

  const removeFilter = (field: string) => {
    const filters = { ...activeFilters };
    delete filters[field];
    setActiveFilters(filters);
  };

  const updateFilterOperator = (field: string, operator: string) => {
    const current = activeFilters[field];
    if (!current) return;
    const switchesValueKind = (operator === "lastDays") !== (current.operator === "lastDays");
    const value = switchesValueKind ? (operator === "lastDays" ? "30" : "") : current.value;
    setActiveFilters({ ...activeFilters, [field]: { ...current, operator, value } });
  };

  const updateFilterValue = (field: string, value: string) => {
    const current = activeFilters[field];
    if (current) setActiveFilters({ ...activeFilters, [field]: { ...current, value } });
  };

  const runSearch = async (seq: number) => {
    const conditions = await resolveSearchConditions(Object.values(activeFilters), groups, customFieldQuestions);
    if (seq !== searchSeqRef.current) return;
    const data: PersonInterface[] = await ApiHelper.post("/people/advancedSearch", conditions, "MembershipApi");
    if (seq === searchSeqRef.current) props.updateSearchResults(data.map(B1AdminPersonHelper.getExpandedPersonObject));
  };

  const handleAdvancedSearch = () => {
    const seq = ++searchSeqRef.current;
    props.onReportCriteria?.(activeFilters);
    return runSearch(seq);
  };

  const activeKeys = Object.keys(activeFilters);

  useEffect(() => {
    const seq = ++searchSeqRef.current;
    if (activeKeys.length) {
      hadFiltersRef.current = true;
      props.onReportCriteria?.(activeFilters);
      const timer = setTimeout(() => {
        if (seq === searchSeqRef.current) void runSearch(seq);
      }, 500);
      return () => {
        clearTimeout(timer);
        searchSeqRef.current++;
      };
    }

    props.onReportCriteria?.(null);
    if (hadFiltersRef.current) {
      hadFiltersRef.current = false;
      props.resetSearchResults?.();
    }
  }, [activeFilters, customFieldQuestions, groups]);

  const saveActivity = () => {
    if (!activity) return;
    const { field, operator, entity, from, to } = activity;
    const selection = isAnyFundOperator(operator) ? anyEntity : entity;
    const value = JSON.stringify([selection, { from, to }]);
    setActiveFilters({ ...activeFilters, [field.key]: { field: field.key, operator, value } });
    setActivity(null);
  };

  const scope = useMemo(() => {
    const option = (item: { id?: string; name?: string }) => ({ value: item.id || "", text: item.name || "" });
    switch (activity?.operator) {
      case "donatedTo":
      case "notDonatedTo":
        return { label: Locale.label("people.peopleSearch.fund"), options: funds.map(option) };
      case "attendedCampus":
        return { label: Locale.label("people.peopleSearch.campus"), options: membershipCampuses.map(option) };
      case "attendedService": {
        const campusNames = new Map(membershipCampuses.map(campus => [campus.id, campus.name]));
        return {
          label: Locale.label("people.peopleSearch.service"),
          options: services.map(service => ({ value: service.id || "", text: `${campusNames.get(service.campusId) || ""} - ${service.name || ""}` }))
        };
      }
      case "attendedServiceTime":
        return { label: Locale.label("people.peopleSearch.serviceTime"), options: serviceTimes.map(time => ({ value: time.id || "", text: time.longName || "" })) };
      case "attendedGroup":
        return { label: Locale.label("people.peopleSearch.group"), options: groups.map(option) };
      default:
        return null;
    }
  }, [activity?.operator, funds, groups, membershipCampuses, services, serviceTimes]);

  const clearAllFilters = () => {
    setActiveFilters({});
  };

  const operatorLabels: Record<string, string> = {
    equals: "=",
    notEquals: "≠",
    contains: Locale.label("people.editCondition.contains"),
    startsWith: Locale.label("people.editCondition.startW"),
    endsWith: Locale.label("people.editCondition.endW"),
    greaterThan: ">",
    greaterThanEqual: "≥",
    lessThan: "<",
    lessThanEqual: "≤",
    lastDays: Locale.label("people.advancedSearch.lastDays"),
    in: Locale.label("people.editCondition.isMem"),
    notIn: Locale.label("people.editCondition.notMem")
  };

  const renderOperatorSelect = (field: FilterField) => {
    return (
      <Select inputProps={{ "aria-label": field.label + " · " + Locale.label("common.operator") }}
        value={activeFilters[field.key].operator}
        onChange={(e) => updateFilterOperator(field.key, e.target.value)}
        variant="outlined"
        size="small"
        sx={styles.operatorSelect}
      >
        {field.operators.map((op) => (
          <MenuItem key={op} value={op} sx={styles.menuItem}>
            {field.operatorLabels?.[op] || operatorLabels[op] || op}
          </MenuItem>
        ))}
      </Select>
    );
  };

  const renderValueInput = (field: FilterField) => {
    const { value, operator } = activeFilters[field.key];
    const onChange = (e: { target: { value: string } }) => updateFilterValue(field.key, e.target.value);

    // Multi-select values travel as a comma list (the Api's in / notIn); status values hold no commas.
    if (field.type === "select" && field.multiple && field.options) {
      const options = field.options;
      const selected = value ? value.split(",") : [];
      return (
        <Select inputProps={{ "aria-label": field.label }}
          multiple
          value={selected}
          onChange={(e) => updateFilterValue(field.key, (e.target.value as string[]).join(","))}
          renderValue={(values) => (values as string[]).map((v) => options.find((o) => o.value === v)?.label ?? v).join(", ")}
          variant="outlined"
          size="small"
          fullWidth
          sx={styles.inputCommon}
        >
          {options.map((opt) => (
            <MenuItem key={opt.value} value={opt.value} sx={styles.menuItem}>
              <Checkbox size="small" checked={selected.includes(opt.value)} sx={{ p: 0.5, mr: 0.5 }} />
              <ListItemText primary={opt.label} />
            </MenuItem>
          ))}
        </Select>
      );
    }

    if (field.type === "select" && field.options) {
      return (
        <Select inputProps={{ "aria-label": field.label }}
          value={value}
          onChange={onChange}
          variant="outlined"
          size="small"
          fullWidth
          sx={styles.inputCommon}
        >
          {field.options.map((opt) => (
            <MenuItem key={opt.value} value={opt.value} sx={styles.menuItem}>
              {opt.label}
            </MenuItem>
          ))}
        </Select>
      );
    }

    if (field.type === "date" && operator !== "lastDays") {
      return <AppDatePicker size="small" fullWidth value={value} onChange={onChange} InputLabelProps={{ shrink: true }} variant="outlined" sx={styles.inputCommon} />;
    }

    const days = field.type === "date" && operator === "lastDays";
    const numeric = days || field.type === "number";
    const placeholder = days
      ? Locale.label("people.advancedSearch.daysPlaceholder")
      : numeric ? Locale.label("people.advancedSearch.valuePlaceholder") : Locale.label("people.advancedSearch.enterValuePlaceholder");
    return (
      <TextField
        slotProps={{ htmlInput: days ? { min: 0, "data-testid": `filter-days-${field.key}` } : { "aria-label": placeholder } }}
        size="small"
        type={numeric ? "number" : "text"}
        fullWidth
        value={value}
        onChange={onChange}
        placeholder={placeholder}
        variant="outlined"
        sx={styles.inputCommon}
      />
    );
  };

  const renderComplexFilterButton = (field: FilterField) => {
    const filter = activeFilters[field.key];
    const [entity] = parseComplexValue(filter.value);
    const name = entity.text || Locale.label("people.editCondition.any");
    const label = isNotDonatedOperator(filter.operator) ? Locale.label("people.editCondition.notDonChip", "Not donated: {fund}").replace("{fund}", name) : name;
    return (
      <Button size="small" variant="outlined" startIcon={<SettingsIcon fontSize="small" />} onClick={() => openActivity(field)} sx={styles.complexButton}>
        {filter.value ? label : Locale.label("people.peopleSearch.configure")}
      </Button>
    );
  };

  const categoryLabels: Record<string, string> = {
    names: Locale.label("people.peopleSearch.names"),
    demographics: Locale.label("people.peopleSearch.demographics"),
    contact: Locale.label("people.peopleSearch.contact"),
    membership: Locale.label("people.peopleSearch.membership"),
    activity: Locale.label("people.peopleSearch.activity"),
    customFields: Locale.label("people.peopleSearch.customFields")
  };

  const categoryIcons: Record<string, React.ReactNode> = {
    names: <PersonIcon />,
    demographics: <CakeIcon />,
    contact: <EmailIcon />,
    membership: <GroupIcon />,
    activity: <AttendanceIcon />,
    customFields: <CustomFieldIcon />
  };

  useEffect(() => {
    if (props.initialFilters) setActiveFilters(props.initialFilters);
  }, [props.initialFilters]);

  const fieldLabels = useMemo(() => new Map(Object.values(filterCategories).flat().map(field => [field.key, field.label])), [filterCategories]);

  const content = (
    <>
      {activeKeys.length > 0 && (
        <Paper elevation={0} sx={styles.activeFiltersPaper}>
          <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap alignItems="center">
            <Typography variant="caption" color="primary" sx={{ fontWeight: 600, mr: 0.5 }}>
              {activeKeys.length} {Locale.label("people.peopleSearch.active")}
            </Typography>
            {activeKeys.map(key => (
              <Chip
                key={key}
                label={fieldLabels.get(key)}
                onDelete={() => removeFilter(key)}
                deleteIcon={<CloseIcon />}
                size="small"
                color="primary"
                variant="outlined"
                sx={styles.filterChip}
              />
            ))}
            <Chip
              label={Locale.label("people.peopleSearch.clearAll")}
              onClick={clearAllFilters}
              size="small"
              variant="outlined"
              color="default"
              sx={styles.filterChip}
            />
          </Stack>
        </Paper>
      )}

      <Typography variant="caption" color="text.secondary" sx={{ mb: 2, display: "block" }}>
        {Locale.label("people.peopleSearch.checkBoxes")}
      </Typography>

      <Box>
        {Object.entries(filterCategories).map(([categoryKey, fields]) => {
          if (fields.length === 0 && categoryKey !== "customFields") return null;
          const activeCount = fields.filter(field => activeFilters[field.key]).length;

          return (
            <Accordion
              key={categoryKey}
              expanded={expandedCategories.includes(categoryKey)}
              onChange={handleCategoryExpand(categoryKey)}
              sx={styles.accordion}
              disableGutters
            >
              <AccordionSummary
                expandIcon={<ExpandMoreIcon />}
                sx={styles.accordionSummary}
              >
                <Stack direction="row" spacing={1} alignItems="center" sx={{ width: "100%" }}>
                  <Box sx={{ color: "primary.main", display: "flex", alignItems: "center", fontSize: 18 }}>
                    {categoryIcons[categoryKey]}
                  </Box>
                  <Typography sx={{ flexGrow: 1, fontWeight: 500, fontSize: "0.875rem" }}>{categoryLabels[categoryKey]}</Typography>
                  {activeCount > 0 && (
                    <Chip
                      label={activeCount}
                      size="small"
                      color="primary"
                      sx={styles.categoryChip}
                    />
                  )}
                </Stack>
              </AccordionSummary>
              <AccordionDetails sx={styles.accordionDetails}>
                <Stack spacing={0}>
                  {fields.length === 0 && categoryKey === "customFields" && (
                    <Typography variant="body2" color="text.secondary" sx={{ py: 1, px: 0.5 }}>
                      {customFieldsLoading
                        ? Locale.label("people.advancedPeopleSearch.loadingCustomFields")
                        : Locale.label("people.advancedPeopleSearch.noCustomFields")}
                    </Typography>
                  )}
                  {fields.map((field) => (
                    <Box
                      key={field.key}
                      sx={{
                        ...styles.filterRow,
                        ...(activeFilters[field.key] && styles.filterRowActive)
                      }}
                    >
                      <Stack spacing={0.5}>
                        <Stack component="label" direction="row" spacing={0.75} alignItems="center" sx={{ cursor: "pointer" }}>
                          <Checkbox
                            checked={!!activeFilters[field.key]}
                            onChange={() => toggleFilter(field)}
                            size="small"
                            sx={styles.checkbox}
                          />
                          <Typography
                            sx={{
                              ...styles.filterLabel,
                              color: activeFilters[field.key] ? "text.primary" : "text.secondary",
                              fontWeight: activeFilters[field.key] ? 500 : 400
                            }}>
                            {field.label}
                          </Typography>
                        </Stack>
                        {activeFilters[field.key] && (
                          <Stack direction="row" spacing={0.75} sx={{ pl: 3.5, alignItems: "center" }}>
                            {field.type !== "complex" && (field.type !== "select" || field.operators.length > 1) && (
                              <Box sx={{ flexShrink: 0 }}>
                                {renderOperatorSelect(field)}
                              </Box>
                            )}
                            <Box sx={{ flex: 1, minWidth: 0 }}>
                              {field.type === "complex" ? renderComplexFilterButton(field) : renderValueInput(field)}
                            </Box>
                          </Stack>
                        )}
                      </Stack>
                    </Box>
                  ))}
                </Stack>
              </AccordionDetails>
            </Accordion>
          );
        })}
      </Box>
    </>
  );

  return (
    <>
      {props.embedded ? content : (
        <FormCard
          id="advancedSearch"
          icon="person"
          title={Locale.label("people.peopleSearch.advSearch")}
          headerActions={
            props.toggleFunction && (
              <Button onClick={props.toggleFunction} sx={{ textTransform: "none" }}>
                {Locale.label("people.peopleSearch.simp")}
              </Button>
            )
          }
          onSave={handleAdvancedSearch}
          saveText={Locale.label("people.advancedSearch.search")}
          disabled={activeKeys.length < 1}
          help="docs/b1-admin/people/searching-people">
          {content}
        </FormCard>
      )}

      <Dialog open={!!activity} onClose={() => setActivity(null)} maxWidth="sm" fullWidth>
        <DialogTitle>{activity?.field.label}</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ mt: 1 }}>
            <FormControl fullWidth>
              <InputLabel id={typeLabelId}>{Locale.label("people.peopleSearch.type")}</InputLabel>
              <Select
                labelId={typeLabelId}
                value={activity?.operator || ""}
                label={Locale.label("people.peopleSearch.type")}
                onChange={(e) => activity && setActivity({ ...activity, operator: e.target.value })}>
                {activity?.field.operators.map(operator => (
                  <MenuItem key={operator} value={operator}>{activity.field.operatorLabels?.[operator]}</MenuItem>
                ))}
              </Select>
            </FormControl>

            {activity && scope && (
              <FormControl fullWidth>
                <InputLabel id={entityLabelId}>{scope.label}</InputLabel>
                <Select
                  labelId={entityLabelId}
                  value={scope.options.find(option => option.value === activity.entity.value)?.value ?? ""}
                  label={scope.label}
                  onChange={(e) => {
                    const entity = scope.options.find(option => option.value === e.target.value);
                    if (entity) setActivity({ ...activity, entity });
                  }}>
                  {scope.options.map(option => <MenuItem key={option.value} value={option.value}>{option.text}</MenuItem>)}
                </Select>
              </FormControl>
            )}

            <Stack direction="row" spacing={2}>
              <AppDatePicker
                fullWidth
                label={Locale.label("people.editCondition.from")}
                InputLabelProps={{ shrink: true }}
                value={activity?.from || ""}
                onChange={(e) => activity && setActivity({ ...activity, from: e.target.value })}
              />
              <AppDatePicker
                fullWidth
                label={Locale.label("people.editCondition.to")}
                InputLabelProps={{ shrink: true }}
                value={activity?.to || ""}
                onChange={(e) => activity && setActivity({ ...activity, to: e.target.value })}
              />
            </Stack>
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setActivity(null)}>{Locale.label("common.cancel")}</Button>
          <Button onClick={saveActivity} variant="contained">
            {Locale.label("common.save")}
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
});
