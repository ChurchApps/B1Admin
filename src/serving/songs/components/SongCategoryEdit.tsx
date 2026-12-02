import React from "react";
import { ApiHelper, Locale } from "@churchapps/apphelper";
import { useQuery } from "@tanstack/react-query";
import { type SongInterface } from "../../../helpers";
import { FormCard } from "../../../components/ui";
import { ComboBox } from "../../../components";

interface Props {
  song: SongInterface;
  onSave: () => void;
}

// The category lives on the church's own song row, not on the shared song details,
// so it is saved by its own card through POST /songs (#1730).
export const SongCategoryEdit: React.FC<Props> = (props) => {
  const [value, setValue] = React.useState(props.song.categoryName || "");
  const [saving, setSaving] = React.useState(false);
  const categories = useQuery<string[]>({ queryKey: ["/songs/categories", "ContentApi"], placeholderData: [] });
  const options = React.useMemo(() => [...(categories.data || [])].sort((a, b) => a.localeCompare(b)), [categories.data]);

  React.useEffect(() => { setValue(props.song.categoryName || ""); }, [props.song.categoryName]);

  const handleSave = async () => {
    setSaving(true);
    try {
      await ApiHelper.post("/songs", [{ ...props.song, categoryName: value.trim().slice(0, 50) }], "ContentApi");
      await categories.refetch();
      props.onSave();
    } finally {
      setSaving(false);
    }
  };

  return (
    <FormCard title={Locale.label("songs.category", "Category")} icon="label" onSave={handleSave} isSubmitting={saving} data-testid="song-category-card">
      <ComboBox
        value={value}
        onChange={(v) => setValue(v.slice(0, 50))}
        label={Locale.label("songs.category", "Category")}
        options={options}
        testId="song-category"
        placeholder={Locale.label("songs.categoryPlaceholder", "e.g. Sunday, Christmas, Youth")}
      />
    </FormCard>
  );
};
