import { Locale } from "@churchapps/apphelper";

// Display text for values the Api stores in English. Unknown (church-defined) values show as stored.

export const genderLabel = (value?: string) => {
  switch (value) {
    case "Male": return Locale.label("person.male");
    case "Female": return Locale.label("person.female");
    case "Unspecified": return Locale.label("person.unspecified");
    default: return value || "";
  }
};

export const maritalStatusLabel = (value?: string) => {
  switch (value) {
    case "Unknown": return Locale.label("person.unknown");
    case "Single": return Locale.label("person.single");
    case "Married": return Locale.label("person.married");
    case "Divorced": return Locale.label("person.divorced");
    case "Widowed": return Locale.label("person.widowed");
    default: return value || "";
  }
};

export const householdRoleLabel = (value?: string) => {
  switch (value) {
    case "Head": return Locale.label("people.householdEdit.head");
    case "Spouse": return Locale.label("people.householdEdit.spouse");
    case "Child": return Locale.label("people.householdEdit.child");
    case "Other": return Locale.label("people.householdEdit.other");
    default: return value || "";
  }
};

export const taskStatusLabel = (value?: string) => {
  switch (value) {
    case "Open": return Locale.label("tasks.taskPage.open");
    case "Closed": return Locale.label("tasks.taskPage.closed");
    default: return value || "";
  }
};

export const paymentMethodLabel = (value?: string) => {
  switch (value) {
    case "Cash": return Locale.label("donations.donationEdit.cash");
    case "Check": return Locale.label("donations.donationEdit.check");
    case "Card": return Locale.label("donations.donationEdit.card");
    case "In-Kind": return Locale.label("donations.donationEdit.inKind");
    case "Mobile Money": return Locale.label("donations.donationEdit.mobileMoney");
    default: return value || "";
  }
};

export const emailCategoryLabel = (value?: string) => {
  switch (value) {
    case "General": return Locale.label("settings.emailTemplateEdit.categoryGeneral");
    case "Events": return Locale.label("settings.emailTemplateEdit.categoryEvents");
    case "Groups": return Locale.label("settings.emailTemplateEdit.categoryGroups");
    case "Giving": return Locale.label("settings.emailTemplateEdit.categoryGiving");
    case "Welcome": return Locale.label("settings.emailTemplateEdit.categoryWelcome");
    case "Text": return Locale.label("settings.emailTemplateEdit.categoryText");
    default: return value || "";
  }
};

export const questionTypeLabel = (value?: string) => {
  switch (value) {
    case "Heading": return Locale.label("forms.formQuestionEdit.heading");
    case "Textbox": return Locale.label("forms.formQuestionEdit.textBox");
    case "Whole Number": return Locale.label("forms.formQuestionEdit.wholeNum");
    case "Decimal": return Locale.label("forms.formQuestionEdit.decNum");
    case "Date": return Locale.label("forms.formQuestionEdit.date");
    case "Yes/No": return Locale.label("forms.formQuestionEdit.yesNo");
    case "Email": return Locale.label("person.email");
    case "Phone Number": return Locale.label("forms.formQuestionEdit.phoneNum");
    case "Text Area": return Locale.label("forms.formQuestionEdit.textArea");
    case "Multiple Choice": return Locale.label("forms.formQuestionEdit.multiChoice");
    case "Checkbox": return Locale.label("forms.formQuestionEdit.checkBox");
    case "Payment": return Locale.label("forms.formQuestionEdit.payment");
    case "File Upload": return Locale.label("forms.formQuestionEdit.fileUpload");
    default: return value || "";
  }
};
