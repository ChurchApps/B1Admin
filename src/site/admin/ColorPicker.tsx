import React from "react";
import type { SelectChangeEvent } from "@mui/material";
import type { GlobalStyleInterface } from "../../helpers/Interfaces";
import { TextField } from "@mui/material";
import { HexColorPicker } from "react-colorful";
import { Locale } from "@churchapps/apphelper";

type Props = {
  color:string;
  updatedCallback: (color:string) => void;
  globalStyles: GlobalStyleInterface | null;
};

export function ColorPicker(props: Props) {

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement> | SelectChangeEvent<string>) => {
    e.preventDefault();
    const val = e.target.value;
    props.updatedCallback(val);
  };

  const getGrayOptions = () => {
    const colors = ["#FFFFFF", "#CCCCCC", "#888888", "#444444", "#000000"];
    return getManualOptions(colors, colors, "gray");
  };

  const getThemeOptions = () => {
    if (props.globalStyles?.palette) {
      const palette = JSON.parse(props.globalStyles.palette);
      const colors = [palette.light, palette.lightAccent, palette.accent, palette.darkAccent, palette.dark];
      return getManualOptions(colors, ["var(--light)", "var(--lightAccent)", "var(--accent)", "var(--darkAccent)", "var(--dark)"], "theme");
    }
  };

  const getManualOptions = (colors:string[], values:string[], listKey: string) => {
    const result: React.ReactElement[] = [];
    colors.forEach((c, i) => {
      const v = values[i];
      const style: React.CSSProperties = { backgroundColor: c, width: "100%", height: (props.color === v) ? 20 : 12, display: "block" };
      if (c === "#FFFFFF" || v === "var(--light)") style.border = "1px solid #999";
      result.push(<td key={`${listKey}-${v}`}><a href="about:blank" style={style} onClick={(e) => { e.preventDefault(); props.updatedCallback(v); }} data-testid={`color-option-${listKey}-${i}`} aria-label={Locale.label("site.colorPicker.selectColorAria").replace("{color}", v)}>&nbsp;</a></td>);
    });
    return (<table style={{ width: "100%", marginTop: 10 }} key={listKey}>
      <tbody>
        <tr>
          {result}
        </tr>
      </tbody>
    </table>);
  };


  return (
    <>
      <HexColorPicker key="colorPicker" style={{ maxWidth: "100%" }} color={props.color} onChange={(color) => { if (color !== "#000000") props.updatedCallback(color); }} />
      {getGrayOptions()}
      {getThemeOptions()}
      <TextField key="backgroundText" fullWidth size="small" label={Locale.label("site.colorPicker.color")} name="background" value={props.color} onChange={handleChange} placeholder={Locale.label("site.colorPicker.placeholder")} data-testid="color-input" aria-label={Locale.label("site.colorPicker.enterColorAria")} />
    </>
  );
}
