import React, { memo, useCallback, useMemo } from "react";
import { Link } from "react-router-dom";
import { Loading, UserHelper, ApiHelper, Permissions, type ChurchInterface, Locale } from "@churchapps/apphelper";
import { type RoleInterface, type RolePermissionInterface } from "@churchapps/helpers";
import { Box, Button, Chip, Divider, Menu, MenuItem, Table, TableBody, TableCell, TableHead, TableRow } from "@mui/material";
import { Add as AddIcon, ArrowDropDown as ArrowDropDownIcon, Groups as GroupsIcon, Lock as LockIcon } from "@mui/icons-material";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ErrorState, TextAction, tableScrollSx } from "../../components/ui";
import { useConfirmDelete } from "../../hooks";
import { SettingsPanel } from "./SettingsPanel";

/** A ready-made role offered in the Add Role menu. */
interface PredefinedRole {
  name: string;
  description: string;
  permissions: { api: string; contentType: string; action: string }[];
}

type RoleWithCount = RoleInterface & { memberCount?: number };

interface Props {
  selectRoleId: (id: string) => void;
  selectedRoleId: string;
  church: ChurchInterface | null;
}

export const Roles = memo(({ selectRoleId, selectedRoleId, church }: Props) => {

  const roles = useQuery<RoleWithCount[]>({
    queryKey: [`/roles/church/${church?.id}`, "MembershipApi"],
    enabled: !!church?.id && selectedRoleId === "notset"
  });

  const sortedRoles = useMemo(() => [...(roles.data || [])].sort((a, b) => ((a.name || "") > (b.name || "") ? 1 : -1)), [roles.data]);

  const canEdit = useMemo(
    () => UserHelper.checkAccess(Permissions.membershipApi.roles.edit) && UserHelper.checkAccess(Permissions.membershipApi.people.view),
    []
  );

  const rows = useMemo(() => {
    const result: JSX.Element[] = [];

    if (UserHelper.checkAccess(Permissions.membershipApi.roles.edit)) {
      result.push(
        <TableRow key="everyone">
          <TableCell>
            <GroupsIcon fontSize="small" sx={{ verticalAlign: "middle", mr: "3px" }} /> <Link to={`/settings/role/everyone`} style={{ color: "var(--link)", fontWeight: 500 }}>({Locale.label("settings.roles.everyone")})</Link>
          </TableCell>
          <TableCell align="center" sx={{ color: "text.secondary" }}>{Locale.label("settings.roles.allUsers")}</TableCell>
          <TableCell></TableCell>
        </TableRow>
      );
    }

    sortedRoles.forEach((role) => {
      const editLink = canEdit ? (
        <TextAction small onClick={() => { selectRoleId(role.id || ""); }} aria-label={Locale.label("common.edit") + " " + (role.name || "")} data-testid="edit-role-button">{Locale.label("common.edit")}</TextAction>
      ) : null;
      const memberCount = role.memberCount ?? 0;
      result.push(
        <TableRow key={role.id}>
          <TableCell>
            <LockIcon fontSize="small" sx={{ verticalAlign: "middle", mr: "3px" }} /> <Link to={`/settings/role/${role.id}`} style={{ color: "var(--link)", fontWeight: 500 }}>{role.name}</Link>
          </TableCell>
          <TableCell align="center">
            <Chip size="small" label={memberCount} color={memberCount > 0 ? "primary" : "default"} variant={memberCount > 0 ? "filled" : "outlined"} data-testid="role-member-count" />
          </TableCell>
          <TableCell align="right" className="rowActions">{editLink}</TableCell>
        </TableRow>
      );
    });

    return result;
  }, [sortedRoles, canEdit, selectRoleId]);

  if (roles.isLoading) return <Loading />;
  if (roles.isLoadingError) return <ErrorState onRetry={() => roles.refetch()} />;

  return (
    <>
      <SettingsPanel id="rolesBox" headerText={Locale.label("settings.roles.roles")} help="docs/b1-admin/settings/roles-permissions">
        <Box sx={tableScrollSx} role="region" aria-label={Locale.label("settings.roles.roles")} tabIndex={0}>
          <Table id="roleMemberTable">
            <TableHead>
              <TableRow>
                <TableCell>{Locale.label("common.name")}</TableCell>
                <TableCell align="center">{Locale.label("settings.roles.members")}</TableCell>
                <TableCell align="right"><span className="sr-only">{Locale.label("common.actions")}</span></TableCell>
              </TableRow>
            </TableHead>
            <TableBody>{rows}</TableBody>
          </Table>
        </Box>
      </SettingsPanel>
    </>
  );
});

interface AddRoleProps {
  churchId: string;
  onAddCustom: () => void;
}

export const AddRoleMenu: React.FC<AddRoleProps> = ({ churchId, onAddCustom }) => {
  const [anchorEl, setAnchorEl] = React.useState<Element | null>(null);
  const open = Boolean(anchorEl);
  const queryClient = useQueryClient();
  const { confirm, ConfirmDialogElement } = useConfirmDelete();

  const handleClick = useCallback((e: React.MouseEvent) => {
    setAnchorEl(e.currentTarget);
  }, []);

  const handleClose = useCallback(() => {
    setAnchorEl(null);
  }, []);

  const predefined = useMemo(
    () => [
      {
        name: Locale.label("settings.roles.acc"),
        description: Locale.label("settings.roles.accDesc"),
        permissions: [
          Permissions.membershipApi.people.view,
          Permissions.membershipApi.people.edit,
          Permissions.givingApi.donations.edit,
          Permissions.givingApi.donations.view,
          Permissions.givingApi.donations.viewSummary,
          Permissions.givingApi.settings.edit
        ]
      },
      {
        name: Locale.label("settings.roles.churchStaff"),
        description: Locale.label("settings.roles.canEdit") + "B1.church," + Locale.label("settings.roles.churchDesc"),
        permissions: [
          Permissions.membershipApi.people.view,
          Permissions.membershipApi.people.edit,
          Permissions.membershipApi.groups.edit,
          Permissions.membershipApi.groupMembers.view,
          Permissions.membershipApi.groupMembers.edit,
          Permissions.membershipApi.forms.edit,
          Permissions.membershipApi.forms.admin,
          Permissions.attendanceApi.attendance.edit,
          Permissions.attendanceApi.attendance.view,
          Permissions.attendanceApi.services.edit
        ]
      },
      {
        name: Locale.label("settings.roles.contAdmin"),
        description: Locale.label("settings.roles.contAdminDesc"),
        permissions: [Permissions.contentApi.chat.host, Permissions.contentApi.content.edit, Permissions.contentApi.streamingServices.edit]
      },
      {
        name: Locale.label("settings.roles.lesAdmin"),
        description: Locale.label("settings.roles.lesAdminDesc") + "Lessons.church.",
        permissions: [{ api: "LessonsApi", contentType: "Schedules", action: "Edit" }]
      }
    ],
    []
  );

  const addRole = useCallback(
    async (role: PredefinedRole) => {
      handleClose();
      if (await confirm(Locale.label("settings.roles.roleCreate") + role.name + Locale.label("settings.roles.itMsg") + role.description.toLowerCase(), { destructive: false, confirmLabel: Locale.label("common.confirm", "Confirm") })) {
        const rolesData = await ApiHelper.post("/roles", [{ name: role.name }], "MembershipApi");
        const r = rolesData[0];
        const perms: RolePermissionInterface[] = [];
        role.permissions.forEach((p) => {
          perms.push({
            roleId: r.id,
            apiName: p.api,
            contentType: p.contentType,
            action: p.action
          });
        });
        await ApiHelper.post("/rolepermissions/", perms, "MembershipApi");
        queryClient.invalidateQueries({ queryKey: [`/roles/church/${churchId}`, "MembershipApi"] });
      }
    },
    [handleClose, queryClient, churchId, confirm]
  );

  const handleAddCustomRole = useCallback(() => {
    handleClose();
    onAddCustom();
  }, [handleClose, onAddCustom]);

  if (!UserHelper.checkAccess(Permissions.membershipApi.roles.edit)) return null;

  return (
    <>
      {ConfirmDialogElement}
      <Button
        variant="contained"
        startIcon={<AddIcon />}
        endIcon={<ArrowDropDownIcon />}
        id="addBtnGroup"
        data-cy="add-button"
        aria-controls={open ? "add-menu" : undefined}
        aria-expanded={open ? "true" : undefined}
        aria-haspopup="true"
        onClick={handleClick}
        data-testid="add-role-button">
        {Locale.label("settings.roles.addRole", "Add role")}
      </Button>
      <Menu id="add-menu" MenuListProps={{ "aria-labelledby": "addBtnGroup" }} anchorEl={anchorEl} open={open} onClose={handleClose}>
        <MenuItem data-cy="add-campus" onClick={handleAddCustomRole} data-testid="add-custom-role-menu-item" aria-label={Locale.label("settings.roles.addCustomRoleAria")}>
          <LockIcon fontSize="small" sx={{ mr: "3px" }} /> {Locale.label("settings.roles.custAdd")}
        </MenuItem>
        <Divider />
        {predefined.map((role) => (
          <MenuItem
            key={role.name}
            onClick={() => {
              addRole(role);
            }}
            title={role.description}
            data-testid={`add-predefined-role-${role.name.toLowerCase().replace(/\s+/g, "-")}`}
            aria-label={Locale.label("settings.roles.addPredefinedRoleAria").replace("{name}", role.name)}>
            <LockIcon fontSize="small" sx={{ mr: "3px" }} /> {Locale.label("common.add")} "<strong>{role.name}</strong>" {Locale.label("settings.roles.role")}
          </MenuItem>
        ))}
      </Menu>
    </>
  );
};

