import { Locale, PersonHelper } from "@churchapps/apphelper";

/** "42 years". PersonHelper.getAge always answers in English, so only its number is used. */
export const ageLabel = (birthDate: string | Date) => {
  const years = parseInt(PersonHelper.getAge(new Date(birthDate)), 10);
  if (isNaN(years)) return "";
  return (years === 1 ? Locale.label("person.ageYearsOne") : Locale.label("person.ageYears")).replace("{count}", years.toString());
};
