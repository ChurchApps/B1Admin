import React, { useState, useEffect, useCallback, useMemo, memo, type JSX } from "react";
import { Link, useNavigate } from "react-router-dom";
import { B1AdminPersonHelper } from ".";
import { CreatePerson } from "../../components";
import { type FormInterface, type FormSubmissionInterface, type PersonInterface, type QuestionInterface } from "@churchapps/helpers";
import { PersonHelper, Loading, ApiHelper, ArrayHelper, DateHelper, Locale, PersonAvatar } from "@churchapps/apphelper";
import { Table, TableBody, TableRow, TableCell, Typography, Stack, Box, Checkbox } from "@mui/material";
import { AppIconButton } from "../../components/ui/AppIconButton";
import { EmptyState, Pill, SortableTableHead, Surface, type SortableColumn } from "../../components/ui";
import { MembershipStatusChip } from "./MembershipStatusChip";
import { useCampuses } from "../../hooks/useCampuses";
import { useConfirmDelete } from "../../hooks";
import { formatFieldValue } from "../../helpers/PersonFieldHelper";
import type { PersonFieldInterface, PersonFieldValueInterface, WithId } from "../../helpers/Interfaces";
import type { PersonLoginInterface } from "../peopleExport";
import { Delete as DeleteIcon, Email as EmailIcon, Phone as PhoneIcon } from "@mui/icons-material";
import { CustomCell, ROW_ACTIONS_COLUMN, type TableCustomization } from "../../customizations";
import { genderLabel, maritalStatusLabel } from "../../helpers/enumLabels";
import { ageLabel } from "../../helpers/personAge";
import { gradeLabel } from "../../helpers/GradeOptions";

interface Props {
  people: PersonInterface[];
  columns: { key: string; label: string; shortName: string }[];
  selectedColumns: string[];
  /** B1 logins by person id; undefined until they are loaded. */
  logins?: Record<string, PersonLoginInterface>;
  updateSearchResults?: (people: PersonInterface[]) => void;
  updatedFunction?: () => void;
  canSelectPeople?: boolean;
  selectedPersonIds?: string[];
  togglePersonSelection?: (personId: string) => void;
  toggleAllVisiblePeople?: () => void;
  currentPersonId?: string;
  showCreatePerson?: boolean;
  /** people.directory customization (from PeoplePage). Built-in columns still follow selectedColumns. */
  tableCustomization?: TableCustomization<PersonInterface>;
}

// The chosen sort is kept across refreshes, like the view and the selected columns.
const SORT_STORAGE_KEY = "people.sort";

const loadStoredSort = (): { key: string; asc: boolean } | null => {
  try {
    const stored = JSON.parse(localStorage.getItem(SORT_STORAGE_KEY) || "null");
    return stored && typeof stored.key === "string" && typeof stored.asc === "boolean" ? stored : null;
  } catch { return null; }
};

// A form question column, or a custom person field column ("personField_" + field id).
type OptionalColumn = WithId<QuestionInterface> & { personField?: PersonFieldInterface };

const hasGetTime = (v: unknown): v is { getTime: () => number } => typeof (v as { getTime?: unknown } | null | undefined)?.getTime === "function";

const compareValues = (a: unknown, b: unknown): number => {
  if (hasGetTime(a) && hasGetTime(b)) return a.getTime() - b.getTime();
  const numA = Number(a);
  const numB = Number(b);
  if (!isNaN(numA) && !isNaN(numB)) return numA - numB;
  return String(a).localeCompare(String(b), undefined, { sensitivity: "base", numeric: true });
};

const PeopleSearchResults = memo(function PeopleSearchResults(props: Props) {
  const { people, columns, selectedColumns, logins } = props;
  const navigate = useNavigate();
  // A church's people.directory customization: manifest columns placed among the built-ins (which keep
  // following the column picker), relabels, hidden built-ins and row actions. Inactive → the original table.
  const tc = props.tableCustomization?.active ? props.tableCustomization : undefined;
  const manifestColumns = useMemo(() => (tc ? tc.columns.filter((c) => !c.builtIn || (selectedColumns.includes(c.id) && columns.some((k) => k.key === c.id))) : []), [tc, selectedColumns, columns]);

  const [sortDirection, setSortDirection] = useState<boolean | null>(() => loadStoredSort()?.asc ?? null);
  const [currentSortedCol, setCurrentSortedCol] = useState<string>(() => loadStoredSort()?.key ?? "");
  // The church's default sort (it loads with the customizations) applies until the user picks a sort of their own.
  const defaultSortColumn = tc?.defaultSort?.column || "";
  const defaultSortAsc = tc?.defaultSort?.direction !== "desc";
  useEffect(() => {
    if (!defaultSortColumn || loadStoredSort()) return;
    setCurrentSortedCol(defaultSortColumn);
    setSortDirection(defaultSortAsc);
  }, [defaultSortColumn, defaultSortAsc]);
  const [optionalColumns, setOptionalColumns] = React.useState<OptionalColumn[]>([]);
  const [formSubmissions, setFormSubmissions] = React.useState<FormSubmissionInterface[]>([]);
  // Custom person field values by fieldId, then personId.
  const [personFieldValues, setPersonFieldValues] = React.useState<Record<string, Record<string, string>>>({});
  const { confirm, ConfirmDialogElement } = useConfirmDelete();
  const campuses = useCampuses();
  const campusMap = useMemo(() => {
    const map: Record<string, string> = {};
    campuses.forEach((c) => { if (c.id) map[c.id] = c.name || ""; });
    return map;
  }, [campuses]);
  const selectedPersonIds = props.selectedPersonIds || [];
  const visiblePersonIds = useMemo(() => people?.map((person) => person.id).filter((id): id is string => !!id && id !== props.currentPersonId) || [], [people, props.currentPersonId]);
  const allVisibleSelected = visiblePersonIds.length > 0 && visiblePersonIds.every((id) => selectedPersonIds.includes(id));
  const someVisibleSelected = visiblePersonIds.some((id) => selectedPersonIds.includes(id));

  const navigateToPersonCreate = useCallback(
    (person: PersonInterface) => {
      navigate("/people/" + person.id);
    },
    [navigate]
  );

  const getPhotoJSX = useCallback((p: PersonInterface) => {
    const photoUrl = PersonHelper.getPhotoUrl(p);
    const hasCustomPhoto = photoUrl !== "/images/sample-profile.png";

    if (hasCustomPhoto) {
      return (
        <a href={photoUrl} target="_blank" rel="noopener noreferrer">
          <PersonAvatar person={p} size="medium" />
        </a>
      );
    }

    return <PersonAvatar person={p} size="medium" />;
  }, []);

  const getAnswerValue = useCallback(
    (personId: string, questionId: string): string => {
      if (questionId.startsWith("personField_")) return personFieldValues[questionId.substring(12)]?.[personId] || "";
      for (const fs of formSubmissions) {
        if (fs.contentId === personId) {
          const answer = ArrayHelper.getOne(fs.answers || [], "questionId", questionId);
          if (answer) return answer.value || "";
        }
      }
      return "";
    },
    [formSubmissions, personFieldValues]
  );

  const getAnswer = useCallback(
    (p: PersonInterface, key: string) => {
      const value = getAnswerValue(p.id || "", key);
      const personField = optionalColumns.find((c) => c.id === key)?.personField;
      if (personField) return <>{formatFieldValue(personField, value)}</>;
      return value ? <>{value}</> : <></>;
    },
    [getAnswerValue, optionalColumns]
  );

  const handleDelete = useCallback(
    async (personId: string) => {
      if (!(await confirm(Locale.label("people.personEdit.confirmMsg")))) return;
      const peopleArray = [...people];
      ApiHelper.delete("/people/" + personId, "MembershipApi").then(() => {
        const idx = ArrayHelper.getIndex(peopleArray, "id", personId);
        if (idx > -1) {
          peopleArray.splice(idx, 1);
          props.updateSearchResults?.(peopleArray);
          if (props.updatedFunction) props.updatedFunction();
        }
      });
    },
    [people, props, confirm]
  );

  const getColumn = useCallback(
    (p: PersonInterface, key: string) => {
      let result = <></>;
      switch (key) {
        case "photo": result = getPhotoJSX(p); break;
        case "displayName":
          result = (
            <Box>
              <Link to={"/people/" + (p.id || "")} style={{ textDecoration: "none" }}>
                <Typography variant="body2" sx={{ color: "primary.main", fontWeight: 600, "&:hover": { textDecoration: "underline" } }}>
                  {p?.name?.display}
                </Typography>
              </Link>
              {(p.membershipStatus || p.householdRole === "Child") && (
                <Stack direction="row" spacing={0.5} alignItems="center" sx={{ mt: 0.5 }}>
                  {p.membershipStatus && <MembershipStatusChip status={p.membershipStatus} />}
                  {p.householdRole === "Child" && <Pill data-testid="person-child-tag">{Locale.label("people.householdEdit.child")}</Pill>}
                </Stack>
              )}
            </Box>
          );
          break;
        case "lastName": result = <>{p?.name?.last}</>; break;
        case "firstName": result = <>{p?.name?.first}</>; break;
        case "middleName": result = <>{p?.name?.middle}</>; break;
        case "address": result = <>{p?.contactInfo?.address1}</>; break;
        case "city": result = <>{p?.contactInfo?.city}</>; break;
        case "state": result = <>{p?.contactInfo?.state}</>; break;
        case "zip": result = <>{p?.contactInfo?.zip}</>; break;
        case "email":
          result = (
            <Stack direction="row" spacing={1} alignItems="center">
              {p?.contactInfo?.email && (
                <>
                  <EmailIcon sx={{ fontSize: 20, color: "text.secondary" }} />
                  <Typography variant="body2">{p?.contactInfo?.email}</Typography>
                </>
              )}
            </Stack>
          );
          break;
        case "phone":
          result = (
            <Stack direction="row" spacing={1} alignItems="center">
              {(p?.contactInfo?.mobilePhone || p?.contactInfo?.homePhone || p?.contactInfo?.workPhone) && (
                <>
                  <PhoneIcon sx={{ fontSize: 20, color: "text.secondary" }} />
                  <Typography variant="body2">{p?.contactInfo?.mobilePhone || p?.contactInfo?.homePhone || p?.contactInfo?.workPhone}</Typography>
                </>
              )}
            </Stack>
          );
          break;
        case "birthDate": result = <>{p.birthDate == null ? "" : B1AdminPersonHelper.getDateStringFromDate(new Date(p.birthDate))}</>; break;
        case "birthDay": result = <>{B1AdminPersonHelper.getBirthDay(p)}</>; break;
        case "age":
          result = (
            <Typography variant="body2" color="text.secondary">
              {p.birthDate == null ? "" : ageLabel(p.birthDate)}
            </Typography>
          );
          break;
        case "gender": result = <>{genderLabel(p.gender)}</>; break;
        case "grade": result = <>{gradeLabel(p.grade)}</>; break;
        case "school": result = <>{p.school}</>; break;
        case "membershipStatus":
          result = <MembershipStatusChip status={p.membershipStatus || "Unknown"} />;
          break;
        case "donorNumber": result = <>{p.donorNumber}</>; break;
        case "maritalStatus": result = <>{maritalStatusLabel(p.maritalStatus)}</>; break;
        case "campus": result = <>{p.campusId ? (campusMap[p.campusId] || "") : ""}</>; break;
        case "anniversary": result = <>{p.anniversary == null ? "" : B1AdminPersonHelper.getDateStringFromDate(new Date(p.anniversary))}</>; break;
        case "nametagNotes": result = <>{p.nametagNotes}</>; break;
        case "dateAdded": result = <>{p.dateAdded ? DateHelper.prettyDate(new Date(p.dateAdded)) : ""}</>; break;
        case "hasLogin": result = <>{logins ? Locale.label(logins[p.id || ""] ? "common.yes" : "common.no") : ""}</>; break;
        case "loginEmail": result = <>{logins?.[p.id || ""]?.email}</>; break;
        case "loginCreated": {
          const created = logins?.[p.id || ""]?.registrationDate;
          result = <>{created ? DateHelper.prettyDate(new Date(created)) : ""}</>;
          break;
        }
        case "deleteOption":
          result = (
            <AppIconButton
              intent="remove"
              label={Locale.label("people.peopleSearchResults.deletePersonAria").replace("{name}", p?.name?.display || "")}
              icon={<DeleteIcon />}
              onClick={(e) => {
                e.stopPropagation();
                if (p.id) handleDelete(p.id.toString());
              }}
              data-testid={`delete-person-button-${p.id}`}
            />
          );
          break;
        case key: result = getAnswer(p, key); break;
      }

      return result;
    },
    [getPhotoJSX, handleDelete, getAnswer, campusMap, logins]
  );

  const getColumns = useCallback(
    (p: PersonInterface) => {
      const result: JSX.Element[] = [];
      const builtInCell = (key: string) => {
        if (key === "deleteOption") return <TableCell key={key} align="right" className="rowActions">{getColumn(p, key)}</TableCell>;
        if (key === "age") return <TableCell key={key} align="right">{getColumn(p, key)}</TableCell>;
        return <TableCell key={key}>{getColumn(p, key)}</TableCell>;
      };
      if (tc) manifestColumns.forEach((c) => result.push(c.builtIn ? builtInCell(c.id) : <CustomCell key={c.id} tc={tc} row={p} col={c} />));
      else {
        columns.forEach((c) => {
          if (selectedColumns.indexOf(c.key) > -1) result.push(builtInCell(c.key));
        });
      }
      if (optionalColumns.length > 0) {
        optionalColumns.forEach((c) => {
          if (selectedColumns.indexOf(c.id) > -1) {
            result.push(<TableCell key={c.id}>{getColumn(p, c.id)}</TableCell>);
          }
        });
      }
      if (tc && tc.rowActions.length > 0) result.push(<TableCell key={ROW_ACTIONS_COLUMN} align="right">{tc.renderRowActions(p)}</TableCell>);
      return result;
    },
    [columns, selectedColumns, optionalColumns, getColumn, tc, manifestColumns]
  );

  useEffect(() => {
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
      .then((fields: PersonFieldInterface[] | null) => setOptionalColumns((prevState) => [...prevState, ...(fields || []).map((f) => ({ id: "personField_" + f.id, title: f.name, personField: f }))]))
      .catch(() => { });
  }, []);

  const loadedSubmissionFormIds = React.useRef<Set<string>>(new Set());
  useEffect(() => {
    optionalColumns.forEach((c) => {
      if (selectedColumns.indexOf(c.id) === -1 || !c.formId || loadedSubmissionFormIds.current.has(c.formId)) return;
      loadedSubmissionFormIds.current.add(c.formId);
      ApiHelper.get(`/formsubmissions/formId/${c.formId}/?include=questions,answers`, "MembershipApi").then((fs: FormSubmissionInterface[] | null) => setFormSubmissions((prevState) => [...prevState, ...(fs || [])]));
    });
  }, [optionalColumns, selectedColumns]);

  const loadedPersonFieldIds = React.useRef<Set<string>>(new Set());
  useEffect(() => {
    optionalColumns.forEach((c) => {
      const fieldId = c.personField?.id;
      if (!fieldId || selectedColumns.indexOf(c.id) === -1 || loadedPersonFieldIds.current.has(fieldId)) return;
      loadedPersonFieldIds.current.add(fieldId);
      ApiHelper.get("/personfieldvalues/field/" + fieldId, "MembershipApi").then((values: PersonFieldValueInterface[] | null) => {
        const byPerson: Record<string, string> = {};
        (values || []).forEach((v) => { if (v.personId) byPerson[v.personId] = v.value || ""; });
        setPersonFieldValues((prevState) => ({ ...prevState, [fieldId]: byPerson }));
      }).catch(() => { });
    });
  }, [optionalColumns, selectedColumns]);

  // Sort value as shown in the cell: Phone shows the first of mobile/home/work and Campus shows the name.
  const getSortValue = useCallback((p: PersonInterface, key: string): unknown => {
    const manifestColumn = tc?.customColumns.find((c) => c.id === key);
    if (manifestColumn && tc) return tc.getSortValue(p, manifestColumn);
    if (optionalColumns.some((c) => c.id === key)) return getAnswerValue(p.id as string, key);
    if (key === "phone") return p.contactInfo?.mobilePhone || p.contactInfo?.homePhone || p.contactInfo?.workPhone || "";
    if (key === "campus") return p.campusId ? (campusMap[p.campusId] || "") : "";
    if (key === "displayName") return p.name?.display || (p as PersonInterface & { displayName?: string }).displayName || "";
    if (key === "hasLogin") return logins ? Locale.label(logins[p.id || ""] ? "common.yes" : "common.no") : "";
    if (key === "loginEmail") return logins?.[p.id || ""]?.email || "";
    if (key === "loginCreated") {
      const created = logins?.[p.id || ""]?.registrationDate;
      return created ? new Date(created) : null;
    }
    // Birthday (no year) sorts by month and day; the year is padded out.
    // Search results come through getExpandedPersonObject, which turns birthDate into a Date.
    const birthDate = p.birthDate as string | Date | undefined;
    if (key === "birthDay") return birthDate ? new Date(2000, (birthDate as Date).getMonth(), (birthDate as Date).getDate()) : null;
    return p[key as keyof PersonInterface];
  }, [optionalColumns, getAnswerValue, campusMap, tc, logins]);

  const sortPeople = useCallback((list: PersonInterface[], key: string, asc: boolean) => [...list].sort((a, b) => {
    const valA = getSortValue(a, key);
    const valB = getSortValue(b, key);
    // Blanks always go last, whichever way the column is sorted.
    const blankA = valA === null || valA === undefined || valA === "";
    const blankB = valB === null || valB === undefined || valB === "";
    if (blankA && blankB) return 0;
    if (blankA) return 1;
    if (blankB) return -1;
    const result = compareValues(valA, valB);
    return asc ? result : -result;
  }), [getSortValue]);

  const sortTableByKey = useCallback(
    (key: string) => {
      // The first click on a column sorts ascending (A-Z, youngest first); clicking again reverses it.
      const asc = currentSortedCol === key ? !sortDirection : true;
      setCurrentSortedCol(key);
      setSortDirection(asc);
      try { localStorage.setItem(SORT_STORAGE_KEY, JSON.stringify({ key, asc })); } catch { /* storage unavailable */ }

      const sortedPeople = sortPeople(people, key, asc);
      if (props.updateSearchResults) {
        props.updateSearchResults(sortedPeople);
      }
    },
    [people, props, sortPeople, currentSortedCol, sortDirection]
  );

  const rows = useMemo(() => {
    return (
      people?.map((p) => {
        const isCurrentUser = !!p.id && p.id === props.currentPersonId;
        return (
          <TableRow
            key={p.id}
            sx={{ cursor: "pointer" }}
            onClick={() => navigate(`/people/${p.id}`)}>
            {props.canSelectPeople && (
              <TableCell padding="checkbox">
                <Checkbox
                  checked={!!p.id && selectedPersonIds.includes(p.id)}
                  disabled={isCurrentUser}
                  onClick={(e) => e.stopPropagation()}
                  onChange={() => {
                    if (p.id) props.togglePersonSelection?.(p.id);
                  }}
                  inputProps={{ "aria-label": isCurrentUser ? Locale.label("people.peopleSearchResults.cannotSelect").replace("{name}", p?.name?.display || Locale.label("people.peopleSearchResults.currentUser")) : Locale.label("people.peopleSearchResults.selectName").replace("{name}", p?.name?.display || Locale.label("people.peopleSearchResults.personFallback")) }}
                />
              </TableCell>
            )}
            {getColumns(p)}
          </TableRow>
        );
      }) || []
    );
  }, [people, getColumns, navigate, props.canSelectPeople, props.currentPersonId, props.togglePersonSelection, selectedPersonIds]);

  const headColumns = useMemo<SortableColumn[]>(() => {
    const result: SortableColumn[] = [];
    const builtInHeader = (key: string, shortName: string): SortableColumn => ({
      key,
      label: key === "deleteOption" ? "" : shortName,
      sortable: key !== "photo" && key !== "deleteOption",
      minWidth: key === "photo" ? 88 : 160,
      align: key === "deleteOption" || key === "age" ? "right" : undefined
    });
    if (tc) {
      manifestColumns.forEach((c) => {
        if (!c.builtIn) result.push({ key: c.id, label: c.label, sortable: c.sortable !== false, minWidth: c.width ?? 160, align: c.align });
        else {
          const native = columns.find((k) => k.key === c.id);
          result.push(builtInHeader(c.id, tc.relabeledIds.has(c.id) ? c.label : native?.shortName || c.label));
        }
      });
    } else {
      columns.forEach((c) => {
        if (selectedColumns.indexOf(c.key) > -1) result.push(builtInHeader(c.key, c.shortName));
      });
    }
    optionalColumns.forEach((c) => {
      if (selectedColumns.indexOf(c.id) > -1) result.push({ key: c.id, label: c.title, sortable: true, minWidth: 160 });
    });
    if (tc && tc.rowActions.length > 0) result.push({ key: ROW_ACTIONS_COLUMN, label: "", sortable: false, align: "right" });
    return result;
  }, [columns, selectedColumns, optionalColumns, tc, manifestColumns]);

  // A fresh list (after a refresh or a new search) comes back in the default order, so re-apply the
  // remembered sort. Sorting is stable, so once the list is in order this hands nothing up.
  useEffect(() => {
    if (!currentSortedCol || sortDirection === null || !people?.length || !props.updateSearchResults) return;
    if (!headColumns.some((c) => c.key === currentSortedCol && c.sortable)) return;
    const sortedPeople = sortPeople(people, currentSortedCol, sortDirection);
    if (sortedPeople.some((p, i) => p !== people[i])) props.updateSearchResults(sortedPeople);
  }, [people, headColumns, sortPeople, currentSortedCol, sortDirection, props.updateSearchResults]);

  const headers = useMemo(() => (
    <SortableTableHead
      columns={headColumns}
      sortBy={currentSortedCol}
      sortDirection={sortDirection ? "asc" : "desc"}
      onSort={sortTableByKey}
      leading={props.canSelectPeople ? (
        <TableCell key="bulkSelect" padding="checkbox">
          <Checkbox
            checked={allVisibleSelected}
            indeterminate={!allVisibleSelected && someVisibleSelected}
            onChange={() => props.toggleAllVisiblePeople?.()}
            slotProps={{ input: { "aria-label": Locale.label("people.peopleSearchResults.selectAllVisible") } }}
          />
        </TableCell>
      ) : undefined}
    />
  ), [
    allVisibleSelected,
    headColumns,
    currentSortedCol,
    sortDirection,
    props.canSelectPeople,
    props.toggleAllVisiblePeople,
    someVisibleSelected,
    sortTableByKey
  ]);

  const getResults = () => {
    if (people.length === 0) {
      return (
        <EmptyState variant="plain" title={Locale.label("people.peopleSearchResults.noResMsg")} />
      );
    }

    return (
      <Box
        sx={{
          width: "100%",
          overflowX: "auto",
          overflowY: "hidden",
          WebkitOverflowScrolling: "touch"
        }}>
        <Table
          id="peopleTable"
          sx={{
            width: "max-content",
            minWidth: "100%",
            tableLayout: "auto",
            "& .MuiTableCell-root": {
              verticalAlign: "top",
              whiteSpace: "nowrap"
            }
          }}>
          {headers}
          <TableBody>{rows}</TableBody>
        </Table>
      </Box>
    );
  };

  if (!people) return <Loading />;
  return (
    <Box>
      {ConfirmDialogElement}
      {getResults()}
      {props.showCreatePerson !== false && (
        <Surface id="createPersonForm" sx={{ mt: 3 }}>
          <CreatePerson onCreate={navigateToPersonCreate} />
        </Surface>
      )}
    </Box>
  );
});

export { PeopleSearchResults };
