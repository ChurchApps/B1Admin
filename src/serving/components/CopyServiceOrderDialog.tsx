import { useQuery } from "@tanstack/react-query";
import type { PositionInterface, TimeInterface } from "@churchapps/helpers";
import React from "react";
import { Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, Radio, RadioGroup, Typography } from "@mui/material";
import { ApiHelper, DateHelper, Locale } from "@churchapps/apphelper";
import { type PlanInterface, type PlanItemInterface, type PlanItemTimeInterface } from "../../helpers";

interface Props {
  plans: PlanInterface[];
  positions: PositionInterface[];
  times: TimeInterface[];
  onCopy: (sourcePlanId: string) => Promise<void>;
  onClose: () => void;
}

/** Picks an earlier plan whose order of service is added to the current plan (ChurchAppsSupport#1678). */
export const CopyServiceOrderDialog: React.FC<Props> = ({ plans, positions, times, onCopy, onClose }) => {
  const [sourceId, setSourceId] = React.useState(plans[0]?.id || "");
  const [copying, setCopying] = React.useState(false);

  const preview = useQuery({
    queryKey: ["copyOrderPreview", sourceId],
    enabled: !!sourceId,
    queryFn: async () => {
      const [items, roles, services, rules]: [PlanItemInterface[], PositionInterface[], TimeInterface[], PlanItemTimeInterface[]] = await Promise.all([
        ApiHelper.get("/planItems/plan/" + sourceId, "DoingApi"),
        ApiHelper.get("/positions/plan/" + sourceId, "DoingApi"),
        ApiHelper.get("/times/plan/" + sourceId, "DoingApi"),
        ApiHelper.get("/planItemTimes/plan/" + sourceId, "DoingApi")
      ]);
      const flatten = (list: PlanItemInterface[]): PlanItemInterface[] => list.flatMap(i => [i, ...flatten(i.children || [])]);
      return { items: flatten(items), roles, services, rules };
    }
  });
  const unmatched = () => {
    if (!preview.data) return [];
    const { items, roles, services, rules } = preview.data;
    const roleIds = new Set([...items, ...rules].map(r => r.positionId));
    const timeIds = new Set(rules.map(r => r.timeId));
    const labels: string[] = [];
    for (const role of roles.filter(r => roleIds.has(r.id))) {
      const matches = (p: PositionInterface) => p.name?.trim() === role.name?.trim() && (p.categoryName?.trim() || "") === (role.categoryName?.trim() || "");
      if (!role.name?.trim() || roles.filter(matches).length !== 1 || positions.filter(matches).length !== 1) labels.push(role.name || "—");
    }
    for (const time of services.filter(t => timeIds.has(t.id))) {
      const matches = (t: TimeInterface) => t.displayName?.trim() === time.displayName?.trim() && (t.serviceTimeType || "service") === (time.serviceTimeType || "service");
      if (!time.displayName?.trim() || services.filter(matches).length !== 1 || times.filter(matches).length !== 1) labels.push(time.displayName || "—");
    }
    return labels;
  };
  const missing = unmatched();

  const copy = async () => {
    if (!sourceId) return;
    setCopying(true);
    try {
      await onCopy(sourceId);
      onClose();
    } finally {
      setCopying(false);
    }
  };

  return (
    <Dialog open={true} onClose={copying ? undefined : onClose} maxWidth="sm" fullWidth data-testid="copy-service-order-dialog">
      <DialogTitle>{Locale.label("plans.planEdit.copyPrevious") || "Copy from Previous Plan"}</DialogTitle>
      <DialogContent>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
          {Locale.label("plans.serviceOrder.copyHint") || "The chosen plan's sections and items are added after this plan's current order of service."}
        </Typography>
        <RadioGroup value={sourceId} onChange={(e) => setSourceId(e.target.value)} sx={{ maxHeight: 320, overflowY: "auto", flexWrap: "nowrap" }}>
          {plans.map((p) => (
            <FormControlLabel
              key={p.id}
              value={p.id}
              control={<Radio size="small" />}
              label={`${p.name || ""} · ${p.serviceDate ? DateHelper.prettyDate(DateHelper.toDate(p.serviceDate)) : ""}`}
            />
          ))}
        </RadioGroup>
        <Typography variant="body2" sx={{ my: 1 }}>{Locale.label("plans.serviceOrder.copyReview")}</Typography>
        {preview.isLoading && <Typography>{Locale.label("common.loading")}</Typography>}
        {preview.isError && <Typography color="error">{Locale.label("common.loadError")}</Typography>}
        {missing.length > 0 && <Typography color="warning.main">{Locale.label("plans.serviceOrder.unmatched")} · {missing.join(", ")}</Typography>}
        <Box sx={{ maxHeight: 180, overflowY: "auto" }}>
          {preview.data?.items.map(item => <Typography key={item.id} sx={{ fontWeight: item.itemType === "header" ? 600 : 400, pl: item.parentId ? 2 : 0 }}>{item.label}</Typography>)}
        </Box>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} disabled={copying}>{Locale.label("common.cancel")}</Button>
        <Button variant="contained" onClick={copy} disabled={copying || !sourceId || !preview.data?.items.length}>{Locale.label("plans.serviceOrder.copy") || "Copy"}</Button>
      </DialogActions>
    </Dialog>
  );
};
