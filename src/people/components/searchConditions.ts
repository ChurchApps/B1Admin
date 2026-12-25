import {
  ApiHelper, ArrayHelper, type FormSubmissionInterface, type FundDonationInterface,
  type GroupInterface, type GroupMemberInterface, type QuestionInterface, type SearchCondition
} from "@churchapps/helpers";
import { attendanceTypeByOperator, getGroupIdsForCategory, isAnyFundOperator, isNotDonatedOperator } from "./listRules.ts";

const answerMatcher = (fieldType: string | undefined, { operator, value }: SearchCondition) => {
  if (fieldType === "Whole Number" || fieldType === "Decimal") {
    const target = parseFloat(value);
    return (answer: string) => {
      const number = parseFloat(answer);
      switch (operator) {
        case "equals": return number === target;
        case "greaterThan": return number > target;
        case "greaterThanEqual": return number >= target;
        case "lessThan": return number < target;
        case "lessThanEqual": return number <= target;
        default: return false;
      }
    };
  }

  if (fieldType === "Date") {
    const target = new Date(value);
    return (answer: string) => {
      const date = new Date(answer);
      if (isNaN(date.getTime()) || isNaN(target.getTime())) return false;
      switch (operator) {
        case "equals": return date.toDateString() === target.toDateString();
        case "greaterThan": return date > target;
        case "lessThan": return date < target;
        default: return false;
      }
    };
  }

  const target = value.toLowerCase();
  return (answer: string) => {
    const text = answer.toLowerCase();
    switch (operator) {
      case "equals": return text === target;
      case "startsWith": return text.startsWith(target);
      case "endsWith": return text.endsWith(target);
      default: return text.includes(target);
    }
  };
};

const formCondition = (question: QuestionInterface, filter: SearchCondition, submissions: FormSubmissionInterface[]): SearchCondition => {
  const matches = answerMatcher(question.fieldType, filter);
  const ids: string[] = [];
  for (const submission of submissions) {
    const answer = submission.answers?.find(a => a.questionId === question.id)?.value;
    if (answer && submission.contentId && matches(answer)) ids.push(submission.contentId);
  }
  return ids.length ? { field: "id", operator: "in", value: ids.join(",") } : { field: "id", operator: "equals", value: "no-match" };
};

const groupMemberIds = async (filter: SearchCondition, groups: GroupInterface[]): Promise<string[]> => {
  if (filter.field === "groupMember") {
    const members: GroupMemberInterface[] = await ApiHelper.get(`/groupmembers?groupId=${filter.value}`, "MembershipApi");
    return ArrayHelper.getIds(members, "personId");
  }
  const ids = getGroupIdsForCategory(groups, filter.value);
  if (!ids.length) return [];
  const members: GroupMemberInterface[] = await ApiHelper.get(`/groupmembers?groupIds=${ids.join(",")}`, "MembershipApi");
  return [...new Set(members.map(member => member.personId).filter((id): id is string => !!id))];
};

const activityCondition = async ({ field, operator, value }: SearchCondition): Promise<SearchCondition> => {
  const [entity, range] = JSON.parse(value);
  const dates = `startDate=${range.from}&endDate=${range.to}`;
  if (field === "memberDonations") {
    const fund = isAnyFundOperator(operator) ? "" : `fundId=${entity.value}&`;
    const donations: FundDonationInterface[] = await ApiHelper.get(`/funddonations?${fund}${dates}`, "GivingApi");
    const ids = new Set(donations.map(d => d.donation && d.donation.personId).filter(id => id !== null));
    return { field: "id", operator: isNotDonatedOperator(operator) ? "notIn" : "in", value: [...ids].join(",") };
  }
  const type = attendanceTypeByOperator[operator];
  const scope = type ? `${type}Id=${entity.value}&` : "";
  const attendees = await ApiHelper.get(`/attendancerecords/search?${scope}${dates}`, "AttendanceApi");
  return { field: "id", operator: "in", value: ArrayHelper.getIds(attendees, "personId").join(",") };
};

export const resolveSearchConditions = async (filters: SearchCondition[], groups: GroupInterface[], questions: QuestionInterface[]) => {
  const conditions: SearchCondition[] = [];
  const submissionsByForm = new Map<string | undefined, FormSubmissionInterface[]>();
  for (const filter of filters) {
    const { field, operator, value } = filter;
    if (!value?.trim()) continue;
    if (field === "groupMember" || field === "groupCategory") {
      const ids = await groupMemberIds(filter, groups);
      if (operator === "notIn") ids.forEach(id => conditions.push({ field: "id", operator: "notEqual", value: id }));
      else conditions.push({ field: "id", operator: "in", value: ids.join(",") });
    } else if (field === "memberDonations" || field === "memberAttendance") {
      conditions.push(await activityCondition(filter));
    } else if (field.startsWith("customField_")) {
      const questionId = field.slice("customField_".length);
      const question = questions.find(q => q.id === questionId);
      if (!question) continue;
      const { formId } = question;
      const submissions: FormSubmissionInterface[] = submissionsByForm.get(formId)
        ?? await ApiHelper.get(`/formsubmissions/formId/${formId}/?include=questions,answers`, "MembershipApi");
      submissionsByForm.set(formId, submissions);
      conditions.push(formCondition(question, filter, submissions));
    } else {
      conditions.push({ field, operator, value });
    }
  }
  return conditions;
};
