import { type ConditionInterface } from "@churchapps/helpers";
import { Locale } from "@churchapps/apphelper";
import { genderLabel, maritalStatusLabel } from "./enumLabels";
import { membershipStatusLabel } from "../people/helpers/MembershipStatusOptions";

export class ConditionHelper {
  static getTitleCase = (word: string) => {
    const words = word.replace(/([A-Z])/g, " $1");
    return words.substring(0, 1).toUpperCase() + words.substring(1, words.length);
  };

  static getFieldLabel(field: string) {
    switch (field) {
      case "today": return Locale.label("tasks.conditionDate.today");
      case "displayName": return Locale.label("person.displayName");
      case "firstName": return Locale.label("person.firstName");
      case "lastName": return Locale.label("person.lastName");
      case "middleName": return Locale.label("person.middleName");
      case "nickName": return Locale.label("person.nickName");
      case "birthDate": return Locale.label("person.birthDate");
      case "gender": return Locale.label("person.gender");
      case "maritalStatus": return Locale.label("person.maritalStatus");
      case "anniversary": return Locale.label("person.anniversary");
      case "membershipStatus": return Locale.label("person.membershipStatus");
      case "phone": return Locale.label("person.phone");
      case "email": return Locale.label("person.email");
      case "address": return Locale.label("person.address");
      case "city": return Locale.label("person.city");
      case "state": return Locale.label("helpers.conditionHelper.state");
      case "zip": return Locale.label("helpers.conditionHelper.zip");
      default: return this.getTitleCase(field);
    }
  }

  static getMonthLabel(value: string) {
    switch (value) {
      case "{previousMonth}": return Locale.label("tasks.conditionDate.prevMonth");
      case "{currentMonth}": return Locale.label("tasks.conditionDate.curMonth");
      case "{nextMonth}": return Locale.label("tasks.conditionDate.nextMonth");
      default: return this.getTitleCase(value.replace("{", "").replace("}", ""));
    }
  }

  static getValueLabel(field: string, value: string) {
    if (field === "gender") return genderLabel(value);
    if (field === "maritalStatus") return maritalStatusLabel(value);
    if (field === "membershipStatus") return membershipStatusLabel(value);
    return value;
  }

  static getLabel(c: ConditionInterface) {
    const fieldData = c.fieldData ? JSON.parse(c.fieldData) : {};
    if (c.field === "giving") {
      return Locale.label("helpers.conditionHelper.lapsedGiver")
        .replace("{minWeeks}", fieldData.minWeeks ?? 3)
        .replace("{regularWeeks}", fieldData.regularWeeks ?? 12)
        .replace("{lapsedWeeks}", fieldData.lapsedWeeks ?? 3);
    }

    let displayField = this.getFieldLabel(c.field || "");
    if (fieldData.datePart === "dayOfWeek") displayField += Locale.label("helpers.conditionHelper.dayOfWeek");
    if (fieldData.datePart === "dayOfMonth") displayField += Locale.label("helpers.conditionHelper.dayOfMonth");
    if (fieldData.datePart === "month") displayField += Locale.label("helpers.conditionHelper.month");
    if (fieldData.datePart === "years") displayField = Locale.label("helpers.conditionHelper.yearsSince") + displayField.toLowerCase();

    let displayOperator = c.operator;
    if (displayOperator === "=") displayOperator = Locale.label("helpers.conditionHelper.is");
    else if (displayOperator === "!=") displayOperator = Locale.label("helpers.conditionHelper.isNot");
    else if (displayOperator === "startsWith") displayOperator = Locale.label("helpers.conditionHelper.startsWith");
    else if (displayOperator === "endsWith") displayOperator = Locale.label("helpers.conditionHelper.endsWith");
    else if (displayOperator === "contains") displayOperator = Locale.label("tasks.conditionText.contains");

    let displayValue = this.getValueLabel(c.field || "", c.value || "");
    const dayLabels = [
      Locale.label("common.days.sunday"),
      Locale.label("common.days.monday"),
      Locale.label("common.days.tuesday"),
      Locale.label("common.days.wednesday"),
      Locale.label("common.days.thursday"),
      Locale.label("common.days.friday"),
      Locale.label("common.days.saturday")
    ];
    const monthLabels = [
      Locale.label("month.january"),
      Locale.label("month.february"),
      Locale.label("month.march"),
      Locale.label("month.april"),
      Locale.label("month.may"),
      Locale.label("month.june"),
      Locale.label("month.july"),
      Locale.label("month.august"),
      Locale.label("month.september"),
      Locale.label("month.october"),
      Locale.label("month.november"),
      Locale.label("month.december")
    ];
    if (fieldData.datePart === "dayOfWeek") displayValue = dayLabels[parseInt(c.value || "") - 1];
    if (fieldData.datePart === "dayOfMonth" && c.value === "{currentDay}") displayValue = Locale.label("tasks.conditionDate.today");
    if (fieldData.datePart === "month") {
      if ((c.value || "").indexOf("{") > -1) displayValue = this.getMonthLabel(c.value || "");
      else displayValue = monthLabels[parseInt(c.value || "") - 1];
    }

    const result = displayField + " " + displayOperator + " " + displayValue;

    return result;
  }
}
