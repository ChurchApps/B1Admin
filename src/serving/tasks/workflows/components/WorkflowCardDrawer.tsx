import { Drawer, Box, Typography, Stack, Button, Divider, MenuItem, Select, Link } from "@mui/material";
import { useQuery } from "@tanstack/react-query";
import { Link as RouterLink } from "react-router-dom";
import React, { useContext } from "react";
import { ApiHelper, type ConversationInterface, Locale, UserHelper, Permissions } from "@churchapps/apphelper";
import { Notes } from "../../../../components/Notes";
import { AppIconButton } from "../../../../components/ui/AppIconButton";
import { Close as CloseIcon, Person as PersonIcon, CheckCircle as CompleteIcon, Snooze as SnoozeIcon, SkipNext as SkipIcon, Undo as SendBackIcon, PushPin as PinIcon, DeleteOutline as RemoveIcon } from "@mui/icons-material";
import UserContext from "../../../../UserContext";
import { ContentPicker } from "../../components/ContentPicker";
import { TaskContact } from "../../components/TaskContact";
import { DateHelper, type WorkflowStepInterface, type TaskInterface, type WorkflowStepRouteInterface, type UserContextInterface } from "@churchapps/helpers";
import { canEditCard, canViewWorkflows } from "../permissions";
import { useConfirmDelete } from "../../../../hooks/useConfirmDelete";
import { SnoozeMenu } from "./SnoozeMenu";
import { type WorkflowTriggerInterface } from "./TriggerEditDialog";

// MUI Link's `component` path does not land data-testid on the anchor, so the profile href check cannot see it.
const ProfileLink = React.forwardRef<HTMLAnchorElement, React.ComponentProps<typeof RouterLink>>((props, ref) => (
  <RouterLink ref={ref} {...props} data-testid="card-contact-profile" />
));
ProfileLink.displayName = "ProfileLink";

interface Props {
  card: TaskInterface;
  steps: WorkflowStepInterface[];
  routes?: WorkflowStepRouteInterface[];
  onClose: () => void;
  onChanged: () => void;
  showBoardLink?: boolean;
  // False while the caller is still loading routes, so plain Complete cannot bypass a step's outcomes.
  routesReady?: boolean;
}

export const WorkflowCardDrawer = (props: Props) => {
  const { card, steps } = props;
  const instructions = steps.find((s) => s.id === card.stepId)?.instructions;
  const outcomes = (props.routes || []).filter((r) => r.stepId === card.stepId && r.trigger === "onComplete");
  const history: { date?: string; message?: string }[] = (() => {
    if (!card.data) return [];
    try {
      const parsed = JSON.parse(card.data);
      return Array.isArray(parsed?.history) ? parsed.history : [];
    } catch {
      return [];
    }
  })();
  const assignment = (() => { try { return JSON.parse(card.data || "{}").assignment; } catch { return null; } })();
  const context = useContext(UserContext);
  const [showPicker, setShowPicker] = React.useState(false);
  const [snoozeAnchor, setSnoozeAnchor] = React.useState<null | HTMLElement>(null);
  const editable = canEditCard(card);
  const isPersonCard = card.associatedWithType === "person" && !!card.associatedWithId;
  const { triggerId } = card;
  const triggers = useQuery<WorkflowTriggerInterface[]>({ queryKey: ["/workflowTriggers/workflow/" + card.workflowId, "DoingApi"], enabled: !!triggerId && !!card.workflowId && canViewWorkflows() });
  const triggerName = triggerId && triggers.data ? (triggers.data.find((t) => t.id === triggerId)?.name || Locale.label("tasks.executions.deletedTrigger")) : "";
  const { confirm, ConfirmDialogElement } = useConfirmDelete({ confirmLabel: Locale.label("tasks.workflowCard.remove"), "data-testid": "card-remove-confirm" });

  const reassign = async (contentType: string, contentId: string, label: string) => {
    setShowPicker(false);
    await ApiHelper.post("/tasks/" + card.id + "/reassign", { assignedToType: contentType, assignedToId: contentId, assignedToLabel: label }, "DoingApi");
    props.onChanged();
  };

  const moveStep = async (stepId: string) => {
    await ApiHelper.post("/tasks/" + card.id + "/moveStep", { stepId }, "DoingApi");
    props.onChanged();
  };

  const move = async (direction: "skip" | "sendBack") => {
    await ApiHelper.post("/tasks/" + card.id + "/" + direction, {}, "DoingApi");
    props.onChanged();
  };

  const togglePin = async () => {
    await ApiHelper.post("/tasks/" + card.id + "/pin", { pinned: !card.pinnedAssignment }, "DoingApi");
    props.onChanged();
  };

  const complete = async (routeId?: string) => {
    await ApiHelper.post("/tasks/" + card.id + "/complete", routeId ? { routeId } : {}, "DoingApi");
    props.onChanged();
    props.onClose();
  };

  const remove = async () => {
    if (!(await confirm(Locale.label("tasks.workflowCard.removeConfirm")))) return;
    await ApiHelper.post("/tasks/" + card.id + "/remove", {}, "DoingApi");
    props.onChanged();
    props.onClose();
  };

  const snooze = async (body: { days?: number; until?: string }) => {
    setSnoozeAnchor(null);
    await ApiHelper.post("/tasks/" + card.id + "/snooze", body, "DoingApi");
    props.onChanged();
  };

  const handleCreateConversation = async () => {
    const conv: ConversationInterface = {
      allowAnonymousPosts: false,
      contentType: "workflowCard",
      contentId: card.id,
      title: "Card " + card.id + " Notes",
      visibility: "hidden"
    };
    const result: ConversationInterface[] = await ApiHelper.post("/conversations", [conv], "MessagingApi");
    const saved: TaskInterface = await ApiHelper.post("/tasks/" + card.id + "/conversation", { conversationId: result[0].id }, "DoingApi");
    props.onChanged();
    return saved?.conversationId || result[0].id;
  };

  return (
    <Drawer anchor="right" open={true} onClose={props.onClose} sx={{ zIndex: (theme) => theme.zIndex.drawer + 2 }} PaperProps={{ sx: { width: { xs: "100%", sm: 420 } } }}>
      <Box sx={{ p: 2 }} data-testid="workflow-card-drawer">
        <Stack direction="row" alignItems="center" justifyContent="space-between">
          <Typography variant="h6" sx={{ fontWeight: 600 }}>{card.title || card.associatedWithLabel}</Typography>
          <AppIconButton label={Locale.label("common.close")} icon={<CloseIcon />} onClick={props.onClose} />
        </Stack>
        {instructions && (
          <Box sx={{ my: 1, p: 1.5, borderRadius: 1, bgcolor: "action.hover", whiteSpace: "pre-wrap" }} data-testid="card-step-instructions">
            <Typography variant="body2">{instructions}</Typography>
          </Box>
        )}
        {props.showBoardLink && card.workflowId && canViewWorkflows() && (
          <Link component={RouterLink} to={"/serving/tasks/workflows/" + card.workflowId} variant="body2" data-testid="card-open-board">{Locale.label("tasks.workflowCard.openBoard")}</Link>
        )}
        <Typography variant="body2" color="text.secondary">{Locale.label("tasks.workflowCard.assignedTo")}: {card.assignedToLabel || Locale.label("tasks.workflowBoard.unassigned")}</Typography>
        {triggerName && <Typography variant="body2" color="text.secondary" data-testid="card-trigger">{Locale.label("tasks.workflowCard.addedByTrigger")}: {triggerName}</Typography>}
        {card.assignmentId && assignment && <Box sx={{ my: 1 }} data-testid="card-serving-request">
          <Typography variant="body2">{assignment.positionName} · {String(assignment.serviceDate || "").slice(0, 10)}</Typography>
          <Link component={RouterLink} to={"/serving/plans/" + assignment.planId}>{assignment.planName}</Link>
          <Typography variant="caption" display="block">{Locale.label("plans.confirmation.cardHelp", "This card tracks one serving request. Recording follow-up as done keeps it open and assigned until the volunteer responds or the follow-up window ends.")}</Typography>
        </Box>}
        {isPersonCard && (
          <Stack spacing={0.5} sx={{ mt: 1 }}>
            <TaskContact taskId={card.id || ""} associatedWithType={card.associatedWithType} associatedWithId={card.associatedWithId} personName={card.associatedWithLabel} />
            {UserHelper.checkAccess(Permissions.membershipApi.people.view) && (
              <Link component={ProfileLink} to={"/people/" + card.associatedWithId} variant="body2">{Locale.label("tasks.workflowCard.viewProfile")}</Link>
            )}
          </Stack>
        )}
        {card.pinnedAssignment && <Typography variant="caption" color="primary" data-testid="card-pinned-note">{Locale.label("tasks.workflowCard.pinnedNote")}</Typography>}

        <Stack spacing={2} sx={{ mt: 2 }}>
          {steps.length > 0 && <Box>
            <Typography variant="caption" color="text.secondary">{Locale.label("tasks.workflowBoard.step")}</Typography>
            <Select inputProps={{ "aria-label": Locale.label("tasks.workflowBoard.step") }} fullWidth size="small" value={card.stepId || ""} disabled={!editable} data-testid="card-step-select" onChange={(e) => moveStep(e.target.value)}>
              {steps.map((s) => <MenuItem key={s.id} value={s.id}>{s.name}</MenuItem>)}
            </Select>
          </Box>}

          {editable && (
            <Stack direction="row" spacing={1}>
              <Button variant="outlined" size="small" startIcon={<SendBackIcon />} data-testid="card-sendback-button" onClick={() => move("sendBack")}>{Locale.label("tasks.workflowCard.sendBack")}</Button>
              <Button variant="outlined" size="small" startIcon={<SkipIcon />} data-testid="card-skip-button" onClick={() => move("skip")}>{Locale.label("tasks.workflowCard.skip")}</Button>
              <Button variant={card.pinnedAssignment ? "contained" : "outlined"} size="small" startIcon={<PinIcon />} data-testid="card-pin-button" onClick={togglePin}>{Locale.label("tasks.workflowCard.pin")}</Button>
            </Stack>
          )}

          {editable && (
            <Stack direction="row" spacing={1}>
              <Button variant="outlined" size="small" startIcon={<PersonIcon />} onClick={() => setShowPicker(true)}>{Locale.label("tasks.workflowCard.assign")}</Button>
              <Button variant="outlined" size="small" startIcon={<SnoozeIcon />} data-testid="card-snooze-button" onClick={(e) => setSnoozeAnchor(e.currentTarget)}>{Locale.label("tasks.workflowCard.snooze")}</Button>
              {outcomes.length === 0 && props.routesReady !== false && (
                <Button variant="contained" size="small" startIcon={<CompleteIcon />} data-testid="card-complete-button" onClick={() => complete()}>{card.assignmentId ? Locale.label("plans.confirmation.followupDone", "Record follow-up done") : Locale.label("tasks.workflowCard.complete")}</Button>
              )}
            </Stack>
          )}

          {editable && outcomes.length > 0 && (
            <Box>
              <Typography variant="caption" color="text.secondary">{Locale.label("tasks.workflowCard.outcome")}</Typography>
              <Stack direction="row" spacing={1} flexWrap="wrap" sx={{ mt: 0.5 }}>
                {outcomes.map((o) => (
                  <Button key={o.id} variant="contained" size="small" startIcon={<CompleteIcon />} data-testid={"card-outcome-" + o.id} onClick={() => complete(o.id)}>{o.label}</Button>
                ))}
              </Stack>
            </Box>
          )}

          {editable && (
            <Box>
              <Button variant="text" color="error" size="small" startIcon={<RemoveIcon />} data-testid="card-remove-button" onClick={remove}>{Locale.label("tasks.workflowCard.remove")}</Button>
            </Box>
          )}

          <SnoozeMenu anchorEl={snoozeAnchor} onClose={() => setSnoozeAnchor(null)} onSnooze={snooze} />

          {history.length > 0 && (
            <Box data-testid="card-history">
              <Typography variant="caption" color="text.secondary">{Locale.label("tasks.workflowCard.history")}</Typography>
              <Stack spacing={0.25} sx={{ mt: 0.5 }}>
                {history.map((h, i) => (
                  <Typography key={i} variant="caption" data-testid={"history-entry-" + i}>
                    • {h.message}
                    {h.date && <Box component="span" sx={{ color: "text.secondary", ml: 1 }} data-testid={"history-date-" + i}>{DateHelper.prettyDateTime(new Date(h.date))}</Box>}
                  </Typography>
                ))}
              </Stack>
            </Box>
          )}

          <Divider />
          <Notes context={context as UserContextInterface} conversationId={card.conversationId || ""} createConversation={handleCreateConversation as () => Promise<string>} />
        </Stack>
      </Box>
      {ConfirmDialogElement}
      {showPicker && <ContentPicker onClose={() => setShowPicker(false)} onSelect={reassign} />}
    </Drawer>
  );
};
