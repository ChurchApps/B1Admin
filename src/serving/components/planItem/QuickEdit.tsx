import type { serviceException } from "../../plans/serviceSchedule";
import React from "react";
import { Box, Button, MenuItem, TextField } from "@mui/material";
import { ApiHelper, Locale } from "@churchapps/apphelper";
import type { PositionInterface } from "@churchapps/helpers";
import type { ArrangementKeyInterface, PlanItemInterface } from "../../../helpers";
import { useQuery } from "@tanstack/react-query";

type Item = PlanItemInterface;
export type QuickActions = {
  positions: PositionInterface[];
  exceptions: Parameters<typeof serviceException>[0];
  busy: boolean;
  save: (item: Item, patch: Partial<Item>) => Promise<boolean>;
  move: (item: Item, step: number) => void;
  insert: (item: Item) => void;
};
export const OrderActions = React.createContext<QuickActions | null>(null);

export function QuickEdit({ item, actions, close }: { item: Item; actions: QuickActions; close: () => void }) {
  const [minutes, setMinutes] = React.useState(String(Math.floor((item.seconds || 0) / 60)));
  const [seconds, setSeconds] = React.useState(String((item.seconds || 0) % 60));
  const [positionId, setPositionId] = React.useState(item.positionId || "");
  const [keyId, setKeyId] = React.useState(item.relatedId || "");
  const keys = useQuery<ArrangementKeyInterface[]>({
    queryKey: ["orderKeys", item.relatedId],
    enabled: item.itemType === "arrangementKey" && !!item.relatedId,
    queryFn: async () => {
      const key = await ApiHelper.get("/arrangementKeys/" + item.relatedId, "ContentApi");
      return key?.arrangementId ? ApiHelper.get("/arrangementKeys/arrangement/" + key.arrangementId, "ContentApi") : [];
    }
  });
  const label = (k: ArrangementKeyInterface) => [k.shortDescription, k.keySignature && "(" + k.keySignature + ")"].filter(Boolean).join(" ");
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const patch: Partial<Item> = {};
    const length = Number(minutes) * 60 + Number(seconds);
    if (length !== (item.seconds || 0)) patch.seconds = length;
    if (positionId !== (item.positionId || "")) patch.positionId = positionId || undefined;
    const previous = keys.data?.find(k => k.id === item.relatedId);
    const next = keys.data?.find(k => k.id === keyId);
    if (next && previous && keyId !== item.relatedId) {
      patch.relatedId = keyId;
      const text = item.description || "";
      const suffix = label(previous);
      if (suffix && text.endsWith(suffix)) patch.description = text.slice(0, -suffix.length) + label(next);
    }
    if (!Object.keys(patch).length || await actions.save(item, patch)) close();
  };
  return (
    <Box component="form" onSubmit={save} onKeyDown={e => { if (e.key === "Escape") close(); }}
      sx={{ display: "flex", gap: 1, alignItems: "center", flexWrap: "wrap", p: 1.5, bgcolor: "action.hover" }}>
      <TextField label={Locale.label("plans.planItemEdit.minutes")} autoFocus size="small" required type="number" sx={{ width: 100 }}
        slotProps={{ htmlInput: { min: 0, max: 1440 } }} value={minutes} onChange={e => setMinutes(e.target.value)} />
      <TextField label={Locale.label("plans.planItemEdit.seconds")} size="small" required type="number" sx={{ width: 100 }}
        slotProps={{ htmlInput: { min: 0, max: 59 } }} value={seconds} onChange={e => setSeconds(e.target.value)} />
      <TextField select label={Locale.label("plans.serviceOrder.defaultRole")} size="small" value={positionId} sx={{ minWidth: 175 }} onChange={e => setPositionId(e.target.value)}>
        <MenuItem value="">—</MenuItem>
        {actions.positions.map(p => <MenuItem key={p.id} value={p.id}>{[p.categoryName, p.name].filter(Boolean).join(" · ")}</MenuItem>)}
      </TextField>
      {!!keys.data?.length && <TextField select label={Locale.label("songs.oldArrangement.key")} size="small" value={keyId} sx={{ minWidth: 120 }} onChange={e => setKeyId(e.target.value)}>
        {keys.data.map(k => <MenuItem key={k.id} value={k.id}>{label(k)}</MenuItem>)}
      </TextField>}
      <Button type="submit" variant="contained" size="small" disabled={actions.busy}>{Locale.label("common.save")}</Button>
      <Button size="small" onClick={close}>{Locale.label("common.cancel")}</Button>
      <Button size="small" disabled={actions.busy} onClick={() => { close(); actions.insert(item); }}>{Locale.label("plans.serviceOrder.insertBelow")}</Button>
      {[-1, 1].map(step => <Button key={step} size="small" disabled={actions.busy} onClick={() => { close(); actions.move(item, step); }}>
        {step < 0 ? Locale.label("common.moveUp") : Locale.label("common.moveDown")}
      </Button>)}
    </Box>
  );
}
