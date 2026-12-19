"use client";

import { ApiHelper, ErrorMessages, FileHelper, ImageEditor, Locale, TabPanel } from "@churchapps/apphelper";
import { CommonEnvironmentHelper } from "@churchapps/helpers";
import { Box, Button, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle, FormControl, Grid, InputLabel, LinearProgress, List, ListItem, ListItemText, MenuItem, Select, Tab, Tabs, Typography } from "@mui/material";
import { CloudUpload as CloudUploadIcon, DeleteOutline as DeleteOutlineIcon } from "@mui/icons-material";
import React, { useState } from "react";
import { AppIconButton } from "../ui/AppIconButton";
import { StockPhotos } from "./StockPhotos";
import { useConfirmDelete } from "../../hooks";

interface Props {
  aspectRatio: number,
  onSelect: (img: string) => void,
  // Supports both onClose and onCancel; callers across B1Admin use either name.
  onClose?: () => void,
  onCancel?: () => void,
  // Optional override; defaults to the environment's content root.
  contentRoot?: string
}

interface BatchItem { name: string, status: "waiting" | "uploading" | "done" | "failed" }

export const GalleryModal: React.FC<Props> = (props: Props) => {
  const [images, setImages] = useState<string[]>([]);
  const [tabIndex, setTabIndex] = React.useState(0);
  const [aspectRatio, setAspectRatio] = React.useState(Math.round(props.aspectRatio * 100) / 100);
  const [editorPhotoUrl, setEditorPhotoUrl] = React.useState("");
  const [uploadError, setUploadError] = useState<string[]>([]);
  const [isUploading, setIsUploading] = useState<boolean>(false);
  const [batch, setBatch] = useState<BatchItem[]>([]);
  const multiInputRef = React.useRef<HTMLInputElement>(null);
  const { confirm, ConfirmDialogElement } = useConfirmDelete();

  const contentRoot = props.contentRoot || CommonEnvironmentHelper.ContentRoot;
  const handleClose = () => { if (props.onClose) props.onClose(); else if (props.onCancel) props.onCancel(); };

  const handleTabChange = (_el: React.SyntheticEvent, newValue: number) => { setTabIndex(newValue); };

  const loadData = () => { ApiHelper.get("/gallery/" + aspectRatio.toString(), "ContentApi").then((data: { images: string[] }) => setImages(data.images)); };

  // Uploads one image (a data URL) into the gallery folder for the current shape.
  const uploadDataUrl = async (dataUrl: string, fileName: string) => {
    const blob = FileHelper.dataURLtoBlob(dataUrl);
    const file = new File([blob], fileName, { type: blob.type });
    const params = { folder: aspectRatio.toString(), fileName, contentType: blob.type, size: blob.size };

    const presigned = await ApiHelper.post("/gallery/requestUpload", params, "ContentApi");
    if (presigned?.key !== undefined) await FileHelper.postPresignedFile(presigned, file, () => { });
    else {
      // Self-hosted installs store files on disk and have no presigned slot; send the image to the API.
      const uploaded = await ApiHelper.post("/gallery/upload", { folder: params.folder, fileName, contentType: blob.type, fileContents: dataUrl }, "ContentApi");
      if (uploaded?.key === undefined) throw new Error("Upload failed - no key received");
    }
  };

  const handleImageUpdated = async (dataUrl?: string) => {

    if (!dataUrl) {
      console.warn("No dataUrl provided to handleImageUpdated");
      return;
    }

    setUploadError([]);
    setIsUploading(true);
    try {
      const blob = FileHelper.dataURLtoBlob(dataUrl);
      const extension = blob.type.split("/")[1] || "jpg";
      const fileName = Math.floor(Date.now() / 1000).toString() + "." + extension;
      await uploadDataUrl(dataUrl, fileName);

      setTabIndex(0);
      loadData();
    } catch (error) {
      console.error("Error in handleImageUpdated:", error);
      setUploadError([Locale.label("gallery.uploadError")]);
    } finally {
      setIsUploading(false);
    }
  };

  // Scales a chosen photo to at most 1280px wide, centre-cropped to the current shape (Free Form keeps the photo's own shape).
  const fitToShape = (file: File): Promise<string> => new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        let sw = img.naturalWidth, sh = img.naturalHeight, sx = 0, sy = 0;
        if (aspectRatio > 0) {
          if (sw / sh > aspectRatio) { const w = Math.round(sh * aspectRatio); sx = Math.round((sw - w) / 2); sw = w; } else { const h = Math.round(sw / aspectRatio); sy = Math.round((sh - h) / 2); sh = h; }
        }
        const width = Math.max(1, Math.min(1280, sw));
        const height = Math.max(1, Math.round(width * sh / sw));
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (!ctx) throw new Error("No canvas context");
        ctx.drawImage(img, sx, sy, sw, sh, 0, 0, width, height);
        resolve(file.type === "image/png" ? canvas.toDataURL("image/png") : canvas.toDataURL("image/jpeg", 0.9));
      } catch (e) { reject(e); } finally { URL.revokeObjectURL(url); }
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("Could not read image")); };
    img.src = url;
  });

  const runBatch = async (files: File[]) => {
    setUploadError([]);
    const items: BatchItem[] = files.map((f) => ({ name: f.name, status: "waiting" }));
    const update = (i: number, status: BatchItem["status"]) => { items[i] = { ...items[i], status }; setBatch([...items]); };
    setBatch([...items]);
    const timestamp = Math.floor(Date.now() / 1000).toString();
    for (let i = 0; i < files.length; i++) {
      update(i, "uploading");
      try {
        const dataUrl = await fitToShape(files[i]);
        const ext = dataUrl.startsWith("data:image/png") ? "png" : "jpeg";
        await uploadDataUrl(dataUrl, timestamp + "-" + (i + 1) + "." + ext);
        update(i, "done");
      } catch (error) {
        console.error("Error uploading " + files[i].name, error);
        update(i, "failed");
      }
    }
    loadData();
    if (items.every((item) => item.status === "done")) {
      setBatch([]);
      setTabIndex(0);
    } else setUploadError([Locale.label("gallery.someFailed")]);
  };

  const handleFilesChosen = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = "";
    if (files.length === 1) {
      const reader = new FileReader();
      reader.onload = () => { setEditorPhotoUrl(reader.result as string); };
      reader.readAsDataURL(files[0]);
    } else if (files.length > 1) runBatch(files);
  };

  const getStatusLabel = (status: BatchItem["status"]) => {
    if (status === "uploading") return Locale.label("gallery.statusUploading");
    if (status === "done") return Locale.label("gallery.statusUploaded");
    if (status === "failed") return Locale.label("gallery.statusFailed");
    return Locale.label("gallery.statusWaiting");
  };

  const getBatch = () => {
    const finished = batch.filter((b) => b.status === "done" || b.status === "failed").length;
    const running = batch.some((b) => b.status === "waiting" || b.status === "uploading");
    return (<Box data-testid="gallery-batch" sx={{ py: 2 }}>
      <Typography variant="body2" sx={{ mb: 1, fontWeight: 600 }}>
        {Locale.label("gallery.uploadingCount").replace("{n}", Math.min(finished + (running ? 1 : 0), batch.length).toString()).replace("{total}", batch.length.toString())}
      </Typography>
      {running && <LinearProgress variant="determinate" value={(finished / batch.length) * 100} sx={{ mb: 1 }} />}
      <List dense disablePadding>
        {batch.map((b, i) => (
          <ListItem key={i} disableGutters secondaryAction={<Typography variant="caption" color={b.status === "failed" ? "error" : b.status === "done" ? "success.main" : "text.secondary"}>{getStatusLabel(b.status)}</Typography>}>
            <ListItemText primary={b.name} slotProps={{ primary: { noWrap: true, variant: "body2" } }} sx={{ pr: 10 }} />
          </ListItem>
        ))}
      </List>
      {!running && <Button variant="outlined" size="small" onClick={() => { setBatch([]); setUploadError([]); }} data-testid="gallery-batch-done">{Locale.label("gallery.batchDone")}</Button>}
    </Box>);
  };

  const getUploadTab = () => {
    if (batch.length > 0) return getBatch();
    if (isUploading) return <Box sx={{ display: "flex", justifyContent: "center", p: 5 }}><CircularProgress /></Box>;
    return (<>
      <Box sx={{ display: "flex", alignItems: "center", gap: 2, flexWrap: "wrap", my: 1 }}>
        <input type="file" accept="image/*" multiple ref={multiInputRef} onChange={handleFilesChosen} style={{ display: "none" }} data-testid="gallery-multi-upload-input" />
        <Button variant="outlined" size="small" startIcon={<CloudUploadIcon />} onClick={() => multiInputRef.current?.click()} data-testid="gallery-multi-upload-button">{Locale.label("gallery.uploadSeveral")}</Button>
        <Typography variant="caption" color="text.secondary" sx={{ flex: 1, minWidth: 200 }}>{Locale.label("gallery.uploadSeveralHint")}</Typography>
      </Box>
      <ImageEditor onUpdate={handleImageUpdated} photoUrl={editorPhotoUrl} aspectRatio={aspectRatio} outputWidth={1280} outputHeight={768} hideDelete={true} />
    </>);
  };

  const handleDelete = async (folder: string, image: string) => {
    if (await confirm(Locale.label("gallery.confirmDelete"))) {
      ApiHelper.delete("/gallery/" + folder + "/" + image, "ContentApi").then(() => { loadData(); });
    }
  };

  React.useEffect(() => { if (aspectRatio !== props.aspectRatio) setAspectRatio(Math.round(props.aspectRatio * 100) / 100) }, [props.aspectRatio]); //eslint-disable-line
  React.useEffect(loadData, [aspectRatio]);

  const getImages = () => {
    const result: React.ReactElement[] = [];
    images.forEach((img: string, index: number) => {
      const parts = img.split("/");

      result.push(<Grid key={img || index} size={{ xs: 12, md: 4 }}>
        <Box sx={{ position: "relative", ":hover #deleteIcon": { visibility: "visible" } }}>
          <a href="about:blank" onClick={(e) => { e.preventDefault(); props.onSelect(contentRoot + "/" + img); }} aria-label={Locale.label("gallery.selectImage")} data-testid="select-image">
            <Box
              component="img"
              src={contentRoot + "/" + img}
              alt={Locale.label("gallery.galleryImage")}
              sx={{
                width: "100%",
                height: "auto",
                maxWidth: "100%",
                display: "block"
              }}
            />
          </a>
          <Box id="deleteIcon" sx={{ position: "absolute", top: 3, right: 3, visibility: "hidden", backgroundColor: "whitesmoke", borderRadius: 5 }}>
            <AppIconButton intent="remove" label={Locale.label("common.delete")} icon={<DeleteOutlineIcon />} onClick={() => handleDelete(parts[2], parts[3])} data-testid="delete-image" />
          </Box>
        </Box>
      </Grid>);
    });
    return result;
  };

  const handleStockSelect = (url: string) => {
    setEditorPhotoUrl(url);
    setTabIndex(1);
  };

  const getDisplayAspect = () => {
    let result = aspectRatio.toString();
    if (aspectRatio === 0) result = Locale.label("gallery.freeForm");
    else if (aspectRatio === 1) result = "1:1";
    else if (aspectRatio === 2) result = "2:1";
    else if (aspectRatio === 3) result = "3:1";
    else if (aspectRatio === 4) result = "4:1";
    else if (aspectRatio === 1.33) result = "4:3";
    else if (aspectRatio === 1.78) result = "16:9";
    else if (aspectRatio === 0.5) result = "1:2";
    else if (aspectRatio === 0.5625) result = "9:16";
    return result;
  };

  return (<>
    {ConfirmDialogElement}
    <Dialog open={true} onClose={handleClose}>
      <DialogTitle>{Locale.label("gallery.selectAPhoto")}</DialogTitle>
      <DialogContent style={{ overflowX: "hidden" }}>
        <ErrorMessages errors={uploadError} />
        {(props.aspectRatio === 0) && (
          <FormControl fullWidth>
            <InputLabel>{Locale.label("gallery.aspectRatio")}</InputLabel>
            <Select inputProps={{ "aria-label": Locale.label("gallery.aspectRatio") }} size="small" label={Locale.label("gallery.aspectRatio")} name="aspectRatio" value={aspectRatio} onChange={(e) => setAspectRatio(parseFloat(e.target.value.toString()))}>
              <MenuItem value="0">{Locale.label("gallery.freeForm")}</MenuItem>
              <MenuItem value="1">1:1</MenuItem>
              <MenuItem value="2">2:1</MenuItem>
              <MenuItem value="3">3:1</MenuItem>
              <MenuItem value="4">4:1</MenuItem>
              <MenuItem value="1.33">4:3</MenuItem>
              <MenuItem value="1.78">16:9</MenuItem>
              <MenuItem value="0.5">1:2</MenuItem>
              <MenuItem value="0.5625">9:16</MenuItem>
            </Select>
          </FormControl>
        )}

        <Tabs variant="fullWidth" value={tabIndex} onChange={handleTabChange}>
          <Tab label={Locale.label("gallery.gallery")} />
          <Tab label={Locale.label("gallery.upload")} />
          <Tab label={Locale.label("gallery.stockPhotos")} />
        </Tabs>
        <TabPanel value={tabIndex} index={0}>

          <Grid container spacing={3} alignItems="center">
            {getImages()}
          </Grid>
        </TabPanel>
        <TabPanel value={tabIndex} index={1}>
          <div>{Locale.label("gallery.aspectRatio")}: {getDisplayAspect()}</div>
          {getUploadTab()}
        </TabPanel>
        <TabPanel value={tabIndex} index={2}>
          <StockPhotos aspectRatio={aspectRatio} onSelect={props.onSelect} onStockSelect={handleStockSelect} />
        </TabPanel>
      </DialogContent>
      <DialogActions sx={{ paddingX: "16px", paddingBottom: "12px" }}>
        <Button variant="outlined" onClick={handleClose}>{Locale.label("common.close")}</Button>
      </DialogActions>
    </Dialog>
  </>);
};
