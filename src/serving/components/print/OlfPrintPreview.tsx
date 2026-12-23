import React, { useRef, useState } from "react";
import { useReactToPrint } from "react-to-print";
import { Box, Dialog, DialogActions, DialogContent, DialogTitle, Tab, Tabs } from "@mui/material";
import { Locale, SmallButton } from "@churchapps/apphelper";
import { type FeedVenueInterface } from "../../../helpers";
import { Section } from "./Section";
import { OlfPrint } from "./OlfPrint";
import { OlfScriptPrint } from "./OlfScriptPrint";

interface Props {
  onClose: () => void;
  feed: FeedVenueInterface;
  worshipOrderRender: () => React.JSX.Element;
}

export const OlfPrintPreview: React.FC<Props> = (props: Props) => {
  const contentRef = useRef<HTMLDivElement>(null);
  const handlePrint = useReactToPrint({ contentRef });
  const [format, setFormat] = useState("lessons.church");

  const getPrintSections = () => {
    const sections: React.JSX.Element[] = [];

    if (props.feed.sections) {
      props.feed.sections.forEach((s) => {
        sections.push(
          <Section
            section={s}
            lessonId={props.feed.lessonId}
            key={s.name}
          />
        );
      });
    }

    return <div className="accordion">{sections}</div>;
  };

  const getContent = () => {
    if (format === "colorCoded") {
      return <OlfPrint feed={props.feed} />;
    } else if (format === "script") {
      return <OlfScriptPrint feed={props.feed} />;
    } else if (format === "worshipOrder") {
      return props.worshipOrderRender();
    } else {
      return getPrintSections();
    }
  };

  const getTabs = () => (
    <Box sx={{ display: "flex", alignItems: "center", gap: 2 }}>
      <span>{Locale.label("plans.printPreview.format") || "Format:"}</span>
      <Box sx={{ borderBottom: 1, borderColor: "divider", marginRight: 2 }}>
        <Tabs
          value={format}
          onChange={(_, newValue) => {
            setFormat(newValue);
          }}
          aria-label={Locale.label("plans.olfPrint.formatTabs")}
        >
          <Tab label="Lessons.church" value="lessons.church" />
          <Tab label={Locale.label("plans.printPreview.colorCoded") || "Color Coded"} value="colorCoded" />
          <Tab label={Locale.label("plans.printPreview.script") || "Script"} value="script" />
          <Tab label={Locale.label("plans.printPreview.serviceOrder") || "Service Order"} value="worshipOrder" />
        </Tabs>
      </Box>
    </Box>
  );

  return (
    <Dialog open={true} onClose={props.onClose} fullScreen={true}>
      <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", px: 3, py: 1, borderBottom: "1px solid", borderColor: "divider" }} className="no-print">
        <DialogTitle sx={{ p: 0 }}>{Locale.label("plans.printPreview.title") || "Print Preview"}</DialogTitle>
        <DialogActions sx={{ p: 0 }}>
          {getTabs()}
          <SmallButton
            icon="print"
            text={Locale.label("common.print")}
            onClick={() => {
              handlePrint();
            }}
          />
          <SmallButton icon="close" text={Locale.label("common.close")} onClick={props.onClose} />
        </DialogActions>
      </Box>

      <DialogContent sx={{ p: 3, bgcolor: "#fff" }}>
        <div style={{ minWidth: 800, margin: "0 auto", padding: "10px" }} ref={contentRef} className="print-content">
          {getContent()}
        </div>
      </DialogContent>
    </Dialog>
  );
};
