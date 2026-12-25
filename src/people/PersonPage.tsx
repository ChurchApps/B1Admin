import { usePublicSettings } from "../hooks/usePublicSettings";
import React, { useContext, useCallback, useMemo } from "react";
import { HouseholdEdit, Merge, PersonAttendance, PersonEdit, PersonExportDialog, PersonForms, PersonNotes, type PersonFormOption } from "./components";
import { type PersonInterface, type ConversationInterface } from "@churchapps/helpers";
import { ApiHelper, ImageEditor, Locale, Permissions, PersonHelper, SocketHelper, SubscriptionManager, UserHelper } from "@churchapps/apphelper";
import { Box } from "@mui/material";
import { useParams } from "react-router-dom";
import { BackVerb, PageContainer, RecordLayout, TextAction, VerbRow, useRecordView } from "../components/ui";
import UserContext from "../UserContext";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { PersonIdentity } from "./components/PersonIdentity";
import { useHousehold } from "./components/Household";
import { PersonAttendanceSummary, PersonDeliveryProblemsSummary, PersonFormsSummary, PersonGivingSummary, PersonGroupsSummary, PersonNotesSummary, PersonRequestsSummary, PersonTasksSummary } from "./components/PersonSummaries";
import { DonationPage } from "../donationComponents";
import { personGiftsKey } from "../donations/personGifts";
import { LogGiftDialog } from "../donations/components/LogGiftDialog";
import { PersonDocumentsSummary } from "./components/PersonDocumentsSummary";
import { CustomBlocks, CustomSlot, useSectionLayout, type SlotContext } from "../customizations";

const FORM_VIEWS = ["edit", "household"];

export const PersonPage = () => {
  const context = useContext(UserContext);
  const params = useParams();
  // Forms (edit, household) replace history so Back doesn't reopen a finished form.
  const { view: requestedView, setView, searchParams } = useRecordView("view", { replace: FORM_VIEWS });
  const [inPhotoEditMode, setInPhotoEditMode] = React.useState<boolean>(false);
  const [showMergeSearch, setShowMergeSearch] = React.useState(false);
  const [showExportDialog, setShowExportDialog] = React.useState(false);
  const [personForms, setPersonForms] = React.useState<PersonFormOption[]>([]);
  const [editPerson, setEditPerson] = React.useState<PersonInterface | null>(null);

  const canEdit = useMemo(() => UserHelper.checkAccess(Permissions.membershipApi.people.edit), []);
  const canViewPeople = useMemo(() => UserHelper.checkAccess(Permissions.membershipApi.people.view), []);
  const canViewAttendance = useMemo(() => UserHelper.checkAccess(Permissions.attendanceApi.attendance.view), []);
  const canViewGiving = useMemo(() => UserHelper.checkAccess(Permissions.givingApi.donations.view), []);
  const churchId = UserHelper.currentUserChurch?.church?.id || "";
  const publicSettings = usePublicSettings(churchId, canViewGiving);
  const givingHidden = publicSettings.data?.hideGivingOnPerson === "true";
  const canLogGift = useMemo(() => UserHelper.checkAccess(Permissions.givingApi.donations.edit), []);
  const [showLogGift, setShowLogGift] = React.useState(false);
  const [giftVersion, setGiftVersion] = React.useState(0);
  const queryClient = useQueryClient();
  const formPermission = useMemo(() => UserHelper.checkAccess(Permissions.membershipApi.forms.admin) || UserHelper.checkAccess(Permissions.membershipApi.forms.edit), []);
  // Requests follow the Approvals page permission; registrations follow Registrations > View (#1476).
  const canViewRequests = useMemo(() => UserHelper.checkAccess(Permissions.contentApi.content.edit) || UserHelper.checkAccess({ api: "ContentApi", contentType: "Calendars", action: "Admin" }), []);
  const canViewRegistrations = useMemo(() => UserHelper.checkAccess({ api: "ContentApi", contentType: "Registrations", action: "View" }), []);
  const canViewTasks = useMemo(() => UserHelper.checkAccess(Permissions.doingApi.tasks.view), []);
  const canViewConfidentialNotes = useMemo(() => UserHelper.checkAccess({ api: "MembershipApi", contentType: "People", action: "View Confidential Notes" }), []);
  const [confidentialConversationId, setConfidentialConversationId] = React.useState("");

  React.useEffect(() => {
    setShowMergeSearch(false);
    setInPhotoEditMode(false);
  }, [params.id]);

  React.useEffect(() => {
    if (!canViewConfidentialNotes || !params.id) return;
    ApiHelper.get("/conversations/messages/personConfidential/" + params.id + "?limit=1", "MessagingApi")
      .then((data: ConversationInterface[]) => setConfidentialConversationId(data?.[0]?.id || ""))
      .catch(() => setConfidentialConversationId(""));
  }, [canViewConfidentialNotes, params.id]);

  React.useEffect(() => {
    if (!formPermission) return;
    ApiHelper.get("/forms", "MembershipApi").then((data: PersonFormOption[]) => {
      setPersonForms((data || []).filter((form) => !form.archived));
    }).catch(() => setPersonForms([]));
  }, [formPermission]);

  const personData = useQuery<PersonInterface | null>({
    queryKey: ["/people/" + params.id, "MembershipApi"],
    enabled: !!params.id,
    placeholderData: null
  });

  const refetch = useCallback(() => {
    personData.refetch();
  }, [personData]);

  // Stash refetch in ref to avoid subscription re-create on every react-query update.
  const refetchRef = React.useRef(refetch);
  React.useEffect(() => { refetchRef.current = refetch; }, [refetch]);

  React.useEffect(() => {
    if (!params.id) return;
    const churchId = UserHelper.currentUserChurch?.church?.id;
    const personId = UserHelper.person?.id;
    if (!churchId) return;
    // The person's content room hears about note activity even before the person has a conversation
    // (the first note creates it), so another user's first note shows here without a reload.
    const rooms = ["content-person-" + params.id];
    const conversationId = personData.data?.conversationId;
    if (conversationId) rooms.push(conversationId);
    rooms.forEach((room) => SubscriptionManager.joinRoom(room, churchId, personId).catch(() => { /* ignore */ }));
    const handlerId = `PersonPage-${params.id}`;
    SocketHelper.addHandler("conversationActivity", handlerId, (data: { contentType?: string; contentId?: string } | null) => {
      if (data?.contentType === "person" && data?.contentId === params.id) refetchRef.current();
    });
    return () => {
      SocketHelper.removeHandler(handlerId);
      rooms.forEach((room) => SubscriptionManager.leaveRoom(room, churchId).catch(() => { /* ignore */ }));
    };
  }, [params.id, personData.data?.conversationId]);

  const person = useMemo<PersonInterface | null>(() => {
    if (!personData.data) return null;
    // Normalise a copy: changing the cached object in place makes every refetch look
    // different, which hands PersonEdit a new person and resets unsaved input (#1165).
    const data: PersonInterface = personData.data;
    const contactInfo = data.contactInfo || {};
    return {
      ...data,
      contactInfo: {
        ...contactInfo,
        homePhone: contactInfo.homePhone || "",
        mobilePhone: contactInfo.mobilePhone || "",
        workPhone: contactInfo.workPhone || ""
      }
    };
  }, [personData.data]);

  React.useEffect(() => setEditPerson(person), [person]);

  const household = useHousehold(person);

  // Person forms show for everyone; a stand-alone form only shows for the people it's linked to.
  const visibleForms = useMemo(() => {
    const submissions = person?.formSubmissions || [];
    const submittedFormIds = new Set(submissions.map((fs) => fs.formId));
    const result = personForms.filter((form) => form.contentType === "person" || submittedFormIds.has(form.id));
    // /forms omits archived forms, but archiving only stops new submissions - a form
    // the person already filled out has to keep showing its answers, so add it back
    // from the submission itself.
    const listedIds = new Set(result.map((form) => form.id));
    submissions.forEach((fs) => {
      if (!fs.formId || !fs.form || listedIds.has(fs.formId)) return;
      listedIds.add(fs.formId);
      result.push({ id: fs.formId, name: fs.form.name, archived: fs.form.archived, contentType: fs.form.contentType });
    });
    return result;
  }, [personForms, person?.formSubmissions]);

  const showForms = formPermission && visibleForms.length > 0;

  const allowedViews: Record<string, boolean> = {
    edit: canEdit,
    household: canEdit && !!household.household && household.members !== null,
    attendance: canViewAttendance,
    giving: canViewGiving,
    notes: canEdit,
    forms: showForms,
    requests: canViewRequests || canViewRegistrations,
    tasks: canViewTasks
  };
  // Built-in summary sections in their native order; only the ones this user can see.
  const builtInSections = [
    canViewAttendance && "attendance",
    canViewGiving && !publicSettings.isLoading && "giving",
    "groups",
    canEdit && "notes",
    canEdit && "deliveryProblems",
    canViewPeople && "documents",
    showForms && "forms",
    (canViewRequests || canViewRegistrations) && "requests",
    canViewTasks && "tasks"
  ].filter(Boolean) as string[];
  const sectionLayout = useSectionLayout("person.overview", builtInSections);
  const customView = requestedView.startsWith("custom:") ? sectionLayout.getCustomView(requestedView) : undefined;
  const view = allowedViews[requestedView] || customView ? requestedView : "";
  const slotContext = useMemo<SlotContext>(() => ({ entityType: "person", entityId: person?.id, record: person, onSaved: refetch }), [person, refetch]);
  /** The church's label for a built-in section, or undefined to keep the section's own. */
  const sectionTitle = (id: string) => sectionLayout.label(id, "") || undefined;

  const handleCreateConversation = async () => {
    if (!person) return "";
    const conv: ConversationInterface = {
      allowAnonymousPosts: false,
      contentType: "person",
      contentId: person.id,
      title: person.name.display + Locale.label("people.personPage.notesSuffix"),
      visibility: "hidden"
    };
    const result: ConversationInterface[] = await ApiHelper.post("/conversations", [conv], "MessagingApi");
    const p = { ...person };
    p.conversationId = result[0].id;
    await ApiHelper.post("/people", [p], "MembershipApi");
    refetch();
    return result[0].id || "";
  };

  const handleCreateConfidentialConversation = async () => {
    if (!person) return "";
    const conv: ConversationInterface = {
      allowAnonymousPosts: false,
      contentType: "personConfidential",
      contentId: person.id,
      title: person.name.display + Locale.label("people.personPage.confidentialNotesSuffix"),
      visibility: "hidden"
    };
    const result: ConversationInterface[] = await ApiHelper.post("/conversations", [conv], "MessagingApi");
    const conversationId = result[0].id || "";
    setConfidentialConversationId(conversationId);
    return conversationId;
  };

  const handlePhotoUpdated = (dataUrl?: string) => {
    if (!editPerson) return;
    const updatedPerson = { ...editPerson, photo: dataUrl };
    if (!dataUrl) updatedPerson.photoUpdated = undefined;
    setEditPerson(updatedPerson);
    setInPhotoEditMode(false);
    // Edit mode saves the photo with the form; otherwise nothing else will persist it.
    if (view !== "edit" && updatedPerson.id) {
      const toSave = { ...updatedPerson, photo: dataUrl ?? null, photoUpdated: dataUrl ? updatedPerson.photoUpdated : null } as unknown as PersonInterface;
      ApiHelper.post("/people", [toSave], "MembershipApi").then(() => refetch()).catch((error) => console.error("Error saving photo:", error));
    }
  };

  const togglePhotoEditor = (show: boolean, updatedPerson?: PersonInterface) => {
    setInPhotoEditMode(show);
    if (updatedPerson) setEditPerson(updatedPerson);
  };

  if (!person || !editPerson) return null;

  const backButton = (
    <Box>
      <BackVerb name={person.name?.display || ""} onClick={() => setView("")} labelKey="people.personRecord.backTo" data-testid="person-record-back" />
    </Box>
  );

  const notes = (
    <React.Fragment key={`notes-${person.conversationId || "new"}-${confidentialConversationId || "new"}`}>
      <PersonNotes context={context} conversationId={person.conversationId || ""} createConversation={handleCreateConversation} contentType="person" contentId={person.id} />
      {canViewConfidentialNotes && (
        <PersonNotes
          title={Locale.label("people.personPage.confidentialNotes")}
          context={context}
          conversationId={confidentialConversationId}
          createConversation={handleCreateConfidentialConversation}
          contentType="personConfidential"
          contentId={person.id}
        />
      )}
    </React.Fragment>
  );

  const detailColumn = () => {
    switch (view) {
      case "edit":
        return (
          <PersonEdit
            id="personDetailsBox"
            person={editPerson}
            updatedFunction={() => { setView(""); refetch(); }}
            togglePhotoEditor={togglePhotoEditor}
            showMergeSearch={() => setShowMergeSearch(true)}
          />
        );
      case "household":
        return (
          <HouseholdEdit
            household={household.household!}
            currentMembers={household.members}
            currentPerson={person}
            updatedFunction={() => { household.reload(); setView(""); }}
          />
        );
      case "attendance":
        return <>{backButton}<PersonAttendance personId={person.id!} personName={person.name?.display} updatedFunction={refetch} autoPrint={searchParams.get("print") === "1"} /></>;
      case "giving":
        return (
          <>
            <VerbRow plain>
              <BackVerb name={person.name?.display || ""} onClick={() => setView("")} labelKey="people.personRecord.backTo" data-testid="person-record-back" />
              {canLogGift && <TextAction onClick={() => setShowLogGift(true)} data-testid="person-log-gift">{Locale.label("donations.logGift.title", "Log a gift")}</TextAction>}
              <CustomSlot screenId="person.giving" slot="header.actions" layout="row" context={slotContext} />
            </VerbRow>
            <CustomSlot screenId="person.giving" slot="summary.top" context={slotContext} sx={{ mb: 2 }} />
            <div className="donationPage">
              <DonationPage key={`${person.id}-${giftVersion}`} person={person} statementYearStartMonth={publicSettings.data?.statementYearStartMonth} />
            </div>
            <CustomSlot screenId="person.giving" slot="summary.bottom" context={slotContext} sx={{ mt: 2 }} />
          </>
        );
      case "notes":
        return <>{backButton}{notes}</>;
      case "forms":
        return <>{backButton}<PersonForms person={person} forms={visibleForms} initialFormId={searchParams.get("form") || ""} updatedFunction={refetch} /></>;
      case "requests":
        return <>{backButton}<PersonRequestsSummary personId={person.id!} canViewRequests={canViewRequests} canViewRegistrations={canViewRegistrations} /></>;
      case "tasks":
        return <>{backButton}<PersonTasksSummary personId={person.id!} /></>;
      default: {
        if (customView) return <>{backButton}<CustomBlocks screenId="person.overview" blocks={customView.blocks} context={slotContext} /></>;
        const summaries: Record<string, () => React.ReactNode> = {
          attendance: () => <PersonAttendanceSummary personId={person.id!} title={sectionTitle("attendance")} onViewAll={() => setView("attendance")} onPrint={() => setView("attendance", { print: "1" })} />,
          giving: () => <PersonGivingSummary personId={person.id!} title={sectionTitle("giving")} householdMembers={household.members} onViewAll={() => setView("giving")} onLogGift={canLogGift ? () => setShowLogGift(true) : undefined} hidden={givingHidden} />,
          groups: () => <PersonGroupsSummary personId={person.id!} title={sectionTitle("groups")} />,
          notes: () => <PersonNotesSummary title={sectionTitle("notes")} conversationId={person.conversationId || ""} onViewAll={() => setView("notes")} />,
          deliveryProblems: () => <PersonDeliveryProblemsSummary personId={person.id!} title={sectionTitle("deliveryProblems")} />,
          documents: () => <PersonDocumentsSummary personId={person.id!} canEdit={canEdit} title={sectionTitle("documents")} />,
          forms: () => <PersonFormsSummary title={sectionTitle("forms")} person={person} forms={visibleForms} onOpen={(formId) => setView("forms", { form: formId || "" })} />,
          requests: () => <PersonRequestsSummary personId={person.id!} title={sectionTitle("requests")} canViewRequests={canViewRequests} canViewRegistrations={canViewRegistrations} onViewAll={() => setView("requests")} />,
          tasks: () => <PersonTasksSummary personId={person.id!} title={sectionTitle("tasks")} onViewAll={() => setView("tasks")} />
        };
        return (
          <>
            <CustomSlot screenId="person.overview" slot="summary.top" context={slotContext} />
            {sectionLayout.sections.map((s) => (s.custom && s.block
              ? <CustomBlocks key={s.id} screenId="person.overview" blocks={[s.block]} context={slotContext} />
              : <React.Fragment key={s.id}>{summaries[s.id]?.()}</React.Fragment>))}
            <CustomSlot screenId="person.overview" slot="summary.bottom" context={slotContext} />
          </>
        );
      }
    }
  };

  const archive = view !== "";

  return (
    <PageContainer>
      <RecordLayout
        spacing={archive ? 3 : 5}
        data-testid="person-record-details"
        identity={(
          <PersonIdentity
            person={editPerson}
            household={household.household}
            householdMembers={household.members}
            view={view}
            onEdit={() => setView("edit")}
            onEditHousehold={() => setView("household")}
            onMerge={() => setShowMergeSearch(true)}
            onExport={() => setShowExportDialog(true)}
            onPhoto={() => setInPhotoEditMode(true)}
            onView={setView}
            onUpdated={refetch}
          />
        )}>
        {showMergeSearch && <Merge hideMergeBox={() => setShowMergeSearch(false)} person={person} />}
        {inPhotoEditMode && (
          <ImageEditor aspectRatio={4 / 3} photoUrl={PersonHelper.getPhotoUrl(editPerson)} onCancel={() => togglePhotoEditor(false)} onUpdate={handlePhotoUpdated} />
        )}
        {detailColumn()}
      </RecordLayout>
      <PersonExportDialog open={showExportDialog} onClose={() => setShowExportDialog(false)} person={person} />
      {canLogGift && (
        <LogGiftDialog
          open={showLogGift}
          person={person}
          onClose={() => setShowLogGift(false)}
          onSaved={() => {
            setShowLogGift(false);
            queryClient.invalidateQueries({ queryKey: personGiftsKey(person.id) });
            setGiftVersion((v) => v + 1);
            setView("giving");
          }}
        />
      )}
    </PageContainer>
  );
};
