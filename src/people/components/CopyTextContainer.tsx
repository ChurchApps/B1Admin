import { type ReactNode } from "react";
import { Locale } from "@churchapps/apphelper";
import { Tooltip } from "@mui/material";
import { useCopyText } from "../../hooks";

const CopyableText = ({ text, children }: { text: string; children: ReactNode }) => {
  const { copied, copy } = useCopyText();
  const handleCopy = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    copy(text);
  };
  return (
    <Tooltip title={copied ? Locale.label("common.copied") : Locale.label("common.clickToCopy")}>
      <span
        onClick={handleCopy}
        style={{
          cursor: "pointer",
          borderRadius: "var(--b1-radius-control)",
          padding: "2px 4px",
          margin: "-2px -4px",
          transition: "background-color 0.2s"
        }}
        onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = "var(--b1-hover)")}
        onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = "transparent")}
      >
        {children}
      </span>
    </Tooltip>
  );
};

export default CopyableText;
