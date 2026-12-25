import { useQuery } from "@tanstack/react-query";
import { ApiHelper, Permissions, UserHelper } from "@churchapps/apphelper";
import type { FormInterface, FundInterface, GroupInterface, QuestionInterface, SearchCondition, ServiceInterface, ServiceTimeInterface } from "@churchapps/helpers";
import type { PersonFieldInterface } from "../../helpers/Interfaces";

const empty: never[] = [];

const loadPersonQuestions = async (): Promise<QuestionInterface[]> => {
  const forms: FormInterface[] = await ApiHelper.get("/forms?contentType=person", "MembershipApi");
  const questions = await Promise.all(forms
    .filter(form => form.contentType === "person")
    .map(form => ApiHelper.get("/questions?formId=" + form.id, "MembershipApi")));
  return questions.flat();
};

export function useAdvancedSearchOptions(expanded: string[], filters: Record<string, SearchCondition>) {
  const membership = expanded.includes("membership") || !!filters.groupMember || !!filters.groupCategory;
  const activity = expanded.includes("activity") || !!filters.memberDonations || !!filters.memberAttendance;
  const attendance = activity && !!Permissions.attendanceApi.attendance;
  const customFields = expanded.includes("customFields") || Object.keys(filters).some(key => key.startsWith("customField_") || key.startsWith("personField_"));

  const { data: groups = empty } = useQuery<GroupInterface[]>({
    queryKey: ["/groups", "MembershipApi"],
    enabled: (membership && !!Permissions.membershipApi.groupMembers) || attendance
  });
  const { data: funds = empty } = useQuery<FundInterface[]>({
    queryKey: ["/funds", "GivingApi"],
    enabled: activity && UserHelper.checkAccess(Permissions.givingApi.donations.view)
  });
  const { data: services = empty } = useQuery<ServiceInterface[]>({
    queryKey: ["/services", "AttendanceApi"],
    enabled: attendance
  });
  const { data: serviceTimes = empty } = useQuery<ServiceTimeInterface[]>({
    queryKey: ["/serviceTimes", "AttendanceApi"],
    enabled: attendance
  });
  const { data: personFields, isPending: fieldsPending } = useQuery<PersonFieldInterface[]>({
    queryKey: ["/personfields", "MembershipApi"],
    enabled: customFields
  });
  const { data: customFieldQuestions = empty, isPending: questionsPending } = useQuery({
    queryKey: ["people-search-questions", UserHelper.currentUserChurch?.church?.id],
    queryFn: loadPersonQuestions,
    enabled: customFields
  });

  return {
    groups,
    funds,
    services,
    serviceTimes,
    customFieldQuestions,
    personFields: personFields || empty,
    customFieldsLoading: fieldsPending || questionsPending
  };
}
