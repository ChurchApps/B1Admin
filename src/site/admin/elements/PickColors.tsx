import React, { useState } from "react";
import type { SelectChangeEvent } from "@mui/material";
import type { GlobalStyleInterface } from "../../../helpers";
import { Locale } from "@churchapps/apphelper";
import { GalleryModal } from "../../../components/gallery";
import { FormControl, InputLabel, Select, MenuItem, TextField, Tabs, Tab, Button, Grid } from "@mui/material";
import { HexColorPicker } from "react-colorful";
import { FocalPointPicker } from "./FocalPointPicker";

type Props = {
  background: string;
  textColor: string;
  headingColor: string;
  linkColor: string;
  updatedCallback: (background: string, textColor: string, headingColor: string, linkColor: string) => void;
  globalStyles: GlobalStyleInterface;
  backgroundOpacity?: string | number;
  overlayColor?: string;
  focalPoint?: string;
  onChange?: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement> | SelectChangeEvent<string>) => void;
};

export function PickColors(props: Props) {
  const [selectPhotoField, setSelectPhotoField] = useState<string | null>(null);
  const [tabValue, setTabValue] = useState<string>("suggested");

  const handlePhotoSelected = (image: string) => {
    props.updatedCallback(image, props.textColor, props.headingColor, props.linkColor);
    setSelectPhotoField(null);
  };

  const handleFocalChange = (value: string) => {
    props.onChange?.({ target: { name: "focalPoint", value }, preventDefault: () => {} } as SelectChangeEvent<string>);
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement> | SelectChangeEvent<string>) => {
    e.preventDefault();
    const val = e.target.value;
    switch (e.target.name) {
      case "background": props.updatedCallback(val, props.textColor, props.headingColor, props.linkColor); break;
      case "backgroundType":
        switch (val) {
          case "image": props.updatedCallback("https://content.churchapps.org/stockPhotos/4/bible.png", props.textColor, props.headingColor, props.linkColor); break;
          case "youtube": props.updatedCallback("youtube:3iXYciBTQ0c", props.textColor, props.headingColor, props.linkColor); break;
          default: props.updatedCallback("#000000", props.textColor, props.headingColor, props.linkColor); break;
        }
        break;
      case "textColor": props.updatedCallback(props.background, val, props.headingColor, props.linkColor); break;
      case "headingColor": props.updatedCallback(props.background, props.textColor, val, props.linkColor); break;
      case "youtubeId": props.updatedCallback("youtube:" + val, props.textColor, props.headingColor, props.linkColor); break;
    }
  };

  const getGrayOptions = () => {
    const colors = ["#FFFFFF", "#CCCCCC", "#888888", "#444444", "#000000"];
    return getManualOptions(colors, colors, "background", "Gray");
  };

  const getThemeOptions = (field: "background" | "textColor" | "headingColor" | "linkColor" = "background") => {
    if (props.globalStyles?.palette) {
      const palette = JSON.parse(props.globalStyles.palette);
      const colors = [palette.light, palette.lightAccent, palette.accent, palette.darkAccent, palette.dark];
      return getManualOptions(colors, ["var(--light)", "var(--lightAccent)", "var(--accent)", "var(--darkAccent)", "var(--dark)"], field);
    }
    return <></>;
  };

  const updateField = (field: "background" | "textColor" | "headingColor" | "linkColor", value: string) => {
    switch (field) {
      case "background": props.updatedCallback(value, props.textColor, props.headingColor, props.linkColor); break;
      case "textColor": props.updatedCallback(props.background, value, props.headingColor, props.linkColor); break;
      case "headingColor": props.updatedCallback(props.background, props.textColor, value, props.linkColor); break;
      case "linkColor": props.updatedCallback(props.background, props.textColor, props.headingColor, value); break;
    }
  };

  const getManualOptions = (colors: string[], values: string[], field: "background" | "textColor" | "headingColor" | "linkColor", keySuffix = "") => {
    const result: React.ReactElement[] = [];
    colors.forEach((c, i) => {
      const v = values[i];
      const style: React.CSSProperties = { backgroundColor: c, width: "100%", height: props[field] === v ? 20 : 12, display: "block" };
      if (c === "#FFFFFF" || v === "var(--light)") style.border = "1px solid #999";
      result.push(
        <td key={`${field}-${v}`}>
          <a
            href="about:blank"
            style={style}
            onClick={(e) => {
              e.preventDefault();
              updateField(field, v);
            }}>
            &nbsp;
          </a>
        </td>
      );
    });
    return (
      <table style={{ width: "100%", marginTop: 10 }} key={field + keySuffix + "ManualColors"}>
        <tbody>
          <tr>{result}</tr>
        </tbody>
      </table>
    );
  };

  const getBackgroundField = () => {
    let backgroundType = "image";
    if (props.background?.startsWith("#") || props.background?.startsWith("var(")) backgroundType = "color";
    else if (props.background?.startsWith("youtube")) backgroundType = "youtube";

    const result: React.ReactElement[] = [
      <FormControl key="backgroundType" fullWidth>
        <InputLabel>{Locale.label("site.pickColors.backgroundType")}</InputLabel>
        <Select inputProps={{ "aria-label": Locale.label("site.pickColors.backgroundType") }} fullWidth size="small" label={Locale.label("site.pickColors.backgroundType")} name="backgroundType" value={backgroundType} onChange={handleChange} data-testid="background-type-select">
          <MenuItem value="color">{Locale.label("site.pickColors.color")}</MenuItem>
          <MenuItem value="image">{Locale.label("site.pickColors.image")}</MenuItem>
          <MenuItem value="youtube">{Locale.label("site.pickColors.youtubeVideo")}</MenuItem>
        </Select>
      </FormControl>
    ];

    if (backgroundType === "color") {
      result.push(
        <HexColorPicker
          key="colorPicker"
          style={{ maxWidth: "100%" }}
          color={props.background}
          onChange={(color) => {
            if (color !== "#000000") props.updatedCallback(color, props.textColor, props.headingColor, props.linkColor);
          }}
        />
      );
      result.push(getGrayOptions());
      result.push(getThemeOptions());
      result.push(<br key="backgroundBreak" />);
      result.push(<TextField key="backgroundText" fullWidth size="small" label={Locale.label("site.pickColors.background")} name="background" value={props.background} onChange={handleChange} />);
    } else if (backgroundType === "youtube") {
      const parts = props.background.split(":");
      const youtubeId = parts.length > 1 ? parts[1] : "";
      result.push(
        <React.Fragment key="youtube">
          <TextField fullWidth size="small" label={Locale.label("site.pickColors.youtubeId")} name="youtubeId" value={youtubeId} onChange={handleChange} />
        </React.Fragment>
      );
    } else if (backgroundType === "image") {
      result.push(
        <React.Fragment key="image">
          <img src={props.background} style={{ maxHeight: 100, maxWidth: "100%", width: "auto" }} alt={Locale.label("site.pickColors.backgroundImageAlt")} />
          <br />
          <Button variant="contained" onClick={() => setSelectPhotoField("photo")} data-testid="select-photo-button">
            {Locale.label("site.pickColors.selectPhoto")}
          </Button>
          {props?.onChange && (
            <>
              <FocalPointPicker imageUrl={props.background} value={props.focalPoint} onChange={handleFocalChange} />
              <TextField
                fullWidth
                size="small"
                label={Locale.label("site.pickColors.backgroundOpacity")}
                name="backgroundOpacity"
                value={props?.backgroundOpacity || "0.55"}
                onChange={props.onChange}
                type="number"
                sx={{ marginTop: 2 }}
                helperText={Locale.label("site.pickColors.opacityHelper")}
                FormHelperTextProps={{ sx: { marginLeft: 1 } }}
                InputProps={{ inputProps: { min: "0", max: "1", step: "1" } }}
              />
              <TextField
                fullWidth
                size="small"
                label={Locale.label("site.pickColors.overlayColor")}
                name="overlayColor"
                value={props?.overlayColor || "#000000"}
                onChange={props.onChange}
                type="color"
                sx={{ marginTop: 2 }}
                helperText={Locale.label("site.pickColors.overlayColorHelper")}
                FormHelperTextProps={{ sx: { marginLeft: 1 } }}
              />
            </>
          )}
        </React.Fragment>
      );
    }

    return <>{result}</>;
  };

  //

  const selectPairing = (pair: string[]) => {
    props.updatedCallback("var(--" + pair[0] + ")", "var(--" + pair[1] + ")", "var(--" + pair[1] + ")", "var(--" + pair[2] + ")");
  };

  const getRGB = (hex: string) => {
    const r = parseInt(hex.substring(1, 3), 16);
    const g = parseInt(hex.substring(3, 5), 16);
    const b = parseInt(hex.substring(5, 7), 16);
    return { r: r, g: g, b: b };
  };

  const enoughContrast = (rgb1: { r: number; g: number; b: number }, rgb2: { r: number; g: number; b: number }) => {
    const contrastR = Math.abs(rgb1.r - rgb2.r);
    const contrastG = Math.abs(rgb1.g - rgb2.g);
    const contrastB = Math.abs(rgb1.b - rgb2.b);
    return contrastR + contrastG + contrastB > 250;
  };

  const determineLinkColor = (background: string, text: string) => {
    let name = "accent";
    switch (background) {
      case "light":
      case "lightAccent": name = text === "darkAccent" ? "accent" : "darkAccent"; break;
      case "accent": name = text === "lightAccent" ? "darkAccent" : "lightAccent"; break;
      case "darkAccent":
      case "dark": name = text === "lightAccent" ? "accent" : "lightAccent"; break;
    }
    return name;
  };

  const getSuggestedColors = () => {
    if (!props.globalStyles?.palette) return null;
    let colors: Record<string, string>;
    try { colors = JSON.parse(props.globalStyles.palette); } catch { return null; }
    const pairings: string[][] = [];
    const names = ["light", "lightAccent", "accent", "darkAccent", "dark"];
    names.forEach((nb) => {
      names.forEach((nt) => {
        if (!colors?.[nb] || !colors?.[nt]) return;
        const rgbB = getRGB(colors[nb]);
        const rgbT = getRGB(colors[nt]);
        if (enoughContrast(rgbB, rgbT)) {
          const linkColor = determineLinkColor(nb, nt);
          pairings.push([nb, nt, linkColor]);
        }
      });
    });

    const suggestions: React.ReactElement[] = [];

    pairings.forEach((p) => {
      const b = colors[p[0]];
      const t = colors[p[1]];
      const l = colors[p[2]];
      suggestions.push(
        <Grid key={crypto.randomUUID()} size={{ xs: 4 }}>
          <a
            href="about:blank"
            onClick={(e) => {
              e.preventDefault();
              selectPairing(p);
            }}
            style={{
              display: "block",
              backgroundColor: b,
              color: t,
              border: "1px solid " + t,
              borderRadius: 5,
              padding: 5,
              marginBottom: 3
            }}>
            {Locale.label("site.pickColors.sampleText")} - <span style={{ color: l }}>{Locale.label("site.pickColors.sampleLink")}</span>
          </a>
        </Grid>
      );
    });

    return (
      <Grid container spacing={0.2}>
        {suggestions}
      </Grid>
    );
  };

  const getManualColors = () => (
    <Grid container spacing={1}>
      <Grid size={{ xs: 6 }}>
        <div style={{ marginBottom: 20 }}>
          <b>{Locale.label("site.pickColors.background")}</b>
        </div>
        {getBackgroundField()}
      </Grid>
      <Grid size={{ xs: 6 }}>
        <div style={{ marginBottom: 20 }}>
          <b>{Locale.label("site.pickColors.content")}</b>
        </div>
        <div>
          <InputLabel>{Locale.label("site.pickColors.headingColor")}</InputLabel>
        </div>
        {getThemeOptions("headingColor")}
        <div>
          <InputLabel>{Locale.label("site.pickColors.textColor")}</InputLabel>
        </div>
        {getThemeOptions("textColor")}
        <div>
          <InputLabel>{Locale.label("site.pickColors.linkColor")}</InputLabel>
        </div>
        {getThemeOptions("linkColor")}
      </Grid>
    </Grid>
  );

  let currentTab = null;
  switch (tabValue) {
    case "suggested": currentTab = getSuggestedColors(); break;
    case "custom": currentTab = getManualColors(); break;
  }

  return (
    <>
      <h4>{Locale.label("site.pickColors.currentColors")}</h4>
      <div
        style={{
          display: "block",
          backgroundColor: props.background,
          color: props.textColor,
          border: "1px solid " + props.textColor,
          borderRadius: 5,
          padding: 5,
          marginBottom: 10
        }}>
        {Locale.label("site.pickColors.sampleText")}
      </div>
      <Tabs value={tabValue} onChange={(_event: React.SyntheticEvent, newValue: string) => setTabValue(newValue)}>
        <Tab value="suggested" label={Locale.label("site.pickColors.suggested")} />
        <Tab value="custom" label={Locale.label("common.custom")} />
      </Tabs>
      <div style={{ marginTop: 10 }}>{currentTab}</div>
      {selectPhotoField && <GalleryModal onClose={() => setSelectPhotoField(null)} onSelect={handlePhotoSelected} aspectRatio={0} />}
    </>
  );
}
