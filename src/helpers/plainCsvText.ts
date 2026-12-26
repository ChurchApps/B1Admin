// Registrants type these values. A cell starting with = or @ (or + / - before anything but a number) runs as a
// formula in Excel and Sheets; a leading quote makes it plain text.
export const plainCsvText = (value: string): string => (/^[=@\t\r]|^[+-](?![\d\s().-]*$)/.test(value) ? "'" + value : value);
