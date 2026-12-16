import { useEffect, useState } from "react";
import { ApiHelper, Locale } from "@churchapps/apphelper";
import { type ApiListType } from "@churchapps/helpers";
import { useConfirmDelete } from "../../hooks";

export const toNum = (v: unknown) => (v === null || v === undefined || v === "" ? null : Number(v));

interface EditableRowListOptions<T> {
  loadUrl: string;
  saveUrl: string;
  deleteUrlPrefix: string;
  api: ApiListType;
  newRow: (current: T[]) => T;
  enabled?: boolean;
  sortBy?: keyof T;
  filter?: (row: T) => boolean;
  coerce?: (row: T) => unknown;
}

export function useEditableRowList<T extends { id?: string }>(options: EditableRowListOptions<T>) {
  const { loadUrl, saveUrl, deleteUrlPrefix, api, newRow, enabled = true, sortBy, filter, coerce } = options;
  const [rows, setRows] = useState<T[]>([]);
  const [snapshot, setSnapshot] = useState("[]");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { confirm, ConfirmDialogElement } = useConfirmDelete();

  const [loadedUrl, setLoadedUrl] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);
  const ready = enabled && loadedUrl === loadUrl;

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    setLoadedUrl(null);
    setError(null);
    ApiHelper.get(loadUrl, api).then((data: T[]) => {
      if (cancelled) return;
      const list = data || [];
      const sorted = sortBy ? [...list].sort((a, b) => (Number(a[sortBy]) || 0) - (Number(b[sortBy]) || 0)) : list;
      setRows(sorted);
      setSnapshot(JSON.stringify(sorted));
      setLoadedUrl(loadUrl);
    }).catch(() => {
      if (!cancelled) setError(Locale.label("dashboard.loadError"));
    });
    return () => { cancelled = true; };
  }, [loadUrl, enabled, api, sortBy, revision]);

  // Inputs store their raw text (e.g. "12" for a numeric field) until coerce runs on save.
  const update = (i: number, field: keyof T, value: unknown) => {
    setRows((prev) => prev.map((r, idx) => (idx === i ? { ...r, [field]: value } : r)));
  };

  const addRow = () => setRows((prev) => [...prev, newRow(prev)]);

  const removeRow = async (i: number) => {
    const row = rows[i];
    if (row.id) {
      if (!(await confirm(Locale.label("registrations.commerce.removeConfirm")))) return;
      setError(null);
      try {
        await ApiHelper.delete(`${deleteUrlPrefix}${row.id}`, api);
      } catch (e) {
        setError((e as { message?: string } | null | undefined)?.message || Locale.label("common.saveError"));
        return;
      }
      setSnapshot((prev) => JSON.stringify((JSON.parse(prev) as T[]).filter((r) => r.id !== row.id)));
    }
    setRows((prev) => prev.filter((_, idx) => idx !== i));
  };

  const save = async (): Promise<boolean> => {
    setSaving(true);
    setError(null);
    try {
      const kept = filter ? rows.filter(filter) : rows;
      const payload = coerce ? kept.map(coerce) : kept;
      if (payload.length > 0) await ApiHelper.post(saveUrl, payload, api);
      setLoadedUrl(null);
      setRevision((value) => value + 1);
      return true;
    } catch (e) {
      setError((e as { message?: string } | null | undefined)?.message || Locale.label("common.saveError"));
      return false;
    } finally {
      setSaving(false);
    }
  };

  const dirty = ready && JSON.stringify(rows) !== snapshot;

  return { rows, ready, saving, error, dirty, update, addRow, removeRow, save, ConfirmDialogElement };
}
