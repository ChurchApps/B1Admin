import { useState } from "react";
import { Locale } from "@churchapps/apphelper";
import { Link as RouterLink } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Alert, Box, Button, CircularProgress, Link, Stack, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, TextField, Typography } from "@mui/material";
import { addDays, isoDate } from "../week";

type Person = { id: string; name: string; days: number; prior: number; last: string; newcomer: boolean; volunteer: boolean | null };
type Group = { groupId: string; name: string; currentCount: number; priorCount: number; peak: number; capacity?: number };
type Results = {
  dates: { previous: string; start: string; end: string };
  people: Person[];
  groups: Group[];
  weeks: { start: string; count: number }[];
  households: { first: number; returned: number };
  ministries: { id: string; name: string; current: number; previous: number }[];
  hasServing: boolean;
};

function exportRows(name: string, rows: (string | number)[][]) {
  const csv = rows.map(row => row.map(value => {
    const text = String(value).replace(/"/g, '""');
    return '"' + (/^\s*[=+@-]/.test(text) ? "'" : "") + text + '"';
  }).join(",")).join("\r\n");
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob(["\ufeff", csv], { type: "text/csv;charset=utf-8" }));
  link.download = name + ".csv";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

export function Engagement() {
  const today = new Date();
  const [range, setRange] = useState({ start: isoDate(addDays(today, -27)), end: isoDate(today) });
  const [draft, setDraft] = useState(range);
  const days = (Date.parse(draft.end) - Date.parse(draft.start)) / 86400000 + 1;
  const valid = days > 0 && days <= 366 && draft.start >= "1900-01-01" && draft.end < "9999-12-31";
  const path = "/attendancerecords/engagement?start=" + range.start + "&end=" + range.end;
  const report = useQuery<Results>({ queryKey: [path, "AttendanceApi"], retry: false });
  return <Stack spacing={3} data-testid="engagement-report">
    <Stack component="form" direction="row" useFlexGap flexWrap="wrap" spacing={1.5} onSubmit={event => { event.preventDefault(); if (valid) setRange(draft); }}>
      {(["start", "end"] as const).map(key => <TextField key={key} type="date" size="small" required label={key === "start" ? Locale.label("attendance.engagement.from") : Locale.label("attendance.engagement.through")}
        slotProps={{ inputLabel: { shrink: true } }} value={draft[key]} onChange={e => setDraft({ ...draft, [key]: e.target.value })} />)}
      <Button variant="contained" type="submit" disabled={!valid}>{Locale.label("attendance.engagement.runReport")}</Button>
      {!valid && <Alert severity="warning">{Locale.label("attendance.engagement.periodLimit")}</Alert>}
    </Stack>
    {report.isLoading ? <CircularProgress aria-label={Locale.label("attendance.engagement.loading")} /> : report.isError || !report.data?.weeks ?
      <Alert severity="error" action={<Button onClick={() => report.refetch()}>{Locale.label("common.retry")}</Button>}>{Locale.label("attendance.engagement.loadError")}</Alert> :
      <Details key={path} data={report.data} />}
  </Stack>;
}

function Details({ data }: { data: Results }) {
  const { dates, people, weeks, households } = data;
  const [filter, setFilter] = useState("attended");
  const [search, setSearch] = useState("");
  const [limit, setLimit] = useState(25);
  const active = people.filter(p => p.days > 0);
  const first = active.filter(p => p.newcomer);
  const returned = first.filter(p => p.days > 1);
  const prior = people.filter(p => p.prior > 0);
  const cards = [
    { id: "attended", label: Locale.label("attendance.engagement.attended"), rows: active, hint: Locale.label("attendance.engagement.attendedHint").replace("{count}", prior.length.toString()) },
    { id: "firstVisit", label: Locale.label("attendance.engagement.firstVisit"), rows: first, hint: Locale.label("attendance.engagement.firstVisitHint") },
    { id: "cameBack", label: Locale.label("attendance.engagement.cameBack"), rows: returned, hint: first.length ? Locale.label("attendance.engagement.cameBackHint").replace("{percent}", Math.round(100 * returned.length / first.length).toString()) : Locale.label("attendance.engagement.cameBackNone") },
    { id: "absent", label: Locale.label("attendance.engagement.absent"), rows: prior.filter(p => !p.days), hint: Locale.label("attendance.engagement.absentHint") },
    ...(data.hasServing ? [{ id: "volunteers", label: Locale.label("attendance.engagement.volunteers"), rows: people.filter(p => p.volunteer), hint: Locale.label("attendance.engagement.volunteersHint") }] : [])
  ];
  const selected = cards.find(c => c.id === filter);
  const filterLabel = selected?.label || "";
  const rows = (selected?.rows || []).filter(p => p.name.toLowerCase().includes(search.trim().toLowerCase())).sort((a, b) => a.name.localeCompare(b.name));
  const peak = Math.max(1, ...weeks.map(w => w.count));
  const groups = [...data.groups].sort((a, b) => (b.currentCount - b.priorCount) - (a.currentCount - a.priorCount));
  const peopleHead = [Locale.label("common.person"), Locale.label("attendance.engagement.daysAttended"), Locale.label("attendance.engagement.previousDays"), Locale.label("attendance.engagement.lastVisit")];
  const groupHead = [Locale.label("attendance.engagement.group"), Locale.label("attendance.engagement.people"), Locale.label("attendance.engagement.previous"), Locale.label("attendance.engagement.change"), Locale.label("attendance.engagement.peakSession"), Locale.label("attendance.engagement.capacity")];
  const ministries = [...(data.ministries || [])].sort((a, b) => (b.current - b.previous) - (a.current - a.previous));
  const ministryHead = [Locale.label("attendance.engagement.ministry"), Locale.label("attendance.engagement.volunteers"), Locale.label("attendance.engagement.previous"), Locale.label("attendance.engagement.change")];
  const file = dates.start + "-" + dates.end;
  return <>
    <Box>
      <Typography variant="h6">{dates.start} – {dates.end}</Typography>
      <Typography variant="body2" color="text.secondary">{Locale.label("attendance.engagement.compared").replace("{date}", dates.previous)}</Typography>
    </Box>
    <Box sx={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(min(165px,100%),1fr))", gap: 1 }}>
      {cards.map(c => <Button key={c.id} aria-pressed={filter === c.id} variant="outlined" onClick={() => { setFilter(c.id); setSearch(""); setLimit(25); }}
        sx={{ textTransform: "none", alignItems: "start", justifyContent: "start", flexDirection: "column", textAlign: "left", p: 2, bgcolor: filter === c.id ? "action.selected" : undefined }}>
        {c.label}<Typography component="span" variant="h4" color="text.primary">{c.rows.length}</Typography>
        <Typography component="span" variant="caption" color="text.secondary">{c.hint}</Typography>
      </Button>)}
    </Box>
    <Typography variant="body2">{Locale.label("attendance.engagement.households").replace("{first}", households.first.toString()).replace("{returned}", households.returned.toString())}</Typography>
    <Box>
      <Stack direction="row" flexWrap="wrap" justifyContent="space-between">
        <Typography variant="h6">{Locale.label("attendance.engagement.weekly")}</Typography>
        <Button onClick={() => exportRows("weeks-" + file, [[Locale.label("attendance.engagement.start"), Locale.label("attendance.engagement.uniquePeople")], ...weeks.map(w => [w.start, w.count])])}>{Locale.label("attendance.engagement.exportWeeks")}</Button>
      </Stack>
      <Typography variant="body2" color="text.secondary">{Locale.label("attendance.engagement.weeklyHelp")}</Typography>
      <Stack direction="row" spacing={1} sx={{ overflowX: "auto", py: 1 }} aria-label={Locale.label("attendance.engagement.weekly")}>
        {weeks.map(w => <Stack key={w.start} alignItems="center" justifyContent="end" sx={{ flex: "1 0 84px" }}>
          <Typography variant="body2">{w.count}</Typography>
          <Box sx={{ bgcolor: "primary.main", width: "70%", height: 90 * w.count / peak, borderRadius: "4px 4px 0 0" }} />
          <Typography variant="caption">{w.start}</Typography>
        </Stack>)}
      </Stack>
    </Box>
    <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap alignItems="center">
      <Typography variant="h6" sx={{ mr: "auto" }}>{filterLabel} ({rows.length})</Typography>
      <TextField label={Locale.label("attendance.engagement.findPerson")} size="small" value={search} onChange={e => { setSearch(e.target.value); setLimit(25); }} />
      <Button disabled={!rows.length} onClick={() => exportRows(filterLabel + "-" + file, [peopleHead, ...rows.map(p => [p.name, p.days, p.prior, p.last])])}>{Locale.label("attendance.engagement.exportPeople")}</Button>
    </Stack>
    {rows.length ? <TableContainer><Table size="small" aria-label={filterLabel}>
      <TableHead><TableRow>{peopleHead.map(h => <TableCell key={h}>{h}</TableCell>)}</TableRow></TableHead>
      <TableBody>{rows.slice(0, limit).map(p => <TableRow key={p.id}>
        <TableCell><Link component={RouterLink} to={"/people/" + p.id}>{p.name}</Link></TableCell>
        <TableCell>{p.days}</TableCell><TableCell>{p.prior}</TableCell><TableCell>{p.last || "—"}</TableCell>
      </TableRow>)}</TableBody>
    </Table></TableContainer> : <Typography>{Locale.label("attendance.engagement.noPeople")}</Typography>}
    {rows.length > limit && <Button onClick={() => setLimit(limit + 25)}>{Locale.label("attendance.engagement.showMore")}</Button>}
    {data.hasServing && <>
      <Box>
        <Stack direction="row" flexWrap="wrap" justifyContent="space-between">
          <Typography variant="h6">{Locale.label("attendance.engagement.ministryVolunteers")}</Typography>
          <Button disabled={!ministries.length} onClick={() => exportRows("ministries-" + file, [ministryHead, ...ministries.map(m => [m.name, m.current, m.previous, m.current - m.previous])])}>{Locale.label("attendance.engagement.exportMinistries")}</Button>
        </Stack>
        <Typography variant="body2" color="text.secondary">{Locale.label("attendance.engagement.ministryHelp")}</Typography>
      </Box>
      {ministries.length ? <TableContainer><Table size="small" aria-label={Locale.label("attendance.engagement.ministryVolunteers")}>
        <TableHead><TableRow>{ministryHead.map(h => <TableCell key={h}>{h}</TableCell>)}</TableRow></TableHead>
        <TableBody>{ministries.map(m => <TableRow key={m.id}>
          <TableCell>{m.name}</TableCell><TableCell>{m.current}</TableCell><TableCell>{m.previous}</TableCell>
          <TableCell>{m.current > m.previous ? "+" : ""}{m.current - m.previous}</TableCell>
        </TableRow>)}</TableBody>
      </Table></TableContainer> : <Typography>{Locale.label("attendance.engagement.noMinistries")}</Typography>}
    </>}
    <Box>
      <Stack direction="row" flexWrap="wrap" justifyContent="space-between">
        <Typography variant="h6">{Locale.label("attendance.engagement.groupParticipation")}</Typography>
        <Button disabled={!groups.length} onClick={() => exportRows("groups-" + file, [groupHead, ...groups.map(g => [g.name, g.currentCount, g.priorCount, g.currentCount - g.priorCount, g.peak, g.capacity || ""])])}>{Locale.label("attendance.engagement.exportGroups")}</Button>
      </Stack>
      <Typography variant="body2" color="text.secondary">{Locale.label("attendance.engagement.groupHelp")}</Typography>
    </Box>
    {groups.length ? <TableContainer><Table size="small" aria-label={Locale.label("attendance.engagement.groupParticipation")}>
      <TableHead><TableRow>{groupHead.map(h => <TableCell key={h}>{h}</TableCell>)}</TableRow></TableHead>
      <TableBody>{groups.map(g => <TableRow key={g.groupId}>
        <TableCell><Link component={RouterLink} to={"/groups/" + g.groupId}>{g.name}</Link></TableCell>
        <TableCell>{g.currentCount}</TableCell><TableCell>{g.priorCount}</TableCell>
        <TableCell>{g.currentCount > g.priorCount ? "+" : ""}{g.currentCount - g.priorCount}</TableCell>
        <TableCell>{g.peak}</TableCell><TableCell>{g.capacity || "—"}{g.capacity && g.peak >= g.capacity * 0.8 ? " · " + Locale.label("attendance.engagement.nearLimit") : ""}</TableCell>
      </TableRow>)}</TableBody>
    </Table></TableContainer> : <Typography>{Locale.label("attendance.engagement.noGroups")}</Typography>}
  </>;
}
