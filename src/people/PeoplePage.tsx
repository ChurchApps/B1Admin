import React, { memo, useCallback } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Permissions, UserHelper, type HouseholdInterface, type PersonInterface, type SearchCondition } from "@churchapps/helpers";
import { ApiHelper, Locale } from "@churchapps/apphelper";
import { PeopleSearchResults, PeopleColumns } from "./components";
import { Box, Typography, Stack, Button, TextField, Dialog, DialogTitle, DialogContent, DialogActions, Snackbar, Alert, CircularProgress, Checkbox, FormControl, FormControlLabel, InputLabel, MenuItem, Select, Skeleton, Switch, Link } from "@mui/material";
import { B1AdminPersonHelper, EnvironmentHelper } from "../helpers";
import { type PersonFieldInterface, type PersonFieldValueInterface } from "../helpers/Interfaces";
import { formatFieldValue } from "../helpers/PersonFieldHelper";
import { withBase } from "../helpers/basePath";
import { PeopleSearch } from "./components/PeopleSearch";
import { SavedLists, type ListConditions, type ListInterface } from "./components/SavedLists";
import { buildRulesFromCriteria, type ListRuleGroup } from "./components/listRules";
import { criteriaNameStatus, isActivePerson } from "./components/activePeople";
import { type ActiveFilter } from "./components/AdvancedPeopleSearch";
import { Add as AddIcon, HomeOutlined as HouseholdsIcon, PersonSearch as PersonSearchIcon, TableRowsOutlined as TableIcon } from "@mui/icons-material";
import { ErrorState, EmptyState, ExportButton, FilterChip, HeaderPrimaryButton, HeaderTextButton, PageContainer, PageHeader, Surface, ViewToggle } from "../components/ui";
import { CreatePerson } from "../components";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { DirectoryHouseholds, groupHouseholds } from "./components/DirectoryHouseholds";
import { PeopleBulkActions } from "./components/bulk/PeopleBulkActions";
import { type BulkResult } from "./components/bulk/BulkFieldDialog";
import { PossibleDuplicates } from "./components/PossibleDuplicates";
import { addCustomFieldColumns, addLoginColumns, addManifestColumns, LOGIN_COLUMN_KEYS, type PersonFieldValueMap, type PersonLoginInterface } from "./peopleExport";
import { TableColumnsButton, useTableCustomization } from "../customizations";

interface BulkDeleteResponse {
  success: boolean;
  deletedIds: string[];
  count: number;
}

const INITIAL_PAGE_SIZE = 50;

// Same people in any order. The first page differs in length, so it never matches the full directory.
const samePeople = (a: PersonInterface[] | null, b: PersonInterface[] | null) => {
  if (a === b) return true;
  if (!a || !b || a.length !== b.length) return false;
  const ids = new Set(b.map((p) => p.id));
  return a.every((p) => ids.has(p.id));
};

const EXPORT_LABEL_KEYS = [
  "address", "address1", "address2", "age", "anniversary", "birthDate", "campusId", "churchId", "city", "contactCity", "contactEmail", "contactState", "contactZip", "conversationId", "display", "first", "last", "middle", "middleName", "mobilePhone", "nametagNotes", "nick", "optedOut", "phone", "photo", "photoUpdated", "state", "workPhone", "firstName", "lastName", "gender", "membershipStatus", "id", "householdId", "grade", "school"
];

const formatHeader = (key: string): string => {
  if (EXPORT_LABEL_KEYS.indexOf(key) > -1) return Locale.label("people.export." + key);

  // Programmatic camelCase to spaced Title Case fallback
  const result = key
    .replace(/([A-Z])/g, " $1")
    .replace(/([0-9]+)/g, " $1")
    .trim();
  return result.charAt(0).toUpperCase() + result.slice(1);
};

// One request per field: the Api has no endpoint that returns every field's values at once.
const loadFieldValues = async (fields: PersonFieldInterface[]) => {
  const values: PersonFieldValueMap = {};
  let failed = false;
  await Promise.all(fields.map(async (field) => {
    if (!field.id) return;
    try {
      const rows: PersonFieldValueInterface[] | null = await ApiHelper.get("/personfieldvalues/field/" + field.id, "MembershipApi");
      const byPerson: Record<string, string> = {};
      (rows || []).forEach((v) => { if (v.personId) byPerson[v.personId] = v.value || ""; });
      values[field.id] = byPerson;
    } catch {
      failed = true;
    }
  }));
  return { values, failed };
};

const NO_PEOPLE: PersonInterface[] = [];

export const PeoplePage = memo(() => {
  // What the Api returned; searchResults below is what the page shows.
  const [rawResults, setSearchResults] = React.useState<PersonInterface[] | null>(null);
  const [selectedColumns, setSelectedColumns] = React.useState<string[]>(["photo", "displayName"]);
  const [isSearchPerformed, setIsSearchPerformed] = React.useState(false);
  const [selectedListFilters, setSelectedListFilters] = React.useState<Record<string, ActiveFilter> | undefined>(undefined);
  const [selectedListId, setSelectedListId] = React.useState<string | undefined>(undefined);
  const [showDuplicates, setShowDuplicates] = React.useState(false);
  // Remounts PeopleSearch so "Everyone" / list picks start from a clean field and panels.
  const [searchKey, setSearchKey] = React.useState(0);
  const [view, setView] = React.useState<"households" | "table">(() => {
    try { return localStorage.getItem("people.view") === "table" ? "table" : "households"; } catch { return "households"; }
  });
  // Query behind current results; null when not from a search.
  const [saveableCriteria, setSaveableCriteria] = React.useState<ListConditions | null>(null);
  // Rules of a saved list the server evaluates (no saveableCriteria then).
  const [listRules, setListRules] = React.useState<ListRuleGroup | null>(null);
  // Inactive and Deceased people are left out unless this is on; remembered per browser.
  const [includeInactive, setIncludeInactive] = React.useState<boolean>(() => {
    try { return localStorage.getItem("people.includeInactive") === "true"; } catch { return false; }
  });
  const changeIncludeInactive = useCallback((next: boolean) => {
    setIncludeInactive(next);
    try { localStorage.setItem("people.includeInactive", next ? "true" : "false"); } catch { /* storage unavailable */ }
  }, []);
  // A search that names a membership status already chose its statuses.
  const filterInactive = !includeInactive && !criteriaNameStatus(saveableCriteria, listRules);
  const searchResults = React.useMemo(() => (rawResults && filterInactive ? rawResults.filter(isActivePerson) : rawResults), [rawResults, filterInactive]);
  const hiddenCount = (rawResults?.length || 0) - (searchResults?.length || 0);
  const emptySaveListDialog = { open: false, name: "", category: "", scope: "org", match: "all" as "all" | "any", householdInclusion: "none", autoRefresh: false, notifyOnChange: false, saving: false };
  const [saveListDialog, setSaveListDialog] = React.useState(emptySaveListDialog);
  const queryClient = useQueryClient();
  const location = useLocation();
  const navigate = useNavigate();
  const [selectedPersonIds, setSelectedPersonIds] = React.useState<string[]>([]);
  const [isBulkDeleting, setIsBulkDeleting] = React.useState(false);
  const [showBulkDeleteConfirm, setShowBulkDeleteConfirm] = React.useState(false);
  const [loadAll, setLoadAll] = React.useState(false);
  const [allPeople, setAllPeople] = React.useState<PersonInterface[]>([]);
  const [maybeMore, setMaybeMore] = React.useState(true);
  // An Export click that has to load something first: the rest of the unfiltered directory (only its
  // first page is on screen until then), the church's custom field values, or both.
  const [exportPending, setExportPending] = React.useState(false);
  // Custom field values for the export being prepared. Loaded by an Export click, never on page load.
  const [exportFieldValues, setExportFieldValues] = React.useState<PersonFieldValueMap | null>(null);
  const exportRef = React.useRef<HTMLDivElement>(null);
  const [toast, setToast] = React.useState<{ open: boolean; message: string; severity: "success" | "error" }>({
    open: false,
    message: "",
    severity: "success"
  });
  const canEdit = UserHelper.checkAccess(Permissions.membershipApi.people.edit);
  const canViewLogins = UserHelper.checkAccess(Permissions.membershipApi.people.view);
  const currentPersonId = UserHelper.currentUserChurch?.person?.id || "";

  const peopleQuery = useQuery<PersonInterface[]>({
    queryKey: [loadAll ? `/people/list${includeInactive ? "" : "?activeOnly=1"}` : `/people/list?pageSize=${INITIAL_PAGE_SIZE}${includeInactive ? "" : "&activeOnly=1"}`, "MembershipApi"],
    placeholderData: []
  });

  const listRequestRef = React.useRef(0);
  const householdsQuery = useQuery<HouseholdInterface[]>({ queryKey: ["/households", "MembershipApi"], placeholderData: [] });
  const fieldsQuery = useQuery<PersonFieldInterface[]>({ queryKey: ["/personfields", "MembershipApi"], placeholderData: [] });
  const customFields = React.useMemo(() => (Array.isArray(fieldsQuery.data) ? fieldsQuery.data : []), [fieldsQuery.data]);
  const exportNeedsPeople = !isSearchPerformed && !loadAll && maybeMore;
  // The field list is still loading, or the church has custom fields and this export has not loaded their values.
  const exportNeedsFields = !!searchResults?.length && (fieldsQuery.isPlaceholderData || (customFields.length > 0 && !exportFieldValues));

  // Logins are loaded only while one of their columns is ticked.
  const loginColumnSelected = canViewLogins && LOGIN_COLUMN_KEYS.some((key) => selectedColumns.includes(key));
  const loginsQuery = useQuery<PersonLoginInterface[]>({ queryKey: ["/userchurch/logins", "MembershipApi"], enabled: loginColumnSelected });
  // Undefined until loaded, so nobody is shown as having no login before we know.
  const loginsByPerson = React.useMemo(() => {
    if (!Array.isArray(loginsQuery.data)) return undefined;
    const map: Record<string, PersonLoginInterface> = {};
    // Oldest account first: a person with two logins shows the first one they made.
    loginsQuery.data.forEach((login) => { map[login.personId] ??= login; });
    return map;
  }, [loginsQuery.data]);
  const exportNeedsLogins = loginColumnSelected && loginsQuery.isPending;

  const changeView = useCallback((next: "households" | "table") => {
    setView(next);
    try { localStorage.setItem("people.view", next); } catch { /* storage unavailable */ }
  }, []);

  const refetch = useCallback(() => {
    peopleQuery.refetch();
  }, [peopleQuery]);

  const scrollToCreatePerson = useCallback(() => {
    const form = document.getElementById("createPersonForm");
    form?.scrollIntoView({ behavior: "smooth", block: "start" });
    (form?.querySelector("input[name='first']") as HTMLElement | null)?.focus();
  }, []);

  const columns = [
    { key: "photo", label: Locale.label("people.peoplePage.photo"), shortName: "" },
    { key: "displayName", label: Locale.label("person.displayName"), shortName: Locale.label("common.name") },
    { key: "lastName", label: Locale.label("person.lastName"), shortName: Locale.label("people.peoplePage.last") },
    { key: "firstName", label: Locale.label("person.firstName"), shortName: Locale.label("people.peoplePage.first") },
    { key: "middleName", label: Locale.label("person.middleName"), shortName: Locale.label("people.peoplePage.middle") },
    { key: "address", label: Locale.label("person.address"), shortName: Locale.label("person.address") },
    { key: "city", label: Locale.label("person.city"), shortName: Locale.label("person.city") },
    { key: "state", label: Locale.label("person.state"), shortName: Locale.label("person.state") },
    { key: "zip", label: Locale.label("person.zip"), shortName: Locale.label("person.zip") },
    { key: "email", label: Locale.label("people.peoplePage.primEmail"), shortName: Locale.label("person.email") },
    { key: "phone", label: Locale.label("people.peoplePage.primPhone"), shortName: Locale.label("person.phone") },
    { key: "birthDate", label: Locale.label("person.birthDate"), shortName: Locale.label("person.birthDate") },
    { key: "birthDay", label: Locale.label("people.peoplePage.bDayNo"), shortName: Locale.label("people.peoplePage.bDay") },
    { key: "age", label: Locale.label("person.age"), shortName: Locale.label("person.age") },
    { key: "gender", label: Locale.label("person.gender"), shortName: Locale.label("person.gender") },
    { key: "grade", label: Locale.label("person.grade"), shortName: Locale.label("person.grade") },
    { key: "school", label: Locale.label("person.school"), shortName: Locale.label("person.school") },
    { key: "membershipStatus", label: Locale.label("person.membershipStatus"), shortName: Locale.label("person.membershipStatus") },
    { key: "donorNumber", label: Locale.label("people.personEdit.donorNumber"), shortName: Locale.label("people.personEdit.donorNumber") },
    { key: "campus", label: Locale.label("person.campus"), shortName: Locale.label("person.campus") },
    { key: "maritalStatus", label: Locale.label("person.maritalStatus"), shortName: Locale.label("person.married") },
    { key: "anniversary", label: Locale.label("person.anniversary"), shortName: Locale.label("person.anniversary") },
    { key: "nametagNotes", label: Locale.label("people.peoplePage.nameNote"), shortName: Locale.label("common.notes") },
    { key: "dateAdded", label: Locale.label("person.dateAdded"), shortName: Locale.label("person.dateAdded") },
    // The Api gives logins to People View only, like the profile's "Has login" line.
    ...(canViewLogins
      ? [
        { key: "hasLogin", label: Locale.label("person.hasLogin"), shortName: Locale.label("person.hasLogin") },
        { key: "loginEmail", label: Locale.label("person.loginEmail"), shortName: Locale.label("person.loginEmail") },
        { key: "loginCreated", label: Locale.label("person.loginCreated"), shortName: Locale.label("person.loginCreated") }
      ]
      : []),
    // Delete is only offered to users who can actually edit people - the Api rejects the
    // request otherwise. PeopleSearchResults intersects selectedColumns with this list, so
    // omitting it here also suppresses a stale deleteOption saved in localStorage.
    ...(canEdit ? [{ key: "deleteOption", label: Locale.label("people.peoplePage.deleteOp"), shortName: Locale.label("common.delete") }] : [])
  ];

  // people.directory customization: extra columns, relabels and row actions a church's packs add. Rows (and with
  // them the custom-value batch query) are passed only while the table shows or an export is being prepared, so
  // the default Households view makes no extra requests.
  const directoryTable = useTableCustomization({
    tableId: "people.directory",
    builtInColumns: columns.map((c) => ({ id: c.key, label: c.shortName })),
    rows: view === "table" || exportPending ? searchResults || NO_PEOPLE : NO_PEOPLE,
    getRowId: (p: PersonInterface) => p.id
  });
  const manifestPickerColumns = directoryTable.pickerColumns.filter((c) => !c.builtIn);

  const handleToggleColumn = (key: string) => {
    const sc = [...selectedColumns];
    const index = sc.indexOf(key);
    if (index === -1) {
      sc.push(key);
    } else {
      if (sc.length === 1) {
        if (key !== "displayName") {
          sc.splice(index, 1);
          sc.push("displayName");
        } else {
          return;
        }
      } else {
        sc.splice(index, 1);
      }
    }
    localStorage.setItem("selectedColumns", JSON.stringify(sc));
    setSelectedColumns(sc);
    changeView("table");
  };

  React.useEffect(() => {
    const stored = localStorage.getItem("selectedColumns");
    if (stored) {
      setSelectedColumns(JSON.parse(stored));
    } else {
      localStorage.setItem("selectedColumns", JSON.stringify(["photo", "displayName"]));
    }
  }, []);

  React.useEffect(() => {
    if (peopleQuery.isPlaceholderData) return;
    const data = peopleQuery.data;
    if (!data) return;
    const expanded = data.map((d: PersonInterface) => B1AdminPersonHelper.getExpandedPersonObject(d));
    setAllPeople(expanded);
    setMaybeMore(!loadAll && data.length === INITIAL_PAGE_SIZE);
  }, [peopleQuery.data, peopleQuery.isPlaceholderData, loadAll]);

  const resetSearchResults = useCallback(() => {
    setSearchResults(allPeople);
    setIsSearchPerformed(false);
  }, [allPeople]);

  const clearAll = useCallback(() => {
    listRequestRef.current++;
    setShowDuplicates(false);
    setSelectedListId(undefined);
    setSelectedListFilters(undefined);
    setSaveableCriteria(null);
    setListRules(null);
    resetSearchResults();
  }, [resetSearchResults]);

  const handleEveryone = useCallback(() => {
    clearAll();
    setSearchKey((k) => k + 1);
  }, [clearAll]);

  React.useEffect(() => {
    if (isSearchPerformed) return;
    if (allPeople.length === 0 && peopleQuery.isFetching) return;
    setSearchResults(allPeople);
  }, [allPeople, isSearchPerformed, peopleQuery.isFetching]);

  const handleShowDuplicates = useCallback(() => {
    clearAll();
    setSearchKey((k) => k + 1);
    setShowDuplicates(true);
  }, [clearAll]);

  const handleDuplicatesMerged = useCallback(() => {
    queryClient.invalidateQueries({ predicate: (q) => typeof q.queryKey[0] === "string" && q.queryKey[0].startsWith("/people/list") });
  }, [queryClient]);

  const handleShowAll = useCallback(() => {
    setLoadAll(true);
  }, []);

  const handleExportRequest = useCallback(() => {
    setExportPending(true);
    if (exportNeedsPeople) setLoadAll(true);
  }, [exportNeedsPeople]);

  React.useEffect(() => {
    if (!exportPending || fieldsQuery.isPlaceholderData || customFields.length === 0 || exportFieldValues) return;
    let cancelled = false;
    loadFieldValues(customFields).then((result) => {
      if (cancelled) return;
      setExportFieldValues(result.values);
      if (result.failed) setToast({ open: true, message: Locale.label("people.peoplePage.exportFieldsFailed"), severity: "error" });
    });
    return () => { cancelled = true; };
  }, [exportPending, fieldsQuery.isPlaceholderData, customFields, exportFieldValues]);

  React.useEffect(() => {
    // Wait until the custom field values are in and, unless a search is showing, the whole directory is the
    // current result set, then click the real download link.
    // The table may re-sort the list into a new array, so compare people rather than the array reference.
    if (!exportPending || exportNeedsFields || exportNeedsLogins || directoryTable.valuesLoading) return;
    if (!isSearchPerformed && (maybeMore || peopleQuery.isFetching || !samePeople(searchResults, filterInactive ? allPeople.filter(isActivePerson) : allPeople))) return;
    let tries = 0;
    const timer = setInterval(() => {
      const link = exportRef.current?.querySelector("a");
      if (link || ++tries > 30) {
        clearInterval(timer);
        setExportPending(false);
        link?.click();
        // Dropped so the next export reloads them instead of reusing values that may have changed.
        setExportFieldValues(null);
      }
    }, 100);
    return () => clearInterval(timer);
  }, [
    exportPending, exportNeedsFields, exportNeedsLogins, directoryTable.valuesLoading, isSearchPerformed, maybeMore, peopleQuery.isFetching, searchResults, allPeople, filterInactive
  ]);

  const handleSelectList = useCallback((list: ListInterface) => {
    const conditions = list.conditions;
    const requestId = ++listRequestRef.current;
    const showResults = (data: PersonInterface[]) => {
      if (requestId === listRequestRef.current) setSearchResults(data.map((d: PersonInterface) => B1AdminPersonHelper.getExpandedPersonObject(d)));
    };
    const showError = () => {
      if (requestId === listRequestRef.current) setToast({ open: true, message: Locale.label("common.error"), severity: "error" });
    };
    setIsSearchPerformed(true);
    setShowDuplicates(false);
    setSelectedListId(list.id);
    setSearchKey((k) => k + 1);
    // Server-eval for match-any and household-inclusion; client-eval for plain all-match.
    const needsServerEval = !!list.id && !!list.rules && (list.rules.match !== "all" || (!!list.householdInclusion && list.householdInclusion !== "none"));
    setListRules(needsServerEval ? list.rules ?? null : null);
    if (needsServerEval) {
      setSaveableCriteria(null);
      setSelectedListFilters(undefined);
      ApiHelper.get(`/lists/${list.id}/people`, "MembershipApi").then(showResults).catch(showError);
    } else if (Array.isArray(conditions)) {
      setSaveableCriteria(conditions);
      setSelectedListFilters(undefined);
      ApiHelper.post("/people/advancedSearch", conditions, "MembershipApi").then(showResults).catch(showError);
    } else {
      // New ref on re-select to re-seed advanced panel.
      setSaveableCriteria(conditions ?? null);
      setSelectedListFilters({ ...conditions });
    }
  }, []);

  React.useEffect(() => {
    const conditions = (location.state as { searchConditions?: SearchCondition[] } | null)?.searchConditions;
    // Leave the drill-down conditions in history state: clearing them with navigate()
    // re-renders the layout, which remounts this page without them.
    if (conditions && conditions.length > 0) handleSelectList({ conditions });

  }, []);

  const handleSaveList = useCallback(async () => {
    if (!saveableCriteria || !saveListDialog.name.trim()) return;
    setSaveListDialog((d) => ({ ...d, saving: true }));
    try {
      // Rules tree is canonical server query; conditions blob allows re-seeding for edit.
      const needsGroups = !Array.isArray(saveableCriteria) && Object.values(saveableCriteria).some((f) => f.field === "groupCategory");
      const groups = needsGroups ? await ApiHelper.get("/groups", "MembershipApi") : [];
      const rules = buildRulesFromCriteria(saveableCriteria, saveListDialog.match, groups);
      await ApiHelper.post("/lists", [
        {
          name: saveListDialog.name.trim(),
          category: saveListDialog.category.trim() || undefined,
          conditions: saveableCriteria,
          rules,
          scope: saveListDialog.scope,
          householdInclusion: saveListDialog.householdInclusion,
          autoRefresh: saveListDialog.autoRefresh,
          notifyOnChange: saveListDialog.autoRefresh && saveListDialog.notifyOnChange
        }
      ], "MembershipApi");
      queryClient.invalidateQueries({ queryKey: ["/lists", "MembershipApi"] });
      setSaveListDialog(emptySaveListDialog);
    } catch {
      setSaveListDialog((d) => ({ ...d, saving: false }));
    }
  }, [saveableCriteria, saveListDialog, queryClient]);

  React.useEffect(() => {
    if (!searchResults) return;

    const visibleIds = new Set(searchResults.map((person) => person.id).filter((id): id is string => !!id));
    setSelectedPersonIds((current) => current.filter((id) => id !== currentPersonId && visibleIds.has(id)));
  }, [currentPersonId, searchResults]);

  const togglePersonSelection = useCallback((personId: string) => {
    if (personId === currentPersonId) return;
    setSelectedPersonIds((current) => (current.includes(personId) ? current.filter((id) => id !== personId) : [...current, personId]));
  }, [currentPersonId]);

  const toggleHouseholdSelection = useCallback((members: PersonInterface[]) => {
    const ids = members.map((m) => m.id).filter((id): id is string => !!id && id !== currentPersonId);
    if (ids.length === 0) return;
    setSelectedPersonIds((current) => (ids.every((id) => current.includes(id)) ? current.filter((id) => !ids.includes(id)) : Array.from(new Set([...current, ...ids]))));
  }, [currentPersonId]);

  const toggleAllVisiblePeople = useCallback(() => {
    if (!searchResults) return;

    const visibleIds = searchResults.map((person) => person.id).filter((id): id is string => !!id && id !== currentPersonId);
    if (visibleIds.length === 0) return;

    setSelectedPersonIds((current) => {
      const allVisibleSelected = visibleIds.every((id) => current.includes(id));
      if (allVisibleSelected) return current.filter((id) => !visibleIds.includes(id));

      const merged = new Set([...current, ...visibleIds]);
      return Array.from(merged);
    });
  }, [currentPersonId, searchResults]);

  const handleBulkDelete = useCallback(async () => {
    if (selectedPersonIds.length === 0) return;

    setIsBulkDeleting(true);
    try {
      const response = await ApiHelper.post("/people/bulk-delete", { personIds: selectedPersonIds }, "MembershipApi") as BulkDeleteResponse;
      const deletedIds = response?.deletedIds || selectedPersonIds;
      const deletedIdSet = new Set(deletedIds);

      setSearchResults((current) => current?.filter((person) => !person.id || !deletedIdSet.has(person.id)) || []);
      setAllPeople((current) => current.filter((person) => !person.id || !deletedIdSet.has(person.id)));
      setSelectedPersonIds([]);
      setShowBulkDeleteConfirm(false);
      setToast({
        open: true,
        message: Locale.label("people.bulk.deleteSuccess").replace("{count}", (response?.count || deletedIds.length).toString()),
        severity: "success"
      });
    } catch (error) {
      setToast({
        open: true,
        message: error instanceof Error ? error.message : Locale.label("people.bulk.deleteError"),
        severity: "error"
      });
    } finally {
      setIsBulkDeleting(false);
    }
  }, [selectedPersonIds]);

  const handleBulkComplete = useCallback((result: BulkResult) => {
    setToast({ open: true, message: result.message, severity: result.severity });
    if (result.severity !== "success") return;

    if (result.fieldUpdates) {
      const selectedSet = new Set(selectedPersonIds);
      setSearchResults((current) => current?.map((person) => (person.id && selectedSet.has(person.id) ? { ...person, ...result.fieldUpdates } : person)) || null);
      setAllPeople((current) => current.map((person) => (person.id && selectedSet.has(person.id) ? { ...person, ...result.fieldUpdates } : person)));
    }
    setSelectedPersonIds([]);
  }, [selectedPersonIds]);

  // Search results can be large, so the IDs go through localStorage instead of the URL.
  const handlePrint = () => {
    if (isSearchPerformed && searchResults) {
      localStorage.setItem("printDirectoryPersonIds", JSON.stringify(searchResults.map((p) => p.id).filter(Boolean)));
      window.open(withBase("/people/print-directory?scope=search"), "_blank");
    } else window.open(withBase("/people/print-directory"), "_blank");
  };

  const getExportData = (people: PersonInterface[]) => {
    const rows = people.map((person) => {
      const { name, contactInfo, ...rest } = person;
      const photoUrl = person.photo ? (person.photo.startsWith("http") ? person.photo : (EnvironmentHelper.Common.ContentRoot + person.photo)) : "";

      const rawExport: Record<string, unknown> = {
        ...rest,
        photo: photoUrl,

        display: name?.display,
        first: name?.first,
        last: name?.last,
        middle: name?.middle,
        nick: name?.nick,
        suffix: name?.suffix,

        address1: contactInfo?.address1,
        address2: contactInfo?.address2,
        city: contactInfo?.city,
        state: contactInfo?.state,
        zip: contactInfo?.zip,
        email: contactInfo?.email,
        homePhone: contactInfo?.homePhone,
        workPhone: contactInfo?.workPhone,
        mobilePhone: contactInfo?.mobilePhone,

        contactCity: contactInfo?.city,
        contactState: contactInfo?.state,
        contactZip: contactInfo?.zip,
        contactEmail: contactInfo?.email
      };

      const formattedExport: Record<string, unknown> = {};
      Object.keys(rawExport).forEach((key) => {
        formattedExport[formatHeader(key)] = rawExport[key];
      });

      return formattedExport;
    });
    const collisionHeader = (name: string) => Locale.label("people.peoplePage.exportCustomColumn").replace("{name}", () => name);
    const personIds = people.map((person) => person.id);
    // Left out if the logins could not be loaded, rather than exporting "No" for everyone.
    const loginColumns = loginColumnSelected && loginsByPerson
      ? LOGIN_COLUMN_KEYS.filter((key) => selectedColumns.includes(key)).map((key) => ({ key, header: columns.find((c) => c.key === key)?.label || key }))
      : [];
    const withLogins = addLoginColumns(rows, personIds, loginsByPerson || {}, loginColumns, { yes: Locale.label("common.yes"), no: Locale.label("common.no") });
    const withFields = exportFieldValues
      ? addCustomFieldColumns(withLogins, personIds, customFields, exportFieldValues, { formatValue: formatFieldValue, collisionHeader })
      : withLogins;
    if (!directoryTable.active) return withFields;
    const plainCustom = new Set(directoryTable.customColumns.filter((c) => !c.expr && !!c.bind?.startsWith("custom.")).map((c) => `custom_${c.id}`));
    const headers = directoryTable.getExportHeaders().filter((h) => !plainCustom.has(h.key));
    const extras = directoryTable.getExportData(people.map(() => ({})), people);
    return addManifestColumns(withFields, extras, headers, collisionHeader);
  };

  const householdNames = React.useMemo(() => {
    const map = new Map<string, string>();
    (householdsQuery.data || []).forEach((h) => { if (h.id && h.name?.trim()) map.set(h.id, h.name.trim()); });
    return map;
  }, [householdsQuery.data]);

  const households = React.useMemo(() => groupHouseholds(searchResults || [], householdNames), [searchResults, householdNames]);
  const peopleCount = searchResults?.length || 0;
  const countKey = households.length !== 1 ? "people.directory.countHouseholds" : peopleCount === 1 ? "people.directory.countHouseholdOnePerson" : "people.directory.countHouseholdOne";
  const countLabel = Locale.label(countKey).replace("{households}", households.length.toString()).replace("{people}", peopleCount.toString());

  const isLoading = !searchResults || (peopleQuery.isLoading && !isSearchPerformed && allPeople.length === 0);
  const canSaveList = canEdit && !!saveableCriteria && isSearchPerformed && !!searchResults && searchResults.length > 0;
  const visibleSelectableIds = (searchResults || []).map((p) => p.id).filter((id): id is string => !!id && id !== currentPersonId);
  const allVisibleSelected = visibleSelectableIds.length > 0 && visibleSelectableIds.every((id) => selectedPersonIds.includes(id));
  const someVisibleSelected = visibleSelectableIds.some((id) => selectedPersonIds.includes(id));

  const getResults = () => {
    if (!isSearchPerformed && peopleQuery.isLoadingError) return <ErrorState bordered={false} onRetry={() => peopleQuery.refetch()} />;
    if (isLoading || !searchResults) {
      return (
        <Stack spacing={2} sx={{ py: 3 }} aria-busy="true" aria-label={Locale.label("people.peoplePage.loading")}>
          {[0, 1, 2, 3].map((i) => (
            <Stack key={i} direction="row" spacing={2} alignItems="center">
              <Skeleton variant="circular" width={40} height={40} />
              <Box sx={{ flex: 1 }}>
                <Skeleton variant="text" width="30%" />
                <Skeleton variant="text" width="55%" />
              </Box>
            </Stack>
          ))}
        </Stack>
      );
    }
    if (searchResults.length === 0) {
      return isSearchPerformed
        ? <EmptyState variant="plain" icon={<PersonSearchIcon />} title={Locale.label("people.directory.noMatch")} description={Locale.label("people.directory.noMatchHint")} />
        : <EmptyState variant="plain" title={Locale.label("people.directory.noPeople")} description={canEdit ? Locale.label("people.directory.noPeopleHint") : undefined} />;
    }
    if (view === "table") {
      return (
        <PeopleSearchResults
          people={searchResults}
          columns={columns}
          selectedColumns={selectedColumns}
          logins={loginsByPerson}
          updateSearchResults={(people) => setSearchResults(people)}
          updatedFunction={refetch}
          canSelectPeople={canEdit}
          selectedPersonIds={selectedPersonIds}
          togglePersonSelection={togglePersonSelection}
          toggleAllVisiblePeople={toggleAllVisiblePeople}
          currentPersonId={currentPersonId}
          showCreatePerson={false}
          tableCustomization={directoryTable}
        />
      );
    }
    return (
      <DirectoryHouseholds
        households={households}
        canSelect={canEdit}
        selectedPersonIds={selectedPersonIds}
        currentPersonId={currentPersonId}
        onOpen={(person) => navigate("/people/" + person.id)}
        onToggleHousehold={toggleHouseholdSelection}
      />
    );
  };

  return (
    <>
      <PageHeader title={Locale.label("people.directory.title")} subtitle={Locale.label("people.directory.subtitle")}>
        <HeaderTextButton onClick={() => navigate("/people/demographics")} data-testid="demographics-button">
          {Locale.label("people.demographics.title")}
        </HeaderTextButton>
        <HeaderTextButton onClick={handlePrint} data-testid="print-directory-button">
          {isSearchPerformed ? Locale.label("people.peoplePage.printResults") : Locale.label("people.peoplePage.printDirectory")}
        </HeaderTextButton>
        {searchResults && (
          <Box ref={exportRef} data-testid="people-export">
            {exportNeedsPeople || exportNeedsFields || exportNeedsLogins
              ? <ExportButton data={[]} text={Locale.label("people.peoplePage.export")} onRequestData={handleExportRequest} />
              : <ExportButton data={getExportData(searchResults)} filename="people.csv" text={Locale.label("people.peoplePage.export")} />}
          </Box>
        )}
        <PeopleColumns selectedColumns={selectedColumns} toggleColumn={handleToggleColumn} columns={columns} />
        {directoryTable.active && manifestPickerColumns.length > 0 && (
          <TableColumnsButton
            tableId="people.directory"
            columns={manifestPickerColumns}
            isColumnVisible={directoryTable.isColumnVisible}
            setColumnVisible={(id, on) => { directoryTable.setColumnVisible(id, on); changeView("table"); }}
            resetToChurchDefault={directoryTable.resetToChurchDefault}
            hasUserOverrides={directoryTable.hasUserOverrides}
          />
        )}
        {canSaveList && (
          <HeaderTextButton onClick={() => setSaveListDialog({ ...emptySaveListDialog, open: true })}>
            {Locale.label("people.lists.saveAs")}
          </HeaderTextButton>
        )}
        {canEdit && (
          <HeaderPrimaryButton startIcon={<AddIcon />} onClick={scrollToCreatePerson} data-testid="add-person-button">
            {Locale.label("people.peoplePage.addPerson")}
          </HeaderPrimaryButton>
        )}
      </PageHeader>

      <PageContainer>
        <Surface>
          <Stack spacing={3}>
            <SavedLists
              onSelect={handleSelectList}
              onClear={handleEveryone}
              selectedId={showDuplicates ? "possibleDuplicates" : selectedListId}
              canManage={canEdit}
              builtInChips={canEdit && (
                <FilterChip selected={showDuplicates} onClick={handleShowDuplicates} data-testid="people-possible-duplicates">
                  {Locale.label("people.possibleDuplicates.title")}
                </FilterChip>
              )}
            />

            <PeopleSearch
              key={searchKey}
              updateSearchResults={(people) => {
                setListRules(null);
                setSearchResults(people);
                setIsSearchPerformed(true);
                setShowDuplicates(false);
              }}
              resetSearchResults={resetSearchResults}
              onClear={clearAll}
              updatedFunction={refetch}
              initialFilters={selectedListFilters}
              onReportCriteria={setSaveableCriteria}
            />

            {showDuplicates ? <PossibleDuplicates onMerged={handleDuplicatesMerged} /> : (<Box>
              <Stack direction="row" justifyContent="space-between" alignItems="center" useFlexGap flexWrap="wrap" spacing={1} sx={{ minHeight: 40 }} data-testid="people-results-bar">
                {canEdit && selectedPersonIds.length > 0 ? (
                  <Stack direction="row" spacing={1} alignItems="center" useFlexGap flexWrap="wrap">
                    <Typography variant="body2" sx={{ fontWeight: 600 }}>{Locale.label("people.directory.selectedCount").replace("{count}", selectedPersonIds.length.toString())}</Typography>
                    <Button size="small" onClick={() => setSelectedPersonIds([])}>{Locale.label("people.bulk.clearSelection")}</Button>
                    <PeopleBulkActions selectedPersonIds={selectedPersonIds} onComplete={handleBulkComplete} onDeleteClick={() => setShowBulkDeleteConfirm(true)} />
                  </Stack>
                ) : (
                  <Stack direction="row" spacing={1} alignItems="center">
                    {canEdit && view === "households" && visibleSelectableIds.length > 0 && (
                      <Checkbox
                        size="small"
                        checked={allVisibleSelected}
                        indeterminate={!allVisibleSelected && someVisibleSelected}
                        onChange={toggleAllVisiblePeople}
                        slotProps={{ input: { "aria-label": Locale.label("people.directory.selectAll") } }}
                      />
                    )}
                    <Typography variant="body2" color="text.secondary">
                      {!isLoading && (!peopleQuery.isLoadingError || isSearchPerformed) && countLabel}
                    </Typography>
                  </Stack>
                )}
                <Stack direction="row" spacing={2} alignItems="center" useFlexGap flexWrap="wrap">
                  <FormControlLabel
                    sx={{ mr: 0 }}
                    control={<Switch size="small" checked={includeInactive} onChange={(e) => changeIncludeInactive(e.target.checked)} />}
                    label={<Typography variant="body2">{Locale.label("people.directory.includeInactive")}</Typography>}
                    data-testid="people-include-inactive"
                  />
                  <ViewToggle
                    label={Locale.label("people.directory.viewAs")}
                    value={view}
                    onChange={changeView}
                    options={[
                      { value: "households", label: Locale.label("people.directory.households"), icon: <HouseholdsIcon />, "data-testid": "people-view-households" },
                      { value: "table", label: Locale.label("people.directory.table"), icon: <TableIcon />, "data-testid": "people-view-table" }
                    ]}
                  />
                </Stack>
              </Stack>

              {isSearchPerformed && !isLoading && hiddenCount > 0 && (
                <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }} data-testid="people-hidden-inactive">
                  {hiddenCount === 1 ? Locale.label("people.directory.hiddenInactiveOne") : Locale.label("people.directory.hiddenInactive").replace("{count}", hiddenCount.toString())}
                  {" "}
                  <Link component="button" variant="body2" onClick={() => changeIncludeInactive(true)}>{Locale.label("people.directory.showHidden")}</Link>
                </Typography>
              )}

              {getResults()}

              {!isSearchPerformed && !loadAll && maybeMore && allPeople.length > 0 && (
                <Box sx={{ display: "flex", justifyContent: "center", pt: 2 }}>
                  <Button variant="outlined" onClick={handleShowAll} disabled={peopleQuery.isFetching} startIcon={peopleQuery.isFetching ? <CircularProgress size={16} /> : null}>
                    {Locale.label("people.peoplePage.showAll")}
                  </Button>
                </Box>
              )}
            </Box>)}

            {canEdit && (
              <Box id="createPersonForm" sx={{ borderTop: 1, borderColor: "divider", pt: 3 }}>
                <CreatePerson onCreate={(person) => navigate("/people/" + person.id)} />
              </Box>
            )}
          </Stack>
        </Surface>
      </PageContainer>

      <Dialog open={saveListDialog.open} onClose={() => setSaveListDialog((d) => ({ ...d, open: false }))} maxWidth="xs" fullWidth>
        <DialogTitle>{Locale.label("people.lists.saveAs")}</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ mt: 1 }}>
            <TextField fullWidth autoFocus label={Locale.label("people.lists.name")} value={saveListDialog.name} onChange={(e) => setSaveListDialog((d) => ({ ...d, name: e.target.value }))} />
            <TextField fullWidth label={Locale.label("people.lists.category")} placeholder={Locale.label("people.lists.categoryPlaceholder")} value={saveListDialog.category} onChange={(e) => setSaveListDialog((d) => ({ ...d, category: e.target.value }))} />
            <FormControl fullWidth size="small">
              <InputLabel>{Locale.label("people.lists.sharing")}</InputLabel>
              <Select inputProps={{ "aria-label": Locale.label("people.lists.sharing") }} label={Locale.label("people.lists.sharing")} value={saveListDialog.scope} onChange={(e) => setSaveListDialog((d) => ({ ...d, scope: e.target.value }))} data-testid="save-list-sharing">
                <MenuItem value="org">{Locale.label("people.lists.sharingOrg")}</MenuItem>
                <MenuItem value="private">{Locale.label("people.lists.sharingPrivate")}</MenuItem>
              </Select>
            </FormControl>
            <FormControl fullWidth size="small">
              <InputLabel>{Locale.label("people.lists.match")}</InputLabel>
              <Select inputProps={{ "aria-label": Locale.label("people.lists.match") }} label={Locale.label("people.lists.match")} value={saveListDialog.match} onChange={(e) => setSaveListDialog((d) => ({ ...d, match: e.target.value as "all" | "any" }))} data-testid="save-list-match">
                <MenuItem value="all">{Locale.label("people.lists.matchAll")}</MenuItem>
                <MenuItem value="any">{Locale.label("people.lists.matchAny")}</MenuItem>
              </Select>
            </FormControl>
            <FormControl fullWidth size="small">
              <InputLabel>{Locale.label("people.lists.household")}</InputLabel>
              <Select inputProps={{ "aria-label": Locale.label("people.lists.household") }} label={Locale.label("people.lists.household")} value={saveListDialog.householdInclusion} onChange={(e) => setSaveListDialog((d) => ({ ...d, householdInclusion: e.target.value }))} data-testid="save-list-household">
                <MenuItem value="none">{Locale.label("people.lists.householdNone")}</MenuItem>
                <MenuItem value="children">{Locale.label("people.lists.householdChildren")}</MenuItem>
                <MenuItem value="household">{Locale.label("people.lists.householdAll")}</MenuItem>
                <MenuItem value="adults">{Locale.label("people.lists.householdAdults")}</MenuItem>
              </Select>
            </FormControl>
            <FormControlLabel
              control={<Checkbox checked={saveListDialog.autoRefresh} onChange={(e) => setSaveListDialog((d) => ({ ...d, autoRefresh: e.target.checked }))} data-testid="save-list-autorefresh" />}
              label={Locale.label("people.lists.autoRefresh")}
            />
            {saveListDialog.autoRefresh && (
              <FormControlLabel
                control={<Checkbox checked={saveListDialog.notifyOnChange} onChange={(e) => setSaveListDialog((d) => ({ ...d, notifyOnChange: e.target.checked }))} data-testid="save-list-notify" />}
                label={Locale.label("people.lists.notifyOnChange")}
              />
            )}
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setSaveListDialog((d) => ({ ...d, open: false }))}>{Locale.label("common.cancel")}</Button>
          <Button onClick={handleSaveList} variant="contained" disabled={saveListDialog.saving || !saveListDialog.name.trim()} data-testid="save-list-confirm">{Locale.label("common.save")}</Button>
        </DialogActions>
      </Dialog>

      <Dialog open={showBulkDeleteConfirm} onClose={() => !isBulkDeleting && setShowBulkDeleteConfirm(false)} maxWidth="xs" fullWidth>
        <DialogTitle>{Locale.label("people.bulk.deleteSelected")}</DialogTitle>
        <DialogContent>
          <Typography>
            {Locale.label("people.bulk.deleteConfirm").replace("{count}", selectedPersonIds.length.toString())}
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setShowBulkDeleteConfirm(false)} variant="outlined" disabled={isBulkDeleting}>
            {Locale.label("common.cancel")}
          </Button>
          <Button onClick={handleBulkDelete} color="error" variant="contained" disabled={isBulkDeleting}>
            {isBulkDeleting ? Locale.label("people.bulk.deleting") : Locale.label("people.bulk.delete")}
          </Button>
        </DialogActions>
      </Dialog>

      <Snackbar open={toast.open} autoHideDuration={5000} onClose={() => setToast((current) => ({ ...current, open: false }))} anchorOrigin={{ vertical: "bottom", horizontal: "center" }}>
        <Alert severity={toast.severity} onClose={() => setToast((current) => ({ ...current, open: false }))} sx={{ width: "100%" }}>
          {toast.message}
        </Alert>
      </Snackbar>
    </>
  );
});
