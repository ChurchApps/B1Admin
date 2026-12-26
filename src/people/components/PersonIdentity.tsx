import { usePublicSettings } from "../../hooks/usePublicSettings";
import React, { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { type HouseholdInterface, type PersonInterface } from "@churchapps/helpers";
import { ApiHelper, DateHelper, Locale, Permissions, PersonAvatar, UserHelper } from "@churchapps/apphelper";
import { Box, Button, ButtonBase, Link, Stack, Tooltip, Typography } from "@mui/material";
import { ChatBubbleOutline as TextIcon, ErrorOutline as BouncedIcon, MailOutline as MailIcon, WarningAmber as WarningIcon } from "@mui/icons-material";
import { SendEmailDialog } from "../../groups/components/SendEmailDialog";
import { SendTextDialog } from "../../groups/components/SendTextDialog";
import { useCampuses } from "../../hooks/useCampuses";
import { AddToWorkflowDialog } from "./AddToWorkflowDialog";
import CopyableText from "./CopyTextContainer";
import { Household } from "./Household";
import { PickupPeople } from "./PickupPeople";
import { formattedPhoneNumber } from "./PersonEdit";
import { downloadPersonData } from "./personDataExport";
import { Pill, RecordActions, TextAction, srOnlySx } from "../../components/ui";
import { MembershipStatusChip } from "./MembershipStatusChip";
import { CustomSlot, blocksNeedCustom, useCustomizations, useEntityCustomFields, useSectionLayout, type SlotContext } from "../../customizations";
import { genderLabel, maritalStatusLabel } from "../../helpers/enumLabels";
import { DOMAIN_ADMIN } from "../../helpers/domainAdmin";
import { ageLabel } from "../../helpers/personAge";

interface Props {
  person: PersonInterface;
  household: HouseholdInterface | null;
  householdMembers: PersonInterface[] | null;
  view: string;
  onEdit: () => void;
  onEditHousehold: () => void;
  onMerge: () => void;
  onExport: () => void;
  onPhoto: () => void;
  /** Open a record view (custom views use "custom:<id>"). */
  onView?: (view: string) => void;
  /** After a customization block saves native person fields, so the page reloads the person. */
  onUpdated?: () => void;
}


export const PersonIdentity: React.FC<Props> = (props) => {
  const { person } = props;
  const smsOptedOut = !!(person as PersonInterface & { smsOptedOut?: boolean }).smsOptedOut;
  const noPrivateMessages = !!(person as PersonInterface & { disablePrivateMessages?: boolean }).disablePrivateMessages;
  const [userEmail, setUserEmail] = React.useState("");
  const [hasTextingProvider, setHasTextingProvider] = React.useState(false);
  const [textRemindersOn, setTextRemindersOn] = React.useState<boolean | null>(null);
  const [textRemindersError, setTextRemindersError] = React.useState(false);
  const [showEmailDialog, setShowEmailDialog] = React.useState(false);
  const [showTextDialog, setShowTextDialog] = React.useState(false);
  const [showWorkflowDialog, setShowWorkflowDialog] = React.useState(false);
  const [exporting, setExporting] = React.useState(false);
  const campuses = useCampuses();
  const churchId = UserHelper.currentUserChurch?.church?.id || "";
  const publicSettings = usePublicSettings(churchId);
  const localPhones = publicSettings.data?.phoneFormat === "local";

  const canEdit = useMemo(() => UserHelper.checkAccess(Permissions.membershipApi.people.edit), []);
  const canExportData = useMemo(() => UserHelper.checkAccess(DOMAIN_ADMIN), []);
  const canEmail = useMemo(() => UserHelper.checkAccess(Permissions.membershipApi.groupMembers.edit), []);
  const canText = useMemo(() => UserHelper.checkAccess(Permissions.messagingApi.texting.send), []);
  const canViewPeople = useMemo(() => UserHelper.checkAccess(Permissions.membershipApi.people.view) || UserHelper.checkAccess(Permissions.membershipApi.people.edit), []);
  const formPermission = useMemo(() => UserHelper.checkAccess(Permissions.membershipApi.forms.admin) || UserHelper.checkAccess(Permissions.membershipApi.forms.edit), []);

  React.useEffect(() => {
    if (!person.id) return;
    ApiHelper.get("/userchurch/personid/" + person.id, "MembershipApi")
      .then((data: { email: string } | null) => setUserEmail(data?.email || ""))
      .catch(() => setUserEmail(""));
  }, [person]);

  // Custom field values feed the person.overview identity slots; they load (once, shared by the four slots) only
  // when one of those slots reads a custom field. Saves anywhere invalidate them, so no manual refetch is needed.
  const { resolveScreen } = useCustomizations();
  const identitySlots = resolveScreen("person.overview").slots;
  const hasSlot = (slot: string) => (identitySlots[slot] || []).length > 0;
  const needsCustom = useMemo(() => ["identity.header", "identity.badges", "identity.details", "identity.actions"].some((slot) => blocksNeedCustom(identitySlots[slot])), [identitySlots]);
  const customFields = useEntityCustomFields("person", person.id, needsCustom);
  const { customViews } = useSectionLayout("person.overview", []);
  const { onUpdated, onView } = props;
  const slotContext = useMemo<SlotContext>(() => ({ entityType: "person", entityId: person.id, record: person, custom: needsCustom ? customFields.values : undefined, onSaved: onUpdated }), [person, needsCustom, customFields.values, onUpdated]);

  React.useEffect(() => {
    if (!canText) return;
    ApiHelper.get("/texting/providers", "MessagingApi")
      .then((data: unknown[]) => setHasTextingProvider(data?.length > 0))
      .catch(() => setHasTextingProvider(false));
  }, [canText]);

  const showTextReminders = !!person.contactInfo?.mobilePhone && canText && hasTextingProvider;
  React.useEffect(() => {
    setTextRemindersOn(null);
    setTextRemindersError(false);
    if (!person.id || !showTextReminders) return;
    ApiHelper.get(`/notificationpreferences/person/${person.id}/sms`, "MessagingApi")
      .then((data: { allowSms?: boolean }) => setTextRemindersOn(!!data?.allowSms))
      .catch(() => setTextRemindersOn(null));
  }, [person.id, showTextReminders]);

  // Reminder texts are opt-in per person; staff who can send texts turn them on here (ChurchAppsSupport#1600).
  const toggleTextReminders = async () => {
    setTextRemindersError(false);
    try {
      const data: { allowSms?: boolean } = await ApiHelper.post(`/notificationpreferences/person/${person.id}/sms`, { allowSms: !textRemindersOn }, "MessagingApi");
      setTextRemindersOn(!!data?.allowSms);
    } catch {
      setTextRemindersError(true);
    }
  };

  const facts = useMemo(() => {
    const list: string[] = [];
    if (person.birthDate) list.push(ageLabel(person.birthDate));
    if (person.gender && person.gender !== "Unspecified") list.push(genderLabel(person.gender));
    if (person.maritalStatus) {
      list.push(person.anniversary ? `${maritalStatusLabel(person.maritalStatus)} (${DateHelper.getShortDate(DateHelper.toDate(person.anniversary))})` : maritalStatusLabel(person.maritalStatus));
    }
    const campus = person.campusId ? campuses.find((c) => c.id === person.campusId)?.name : "";
    if (campus) list.push(campus);
    return list.join(" · ");
  }, [person, campuses]);

  const contact = person.contactInfo ?? ({} as NonNullable<PersonInterface["contactInfo"]>);
  const phones = [
    { key: "mobile", label: Locale.label("people.personView.mobile"), value: contact.mobilePhone },
    { key: "home", label: Locale.label("people.personView.home"), value: contact.homePhone },
    { key: "work", label: Locale.label("people.personView.work"), value: contact.workPhone }
  ].filter((p) => p.value);
  const addressLines = [contact.address1, contact.address2, [contact.city, contact.state].filter(Boolean).join(", ") + (contact.zip ? " " + contact.zip : "")]
    .map((l) => (l || "").trim())
    .filter(Boolean);

  const emailStatus = useQuery<{ bounced?: boolean; address?: string }>({
    queryKey: [`/deliverylogs/person/${person.id}/emailStatus`, "MessagingApi"],
    enabled: !!person.id && !!contact.email && canViewPeople
  });
  const emailBounced = !!emailStatus.data?.bounced && (emailStatus.data.address || "").trim().toLowerCase() === (contact.email || "").trim().toLowerCase();

  const canSendText = !!contact.mobilePhone && canText && hasTextingProvider;
  const editing = props.view === "edit";

  const handleExportData = async () => {
    if (!person.id) return;
    setExporting(true);
    try {
      await downloadPersonData(person.id);
    } finally {
      setExporting(false);
    }
  };

  const faceFill = person.householdRole === "Child"
    ? { bgcolor: "var(--b1-accent)", color: "var(--b1-on-accent)" }
    : { bgcolor: "var(--b1-avatar)", color: "var(--b1-on-avatar)" };
  const avatar = <PersonAvatar person={person} sx={{ width: 88, height: 88, fontSize: 30, fontWeight: 700, borderRadius: "var(--b1-radius-avatar)", ...faceFill }} />;
  const quiet = { typography: "body2", color: "text.secondary", overflowWrap: "anywhere" } as const;
  const strong = { color: "text.primary" } as const;

  return (
    <Box component="aside" data-testid="person-identity" sx={{ minWidth: 0 }}>
      {canEdit
        ? (
          <ButtonBase onClick={props.onPhoto} aria-label={Locale.label("common.changePhoto")} sx={{ borderRadius: "var(--b1-radius-panel)", "&:focus-visible": { outline: "2px solid", outlineColor: "primary.main", outlineOffset: 2 } }}>
            {avatar}
          </ButtonBase>
        )
        : avatar}
      <Typography id="page-header-title" variant="h1" component="h1" sx={{ mt: 2, overflowWrap: "anywhere" }}>{person.name?.display}</Typography>
      {facts && <Typography variant="body1" color="text.secondary" sx={{ mt: 0.5 }}>{facts}</Typography>}
      <CustomSlot screenId="person.overview" slot="identity.header" context={slotContext} sx={{ mt: 1 }} />

      {(person.membershipStatus || userEmail || person.nametagNotes || person.optedOut || smsOptedOut || noPrivateMessages || hasSlot("identity.badges")) && (
        <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap sx={{ mt: 2 }}>
          {person.membershipStatus && <MembershipStatusChip status={person.membershipStatus} />}
          {person.nametagNotes && (
            <Pill tone="warning" data-testid="person-caution">
              <WarningIcon aria-hidden sx={{ fontSize: 16 }} />
              <Box component="span" sx={srOnlySx}>{Locale.label("people.personEdit.nameNote")}: </Box>
              {person.nametagNotes}
            </Pill>
          )}
          {userEmail && <Pill>{Locale.label("people.personBanner.hasLogin")}</Pill>}
          {person.optedOut && <Pill>{Locale.label("people.personRecord.noDirectory", "Hidden from directory")}</Pill>}
          {smsOptedOut && <Pill data-testid="person-sms-opted-out">{Locale.label("people.personRecord.noTexts", "Opted out of texts")}</Pill>}
          {noPrivateMessages && <Pill data-testid="person-no-private-messages">{Locale.label("people.personRecord.noPrivateMessages", "Private messages off")}</Pill>}
          <CustomSlot screenId="person.overview" slot="identity.badges" layout="row" context={slotContext} />
        </Stack>
      )}

      {(contact.email || phones.length > 0 || addressLines.length > 0 || userEmail || person.donorNumber || hasSlot("identity.details")) && (
        <Stack spacing={1} sx={{ mt: 2 }} data-testid="person-contact">
          {contact.mobilePhone && (
            <Link href={"tel:" + contact.mobilePhone.replace(/[^0-9+]/g, "")} underline="hover" sx={{ typography: "h3", fontWeight: 600, color: "text.primary", width: "fit-content" }} aria-label={`${Locale.label("people.personView.mobile")} ${formattedPhoneNumber(contact.mobilePhone, localPhones)}`}>
              {formattedPhoneNumber(contact.mobilePhone, localPhones)}
            </Link>
          )}
          {showTextReminders && textRemindersOn !== null && (
            <Typography sx={quiet} data-testid="person-text-reminders">
              {Locale.label("people.personRecord.textReminders", "Text reminders")} <Box component="span" sx={strong}>{Locale.label(textRemindersOn ? "people.personRecord.textRemindersOn" : "people.personRecord.textRemindersOff")}</Box>
              {" · "}
              <TextAction small onClick={toggleTextReminders}>{Locale.label(textRemindersOn ? "people.personRecord.turnOff" : "people.personRecord.turnOn")}</TextAction>
              {textRemindersError && <Box component="span" sx={{ color: "error.main", ml: 1 }}>{Locale.label("common.saveError")}</Box>}
            </Typography>
          )}
          {phones.filter((p) => p.key !== "mobile").map((p) => (
            <Typography key={p.key} sx={quiet}>
              {p.label} <CopyableText text={p.value || ""}><Box component="span" sx={strong}>{formattedPhoneNumber(p.value || "", localPhones)}</Box></CopyableText>
            </Typography>
          ))}
          {contact.email && (
            <Typography sx={quiet}>
              <Link href={"mailto:" + contact.email} sx={{ color: "var(--b1-link)" }}>{contact.email}</Link>
              {emailBounced && (
                <Tooltip title={Locale.label("people.personRecord.emailBounced")}>
                  <BouncedIcon role="img" aria-label={Locale.label("people.personRecord.emailBounced")} data-testid="person-email-bounced" sx={{ fontSize: 16, color: "warning.main", ml: 0.5, verticalAlign: "text-bottom" }} />
                </Tooltip>
              )}
            </Typography>
          )}
          {addressLines.length > 0 && (
            <Typography sx={quiet}>
              <CopyableText text={addressLines.join(", ")}>
                <Box component="span" sx={strong}>{addressLines.map((l, i) => <React.Fragment key={i}>{l}{i < addressLines.length - 1 && <br />}</React.Fragment>)}</Box>
              </CopyableText>
            </Typography>
          )}
          {person.donorNumber && <Typography sx={quiet}>{Locale.label("people.personEdit.donorNumber")} <Box component="span" sx={strong}>{person.donorNumber}</Box></Typography>}
          {userEmail && <Typography sx={quiet}>{Locale.label("people.personView.hasLoginLabel").replace("{email}", userEmail)}</Typography>}
          <CustomSlot screenId="person.overview" slot="identity.details" layout="rows" context={slotContext} />
        </Stack>
      )}

      {person.dateAdded && (
        <Typography sx={{ ...quiet, mt: 2 }} data-testid="person-date-added">
          {Locale.label("people.personView.dateAdded").replace("{date}", DateHelper.prettyDate(new Date(person.dateAdded)))}
        </Typography>
      )}

      <Box sx={{ mt: 3 }}>
        <Household person={person} household={props.household} members={props.householdMembers} editing={props.view === "household"} onEdit={props.onEditHousehold} />
      </Box>

      {!editing && (
        <RecordActions
          buttons={<>
            {canEdit && <Button variant="contained" onClick={props.onEdit} data-testid="edit-person-button">{Locale.label("common.edit")}</Button>}
            {contact.email && <Button variant="outlined" {...(canEmail ? { onClick: () => setShowEmailDialog(true) } : { href: "mailto:" + contact.email })} startIcon={<MailIcon />} data-testid="email-person-button" aria-label={Locale.label("people.personBanner.emailPerson")}>{Locale.label("people.personRecord.email", "Email")}</Button>}
            {canSendText && <Button variant="outlined" onClick={() => setShowTextDialog(true)} startIcon={<TextIcon />} aria-label={Locale.label("people.personBanner.sendTextMessage")}>{Locale.label("people.personRecord.text", "Text")}</Button>}
            {hasSlot("identity.actions") && <CustomSlot screenId="person.overview" slot="identity.actions" layout="row" context={slotContext} />}
          </>}>
          {canEdit && <TextAction small onClick={() => setShowWorkflowDialog(true)} data-testid="add-to-workflow-button">{Locale.label("people.personRecord.workflow", "Workflow")}</TextAction>}
          {canEdit && <TextAction small onClick={props.onMerge} data-testid="person-merge-action">{Locale.label("people.personEdit.merge")}</TextAction>}
          {onView && customViews.map((v) => (
            <TextAction key={v.id} small onClick={() => onView("custom:" + v.id)} data-testid={`person-custom-view-${v.id}`}>{v.label}</TextAction>
          ))}
          {formPermission && <TextAction small onClick={props.onExport}>{Locale.label("people.peoplePage.export")}</TextAction>}
          {canExportData && (
            <TextAction small onClick={handleExportData} disabled={exporting} data-testid="export-person-data-button">
              {exporting ? Locale.label("people.gdprActions.exporting") : Locale.label("people.gdprActions.exportData")}
            </TextAction>
          )}
        </RecordActions>
      )}

      {!!person.householdId && (
        <Box sx={{ mt: 4 }}>
          <PickupPeople person={person} />
        </Box>
      )}

      {showEmailDialog && contact.email && (
        <SendEmailDialog personId={person.id} personName={person.name?.display} email={contact.email} onClose={() => setShowEmailDialog(false)} />
      )}
      {showTextDialog && contact.mobilePhone && (
        <SendTextDialog personId={person.id} personName={person.name?.display} phoneNumber={contact.mobilePhone} onClose={() => setShowTextDialog(false)} />
      )}
      {showWorkflowDialog && person.id && <AddToWorkflowDialog person={person} onClose={() => setShowWorkflowDialog(false)} />}
    </Box>
  );
};
