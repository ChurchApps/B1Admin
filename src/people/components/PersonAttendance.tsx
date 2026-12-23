import React, { memo, useContext, useMemo, useState } from "react";
import { type AttendanceRecordInterface, type GroupInterface } from "@churchapps/helpers";
import { ArrayHelper, DateHelper, UniqueIdHelper, Loading, Locale } from "@churchapps/apphelper";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { Box, Button, Card, FormControl, InputLabel, MenuItem, Select, Stack, Table, TableBody, TableCell, TableHead, TableRow, Typography } from "@mui/material";
import { EventAvailable as EventIcon, Print as PrintIcon } from "@mui/icons-material";
import { EmptyState } from "../../components/ui/EmptyState";
import { CountChip } from "../../components/ui/CountChip";
import { useCampuses } from "../../hooks/useCampuses";
import { PrintStyles } from "../../components/PrintStyles";
import { PrintChurchHeader } from "../../components/PrintChurchHeader";
import UserContext from "../../UserContext";
import { type CheckinDetails, visibleCheckinColumns } from "../../attendance/checkinDetails";

interface Props {
  personId: string;
  personName?: string;
  updatedFunction?: () => void;
  autoPrint?: boolean;
}

const Dash = <Typography component="span" variant="body2" color="text.disabled">—</Typography>;

// checkoutTime and checkedOutBy are not on the shared interface yet.
type AttendanceRecord = AttendanceRecordInterface & CheckinDetails;

export const PersonAttendance: React.FC<Props> = memo((props) => {
  const [serviceFilter, setServiceFilter] = useState("");
  const [serviceTimeFilter, setServiceTimeFilter] = useState("");
  const [groupFilter, setGroupFilter] = useState("");
  // Campuses are mastered in the membership module; resolve the campus name by id.
  const campuses = useCampuses();
  const churchName = useContext(UserContext)?.userChurch?.church?.name || "";
  const attendanceRecords = useQuery<AttendanceRecord[]>({
    queryKey: ["/attendancerecords?personId=" + props.personId, "AttendanceApi"],
    enabled: !UniqueIdHelper.isMissing(props.personId),
    placeholderData: []
  });

  const groups = useQuery<GroupInterface[]>({
    queryKey: ["/groups", "MembershipApi"],
    placeholderData: []
  });

  const serviceNames = useMemo(() => {
    if (!attendanceRecords.data) return [];
    return [...new Set(attendanceRecords.data.flatMap(r => (r.service?.name ? [r.service.name] : [])))].sort();
  }, [attendanceRecords.data]);

  const serviceTimeNames = useMemo(() => {
    if (!attendanceRecords.data) return [];
    return [...new Set(attendanceRecords.data.flatMap(r => (r.serviceTime?.name ? [r.serviceTime.name] : [])))].sort();
  }, [attendanceRecords.data]);

  const groupOptions = useMemo(() => {
    if (!attendanceRecords.data || !groups.data) return [];
    const ids = [...new Set(attendanceRecords.data.flatMap(r => (r.groupId ? [r.groupId] : [])))];
    return ids
      .map(id => ({ id, name: ArrayHelper.getOne(groups.data, "id", id)?.name as string }))
      .filter(g => g.name)
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [attendanceRecords.data, groups.data]);

  const records = useMemo(() => {
    return (attendanceRecords.data || []).filter(r =>
      (!serviceFilter || r.service?.name === serviceFilter) &&
      (!serviceTimeFilter || r.serviceTime?.name === serviceTimeFilter) &&
      (!groupFilter || r.groupId === groupFilter));
  }, [attendanceRecords.data, serviceFilter, serviceTimeFilter, groupFilter]);

  const table = useMemo(() => {
    if (!groups.data) return null;
    if (records.length === 0) {
      return <Box sx={{ p: 2 }}><EmptyState icon={<EventIcon />} title={Locale.label("people.personAttendance.noAttMsg")} /></Box>;
    }

    const resolveCampus = (r: AttendanceRecordInterface) => campuses.find(c => c.id === r.campus?.id)?.name || r.campus?.name || "";
    // Only render columns that actually carry data — a person with only group
    // sessions shouldn't get four empty service/campus columns, and vice versa.
    const hasCampus = records.some(r => resolveCampus(r));
    const hasService = records.some(r => r.service?.name);
    const hasTime = records.some(r => r.serviceTime?.name);
    const hasGroup = records.some(r => !!ArrayHelper.getOne(groups.data, "id", r.groupId));
    const checkinColumns = visibleCheckinColumns(records);

    const grouped = records.reduce(
      (acc, record) => {
        const key = DateHelper.formatHtml5Date(record.visitDate);
        (acc[key] ||= []).push(record);
        return acc;
      },
      {} as Record<string, AttendanceRecord[]>
    );
    const dates = Object.entries(grouped).sort(([a], [b]) => new Date(b).getTime() - new Date(a).getTime());

    const headCell = (label: string, key: string) => <TableCell key={key}>{label}</TableCell>;

    return (
      <Table>
        <TableHead>
          <TableRow>
            {headCell(Locale.label("people.personAttendance.date"), "date")}
            {hasCampus && headCell(Locale.label("attendance.attendancePage.campus"), "campus")}
            {hasService && headCell(Locale.label("attendance.attendancePage.service"), "service")}
            {hasTime && headCell(Locale.label("attendance.attendancePage.time"), "time")}
            {checkinColumns.map(c => headCell(c.label(), c.key))}
            {hasGroup && headCell(Locale.label("attendance.attendancePage.group"), "group")}
          </TableRow>
        </TableHead>
        <TableBody>
          {dates.map(([date, dateRecords]) => {
            const day = new Date(date + "T00:00:00");
            return dateRecords.map((record, index) => {
              const group = ArrayHelper.getOne(groups.data, "id", record.groupId);
              const campusName = resolveCampus(record);
              return (
                <TableRow key={`${date}-${index}`} hover sx={{ "& > td": { verticalAlign: "top" } }}>
                  {index === 0 && (
                    <TableCell rowSpan={dateRecords.length} sx={{ whiteSpace: "nowrap", borderRight: "1px solid", borderColor: "divider", verticalAlign: "top" }}>
                      <Typography variant="subtitle2" sx={{ fontWeight: 600 }}>{day.toLocaleDateString(DateHelper.locale, { weekday: "long" })}</Typography>
                      <Typography variant="caption" color="text.secondary">{DateHelper.prettyDate(day)}</Typography>
                    </TableCell>
                  )}
                  {hasCampus && <TableCell>{campusName ? <Typography variant="body2">{campusName}</Typography> : Dash}</TableCell>}
                  {hasService && <TableCell>{record.service?.name ? <Typography variant="body2">{record.service.name}</Typography> : Dash}</TableCell>}
                  {hasTime && <TableCell>{record.serviceTime?.name ? <Typography variant="body2">{record.serviceTime.name}</Typography> : Dash}</TableCell>}
                  {checkinColumns.map(c => {
                    const value = c.value(record);
                    return <TableCell key={c.key} data-testid={`attendance-${c.key}`}>{value ? <Typography variant="body2">{value}</Typography> : Dash}</TableCell>;
                  })}
                  {hasGroup && (
                    <TableCell>
                      {group
                        ? <Box component={Link} to={`/groups/${group.id}`} sx={{ color: "primary.main", fontWeight: 600, textDecoration: "none", typography: "body2", "&:hover": { textDecoration: "underline" } }}>{group.name}</Box>
                        : Dash}
                    </TableCell>
                  )}
                </TableRow>
              );
            });
          })}
        </TableBody>
      </Table>
    );
  }, [records, groups.data, campuses]);

  // Only surface a filter when there's more than one value to choose between.
  const filterDefs = [
    { label: Locale.label("attendance.attendancePage.service"), all: Locale.label("people.personAttendance.allServices"), value: serviceFilter, set: setServiceFilter, options: serviceNames.map(n => ({ value: n, label: n })) },
    { label: Locale.label("attendance.attendancePage.time"), all: Locale.label("people.personAttendance.allTimes"), value: serviceTimeFilter, set: setServiceTimeFilter, options: serviceTimeNames.map(n => ({ value: n, label: n })) },
    { label: Locale.label("attendance.attendancePage.group"), all: Locale.label("people.personAttendance.allGroups"), value: groupFilter, set: setGroupFilter, options: groupOptions.map(g => ({ value: g.id, label: g.name })) }
  ];
  const filterControls = filterDefs
    .filter(f => f.options.length > 1)
    .map(f => (
      <FormControl key={f.label} size="small" sx={{ minWidth: 150 }}>
        <InputLabel>{f.label}</InputLabel>
        <Select inputProps={{ "aria-label": f.label }} value={f.value} label={f.label} displayEmpty onChange={e => f.set(e.target.value)}>
          <MenuItem value="">{f.all}</MenuItem>
          {f.options.map(o => <MenuItem key={o.value} value={o.value}>{o.label}</MenuItem>)}
        </Select>
      </FormControl>
    ));

  const loaded = !attendanceRecords.isLoading && !groups.isLoading;
  const printedRef = React.useRef(false);
  React.useEffect(() => {
    if (!props.autoPrint || !loaded || printedRef.current) return;
    const t = setTimeout(() => { printedRef.current = true; window.print(); }, 300);
    return () => clearTimeout(t);
  }, [props.autoPrint, loaded]);

  if (!loaded) return <Loading size="sm" />;

  return (
    <Box className="attendance-print">
      <style>{`
        @media print {
          body * { visibility: hidden !important; }
          .attendance-print, .attendance-print * { visibility: visible !important; }
          .attendance-print { position: absolute; left: 0; top: 0; width: 100%; }
          .attendance-no-print { display: none !important; }
          .attendance-print-only { display: block !important; }
          .attendance-print .MuiCard-root { box-shadow: none !important; border: none !important; }
        }
      `}</style>
      <PrintStyles />
      <Box className="attendance-print-only" sx={{ display: "none", mb: 1, textAlign: "center" }}>
        <PrintChurchHeader churchName={churchName} style={{ margin: "0 auto 8px", maxHeight: 70 }}>
          {churchName && <Typography variant="subtitle1" sx={{ fontWeight: 600 }}>{churchName}</Typography>}
        </PrintChurchHeader>
        <Typography variant="h5" sx={{ fontWeight: 500 }}>
          {props.personName ? Locale.label("people.personAttendance.printTitle").replace("{name}", props.personName) : Locale.label("attendance.attendancePage.att")}
        </Typography>
      </Box>
      <Card>
        <Box className="attendance-no-print" sx={{ p: 2, borderBottom: 1, borderColor: "divider" }}>
          <Stack direction="row" justifyContent="space-between" alignItems="center" flexWrap="wrap" gap={1}>
            <Stack direction="row" spacing={1} alignItems="center">
              <Typography variant="h3" component="h2">{Locale.label("attendance.attendancePage.att")}</Typography>
              {records.length > 0 && <CountChip count={records.length} />}
            </Stack>
            <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
              {filterControls}
              <Button variant="outlined" size="small" startIcon={<PrintIcon />} onClick={() => window.print()}>
                {Locale.label("common.print")}
              </Button>
            </Stack>
          </Stack>
        </Box>
        {table}
      </Card>
    </Box>
  );
});
