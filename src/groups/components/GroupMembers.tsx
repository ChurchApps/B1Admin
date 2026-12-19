import React, { useState, memo, useMemo, useCallback, useRef } from "react";
import {
  type GroupInterface,
  type GroupJoinRequestInterface,
  type GroupMemberInterface,
  type PersonInterface
} from "@churchapps/helpers";
import { PendingJoinRequests } from "./PendingJoinRequests";
import {
  ApiHelper,
  DisplayBox,
  ErrorMessages,
  UserHelper,
  Permissions,
  ArrayHelper,
  Locale,
  PersonAvatar
} from "@churchapps/apphelper";
import { useQuery } from "@tanstack/react-query";
import { Link as RouterLink } from "react-router-dom";
import { canRecordAttendance } from "../../helpers";
import { withBase } from "../../helpers/basePath";
import {
  Alert,
  Box,
  Button,
  Divider,
  FormControl,
  InputLabel,
  Link,
  Menu,
  MenuItem,
  Select,
  Skeleton,
  Snackbar,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TableSortLabel,
  TextField,
  Typography
} from "@mui/material";
import {
  AutoAwesome as AutoAwesomeIcon,
  Close as CloseIcon,
  EditNote as EditNoteIcon,
  Groups as GroupsIcon,
  PersonRemove as PersonRemoveIcon,
  Print as PrintIcon,
  Send as SendIcon,
  Star as StarIcon,
  StarBorder as StarBorderIcon
} from "@mui/icons-material";
import { SendInviteDialog } from "../../components";
import { EmptyState } from "../../components/ui/EmptyState";
import { AppIconButton } from "../../components/ui/AppIconButton";
import { ExportButton, StatusBadge } from "../../components/ui";
import { useConfirmDelete } from "../../hooks";
import { useCanPrintRoster } from "../../helpers";
import { useSortableData } from "../../hooks/useSortableData";
import { CustomCell, TableColumnsButton, useCustomizations, useTableCustomization } from "../../customizations";

// On a phone the avatar column gives way so the leader and remove buttons stay on screen.
const avatarCellSx = { width: 56, display: { xs: "none", sm: "table-cell" } };
const roleCellSx = { width: { xs: "auto", sm: 120 } };
const actionsCellSx = { width: 110, whiteSpace: "nowrap" };

// Rows are group members; custom values for this table are keyed by the groupMember id.
const memberRowId = (gm: GroupMemberInterface) => gm.id;
const memberSort: Record<string, (a: GroupMemberInterface, b: GroupMemberInterface) => number> = {
  name: (a, b) => (a.person?.name?.display || "").localeCompare(b.person?.name?.display || ""),
  leader: (a, b) => Number(!!a.leader) - Number(!!b.leader),
  email: (a, b) => (a.person?.contactInfo?.email || "").localeCompare(b.person?.contactInfo?.email || ""),
  phone: (a, b) => (a.person?.contactInfo?.mobilePhone || "").localeCompare(b.person?.contactInfo?.mobilePhone || "")
};

interface Props {
  group: GroupInterface;
  addedPerson?: PersonInterface;
  addedCallback?: () => void;
}

export const GroupMembers: React.FC<Props> = memo((props) => {
  const [show, setShow] = useState<boolean>(false);
  const [showTemplates, setShowTemplates] = useState<boolean>(false);
  const [selectedTemplate, setSelectedTemplate] = useState<string>("");
  const [message, setMessage] = useState<string>("");
  const [count, setCount] = useState<number>(0);
  const [showInviteDialog, setShowInviteDialog] = useState<boolean>(false);
  const [sending, setSending] = useState<boolean>(false);
  const [sendErrors, setSendErrors] = useState<string[]>([]);
  const [sendSuccess, setSendSuccess] = useState<boolean>(false);
  const [printAnchor, setPrintAnchor] = useState<HTMLElement | null>(null);
  const { confirm, ConfirmDialogElement } = useConfirmDelete();
  const canPrintRoster = useCanPrintRoster(props.group?.id);

  const canView = useMemo(() => UserHelper.checkAccess(Permissions.membershipApi.groupMembers.view), []);
  const canOpenProfile = useMemo(() => UserHelper.checkAccess(Permissions.membershipApi.people.view), []);
  const canViewRoster = canView || canRecordAttendance();

  const groupMembers = useQuery<GroupMemberInterface[]>({
    queryKey: [`/groupmembers?groupId=${props.group?.id}`, "MembershipApi"],
    placeholderData: [],
    enabled: !!props.group?.id && canViewRoster
  });

  const pendingRequests = useQuery<GroupJoinRequestInterface[]>({
    queryKey: [`/groupjoinrequests/group/${props.group?.id}`, "MembershipApi"],
    placeholderData: [],
    enabled: !!props.group?.id && canView
  });

  const handleRemove = useCallback(
    async (member: GroupMemberInterface) => {
      const name = member.person?.name?.display || Locale.label("groups.groupMembers.unknown");
      if (!(await confirm(Locale.label("groups.groupMembers.removeConfirm").replace("{name}", name)))) return;
      ApiHelper.delete("/groupmembers/" + member.id, "MembershipApi").then(() => {
        groupMembers.refetch();
      });
    },
    [groupMembers, confirm]
  );

  const handleToggleLeader = useCallback(
    (member: GroupMemberInterface) => {
      // Don't mutate the cached object — React Query's structural sharing
      // would then see the refetched data as unchanged and skip the re-render.
      const updated = { ...member, leader: !member.leader };
      ApiHelper.post("/groupmembers", [updated], "MembershipApi").then(() => {
        groupMembers.refetch();
      });
    },
    [groupMembers]
  );

  const members = groupMembers.data || [];

  const getMemberByPersonId = useCallback(
    (personId: string) => {
      let result = null;
      for (let i = 0; i < members.length; i++) if (members[i].personId === personId) result = members[i];
      return result;
    },
    [members]
  );

  const addedPersonIdRef = useRef<string>(null);

  const handleAdd = useCallback(async () => {
    const person = props.addedPerson;
    if (!person) return;
    if (addedPersonIdRef.current === person.id) return;
    if (getMemberByPersonId(person.id!) === null) {
      addedPersonIdRef.current = person.id!;
      const gm = { groupId: props.group.id, personId: person.id, person } as GroupMemberInterface;
      try {
        await ApiHelper.post("/groupmembers", [gm], "MembershipApi");
      } catch {
        addedPersonIdRef.current = null;
        setSendErrors([Locale.label("common.saveError")]);
        props.addedCallback?.();
        return;
      }
      groupMembers.refetch();
      if (person.contactInfo?.email) {
        setShowInviteDialog(true);
      } else {
        props.addedCallback?.();
      }
    }
  }, [props, getMemberByPersonId, groupMembers]);

  const canEdit = useMemo(() => UserHelper.checkAccess(Permissions.membershipApi.groupMembers.edit), []);

  // Church table customization. Email and phone are opt-in built-ins: they exist only when the church lists them.
  const { merged } = useCustomizations();
  const listedIds = (merged.tables["group.members"]?.columns || []).map((c) => c?.id);
  const showEmail = listedIds.includes("email");
  const showPhone = listedIds.includes("phone");
  const tc = useTableCustomization({
    tableId: "group.members",
    entityType: "groupMember",
    builtInColumns: [
      { id: "photo", label: Locale.label("groups.groupMembers.photo", "Photo") },
      { id: "name", label: Locale.label("common.name"), bind: "groupMember.person.name.display", sortable: true },
      { id: "leader", label: Locale.label("groups.groupMembers.role"), bind: "groupMember.leader", sortable: true },
      ...(showEmail ? [{ id: "email", label: Locale.label("common.email", "Email"), bind: "groupMember.person.contactInfo.email", sortable: true }] : []),
      ...(showPhone ? [{ id: "phone", label: Locale.label("groups.groupMembers.phone", "Phone"), bind: "groupMember.person.contactInfo.mobilePhone", sortable: true }] : []),
      { id: "actions", label: "" }
    ],
    rows: members,
    getRowId: memberRowId
  });
  const comparators = useMemo(() => ({ ...memberSort, ...tc.comparators }), [tc.comparators]);
  const { sorted: sortedMembers, sortBy, sortDirection, handleSort } = useSortableData(members, tc.defaultSort?.column || "", tc.defaultSort?.direction || "asc", comparators);

  const tableRows = useMemo(() => {
    const rows: JSX.Element[] = [];

    for (let i = 0; i < sortedMembers.length; i++) {
      const gm = sortedMembers[i];
      const personName = gm.person?.name?.display || Locale.label("groups.groupMembers.unknown");

      const roleCell = gm.leader ? <StatusBadge tone="warning"><StarIcon sx={{ fontSize: 14 }} />{Locale.label("groups.groupMembers.leader")}</StatusBadge> : null;

      let leaderToggle: JSX.Element | null = null;
      if (canEdit) {
        leaderToggle = gm.leader ? (
          <AppIconButton
            label={Locale.label("groups.groupMembers.removeLeaderAccess")}
            icon={<StarIcon />}
            onClick={() => handleToggleLeader(gm)}
            data-testid={`remove-leader-button-${gm.id}`}
            sx={{ color: "warning.main" }}
          />
        ) : (
          <AppIconButton
            label={Locale.label("groups.groupMembers.makeLeader")}
            icon={<StarBorderIcon />}
            onClick={() => handleToggleLeader(gm)}
            data-testid={`promote-leader-button-${gm.id}`}
            sx={{ color: "text.secondary", "&:hover": { color: "warning.main" } }}
          />
        );
      }

      const removeButton = canEdit ? (
        <AppIconButton
          intent="remove"
          label={Locale.label("common.remove")}
          icon={<PersonRemoveIcon />}
          onClick={() => handleRemove(gm)}
          data-testid={`remove-member-button-${gm.id}`}
        />
      ) : null;

      const builtInCell = (id: string) => {
        switch (id) {
          case "photo":
            return (
              <TableCell key={id} sx={avatarCellSx}>
                <PersonAvatar person={gm.person as PersonInterface} size="small" />
              </TableCell>
            );
          case "name":
            return (
              <TableCell key={id} sx={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                {canOpenProfile ? (
                  <Link component={RouterLink} to={"/people/" + gm.personId} underline="hover" sx={{ fontWeight: 600 }}>
                    {personName}
                  </Link>
                ) : (
                  <Box component="span" sx={{ fontWeight: 600 }}>{personName}</Box>
                )}
              </TableCell>
            );
          case "leader":
            return <TableCell key={id} sx={roleCellSx}>{roleCell}</TableCell>;
          case "email": {
            const email = gm.person?.contactInfo?.email;
            return <TableCell key={id}>{email && <Link href={"mailto:" + email} underline="hover">{email}</Link>}</TableCell>;
          }
          case "phone": {
            const phone = gm.person?.contactInfo?.mobilePhone;
            return <TableCell key={id} sx={{ whiteSpace: "nowrap" }}>{phone && <Link href={"tel:" + phone.replace(/[^0-9+]/g, "")} underline="hover">{phone}</Link>}</TableCell>;
          }
          case "actions":
            return (
              <TableCell key={id} align="right" className="rowActions" sx={actionsCellSx}>
                {canEdit && (
                  <Stack
                    direction="row"
                    spacing={0.25}
                    justifyContent="flex-end"
                    alignItems="center"
                    divider={
                      <Divider
                        orientation="vertical"
                        flexItem
                        sx={{ height: 16, alignSelf: "center", borderColor: "divider", opacity: 0.6 }}
                      />
                    }>
                    {leaderToggle}
                    {removeButton}
                  </Stack>
                )}
              </TableCell>
            );
          default:
            return <TableCell key={id} />;
        }
      };

      rows.push(
        <TableRow key={gm.id}>
          {tc.columns.map((c) => (c.builtIn ? builtInCell(c.id) : <CustomCell key={c.id} tc={tc} row={gm} col={c} />))}
          {tc.rowActions.length > 0 && <TableCell align="right">{tc.renderRowActions(gm)}</TableCell>}
        </TableRow>
      );
    }
    return rows;
  }, [sortedMembers, canEdit, canOpenProfile, handleToggleLeader, handleRemove, tc]);

  const tableHeader = useMemo(() => {
    if (members.length === 0) return null;
    // Sorting is offered only when the church customizes this table.
    const label = (key: string, text: React.ReactNode, sortable?: boolean) => (tc.active && sortable
      ? <TableSortLabel active={sortBy === key} direction={sortBy === key ? sortDirection : "asc"} onClick={() => handleSort(key)}>{text}</TableSortLabel>
      : text);
    const builtInHeader = (id: string, text: string, sortable?: boolean) => {
      switch (id) {
        case "photo": return <TableCell key={id} sx={avatarCellSx} />;
        case "name": return <TableCell key={id}>{label(id, text, sortable)}</TableCell>;
        case "leader": return <TableCell key={id} sx={roleCellSx}>{label(id, text, sortable)}</TableCell>;
        case "actions": return <TableCell key={id} sx={{ width: 110, textAlign: "right" }} />;
        default: return <TableCell key={id}>{label(id, text, sortable)}</TableCell>;
      }
    };
    return (
      <TableRow>
        {tc.columns.map((c) => (c.builtIn
          ? builtInHeader(c.id, c.label, c.sortable)
          : <TableCell key={c.id} align={c.align} sx={{ minWidth: c.width }}>{label(c.id, c.label, c.sortable !== false)}</TableCell>))}
        {tc.rowActions.length > 0 && <TableCell />}
      </TableRow>
    );
  }, [members.length, tc, sortBy, sortDirection, handleSort]);

  const handleTemplateMessage = (templateType: string) => {
    let newMessage = "";
    if (templateType !== "") {
      switch (templateType) {
        case "welcome_volunteers": newMessage = Locale.label("groups.groupMembers.templates.welcome_volunteers.message"); break;
        default: newMessage = ""; break;
      }
    }
    setMessage(newMessage);
  };

  const exportData = members.map((gm) => {
    const { person, ...rest } = gm;
    const { contactInfo, name, ...personRest } = person || {};

    return {
      ...rest,
      ...personRest,

      personIdValue: person?.id,
      personName: name?.display,

      personEmail: contactInfo?.email,
      personHomePhone: contactInfo?.homePhone,
      personMobilePhone: contactInfo?.mobilePhone,
      personWorkPhone: contactInfo?.workPhone,
      personAddress1: contactInfo?.address1,
      personAddress2: contactInfo?.address2,
      personCity: contactInfo?.city,
      personState: contactInfo?.state,
      personZip: contactInfo?.zip
    } as Record<string, unknown>;
  });
  // Custom columns export under their own headers.
  const exportHeaders = tc.getExportHeaders();
  if (exportHeaders.length) {
    const customRows = tc.getExportData(members.map(() => ({})), members);
    exportData.forEach((row, i) => exportHeaders.forEach((h) => { row[h.label] = customRows[i]?.[h.key] ?? ""; }));
  }

  const openPrint = (extra: string) => {
    setPrintAnchor(null);
    window.open(withBase("/groups/print-roster?groupId=" + props.group.id + "&autoprint=1" + extra), "_blank");
  };

  const getEditContent = () => (
    <Stack direction="row" spacing={1} alignItems="center" display="inline-flex">
      {UserHelper.checkAccess(Permissions.membershipApi.groupMembers.edit) && (
        <AppIconButton label={Locale.label("groups.groupMembers.sendMemMsg")} icon={<EditNoteIcon />} tone="card" onClick={() => { setCount(0); setShow(!show); }} data-testid="send-message-button" />
      )}
      {canPrintRoster && (
        <>
          <AppIconButton label={Locale.label("groups.printRoster.print")} icon={<PrintIcon />} tone="card" onClick={(e: React.MouseEvent<HTMLElement>) => setPrintAnchor(e.currentTarget)} data-testid="print-roster-button" />
          <Menu anchorEl={printAnchor} open={!!printAnchor} onClose={() => setPrintAnchor(null)}>
            <MenuItem onClick={() => openPrint("")} data-testid="print-attendance-sheet">{Locale.label("groups.printRoster.attendanceSheet")}</MenuItem>
            <MenuItem onClick={() => openPrint("&layout=contacts")} data-testid="print-contact-roster">{Locale.label("groups.printRoster.contactRoster")}</MenuItem>
          </Menu>
        </>
      )}
      {tc.active && <TableColumnsButton tableId="group.members" columns={tc.pickerColumns} isColumnVisible={tc.isColumnVisible} setColumnVisible={tc.setColumnVisible} resetToChurchDefault={tc.resetToChurchDefault} hasUserOverrides={tc.hasUserOverrides} lockedIds={["name"]} />}
      <ExportButton data={exportData} filename="groupmembers.csv" text={Locale.label("groups.groupsPage.export")} />
    </Stack>
  );

  const handleSend = async () => {
    const peopleIds = ArrayHelper.getIds(members, "personId");
    const ids = peopleIds.filter((id) => id !== UserHelper.person.id); //remove the one that is sending the message.
    const data: { peopleIds: string[]; contentType: string; contentId?: string; message: string } = {
      peopleIds: ids,
      contentType: "groupMessage",
      contentId: props.group.id,
      message: `Message from ${UserHelper.person.name.first}: ${message}`
    };
    await ApiHelper.post("/notifications/create", data, "MessagingApi");
  };

  // Query automatically refetches when props.group.id changes

  React.useEffect(() => {
    if (props.addedPerson?.id !== undefined) {
      handleAdd();
    } else addedPersonIdRef.current = null;
  }, [props.addedPerson, handleAdd]);

  const renderSkeleton = () => (
    <Box sx={{ border: 1, borderColor: "divider", borderRadius: "var(--b1-radius-panel)", overflow: "hidden" }}>
      <Stack divider={<Divider />}>
        {[0, 1, 2].map((i) => (
          <Stack
            key={i}
            direction="row"
            spacing={2}
            alignItems="center"
            sx={{ px: 2, py: 1.75 }}>
            <Skeleton variant="circular" width={32} height={32} />
            <Skeleton variant="text" width={120 + i * 30} height={18} />
            <Box sx={{ flex: 1 }} />
            {i % 2 === 0 && <Skeleton variant="rounded" width={72} height={22} />}
            <Skeleton variant="circular" width={28} height={28} />
            <Skeleton variant="circular" width={28} height={28} />
          </Stack>
        ))}
      </Stack>
    </Box>
  );

  const renderTable = () => (
    <Box sx={{ border: 1, borderColor: "divider", borderRadius: "var(--b1-radius-panel)", overflowX: "auto" }}>
      <Table id="groupMemberTable" sx={{ width: "100%", tableLayout: "fixed" }}>
        <TableHead>{tableHeader}</TableHead>
        <TableBody>{tableRows}</TableBody>
      </Table>
    </Box>
  );

  const getTable = () => {
    if (groupMembers.isLoading) return renderSkeleton();
    if (members.length === 0) {
      return (
        <EmptyState
          variant="card"
          icon={<GroupsIcon />}
          title={Locale.label("groups.groupMembers.noMemTitle")}
          description={Locale.label("groups.groupMembers.noMemDesc")}
        />
      );
    }
    return renderTable();
  };

  const memberCount = members.length;
  const leaderCount = members.filter((m) => m.leader).length;
  const showCounts = !groupMembers.isLoading && memberCount > 0;

  const closeComposer = () => {
    setShow(false);
    setMessage("");
    setCount(0);
    setShowTemplates(false);
    setSelectedTemplate("");
  };

  const onSend = async () => {
    setSending(true);
    setSendErrors([]);
    try {
      await handleSend();
      closeComposer();
      setSendSuccess(true);
    } catch {
      setSendErrors([Locale.label("common.saveError")]);
    } finally {
      setSending(false);
    }
  };

  const composer = show && (
    <Box sx={{ p: 2, mt: 0.5, mb: 3, border: 1, borderColor: "divider", borderRadius: "var(--b1-radius-panel)", bgcolor: "var(--b1-canvas)" }}>
      <Stack spacing={2}>
        <Stack direction="row" alignItems="center" justifyContent="space-between">
          <Typography
            variant="subtitle2"
            sx={{ fontWeight: 600 }}>
            {Locale.label("groups.groupMembers.sendMemMsg")}
          </Typography>
          <AppIconButton label={Locale.label("common.close")} icon={<CloseIcon />} onClick={closeComposer} />
        </Stack>

        {showTemplates ? (
          <FormControl size="small" sx={{ alignSelf: "flex-start", minWidth: 240 }}>
            <InputLabel id="message_templates">{Locale.label("groups.groupMembers.templates.templates")}</InputLabel>
            <Select
              name="templates"
              labelId="message_templates"
              label={Locale.label("groups.groupMembers.templates.templates")}
              value={selectedTemplate}
              onChange={(e) => {
                setSelectedTemplate(e.target.value);
                handleTemplateMessage(e.target.value);
              }}>
              <MenuItem value="">{Locale.label("groups.groupMembers.templates.none")}</MenuItem>
              <MenuItem value="welcome_volunteers">{Locale.label("groups.groupMembers.templates.welcome_volunteers.heading")}</MenuItem>
            </Select>
          </FormControl>
        ) : (
          <Button
            size="small"
            variant="text"
            startIcon={<AutoAwesomeIcon sx={{ fontSize: 16 }} />}
            onClick={() => setShowTemplates(true)}
            sx={{ alignSelf: "flex-start" }}>
            {Locale.label("groups.groupMembers.showTemplates")}
          </Button>
        )}

        <TextField
          fullWidth
          multiline
          minRows={3}
          maxRows={8}
          placeholder={Locale.label("groups.groupMembers.messagePlaceholder")}
          value={message}
          onChange={(e) => {
            setCount(e.target.value.length);
            setMessage(e.target.value);
          }}
          helperText={
            selectedTemplate ? " " : (
              <Box
                component="span"
                sx={{
                  display: "block",
                  textAlign: "right",
                  fontVariantNumeric: "tabular-nums",
                  color: count >= 120 ? "warning.main" : "text.secondary",
                  fontWeight: count >= 120 ? 600 : 400
                }}>
                {count} / 140
              </Box>
            )
          }
          slotProps={{
            htmlInput: { maxLength: selectedTemplate ? undefined : 140 },
            formHelperText: { component: "div", sx: { m: 0, mt: 0.5 } }
          }}
          sx={{ "& .MuiOutlinedInput-root": { bgcolor: "background.paper" } }}
        />

        <Stack direction="row" spacing={1} justifyContent="flex-end">
          <Button
            size="small"
            variant="outlined"
            onClick={closeComposer}>
            {Locale.label("common.cancel")}
          </Button>
          <Button
            size="small"
            variant="contained"
            disableElevation
            endIcon={<SendIcon fontSize="small" />}
            disabled={!message.trim() || sending}
            onClick={onSend}>
            {Locale.label("groups.groupMembers.send")}
          </Button>
        </Stack>
      </Stack>
    </Box>
  );

  return (
    <DisplayBox id="groupMembersBox" data-cy="group-members-tab" headerText={Locale.label("groups.groupMembers.groupMem")} headerIcon="group" editContent={getEditContent()} help="docs/b1-admin/groups/">
      {showCounts && (
        <Stack
          direction="row"
          spacing={1.25}
          alignItems="center"
          sx={{ mt: -0.5, mb: 2, color: "text.secondary" }}>
          <Typography variant="body2" sx={{ fontVariantNumeric: "tabular-nums" }}>
            <Box component="span" sx={{ fontWeight: 600, color: "text.primary" }}>{memberCount}</Box>{" "}
            {memberCount === 1 ? Locale.label("groups.groupMembers.member") : Locale.label("groups.groupMembers.members")}
          </Typography>
          {leaderCount > 0 && (
            <>
              <Box sx={{ width: 3, height: 3, borderRadius: "50%", bgcolor: "text.disabled" }} />
              <Stack direction="row" alignItems="center" spacing={0.5}>
                <StarIcon sx={{ fontSize: 14, color: "warning.main" }} />
                <Typography variant="body2" sx={{ fontVariantNumeric: "tabular-nums" }}>
                  <Box component="span" sx={{ fontWeight: 600, color: "text.primary" }}>{leaderCount}</Box>{" "}
                  {leaderCount === 1 ? Locale.label("groups.groupMembers.leaderLower") : Locale.label("groups.groupMembers.leadersLower")}
                </Typography>
              </Stack>
            </>
          )}
        </Stack>
      )}
      {composer}
      <PendingJoinRequests
        requests={pendingRequests.data || []}
        onChanged={() => { pendingRequests.refetch(); groupMembers.refetch(); }}
      />
      {getTable()}
      {showInviteDialog && props.addedPerson && (
        <SendInviteDialog
          open={showInviteDialog}
          personName={props.addedPerson.name?.display || `${props.addedPerson.name?.first || ""} ${props.addedPerson.name?.last || ""}`.trim()}
          personEmail={props.addedPerson.contactInfo.email || ""}
          contextName={props.group.name || ""}
          onClose={() => { setShowInviteDialog(false); props.addedCallback?.(); }}
        />
      )}
      {ConfirmDialogElement}
      <ErrorMessages errors={sendErrors} />
      <Snackbar open={sendSuccess} autoHideDuration={4000} onClose={() => setSendSuccess(false)} anchorOrigin={{ vertical: "bottom", horizontal: "center" }}>
        <Alert severity="success" variant="filled" onClose={() => setSendSuccess(false)}>{Locale.label("groups.groupMembers.messageSent")}</Alert>
      </Snackbar>
    </DisplayBox>
  );
});
