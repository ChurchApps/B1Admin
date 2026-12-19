import { useState } from "react";
import type { FileInterface } from "../../helpers/Interfaces";
import { Box, Grid, Table, TableBody, TableCell, TableHead, TableRow, Typography, Stack, LinearProgress } from "@mui/material";
import { ApiHelper, Loading, Locale } from "@churchapps/apphelper";
import { useQuery } from "@tanstack/react-query";
import { CloudUpload as UploadIcon, InsertDriveFile as FileIcon } from "@mui/icons-material";
import { HeaderPrimaryButton, PageContainer, PageHeader, Surface, TextAction, VerbRow, stackedListSx, ErrorState, tableScrollSx } from "../../components/ui";
import { useConfirmDelete } from "../../hooks";
import { CustomFileUpload } from "./CustomFileUpload";


export function FilesManager() {
  const [pendingFileSave, setPendingFileSave] = useState(false);
  const [copiedId, setCopiedId] = useState<string>("");
  const filesQuery = useQuery<FileInterface[]>({ queryKey: ["/files", "ContentApi"] });
  const storageStatus = useQuery<{ provider?: string; usedBytes?: number; quotaBytes?: number }>({ queryKey: ["/storage/status", "ContentApi"] });
  const files = filesQuery.data || [];
  const { confirm, ConfirmDialogElement } = useConfirmDelete();

  let usedSpace = 0;
  files?.forEach((f) => (usedSpace += f.size || 0));
  const providerQuota = storageStatus.data?.quotaBytes || 0;
  if (providerQuota > 0 && storageStatus.data?.usedBytes !== undefined) usedSpace = storageStatus.data.usedBytes;
  const quotaLimit = providerQuota > 0 ? providerQuota : 100000000;
  // linked BYOS storage reports no quota — the church's own account is the limit
  const storageProvider = storageStatus.data?.provider || "churchapps";
  const unlimited = storageProvider !== "churchapps" && providerQuota === 0;

  const handleFileSaved = () => {
    setPendingFileSave(false);
    filesQuery.refetch();
    storageStatus.refetch();
  };

  // Files saved before a failure in a multi-file upload still belong in the table.
  const handleFileError = () => {
    setPendingFileSave(false);
    filesQuery.refetch();
    storageStatus.refetch();
  };

  const canUpload = unlimited || usedSpace < quotaLimit;

  const openUpload = () => {
    document.querySelector("[data-testid='file-upload-inputbox']")?.scrollIntoView({ behavior: "smooth", block: "start" });
    document.getElementById("fileUpload")?.click();
  };

  const handleCopyLink = async (file: FileInterface) => {
    await navigator.clipboard.writeText(file.contentPath || "");
    setCopiedId(file.id || "");
  };

  const handleDelete = async (file: FileInterface) => {
    if (await confirm(Locale.label("site.files.confirmDelete") + " '" + file.fileName + "'?")) {
      await ApiHelper.delete("/files/" + file.id, "ContentApi");
      filesQuery.refetch();
    }
  };

  const formatSize = (bytes: number) => {
    let result = bytes.toString() + "b";
    if (bytes > 1000000000) result = (Math.round(bytes / 10000000) / 100).toString() + "GB";
    else if (bytes > 1000000) result = (Math.round(bytes / 10000) / 100).toString() + "MB";
    else if (bytes > 1000) result = (Math.round(bytes / 10) / 100).toString() + "KB";
    return result;
  };

  const getStorage = () => {
    if (unlimited) {
      return (
        <Box sx={{ mb: 2 }}>
          <Typography variant="body2">
            {Locale.label("site.filesManager.storage")} {formatSize(usedSpace)} · {Locale.label("site.filesManager.externalStorage", "Stored in your linked account")}
          </Typography>
        </Box>
      );
    }
    const percent = Math.min(100, (usedSpace / quotaLimit) * 100);
    return (
      <Box sx={{ mb: 2 }}>
        <Typography variant="body2" sx={{ mb: 1 }}>
          {Locale.label("site.filesManager.storage")} {formatSize(usedSpace)} / {formatSize(quotaLimit)}
        </Typography>
        <Box sx={{ display: "flex", alignItems: "center" }}>
          <Box sx={{ width: "100%", mr: 1 }}>
            <LinearProgress aria-label={Locale.label("site.filesManager.storage")} variant="determinate" value={percent} sx={{ height: 8, borderRadius: 4 }} />
          </Box>
          <Box sx={{ minWidth: 35 }}>
            <Typography variant="body2" color="text.secondary">
              {`${Math.round(percent)}%`}
            </Typography>
          </Box>
        </Box>
      </Box>
    );
  };

  const fileRows = files?.length > 0
    ? files.map((file) => (
      <TableRow key={file.id}>
        <TableCell>
          <Stack direction="row" spacing={1} alignItems="center">
            <FileIcon sx={{ fontSize: 20, color: "text.secondary" }} />
            <a href={file.contentPath} target="_blank" rel="noopener noreferrer" style={{ textDecoration: "none" }}>
              <Typography variant="body2" sx={{ color: "primary.main", fontWeight: 600, "&:hover": { textDecoration: "underline" } }}>
                {file.fileName}
              </Typography>
            </a>
          </Stack>
        </TableCell>
        <TableCell align="right">
          <Typography variant="body2" color="text.secondary">
            {formatSize(file.size || 0)}
          </Typography>
        </TableCell>
        <TableCell align="right">
          <VerbRow sx={{ justifyContent: "flex-end", flexWrap: "nowrap" }}>
            <TextAction small onClick={() => handleCopyLink(file)} aria-label={copiedId === file.id ? Locale.label("site.filesManager.copied") : Locale.label("site.filesManager.copyLink")} data-testid={`copy-file-${file.id}-link`}>
              {copiedId === file.id ? Locale.label("site.filesManager.copied") : Locale.label("site.filesManager.copyLink")}
            </TextAction>
            <TextAction small onClick={() => handleDelete(file)} aria-label={Locale.label("common.delete")} data-testid={`delete-file-${file.id}-button`}>{Locale.label("common.delete")}</TextAction>
          </VerbRow>
        </TableCell>
      </TableRow>
    ))
    : (
      <TableRow>
        <TableCell colSpan={3}>
          <Typography variant="body2" color="text.secondary">{Locale.label("site.filesManager.noFilesYet")}. {Locale.label("site.filesManager.getStarted")}</Typography>
        </TableCell>
      </TableRow>
    );

  return (
    <>
      {ConfirmDialogElement}
      <PageHeader title={Locale.label("site.filesPage.title")} subtitle={Locale.label("site.filesPage.subtitle")}>
        {canUpload && (
          <HeaderPrimaryButton startIcon={<UploadIcon />} onClick={openUpload} data-testid="upload-file-button">{Locale.label("site.files.uploadFiles")}</HeaderPrimaryButton>
        )}
      </PageHeader>
      <PageContainer>
        <Grid container spacing={3} alignItems="flex-start">
          <Grid size={{ xs: 12, lg: 8 }}>
            <Surface disablePadding sx={{ px: { xs: 2, sm: 0 } }}>
              {filesQuery.isLoading ? <Loading /> : filesQuery.isLoadingError ? (
                <ErrorState bordered={false} onRetry={() => filesQuery.refetch()} />
              ) : (
                <Box sx={tableScrollSx} role="region" aria-label={Locale.label("site.filesManager.files")} tabIndex={0}>
                  <Table sx={stackedListSx}>
                    <TableHead>
                      <TableRow>
                        <TableCell>{Locale.label("site.filesManager.name")}</TableCell>
                        <TableCell align="right">{Locale.label("site.filesManager.size")}</TableCell>
                        <TableCell align="right"><span className="sr-only">{Locale.label("common.actions")}</span></TableCell>
                      </TableRow>
                    </TableHead>
                    <TableBody data-testid="files-table-body">
                      {fileRows}
                    </TableBody>
                  </Table>
                </Box>
              )}
            </Surface>
          </Grid>
          <Grid size={{ xs: 12, lg: 4 }}>
            <Surface data-testid="file-upload-inputbox">
              <Typography variant="h3" component="h2" sx={{ mb: 2 }}>{Locale.label("site.files.uploadFiles")}</Typography>
              {getStorage()}
              {!unlimited && providerQuota === 0 && (
                <Typography variant="body2" sx={{ mb: 2, color: "text.secondary" }}>
                  {Locale.label("site.files.storageInfo")}
                </Typography>
              )}
              {canUpload && (
                <CustomFileUpload contentType="website" contentId="" pendingSave={pendingFileSave} saveCallback={handleFileSaved} errorCallback={handleFileError} onFileSelected={() => setPendingFileSave(true)} multiple />
              )}
            </Surface>
          </Grid>
        </Grid>
      </PageContainer>
    </>
  );
}
