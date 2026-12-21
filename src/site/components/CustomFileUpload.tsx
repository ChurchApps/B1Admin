import { useState, useEffect, useRef } from "react";
import { FileHelper, type FileInterface } from "@churchapps/helpers";
import { LinearProgress, Box, Typography, Button, IconButton, Stack } from "@mui/material";
import {
  InsertDriveFile as FileIcon,
  Cancel as CancelIcon,
  CloudUpload as UploadIcon,
  CheckCircle as CheckCircleIcon
} from "@mui/icons-material";
import { ApiHelper, Locale } from "@churchapps/apphelper";

interface Props {
  contentType: string;
  contentId: string;
  pendingSave: boolean;
  saveCallback: (file: FileInterface) => void;
  accept?: string;
  errorCallback?: () => void;
  onFileSelected?: () => void;
  // Lets the chooser pick several files; each uploads in turn. Off by default.
  multiple?: boolean;
}

// The file record posted to /files; fileContents carries the FileReader data URL when there is no presigned upload.
type PendingFile = Omit<FileInterface, "fileContents"> & { fileContents?: string | ArrayBuffer | null };

export function CustomFileUpload(props: Props) {
  const [file] = useState<FileInterface>({});
  const [uploadedFiles, setUploadedFiles] = useState<File[]>([]);
  const [currentIndex, setCurrentIndex] = useState<number>(-1);
  const [doneCount, setDoneCount] = useState<number>(0);
  const [uploadProgress, setUploadProgress] = useState<number>(-1);
  const [uploadError, setUploadError] = useState<string>("");
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    e.preventDefault();
    if (e.target.files && e.target.files.length > 0) {
      setUploadedFiles(props.multiple ? Array.from(e.target.files) : [e.target.files[0]]);
      setDoneCount(0);
      setCurrentIndex(-1);
      setUploadError("");
      props.onFileSelected?.();
    }
  };

  const handleClear = () => {
    setUploadedFiles([]);
    setCurrentIndex(-1);
    setDoneCount(0);
    setUploadProgress(-1);
    setUploadError("");
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const convertBase64 = (uploadedFile: File): Promise<string | ArrayBuffer | null> =>
    new Promise((resolve, reject) => {
      const fileReader = new FileReader();
      fileReader.readAsDataURL(uploadedFile);
      fileReader.onload = () => {
        resolve(fileReader.result);
      };
      fileReader.onerror = (error) => {
        reject(error);
      };
    });

  const getErrorMessage = (error: unknown) => {
    const message = String((error as Error)?.message || error);
    if (message.includes("storage_quota_exceeded")) return Locale.label("fileUpload.quotaExceeded", "Storage quota exceeded. Delete unused files or upgrade your storage plan.");
    if (message.includes("storage_provider_error")) return message.substring(message.indexOf("storage_provider_error"));
    if (message.includes("unsupported_audio_format")) return Locale.label("songs.audio.unsupportedFileType", "Unsupported file type. Please upload an MP3, M4A, or AAC audio file, or a PDF chart.");
    if (message.includes("invalid_pdf")) return Locale.label("songs.audio.invalidPdf", "This file is not a valid PDF.");
    if (message.includes("pdf_too_large")) return Locale.label("songs.audio.pdfTooLarge", "PDF is too large. Maximum size is 4 MB.");
    if (message.includes("file_too_large")) return Locale.label("songs.audio.tooLarge", "File is too large. Maximum size is 25 MB.");
    return Locale.label("fileUpload.uploadFailed", "Upload failed. Please try again.");
  };

  const saveOne = async (uploadedFile: File): Promise<FileInterface> => {
    const f: PendingFile = { ...file };
    f.size = uploadedFile.size;
    f.fileType = uploadedFile.type;
    f.fileName = uploadedFile.name;
    f.contentType = props.contentType;
    f.contentId = props.contentId;
    const preUploaded = await preUpload(uploadedFile);
    if (!preUploaded) f.fileContents = await convertBase64(uploadedFile);
    else if (preUploaded.externalId) f.externalId = preUploaded.externalId;
    const data: FileInterface[] = await ApiHelper.post("/files", [f], "ContentApi");
    return data[0];
  };

  const handleSave = async () => {
    if (uploadedFiles.length === 0) return;
    let lastSaved: FileInterface = file;
    for (let i = 0; i < uploadedFiles.length; i++) {
      const uploadedFile = uploadedFiles[i];
      setCurrentIndex(i);
      setUploadProgress(0);
      try {
        lastSaved = await saveOne(uploadedFile);
        setDoneCount(i + 1);
      } catch (error) {
        // Stop on the first failure (a quota error fails every later file too); keep the files not yet uploaded.
        setUploadProgress(-1);
        setCurrentIndex(-1);
        setDoneCount(0);
        setUploadedFiles(uploadedFiles.slice(i));
        const message = getErrorMessage(error);
        setUploadError(props.multiple ? uploadedFile.name + ": " + message : message);
        props.errorCallback?.();
        return;
      }
    }
    handleClear();
    props.saveCallback(lastSaved);
  };

  const checkSave = () => {
    if (props.pendingSave) {
      if (uploadedFiles.length > 0 && uploadedFiles.some((f) => f.size > 0)) {
        handleSave();
      } else {
        props.saveCallback(file);
      }
    }
  };

  const preUpload = async (uploadedFile: File): Promise<{ externalId?: string } | false> => {
    const params = {
      fileName: uploadedFile.name,
      contentType: props.contentType,
      contentId: props.contentId,
      size: uploadedFile.size,
      mimeType: uploadedFile.type
    };
    const presigned = await ApiHelper.post("/files/postUrl", params, "ContentApi");
    if (presigned.error) throw new Error(presigned.error);
    if (presigned.key === undefined) return false;
    return FileHelper.uploadPresignedFile(presigned, uploadedFile, setUploadProgress);
  };

  useEffect(checkSave, [props.pendingSave]);



  if (uploadedFiles.length > 0) {
    const isUploading = uploadProgress > -1 && props.pendingSave;
    return (
      <Box
        sx={{
          border: "2px dashed",
          borderColor: "success.main",
          backgroundColor: "var(--b1-success-bg)",
          color: "success.main",
          borderRadius: "var(--b1-radius-panel)",
          p: 3,
          animation: "fadeIn 0.3s ease",
          transition: "all 0.2s ease"
        }}
      >
        <Stack spacing={1.5} sx={{ width: "100%" }}>
          {uploadedFiles.map((uploadedFile, i) => (
            <Stack key={i} spacing={1} sx={{ width: "100%" }} data-testid="file-upload-selected">
              <Stack direction="row" spacing={1.5} alignItems="center" justifyContent="space-between" sx={{ overflow: "hidden" }}>
                <Stack direction="row" spacing={1.5} alignItems="center" sx={{ overflow: "hidden", opacity: isUploading && i > currentIndex ? 0.6 : 1 }}>
                  <CheckCircleIcon sx={{ color: "success.main" }} />
                  <FileIcon sx={{ color: "success.main" }} />
                  <Typography
                    variant="body2"
                    sx={{
                      fontWeight: 500,
                      textOverflow: "ellipsis",
                      overflow: "hidden",
                      whiteSpace: "nowrap"
                    }}
                  >
                    {uploadedFile.name}
                  </Typography>
                </Stack>
                {!isUploading && i === 0 && (
                  <IconButton aria-label={Locale.label("common.close")} size="small" onClick={handleClear} sx={{ color: "success.main" }}>
                    <CancelIcon />
                  </IconButton>
                )}
              </Stack>
              {isUploading && i === currentIndex && i >= doneCount && (
                <Box sx={{ width: "100%" }}>
                  <LinearProgress variant="determinate" value={uploadProgress} sx={{ height: 4, borderRadius: 2, backgroundColor: "background.paper", "& .MuiLinearProgress-bar": { backgroundColor: "success.main" } }} />
                  <Typography variant="caption" sx={{ color: "success.main", display: "block", mt: 0.5, textAlign: "right", fontWeight: 600 }}>
                    {uploadProgress}%
                  </Typography>
                </Box>
              )}
            </Stack>
          ))}
          {uploadError && (
            <Typography variant="body2" color="error" data-testid="file-upload-error">
              {uploadError}
            </Typography>
          )}
        </Stack>
      </Box>
    );
  }

  return (
    <Box
      sx={{
        border: "2px dashed",
        borderColor: "divider",
        borderRadius: "var(--b1-radius-panel)",
        p: 3,
        textAlign: "center",
        "&:hover": { borderColor: "primary.main", backgroundColor: "action.hover" },
        transition: "all 0.2s ease"
      }}
    >
      <input
        id="fileUpload"
        type="file"
        accept={props.accept}
        ref={fileInputRef}
        onChange={handleChange}
        multiple={props.multiple}
        style={{ display: "none" }}
        data-testid="file-upload-input"
      />
      <Button
        variant="outlined"
        color="primary"
        startIcon={<UploadIcon />}
        onClick={() => fileInputRef.current?.click()}
        data-testid="choose-file-btn"
      >
        {props.multiple ? Locale.label("fileUpload.chooseFiles", "Choose Files") : Locale.label("fileUpload.chooseFile", "Choose File")}
      </Button>
    </Box>
  );
}

