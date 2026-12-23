import { ApiHelper, Locale } from "@churchapps/apphelper";
import type { PersonInterface } from "@churchapps/helpers";
import type { CheckinDetails } from "./checkinDetails";

export interface Room {
  id: string;
  name: string;
  times: string[];
  closed: boolean;
  total: number;
  capacity?: number;
  volunteers: number;
  minVolunteers?: number;
  volunteerRatio?: number;
}
export interface LinkRow {
  id: string;
  sessionId: string;
  session?: { groupId: string; serviceTimeId: string };
}
export interface Visit extends CheckinDetails {
  id: string;
  personId: string;
  checkinType?: string;
  visitSessions: LinkRow[];
}
export interface LiveData {
  rooms: Room[];
  times: { id: string; name: string }[];
  visits: Visit[];
  date: string;
  today: string;
}

export function checkinTypeLabel(type?: string) {
  switch (type) {
    case undefined: case "": case "member": return Locale.label("attendance.liveCheckin.typeMember");
    case "guest": return Locale.label("attendance.liveCheckin.typeGuest");
    case "volunteer": return Locale.label("attendance.liveCheckin.typeVolunteer");
    default: return type;
  }
}

export function staffNeeded(room: Room) {
  const participants = Math.max(0, room.total - room.volunteers);
  if (!participants) return 0;
  return Math.max(0, Math.max(room.minVolunteers || 0, room.volunteerRatio ? Math.ceil(participants / room.volunteerRatio) : 0) - room.volunteers);
}

export async function liveAttendance(service: string, date: string) {
  const path = "/visits/station?serviceId=" + encodeURIComponent(service) + (date ? "&date=" + encodeURIComponent(date) : "");
  const data: LiveData = await ApiHelper.get(path, "AttendanceApi");
  if (!Array.isArray(data?.visits) || !Array.isArray(data?.rooms)) throw new Error("Attendance unavailable");
  const ids = [...new Set(data.visits.map(v => v.personId))];
  const people = new Map<string, PersonInterface>();
  for (let i = 0; i < ids.length; i += 100) {
    const rows: PersonInterface[] = await ApiHelper.get("/people/ids?ids=" + encodeURIComponent(ids.slice(i, i + 100).join(",")), "MembershipApi");
    if (!Array.isArray(rows)) throw new Error("Names unavailable");
    rows.forEach(person => { if (person.id) people.set(person.id, person); });
  }
  return { ...data, people };
}
