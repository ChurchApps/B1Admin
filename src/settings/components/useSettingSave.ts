import { useEffect, useState } from "react";
import { ApiHelper, Locale } from "@churchapps/apphelper";
import type { GenericSettingInterface } from "@churchapps/helpers";

export interface SettingEditorProps {
  setting: GenericSettingInterface;
  saveTrigger: Date | null;
  onSaveComplete: (ok: boolean) => void;
}

export function useSettingSave({ setting, saveTrigger, onSaveComplete }: SettingEditorProps, value: string | null) {
  const [error, setError] = useState("");

  useEffect(() => {
    if (!saveTrigger) return;
    const save = async () => {
      try {
        if (value !== null) await ApiHelper.post("/settings", [{ ...setting, value }], "MembershipApi");
        else if (setting.id) await ApiHelper.delete("/settings/" + setting.id, "MembershipApi");
        setError("");
        onSaveComplete(true);
      } catch (e) {
        setError((e instanceof Error && e.message) || Locale.label("common.saveError"));
        onSaveComplete(false);
      }
    };
    void save();
  }, [saveTrigger]);

  return error;
}
