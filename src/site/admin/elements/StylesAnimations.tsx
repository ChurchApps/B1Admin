import type { AnimationsInterface, InlineStylesInterface } from "../../../helpers";
import React from "react";
import { StyleList } from "./StyleList";
import { AnimationsEdit } from "./AnimationsEdit";
import { Accordion, AccordionSummary, Typography, AccordionDetails, Icon, Box } from "@mui/material";
import { Locale } from "@churchapps/apphelper";
import { VisibilityToggles } from "./VisibilityToggles";

interface Props {
  fields: string[],
  styles: InlineStylesInterface,
  animations: AnimationsInterface,
  onStylesChange: (styles: InlineStylesInterface) => void;
  onAnimationsChange: (animations: AnimationsInterface) => void;
}

export const StylesAnimations: React.FC<Props> = (props) => {
  const [expanded, setExpanded] = React.useState<string | false>("");
  return <>
    <Box sx={{ backgroundColor: "background.subtle", padding: "10px", marginBottom: "10px" }}>
      <Box sx={{ paddingLeft: "8px", paddingBottom: "6px" }}>
        <VisibilityToggles styles={props.styles} onChange={props.onStylesChange} />
      </Box>
      <Accordion expanded={expanded === "styles"} onChange={() => setExpanded((expanded === "styles") ? "" : "styles")}>
        <AccordionSummary expandIcon={<Icon>expand_more</Icon>}>
          <Typography sx={{ width: "33%", flexShrink: 0 }}>{Locale.label("site.stylesAnimations.styles")}</Typography>
          <Typography sx={{ color: "text.secondary" }}>{Locale.label("site.stylesAnimations.stylesDesc")}</Typography>
        </AccordionSummary>
        <AccordionDetails>
          <StyleList fields={props.fields} styles={props.styles} onChange={props.onStylesChange} />
        </AccordionDetails>
      </Accordion>

      <Accordion expanded={expanded === "animations"} onChange={() => setExpanded("animations")}>
        <AccordionSummary expandIcon={<Icon>expand_more</Icon>}>
          <Typography sx={{ width: "33%", flexShrink: 0 }}>{Locale.label("site.stylesAnimations.animations")}</Typography>
          <Typography sx={{ color: "text.secondary" }}>{Locale.label("site.stylesAnimations.animationsDesc")}</Typography>
        </AccordionSummary>
        <AccordionDetails>
          <AnimationsEdit animations={props.animations} onSave={(animations) => { setExpanded(""); props.onAnimationsChange(animations); }} onCancel={() => setExpanded("")} />
        </AccordionDetails>
      </Accordion>

    </Box>
  </>;

};
