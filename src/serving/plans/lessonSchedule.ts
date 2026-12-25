import { ApiHelper, DateHelper } from "@churchapps/apphelper";
import type { PlanInterface } from "../../helpers";

export type CopyMode = "none" | "positions" | "all";

export function nextServiceDate() {
  const sunday = DateHelper.getLastSunday();
  return new Date(sunday.getFullYear(), sunday.getMonth(), sunday.getDate() + 7, 12);
}

interface Lesson {
  title: string;
  providerId: string;
  path: string;
  venueId?: string;
}

export async function saveLessonPlan(
  { ministryId, planTypeId }: Pick<PlanInterface, "ministryId" | "planTypeId">,
  serviceDate: Date,
  lesson: Lesson,
  copyMode: CopyMode,
  sourceId?: string
): Promise<PlanInterface | undefined> {
  const plan: PlanInterface = {
    ministryId,
    planTypeId,
    serviceDate,
    name: `${DateHelper.prettyDate(serviceDate)} - ${lesson.title}`,
    notes: "",
    serviceOrder: true,
    providerId: lesson.providerId,
    providerPlanId: lesson.path,
    providerPlanName: lesson.title,
    contentType: "provider",
    contentId: lesson.venueId
  };

  if (copyMode !== "none" && sourceId) return ApiHelper.post("/plans/copy/" + sourceId, { ...plan, copyMode }, "DoingApi");
  const saved = await ApiHelper.post("/plans", [plan], "DoingApi");
  return saved?.[0];
}
