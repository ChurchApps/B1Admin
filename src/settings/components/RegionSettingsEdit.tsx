import React, { useEffect, useState } from "react";
import { Alert, Box, FormControl, FormHelperText, InputLabel, MenuItem, Select, Typography } from "@mui/material";
import { UniqueIdHelper, ApiHelper, Locale, DateHelper } from "@churchapps/apphelper";
import { type GenericSettingInterface } from "@churchapps/helpers";
import { WorshipDayHelper, weekdayName } from "../../helpers/WorshipDayHelper";
import { getDefaultRegion } from "../../helpers/uiLocale";

export const REGIONS = [
  "en-US", "en-GB", "en-AU", "en-CA", "de-DE", "fr-FR", "es-ES", "es-MX", "pt-BR", "nl-NL", "hu-HU"
];

const SAMPLE_DATE = new Date(2026, 8, 28);

export const regionName = (region: string) => {
  try {
    return new Intl.DisplayNames([navigator.language || "en", "en"], { type: "language", languageDisplay: "standard" }).of(region) || region;
  } catch { return region; }
};

export const regionSample = (region: string) => new Intl.DateTimeFormat(region, { dateStyle: "medium" }).format(SAMPLE_DATE) + " · " + new Intl.DateTimeFormat(region, { year: "numeric", month: "numeric", day: "numeric" }).format(SAMPLE_DATE);

interface Props {
  churchId: string;
  saveTrigger: Date | null;
  onSaveComplete?: (ok: boolean) => void;
}

export const RegionSettingsEdit: React.FC<Props> = (props) => {
  const [value, setValue] = useState<string>(getDefaultRegion() || "en-US");
  const [setting, setSetting] = useState<GenericSettingInterface | null>(null);
  const [phoneFormat, setPhoneFormat] = useState<string>("international");
  const [phoneSetting, setPhoneSetting] = useState<GenericSettingInterface | null>(null);
  const [worshipDay, setWorshipDay] = useState<string>("0");
  const [worshipDaySetting, setWorshipDaySetting] = useState<GenericSettingInterface | null>(null);
  const [error, setError] = useState("");

  const save = async () => {
    const s: GenericSettingInterface = setting === null ? { churchId: props.churchId, public: 1, keyName: "region" } : setting;
    s.value = value;
    s.public = 1;
    const ps: GenericSettingInterface = phoneSetting === null ? { churchId: props.churchId, public: 1, keyName: "phoneFormat" } : phoneSetting;
    ps.value = phoneFormat;
    ps.public = 1;
    const ws: GenericSettingInterface = worshipDaySetting === null ? { churchId: props.churchId, public: 1, keyName: "worshipDay" } : worshipDaySetting;
    ws.value = worshipDay;
    ws.public = 1;
    try {
      await ApiHelper.post("/settings", [s, ps, ws], "MembershipApi");
      DateHelper.setLocale(value);
      WorshipDayHelper.set(worshipDay);
      setError("");
      props.onSaveComplete?.(true);
    } catch (e) {
      setError((e instanceof Error ? e.message : "") || Locale.label("common.saveError"));
      props.onSaveComplete?.(false);
    }
  };

  const checkSave = () => {
    if (props.saveTrigger !== null) save();
  };

  const loadData = async () => {
    const settings = await ApiHelper.get("/settings", "MembershipApi");
    const regionSetting = settings.filter((c: GenericSettingInterface) => c.keyName === "region");
    if (regionSetting.length > 0) {
      setSetting(regionSetting[0]);
      setValue(DateHelper.normalizeLocale(regionSetting[0].value));
    }
    const phone = settings.find((c: GenericSettingInterface) => c.keyName === "phoneFormat");
    if (phone) {
      setPhoneSetting(phone);
      setPhoneFormat(phone.value === "local" ? "local" : "international");
    }
    const day = settings.find((c: GenericSettingInterface) => c.keyName === "worshipDay");
    if (day) {
      setWorshipDaySetting(day);
      setWorshipDay(String(WorshipDayHelper.parse(day.value)));
    }
  };

  useEffect(() => {
    if (!UniqueIdHelper.isMissing(props.churchId)) loadData();
  }, [props.churchId]);
  useEffect(checkSave, [props.saveTrigger]);

  const options = REGIONS.includes(value) ? REGIONS : [...REGIONS, value];

  return (
    <Box>
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      <FormControl fullWidth size="small">
        <InputLabel id="region-select-label">{Locale.label("settings.regionSettingsEdit.region")}</InputLabel>
        <Select
          labelId="region-select-label"
          label={Locale.label("settings.regionSettingsEdit.region")}
          name="region"
          value={value}
          onChange={(e) => setValue(e.target.value as string)}
          inputProps={{ "data-testid": "region-select-input" }}
          data-testid="region-select"
        >
          {options.map((r) => (
            <MenuItem key={r} value={r} data-testid={"region-option-" + r}>
              <Box>
                <Typography variant="body2">{regionName(r)}</Typography>
                <Typography variant="caption" color="text.secondary">{regionSample(r)}</Typography>
              </Box>
            </MenuItem>
          ))}
        </Select>
        <FormHelperText>{Locale.label("settings.regionSettingsEdit.helperText")}</FormHelperText>
      </FormControl>
      <FormControl fullWidth size="small" sx={{ mt: 3 }}>
        <InputLabel id="phone-format-select-label">{Locale.label("settings.regionSettingsEdit.phoneFormat")}</InputLabel>
        <Select
          labelId="phone-format-select-label"
          label={Locale.label("settings.regionSettingsEdit.phoneFormat")}
          name="phoneFormat"
          value={phoneFormat}
          onChange={(e) => setPhoneFormat(e.target.value as string)}
          data-testid="phone-format-select"
        >
          <MenuItem value="international" data-testid="phone-format-option-international">{Locale.label("settings.regionSettingsEdit.phoneInternational")}</MenuItem>
          <MenuItem value="local" data-testid="phone-format-option-local">{Locale.label("settings.regionSettingsEdit.phoneLocal")}</MenuItem>
        </Select>
        <FormHelperText>{Locale.label("settings.regionSettingsEdit.phoneHelperText")}</FormHelperText>
      </FormControl>
      <FormControl fullWidth size="small" sx={{ mt: 3 }}>
        <InputLabel id="worship-day-select-label">{Locale.label("settings.regionSettingsEdit.worshipDay", "Worship day")}</InputLabel>
        <Select
          labelId="worship-day-select-label"
          label={Locale.label("settings.regionSettingsEdit.worshipDay", "Worship day")}
          name="worshipDay"
          value={worshipDay}
          onChange={(e) => setWorshipDay(e.target.value as string)}
          data-testid="worship-day-select"
        >
          {[0, 1, 2, 3, 4, 5, 6].map((d) => (
            <MenuItem key={d} value={String(d)} data-testid={"worship-day-option-" + d}>{weekdayName(d, value)}</MenuItem>
          ))}
        </Select>
        <FormHelperText>{Locale.label("settings.regionSettingsEdit.worshipDayHelper", "The day your main service meets. The dashboard counts, labels and goes live on this day.")}</FormHelperText>
      </FormControl>
    </Box>
  );
};
