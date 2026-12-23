import { Locale } from "@churchapps/apphelper";

export const GRADE_OPTIONS = [
  "PreK", "K", "1", "2", "3", "4", "5", "6", "7", "8", "9", "10", "11", "12", "Graduated"
];

/** Grades are stored in English; only the named ones need translating. */
export const gradeLabel = (grade?: string | null): string => {
  switch (grade) {
    case "PreK": return Locale.label("person.grades.preK");
    case "K": return Locale.label("person.grades.k");
    case "Graduated": return Locale.label("person.grades.graduated");
    default: return grade || "";
  }
};
