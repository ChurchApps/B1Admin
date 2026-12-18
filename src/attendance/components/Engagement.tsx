import { useState } from "react";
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
      {(["start", "end"] as const).map(key => <TextField key={key} type="date" size="small" required label={key === "start" ? "From" : "Through"}
        slotProps={{ inputLabel: { shrink: true } }} value={draft[key]} onChange={e => setDraft({ ...draft, [key]: e.target.value })} />)}
      <Button variant="contained" type="submit" disabled={!valid}>Run report</Button>
      {!valid && <Alert severity="warning">Choose a period of 1 to 366 days.</Alert>}
    </Stack>
    {report.isLoading ? <CircularProgress aria-label="Loading engagement" /> : report.isError || !report.data?.weeks ?
      <Alert severity="error" action={<Button onClick={() => report.refetch()}>Retry</Button>}>Could not load engagement.</Alert> :
      <Details key={path} data={report.data} />}
  </Stack>;
}

function Details({ data }: { data: Results }) {
  const { dates, people, weeks, households } = data;
  const [filter, setFilter] = useState("Attended");
  const [search, setSearch] = useState("");
  const [limit, setLimit] = useState(25);
  const active = people.filter(p => p.days > 0);
  const first = active.filter(p => p.newcomer);
  const returned = first.filter(p => p.days > 1);
  const prior = people.filter(p => p.prior > 0);
  const cards = [
    { label: "Attended", rows: active, hint: prior.length + " in the previous period" },
    { label: "First recorded visit", rows: first, hint: "No earlier visit on file" },
    { label: "Came back", rows: returned, hint: first.length ? Math.round(100 * returned.length / first.length) + "% of first visitors returned by period end" : "No first visits" },
    { label: "Absent this period", rows: prior.filter(p => !p.days), hint: "Attended the previous period" },
    ...(data.hasServing ? [{ label: "Volunteers", rows: people.filter(p => p.volunteer), hint: "Accepted an assignment in a non-confidential ministry" }] : [])
  ];
  const rows = (cards.find(c => c.label === filter)?.rows || []).filter(p => p.name.toLowerCase().includes(search.trim().toLowerCase())).sort((a, b) => a.name.localeCompare(b.name));
  const peak = Math.max(1, ...weeks.map(w => w.count));
  const groups = [...data.groups].sort((a, b) => (b.currentCount - b.priorCount) - (a.currentCount - a.priorCount));
  const peopleHead = ["Person", "Days attended", "Previous days", "Last visit in range or comparison"];
  const groupHead = ["Group", "People", "Previous", "Change", "Peak session", "Capacity"];
  const ministries = [...(data.ministries || [])].sort((a, b) => (b.current - b.previous) - (a.current - a.previous));
  const ministryHead = ["Ministry", "Volunteers", "Previous", "Change"];
  const file = dates.start + "-" + dates.end;
  return <>
    <Box>
      <Typography variant="h6">{dates.start} – {dates.end}</Typography>
      <Typography variant="body2" color="text.secondary">Compared with the same number of days starting {dates.previous}. Each person counts once per date, even across services.</Typography>
    </Box>
    <Box sx={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(min(165px,100%),1fr))", gap: 1 }}>
      {cards.map(c => <Button key={c.label} aria-pressed={filter === c.label} variant="outlined" onClick={() => { setFilter(c.label); setSearch(""); setLimit(25); }}
        sx={{ textTransform: "none", alignItems: "start", justifyContent: "start", flexDirection: "column", textAlign: "left", p: 2, bgcolor: filter === c.label ? "action.selected" : undefined }}>
        {c.label}<Typography component="span" variant="h4" color="text.primary">{c.rows.length}</Typography>
        <Typography component="span" variant="caption" color="text.secondary">{c.hint}</Typography>
      </Button>)}
    </Box>
    <Typography variant="body2">Of {households.first} households with a first recorded visit, {households.returned} attended on another date. Household members may differ between visits.</Typography>
    <Box>
      <Stack direction="row" flexWrap="wrap" justifyContent="space-between">
        <Typography variant="h6">Weekly attendance</Typography>
        <Button onClick={() => exportRows("weeks-" + file, [["Start", "Unique people"], ...weeks.map(w => [w.start, w.count])])}>Export weeks</Button>
      </Stack>
      <Typography variant="body2" color="text.secondary">Unique people per seven days from the start date. The last interval may be shorter.</Typography>
      <Stack direction="row" spacing={1} sx={{ overflowX: "auto", py: 1 }} aria-label="Weekly attendance">
        {weeks.map(w => <Stack key={w.start} alignItems="center" justifyContent="end" sx={{ flex: "1 0 84px" }}>
          <Typography variant="body2">{w.count}</Typography>
          <Box sx={{ bgcolor: "primary.main", width: "70%", height: 90 * w.count / peak, borderRadius: "4px 4px 0 0" }} />
          <Typography variant="caption">{w.start}</Typography>
        </Stack>)}
      </Stack>
    </Box>
    <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap alignItems="center">
      <Typography variant="h6" sx={{ mr: "auto" }}>{filter} ({rows.length})</Typography>
      <TextField label="Find a person" size="small" value={search} onChange={e => { setSearch(e.target.value); setLimit(25); }} />
      <Button disabled={!rows.length} onClick={() => exportRows(filter + "-" + file, [peopleHead, ...rows.map(p => [p.name, p.days, p.prior, p.last])])}>Export people</Button>
    </Stack>
    {rows.length ? <TableContainer><Table size="small" aria-label={filter}>
      <TableHead><TableRow>{peopleHead.map(h => <TableCell key={h}>{h}</TableCell>)}</TableRow></TableHead>
      <TableBody>{rows.slice(0, limit).map(p => <TableRow key={p.id}>
        <TableCell><Link component={RouterLink} to={"/people/" + p.id}>{p.name}</Link></TableCell>
        <TableCell>{p.days}</TableCell><TableCell>{p.prior}</TableCell><TableCell>{p.last || "—"}</TableCell>
      </TableRow>)}</TableBody>
    </Table></TableContainer> : <Typography>No matching people.</Typography>}
    {rows.length > limit && <Button onClick={() => setLimit(limit + 25)}>Show more</Button>}
    {data.hasServing && <>
      <Box>
        <Stack direction="row" flexWrap="wrap" justifyContent="space-between">
          <Typography variant="h6">Ministry volunteers</Typography>
          <Button disabled={!ministries.length} onClick={() => exportRows("ministries-" + file, [ministryHead, ...ministries.map(m => [m.name, m.current, m.previous, m.current - m.previous])])}>Export ministries</Button>
        </Stack>
        <Typography variant="body2" color="text.secondary">Each person with an accepted assignment counts once per ministry by service date. Confidential ministries are excluded from this breakdown.</Typography>
      </Box>
      {ministries.length ? <TableContainer><Table size="small" aria-label="Ministry volunteers">
        <TableHead><TableRow>{ministryHead.map(h => <TableCell key={h}>{h}</TableCell>)}</TableRow></TableHead>
        <TableBody>{ministries.map(m => <TableRow key={m.id}>
          <TableCell>{m.name}</TableCell><TableCell>{m.current}</TableCell><TableCell>{m.previous}</TableCell>
          <TableCell>{m.current > m.previous ? "+" : ""}{m.current - m.previous}</TableCell>
        </TableRow>)}</TableBody>
      </Table></TableContainer> : <Typography>No accepted ministry assignments in either period.</Typography>}
    </>}
    <Box>
      <Stack direction="row" flexWrap="wrap" justifyContent="space-between">
        <Typography variant="h6">Group participation</Typography>
        <Button disabled={!groups.length} onClick={() => exportRows("groups-" + file, [groupHead, ...groups.map(g => [g.name, g.currentCount, g.priorCount, g.currentCount - g.priorCount, g.peak, g.capacity || ""])])}>Export groups</Button>
      </Stack>
      <Typography variant="body2" color="text.secondary">Unique participants by session date. Peaks at 80% of room capacity or higher are flagged. Confidential groups are excluded.</Typography>
    </Box>
    {groups.length ? <TableContainer><Table size="small" aria-label="Group participation">
      <TableHead><TableRow>{groupHead.map(h => <TableCell key={h}>{h}</TableCell>)}</TableRow></TableHead>
      <TableBody>{groups.map(g => <TableRow key={g.groupId}>
        <TableCell><Link component={RouterLink} to={"/groups/" + g.groupId}>{g.name}</Link></TableCell>
        <TableCell>{g.currentCount}</TableCell><TableCell>{g.priorCount}</TableCell>
        <TableCell>{g.currentCount > g.priorCount ? "+" : ""}{g.currentCount - g.priorCount}</TableCell>
        <TableCell>{g.peak}</TableCell><TableCell>{g.capacity || "—"}{g.capacity && g.peak >= g.capacity * 0.8 ? " · Near or over limit" : ""}</TableCell>
      </TableRow>)}</TableBody>
    </Table></TableContainer> : <Typography>No recorded group sessions.</Typography>}
  </>;
}
