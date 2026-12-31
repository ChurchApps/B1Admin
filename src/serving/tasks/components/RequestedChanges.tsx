import React from "react";
import { useNavigate } from "react-router-dom";
import { ApiHelper, Locale, type PersonInterface } from "@churchapps/apphelper";
import { type TaskInterface } from "@churchapps/helpers";
import { Alert, Table, TableBody, TableCell, TableHead, TableRow, Typography, Stack, Box, Button, Avatar } from "@mui/material";
import { CountChip, StatusBadge, Surface, tableScrollSx } from "../../../components/ui";
import {
  AssignmentReturn as ChangesIcon,
  CheckCircle as ApplyIcon,
  Person as PersonIcon,
  Email as EmailIcon,
  Phone as PhoneIcon,
  Home as AddressIcon,
  Cake as BirthdayIcon,
  Favorite as AnniversaryIcon,
  FamilyRestroom as FamilyIcon,
  Tune as CustomFieldIcon
} from "@mui/icons-material";

interface Props {
  task: TaskInterface;
}

interface FamilyMemberRequest { first?: string; last?: string; prefix?: string; mobilePhone?: string; email?: string; photo?: string; householdRole?: string }

// Older requests carry just the first name; newer ones a JSON object with the other fields.
const parseFamilyMember = (value: string): FamilyMemberRequest => {
  try {
    const parsed = JSON.parse(value);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) return parsed;
  } catch { /* plain first name */ }
  return { first: value };
};

const describeFamilyMember = (m: FamilyMemberRequest) => {
  const name = [m.prefix, m.first, m.last].filter(Boolean).join(" ");
  return [name, m.householdRole, m.mobilePhone, m.email].filter(Boolean).join(" · ");
};

// A change to one of the church's custom fields is named "custom.<field key>"; its value is the text that gets stored.
const CUSTOM_PREFIX = "custom.";
const isCustomField = (field: string) => field.startsWith(CUSTOM_PREFIX);

const describeCustomValue = (value: string) => {
  if (value === "true") return Locale.label("common.yes");
  if (value === "false") return Locale.label("common.no");
  try {
    const parsed = JSON.parse(value);
    if (Array.isArray(parsed)) return parsed.join(", ");
  } catch { /* plain text */ }
  return value;
};

const apiErrorMessage = (e: unknown) => {
  try { return JSON.parse((e as Error)?.message || "").error as string || ""; } catch { return ""; }
};

export const RequestedChanges = (props: Props) => {
  const requestedChanges: { field: string; label: string; value: string }[] = React.useMemo(() => {
    try {
      const parsed = JSON.parse(props.task?.data || "[]");
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }, [props.task?.data]);
  const [applying, setApplying] = React.useState(false);
  const [error, setError] = React.useState("");
  // A household adult can request changes for a child, so the requester is not always the person being changed.
  const submittedForSomeoneElse = props.task.createdByType === "person" && !!props.task.createdById && props.task.createdById !== props.task.associatedWithId;
  const navigate = useNavigate();

  const getFieldIcon = (field: string) => {
    if (isCustomField(field)) return <CustomFieldIcon />;
    if (field.includes("name")) return <PersonIcon />;
    if (field.includes("email")) return <EmailIcon />;
    if (field.includes("Phone")) return <PhoneIcon />;
    if (field.includes("address") || field.includes("city") || field.includes("state") || field.includes("zip")) {
      return <AddressIcon />;
    }
    if (field === "birthDate") return <BirthdayIcon />;
    if (field === "anniversary") return <AnniversaryIcon />;
    if (field === "familyMember") return <FamilyIcon />;
    return <ChangesIcon />;
  };

  const getRows = () => {
    const rows: JSX.Element[] = [];
    requestedChanges?.forEach((ch, i) => {
      let val: React.ReactNode = ch.value;
      if (isCustomField(ch.field)) {
        val = describeCustomValue(ch.value);
      } else if (ch.field === "photo" && !ch.value) {
        val = <Typography variant="body2" data-testid="requested-change-remove-photo">{Locale.label("tasks.requestedChanges.removePhoto")}</Typography>;
      } else if (ch.field === "photo") {
        val = (
          <Avatar
            src={ch.value}
            sx={{ width: 48, height: 48 }}
            alt={Locale.label("tasks.requestedChanges.newProfile")}
          />
        );
      } else if (ch.field === "familyMember") {
        const m = parseFamilyMember(ch.value);
        val = (
          <Stack direction="row" alignItems="center" spacing={1} component="span">
            {m.photo && <Avatar src={m.photo} sx={{ width: 48, height: 48 }} alt={Locale.label("tasks.requestedChanges.newProfile")} data-testid="family-member-photo" />}
            <span>{describeFamilyMember(m)}</span>
          </Stack>
        );
      }
      rows.push(
        <TableRow key={i}>
          <TableCell>
            <Stack direction="row" alignItems="center" spacing={1} sx={{ "& .MuiSvgIcon-root": { fontSize: 20, color: "text.secondary" } }}>
              {getFieldIcon(ch.field)}
              <Typography variant="body2" sx={{ fontWeight: 600 }}>
                {ch.label}
              </Typography>
            </Stack>
          </TableCell>
          <TableCell>
            <Typography variant="body2" color="text.secondary">
              {val}
            </Typography>
          </TableCell>
        </TableRow>
      );
    });
    return rows;
  };

  const handleApply = async () => {
    if (applying || props.task.status === "Closed") return;
    setApplying(true);
    setError("");
    try {
      await applyChanges();
    } finally {
      setApplying(false);
    }
  };

  const applyChanges = async () => {
    const task: TaskInterface = { ...props.task, status: "Closed", dateClosed: new Date() };
    const person = await ApiHelper.get("/people/" + props.task.associatedWithId, "MembershipApi");
    const p = { ...person, name: { ...(person?.name || {}) }, contactInfo: { ...(person?.contactInfo || {}) } } as PersonInterface;
    const peopleArray = [p];

    requestedChanges.forEach((change) => {
      const value = change.value;
      switch (change.field) {
        case "name.first": p.name.first = value; break;
        case "name.middle": p.name.middle = value; break;
        case "name.last": p.name.last = value; break;
        case "name.prefix": p.name.prefix = value; break;
        case "photo": {
          // An empty value is a request to take the photo down.
          if (!value) { p.photo = ""; p.photoUpdated = undefined; break; }
          p.photo = value;
          const getTime = value.split("?dt=")[1];
          p.photoUpdated = new Date(+getTime);
          break;
        }
        case "birthDate": p.birthDate = value; break;
        case "anniversary": p.anniversary = value; break;
        case "contactInfo.email": p.contactInfo.email = value; break;
        case "contactInfo.address1": p.contactInfo.address1 = value; break;
        case "contactInfo.address2": p.contactInfo.address2 = value; break;
        case "contactInfo.city": p.contactInfo.city = value; break;
        case "contactInfo.state": p.contactInfo.state = value; break;
        case "contactInfo.zip": p.contactInfo.zip = value; break;
        case "contactInfo.homePhone": p.contactInfo.homePhone = value; break;
        case "contactInfo.mobilePhone": p.contactInfo.mobilePhone = value; break;
        case "contactInfo.workPhone": p.contactInfo.workPhone = value; break;
        case "familyMember": {
          const m = parseFamilyMember(value);
          const last = m.last || p.name.last;
          const newPerson: PersonInterface = {
            name: { first: m.first, last, prefix: m.prefix || undefined, display: [m.first, last].join(" ") },
            contactInfo: { ...(m.mobilePhone ? { mobilePhone: m.mobilePhone } : {}), ...(m.email ? { email: m.email } : {}) },
            householdId: p.householdId,
            householdRole: m.householdRole || "Other"
          };
          // The pending photo's URL; the Api moves the file onto the new person when it is saved.
          if (m.photo) newPerson.photo = m.photo;
          peopleArray.push(newPerson);
          break;
        }
      }
    });

    // Custom fields go first. If they are refused, nothing has been applied, so trying again can't add a family member twice.
    const customValues = requestedChanges.filter((c) => isCustomField(c.field))
      .map((c) => ({ entityType: "person", entityId: props.task.associatedWithId, fieldKey: c.field.slice(CUSTOM_PREFIX.length), value: c.value }));
    if (customValues.length > 0) {
      try {
        await ApiHelper.post("/customfieldvalues", customValues, "MembershipApi");
      } catch (e) {
        setError(apiErrorMessage(e) || Locale.label("tasks.requestedChanges.customFieldsFailed"));
        return;
      }
    }

    await ApiHelper.post("/people", peopleArray, "MembershipApi");
    await ApiHelper.post("/tasks", [task], "DoingApi");
    navigate("/serving/tasks");
  };

  return (
    <Surface sx={{ mb: 3 }}>
      <Stack spacing={3}>
        <Stack direction="row" alignItems="center" justifyContent="space-between" spacing={2}>
          <Stack direction="row" alignItems="center" spacing={1}>
            <Typography variant="h3" component="h2">
              {Locale.label("tasks.requestedChanges.requestedChanges")}
            </Typography>
            {(requestedChanges?.length || 0) > 0 && <CountChip count={requestedChanges.length} />}
          </Stack>
          {props.task.status !== "Closed" && (
            <Button
              variant="contained"
              startIcon={<ApplyIcon />}
              onClick={handleApply}
              disabled={applying}>
              {Locale.label("tasks.requestedChanges.apply")}
            </Button>
          )}
        </Stack>

        {error && <Alert severity="error" data-testid="requested-changes-error">{error}</Alert>}

        {submittedForSomeoneElse && (
          <Typography variant="body2" color="text.secondary" data-testid="requested-changes-submitted-by">
            {Locale.label("tasks.requestedChanges.submittedByFor", "Submitted by {requester} for {person}")
              .replace("{requester}", props.task.createdByLabel || "")
              .replace("{person}", props.task.associatedWithLabel || "")}
          </Typography>
        )}

        <Box sx={tableScrollSx} role="region" aria-label={Locale.label("tasks.requestedChanges.requestedChanges")} tabIndex={0}>
          <Table>
            <TableHead>
              <TableRow>
                <TableCell>{Locale.label("tasks.requestedChanges.field")}</TableCell>
                <TableCell>{Locale.label("tasks.requestedChanges.value")}</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>{getRows()}</TableBody>
          </Table>
        </Box>

        {props.task.status === "Closed" && (
          <StatusBadge tone="success">{Locale.label("tasks.requestedChanges.applied")}</StatusBadge>
        )}
      </Stack>
    </Surface>
  );
};
