import { ScrollableTable } from "../../components/ui/ScrollableTable";
import React from "react";
import { type DomainInterface } from "@churchapps/helpers";
import { ArrayHelper, ApiHelper, Locale } from "@churchapps/apphelper";
import { TextField, TableCell, TableBody, TableRow, TableHead, Alert, Box, Typography, FormControl, MenuItem, Select, type SelectChangeEvent } from "@mui/material";
import DeleteOutlineIcon from "@mui/icons-material/DeleteOutline";
import AddCircleOutlineIcon from "@mui/icons-material/AddCircleOutline";
import LinkIcon from "@mui/icons-material/Link";
import { AppIconButton } from "../../components/ui/AppIconButton";
import type { SiteInterface } from "../../helpers/Interfaces";

interface DomainWithSite extends DomainInterface {
  siteId?: string;
}

interface Props {
  churchId: string;
  saveTrigger: Date | null;
  onSaveComplete?: (ok: boolean) => void;
}

export const DomainSettingsEdit: React.FC<Props> = (props) => {
  const [domains, setDomains] = React.useState<DomainWithSite[]>([]);
  const [originalDomains, setOriginalDomains] = React.useState<DomainWithSite[]>([]);
  const [addDomainName, setAddDomainName] = React.useState("");
  const [error, setError] = React.useState("");
  const [sites, setSites] = React.useState<SiteInterface[]>([]);

  const validateDomainName = (domain: string): string => {
    if (!domain || domain.trim() === "") {
      return Locale.label("settings.domain.errorInvalid");
    }

    let cleanDomain = domain.trim().toLowerCase();

    // Remove protocol if present
    if (cleanDomain.startsWith("http://") || cleanDomain.startsWith("https://")) {
      return Locale.label("settings.domain.errorInvalid");
    }

    // Remove trailing slash if present
    if (cleanDomain.endsWith("/")) {
      cleanDomain = cleanDomain.slice(0, -1);
    }

    // Check for path or other invalid characters
    if (cleanDomain.includes("/")) {
      return Locale.label("settings.domain.errorInvalid");
    }

    // Domain must have at least one dot (e.g., example.com)
    if (!cleanDomain.includes(".")) {
      return Locale.label("settings.domain.errorInvalid");
    }

    // Basic domain format validation
    const domainRegex = /^(?!-)[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/;
    if (!domainRegex.test(cleanDomain)) {
      return Locale.label("settings.domain.errorInvalid");
    }

    // Check for duplicate
    if (domains.some(d => d.domainName?.toLowerCase() === cleanDomain)) {
      return Locale.label("settings.domain.errorInvalid");
    }

    return "";
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
    e.preventDefault();
    switch (e.target.name) {
      case "domainName":
        setAddDomainName(e.target.value);
        setError("");
        break;
    }
  };

  const cleanDomainName = (domain: string) => {
    const cleanDomain = domain.trim().toLowerCase();
    return cleanDomain.endsWith("/") ? cleanDomain.slice(0, -1) : cleanDomain;
  };

  const save = async () => {
    // A domain typed into the box but not yet added with + is saved too.
    let toSave = domains;
    if (addDomainName.trim()) {
      const validationError = validateDomainName(addDomainName);
      if (validationError) {
        setError(validationError);
        props.onSaveComplete?.(false);
        return;
      }
      toSave = [...domains, { domainName: cleanDomainName(addDomainName) }];
    }
    try {
      for (const d of originalDomains) {
        if (!ArrayHelper.getOne(toSave, "id", d.id)) await ApiHelper.delete("/domains/" + d.id, "MembershipApi");
      }
      // One upsert for the whole list: rows without id are creates, rows with id are
      // updates carrying their (possibly changed) siteId.
      if (toSave.length > 0) await ApiHelper.post("/domains", toSave, "MembershipApi");
      setAddDomainName("");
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
    const data = await ApiHelper.get("/domains", "MembershipApi");
    setOriginalDomains(data);
    setDomains(data);
    try {
      const siteData = await ApiHelper.get("/sites", "MembershipApi");
      setSites(Array.isArray(siteData) ? siteData : []);
    } catch {
      // Older APIs may not expose /sites — hide the per-domain site column.
      setSites([]);
    }
  };

  const handleAdd = (e: React.SyntheticEvent) => {
    e.preventDefault();
    const validationError = validateDomainName(addDomainName);
    if (validationError) {
      setError(validationError);
      return;
    }

    const doms: DomainWithSite[] = [...domains];
    doms.push({ domainName: cleanDomainName(addDomainName) });
    setDomains(doms);
    setAddDomainName("");
    setError("");
  };

  const handleDelete = (index: number) => {
    const doms: DomainWithSite[] = [...domains];
    doms.splice(index, 1);
    setDomains(doms);
  };

  const handleSiteChange = (index: number, e: SelectChangeEvent) => {
    const doms: DomainWithSite[] = [...domains];
    doms[index] = { ...doms[index], siteId: e.target.value };
    setDomains(doms);
  };

  const getRows = () => {
    const result: JSX.Element[] = [];
    let idx = 0;
    domains.forEach((d) => {
      const index = idx;
      result.push(
        <TableRow key={index}>
          <TableCell sx={{ py: 1.5 }}>
            <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
              <LinkIcon sx={{ color: "text.disabled", fontSize: 18 }} />
              <Typography variant="body2">{d.domainName}</Typography>
            </Box>
          </TableCell>
          {sites.length > 0 && (
            <TableCell sx={{ py: 1.5 }}>
              <FormControl size="small" fullWidth>
                <Select value={d.siteId || ""} onChange={(e) => handleSiteChange(index, e)} displayEmpty data-testid={`domain-site-select-${d.domainName}`} inputProps={{ "aria-label": Locale.label("settings.domainSettingsEdit.site") }}>
                  <MenuItem value="">{Locale.label("settings.domainSettingsEdit.mainWebsite")}</MenuItem>
                  {sites.map((s) => (<MenuItem key={s.id} value={s.id}>{s.name}</MenuItem>))}
                </Select>
              </FormControl>
            </TableCell>
          )}
          <TableCell sx={{ py: 1.5, width: 50 }}>
            <AppIconButton label={Locale.label("common.delete")} icon={<DeleteOutlineIcon />} intent="remove" onClick={() => handleDelete(index)} />
          </TableCell>
        </TableRow>
      );
      idx++;
    });
    return result;
  };

  React.useEffect(() => {
    if (props.churchId) loadData();
  }, [props.churchId]);
  React.useEffect(checkSave, [props.saveTrigger]);

  return (
    <Box>
      <Box sx={{
        p: 2,
        mb: 2,
        bgcolor: "action.hover",
        borderRadius: "var(--b1-radius-control)",
        border: "1px solid",
        borderColor: "divider"
      }}>
        <Typography variant="body2" color="text.secondary" sx={{ lineHeight: 1.7 }}>
          {Locale.label("settings.domainSettingsEdit.domMsg")} <Box component="code" sx={{ bgcolor: "action.selected", px: 0.75, py: 0.25, borderRadius: "var(--b1-radius-control)", fontFamily: "monospace" }}>CNAME: proxy.b1.church</Box>
          {Locale.label("settings.domainSettingsEdit.domMsg2")} <Box component="code" sx={{ bgcolor: "action.selected", px: 0.75, py: 0.25, borderRadius: "var(--b1-radius-control)", fontFamily: "monospace" }}>A: 3.23.251.61</Box>
        </Typography>
      </Box>

      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

      <ScrollableTable label={Locale.label("settings.domainSettingsEdit.domain")} size="small">
        <TableHead>
          <TableRow>
            <TableCell sx={{ py: 1.5 }}>{Locale.label("settings.domainSettingsEdit.domain")}</TableCell>
            {sites.length > 0 && <TableCell sx={{ py: 1.5 }}>{Locale.label("settings.domainSettingsEdit.site")}</TableCell>}
            <TableCell sx={{ py: 1.5, width: 50 }}><span className="sr-only">{Locale.label("common.actions")}</span></TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {getRows()}
          <TableRow>
            <TableCell sx={{ py: 1 }}>
              <TextField slotProps={{ htmlInput: { "aria-label": Locale.label("settings.domain.domainPlaceholder") } }}
                fullWidth
                name="domainName"
                size="small"
                value={addDomainName}
                onChange={handleChange}
                onKeyDown={(e) => { if (e.key === "Enter") handleAdd(e); }}
                placeholder={Locale.label("settings.domain.domainPlaceholder")}
                error={!!error}
              />
            </TableCell>
            {sites.length > 0 && <TableCell sx={{ py: 1 }} />}
            <TableCell sx={{ py: 1 }}>
              <AppIconButton label={Locale.label("common.add")} icon={<AddCircleOutlineIcon />} tone="card" intent="add" onClick={handleAdd} />
            </TableCell>
          </TableRow>
        </TableBody>
      </ScrollableTable>
    </Box>
  );
};
