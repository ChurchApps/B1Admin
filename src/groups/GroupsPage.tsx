import React, { useRef, useState } from "react";
import { GroupAdd } from "./components";
import { ApiHelper, UserHelper, Loading, Locale } from "@churchapps/apphelper";
import { Link as RouterLink } from "react-router-dom";
import { Table, TableBody, TableCell, TableRow, Box, Button, Stack, Typography, Link, Menu, MenuItem } from "@mui/material";
import { Add as AddIcon, ExpandMore as ExpandMoreIcon, Share as ShareIcon } from "@mui/icons-material";
import { type GroupInterface, type GroupJoinRequestInterface } from "@churchapps/helpers";
import { Permissions } from "@churchapps/apphelper";
import { useQuery } from "@tanstack/react-query";
import { ErrorState, ExportButton, FilterChip, HeaderPrimaryButton, HeaderTextButton, PageContainer, PageHeader, ResultsBar, SearchField, SortableTableHead, Surface, TextAction, filterChipSx, numericCellSx, tableScrollSx } from "../components/ui";
import { useConfirmDelete, useSortableData } from "../hooks";
import { canSeeConfidentialGroups, getPublicGroupsUrl } from "../helpers";
import { useCampuses } from "../hooks/useCampuses";
import { ShareLinkDialog } from "../components/ShareLinkDialog";
import { CustomCell, ROW_ACTIONS_COLUMN, TableColumnsButton, toSortableColumns, useTableCustomization } from "../customizations";

const EXPORT_LABEL_KEYS = [
  "id", "churchId", "campusId", "categoryName", "joinPolicy", "labelCount", "memberCount", "meetingLocation", "meetingTime", "name", "labels", "tags"
];

const VISIBLE_CATEGORIES = 5;

const groupRowId = (g: GroupInterface) => g.id;

const formatHeader = (key: string): string => {
  if (EXPORT_LABEL_KEYS.indexOf(key) > -1) return Locale.label("groups.export." + key);

  const result = key
    .replace(/([A-Z])/g, " $1")
    .replace(/([0-9]+)/g, " $1")
    .trim();
  return result.charAt(0).toUpperCase() + result.slice(1);
};

const GroupsPage = () => {
  const [showAdd, setShowAdd] = useState(false);
  const [showArchived, setShowArchived] = useState(false);
  const [searchText, setSearchText] = useState("");
  const [category, setCategory] = useState("");
  const [campusId, setCampusId] = useState("");
  const [sharing, setSharing] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const moreRef = useRef<HTMLSpanElement>(null);
  const { confirm, ConfirmDialogElement } = useConfirmDelete();

  const canEditGroups = UserHelper.checkAccess(Permissions.membershipApi.groups.edit);
  const canViewHealth = UserHelper.checkAccess(Permissions.membershipApi.groupMembers.view);

  const groupsQuery = useQuery<GroupInterface[]>({ queryKey: [showArchived ? "/groups?archived=1" : "/groups/tag/standard", "MembershipApi"] });
  const groups = (groupsQuery.data || []).filter((g) => canSeeConfidentialGroups() || !g.confidential);

  const query = searchText.trim().toLowerCase();
  const searchedGroups = query
    ? groups.filter((g) => (g.name || "").toLowerCase().includes(query) || (g.categoryName || "").toLowerCase().includes(query))
    : groups;

  const categoryCounts = new Map<string, number>();
  groups.forEach((g) => {
    const c = g.categoryName || "";
    if (c) categoryCounts.set(c, (categoryCounts.get(c) || 0) + 1);
  });
  const categoryNames = Array.from(categoryCounts.keys()).sort((a, b) => (categoryCounts.get(b) || 0) - (categoryCounts.get(a) || 0) || a.localeCompare(b));
  const shownCategories = categoryNames.slice(0, VISIBLE_CATEGORIES);
  const overflowCategories = categoryNames.slice(VISIBLE_CATEGORIES).sort((a, b) => a.localeCompare(b));
  const activeCategory = category && categoryCounts.has(category) ? category : "";
  // Campus chips only appear for multi-campus churches.
  const campuses = useCampuses();
  const showCampuses = campuses.length > 1;
  const activeCampus = showCampuses && campuses.some((c) => c.id === campusId) ? campusId : "";
  const visibleGroups = searchedGroups
    .filter((g) => !activeCategory || g.categoryName === activeCategory)
    .filter((g) => !activeCampus || g.campusId === activeCampus);
  // Church table customization; with none, the columns are exactly the built-ins below.
  const tc = useTableCustomization({
    tableId: "groups.list",
    builtInColumns: [
      { id: "name", label: Locale.label("common.name"), bind: "group.name", sortable: true },
      { id: "memberCount", label: Locale.label("groups.groupsPage.ppl"), bind: "group.memberCount", sortable: true },
      { id: "actions", label: "" }
    ],
    rows: groups,
    getRowId: groupRowId
  });
  // The restore column only exists in the archive.
  const columns = tc.columns.filter((c) => c.id !== "actions" || showArchived);
  const { sorted: sortedGroups, sortBy, sortDirection, handleSort } = useSortableData(visibleGroups, tc.defaultSort?.column || "", tc.defaultSort?.direction || "asc", tc.comparators);
  const filtersActive = !!query || !!activeCategory || !!activeCampus;
  const clearFilters = () => {
    setSearchText("");
    setCategory("");
    setCampusId("");
  };

  // Categories and Archived are one list choice: picking a category leaves the archive.
  const selectList = (next: string) => {
    setCategory(next);
    setShowArchived(false);
  };

  const openAdd = () => {
    setShowAdd(true);
    setTimeout(() => document.getElementById("add-group-bar")?.scrollIntoView({ behavior: "smooth", block: "start" }), 0);
  };

  const handleAddUpdated = () => {
    setShowAdd(false);
    groupsQuery.refetch();
  };

  const handleRestore = async (g: GroupInterface) => {
    if (!(await confirm(Locale.label("groups.groupsPage.confirmRestore").replace("{name}", g.name || ""), { confirmLabel: Locale.label("groups.groupsPage.restore"), destructive: false }))) return;
    const group: GroupInterface = { ...g, archived: false };
    ApiHelper.post("/groups", [group], "MembershipApi").then(() => groupsQuery.refetch());
  };

  const canApproveRequests = UserHelper.checkAccess(Permissions.membershipApi.groupMembers.edit);
  const { data: pendingRequests = [] } = useQuery<GroupJoinRequestInterface[]>({
    queryKey: ["/groupjoinrequests/pending", "MembershipApi"],
    placeholderData: [],
    enabled: canApproveRequests
  });
  const pendingCount = pendingRequests?.length || 0;

  const exportData = groups.map((g) => {
    const { labelArray, ...rest } = g;

    const rawExport: Record<string, unknown> = {
      ...rest,
      labels: Array.isArray(labelArray) ? labelArray.join(", ") : "",
      labelCount: Array.isArray(labelArray) ? labelArray.length : 0,
      memberCount: Number(g.memberCount || 0)
    };

    const formattedExport: Record<string, unknown> = {};
    Object.keys(rawExport).forEach((key) => {
      formattedExport[formatHeader(key)] = rawExport[key];
    });

    return formattedExport;
  });
  // Custom columns export under their own headers.
  const exportHeaders = tc.getExportHeaders();
  if (exportHeaders.length) {
    const customRows = tc.getExportData(groups.map(() => ({})), groups);
    exportData.forEach((row, i) => exportHeaders.forEach((h) => { row[h.label] = customRows[i]?.[h.key] ?? ""; }));
  }

  const getRows = () => {
    if (sortedGroups.length === 0) {
      return (
        <TableRow key="0">
          <TableCell colSpan={columns.length + (tc.rowActions.length ? 1 : 0)}>{filtersActive ? Locale.label("groups.groupsPage.noMatchMsg") : Locale.label("groups.groupsPage.noGroupMsg")}</TableCell>
        </TableRow>
      );
    }

    return sortedGroups.map((g) => {
      const memberCount = g.memberCount === 1 ? Locale.label("groups.groupsPage.pers") : (g.memberCount || 0).toString() + Locale.label("groups.groupsPage.spPpl");
      const labels = (g.labelArray || []).filter((l) => l && l.trim());
      const subLine = [g.categoryName, ...labels].filter(Boolean).join(" · ");
      const builtInCell = (id: string) => {
        switch (id) {
          case "name":
            return (
              <TableCell key={id} sx={{ py: 1.5 }}>
                <Link component={RouterLink} to={"/groups/" + (g.id || "")} underline="hover" sx={{ typography: "body1", fontWeight: 500, color: "text.primary" }}>{g.name}</Link>
                {subLine && <Typography variant="body2" color="text.secondary" sx={{ mt: 0.25 }}>{subLine}</Typography>}
              </TableCell>
            );
          case "memberCount":
            return <TableCell key={id} sx={{ ...numericCellSx, color: "text.secondary", whiteSpace: "nowrap" }}>{memberCount}</TableCell>;
          case "actions":
            return (
              <TableCell key={id} align="right" className="rowActions">
                {canEditGroups && (
                  <TextAction small onClick={() => handleRestore(g)} data-testid={`restore-group-${g.id}`}>
                    {Locale.label("groups.groupsPage.restore")}
                  </TextAction>
                )}
              </TableCell>
            );
          default:
            return <TableCell key={id} />;
        }
      };
      return (
        <TableRow key={g.id}>
          {columns.map((c) => (c.builtIn ? builtInCell(c.id) : <CustomCell key={c.id} tc={tc} row={g} col={c} />))}
          {tc.rowActions.length > 0 && <TableCell align="right">{tc.renderRowActions(g)}</TableCell>}
        </TableRow>
      );
    });
  };

  const headerColumns = toSortableColumns(tc, {
    name: { label: Locale.label("common.name"), sortable: true },
    memberCount: { label: Locale.label("groups.groupsPage.ppl"), align: "right", sortable: true },
    actions: { label: "", align: "right" }
  }).filter((c) => c.key !== "actions" || showArchived)
    .map((c) => (c.key === ROW_ACTIONS_COLUMN || c.key === "actions" ? { ...c, sortable: false } : c));

  const archivedPill = canEditGroups && (
    <Box
      component="label"
      data-testid="show-archived-toggle"
      sx={{ ...filterChipSx(showArchived), position: "relative", display: "inline-flex", alignItems: "center", cursor: "pointer", "&:focus-within": { outline: "2px solid", outlineColor: "primary.main", outlineOffset: 2 } }}>
      <Box component="input" type="checkbox" checked={showArchived} onChange={(ev: React.ChangeEvent<HTMLInputElement>) => { setShowArchived(ev.target.checked); setCategory(""); }} sx={{ position: "absolute", inset: 0, width: "100%", height: "100%", m: 0, opacity: 0, cursor: "pointer" }} />
      {Locale.label("groups.groupsPage.showArchived")}
    </Box>
  );

  const getTable = () => {
    if (groupsQuery.isLoadingError) return <ErrorState bordered={false} onRetry={() => groupsQuery.refetch()} />;
    if (groupsQuery.isLoading) return <Loading />;
    return (
      <Stack spacing={3}>
        {(groups.length > 0 || showArchived) && (
          <Box data-testid="groups-search">
            <SearchField value={searchText} onChange={setSearchText} label={Locale.label("groups.groupsPage.searchPlaceholder")} />
          </Box>
        )}
        {(categoryNames.length > 1 || canEditGroups) && (
          <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap" alignItems="center" role="group" aria-label={Locale.label("groups.groupsPage.cat")}>
            {categoryNames.length > 1 && (
              <>
                <FilterChip selected={!activeCategory && !showArchived} onClick={() => selectList("")}>{Locale.label("groups.groupsPage.allCategories", "All")}</FilterChip>
                {shownCategories.map((c) => (
                  <FilterChip key={c} selected={activeCategory === c} onClick={() => selectList(c)}>{c}</FilterChip>
                ))}
                {overflowCategories.length > 0 && (
                  <>
                    <Box component="span" ref={moreRef} sx={{ display: "inline-flex" }}>
                      <FilterChip selected={overflowCategories.includes(activeCategory)} onClick={() => setMoreOpen(true)} data-testid="groups-more-categories">
                        {overflowCategories.includes(activeCategory) ? activeCategory : Locale.label("groups.groupsPage.moreCategories", "More categories")}
                        <ExpandMoreIcon fontSize="small" sx={{ ml: 0.5 }} />
                      </FilterChip>
                    </Box>
                    <Menu anchorEl={moreRef.current} open={moreOpen} onClose={() => setMoreOpen(false)}>
                      {overflowCategories.map((c) => (
                        <MenuItem key={c} selected={activeCategory === c} onClick={() => { selectList(c); setMoreOpen(false); }}>{c}</MenuItem>
                      ))}
                    </Menu>
                  </>
                )}
              </>
            )}
            {archivedPill}
          </Stack>
        )}
        {showCampuses && groups.length > 0 && (
          <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap" alignItems="center" role="group" aria-label={Locale.label("groups.groupsPage.campus")} data-testid="groups-campus-filter">
            <FilterChip selected={!activeCampus} onClick={() => setCampusId("")}>{Locale.label("groups.groupsPage.allCampuses")}</FilterChip>
            {campuses.map((c) => (
              <FilterChip key={c.id} selected={activeCampus === c.id} onClick={() => setCampusId(c.id || "")} data-testid={`groups-campus-${c.id}`}>{c.name}</FilterChip>
            ))}
          </Stack>
        )}
        {groups.length > 0 && (
          <ResultsBar end={tc.active ? <TableColumnsButton tableId="groups.list" columns={tc.pickerColumns} isColumnVisible={tc.isColumnVisible} setColumnVisible={tc.setColumnVisible} resetToChurchDefault={tc.resetToChurchDefault} hasUserOverrides={tc.hasUserOverrides} lockedIds={["name"]} /> : undefined}>
            <Typography variant="body2" color="text.secondary">
              {Locale.label("groups.groupsPage.resultCount", "{shown} of {total} groups").replace("{shown}", visibleGroups.length.toString()).replace("{total}", groups.length.toString())}
            </Typography>
            {filtersActive && <Button size="small" onClick={clearFilters}>{Locale.label("groups.groupsPage.clearFilters", "Clear filters")}</Button>}
          </ResultsBar>
        )}
        <Box>
          <Box sx={tableScrollSx} role="region" aria-label={Locale.label("groups.groupsPage.groups")} tabIndex={0}>
            <Table>
              {groups.length > 0 && (
                <SortableTableHead
                  columns={headerColumns}
                  sortBy={sortBy}
                  sortDirection={sortDirection}
                  onSort={handleSort}
                />
              )}
              <TableBody>{getRows()}</TableBody>
            </Table>
          </Box>
        </Box>
      </Stack>
    );
  };

  return (
    <>
      {ConfirmDialogElement}
      {sharing && (
        <ShareLinkDialog
          open={true}
          onClose={() => setSharing(false)}
          title={Locale.label("groups.groupsPage.shareTitle")}
          url={getPublicGroupsUrl()}
          hint={Locale.label("groups.groupsPage.shareHint")}
          fileName="groups-qr"
          testIdPrefix="groups-share"
        />
      )}
      <PageHeader
        title={Locale.label("groups.groupsPage.groups")}
        subtitle={groups.length > 0 ? Locale.label("groups.groupsPage.subtitle.manage").replace("{count}", groups.length.toString()) : Locale.label("groups.groupsPage.subtitle.create")}>
        {canViewHealth && (
          <HeaderTextButton component={RouterLink} to="/groups/health" data-testid="group-health-link">{Locale.label("groups.groupHealth.title")}</HeaderTextButton>
        )}
        {canApproveRequests && pendingCount > 0 && (
          <HeaderTextButton component={RouterLink} to="/groups/pending" data-testid="pending-requests-link">
            {pendingCount === 1
              ? Locale.label("groups.groupsPage.pendingRequestSingular").replace("{count}", pendingCount.toString())
              : Locale.label("groups.groupsPage.pendingRequests").replace("{count}", pendingCount.toString())}
          </HeaderTextButton>
        )}
        <HeaderTextButton startIcon={<ShareIcon />} onClick={() => setSharing(true)} data-testid="share-groups-page-button">{Locale.label("groups.groupsPage.share")}</HeaderTextButton>
        {groups.length > 0 && canEditGroups && <ExportButton data={exportData} filename="groups.csv" text={Locale.label("groups.groupsPage.export")} />}
        {canEditGroups && (
          <HeaderPrimaryButton startIcon={<AddIcon />} onClick={openAdd} data-testid="add-group-button">{Locale.label("groups.groupsPage.addGroup")}</HeaderPrimaryButton>
        )}
      </PageHeader>

      <PageContainer>
        <Surface>
          {getTable()}
          {canEditGroups && showAdd && (
            <Box id="add-group-bar" data-testid="add-group-bar" sx={{ borderTop: 1, borderColor: "divider", pt: 3, mt: 3 }}>
              <GroupAdd updatedFunction={handleAddUpdated} tags="standard" />
            </Box>
          )}
        </Surface>
      </PageContainer>
    </>
  );
};

export default GroupsPage;
