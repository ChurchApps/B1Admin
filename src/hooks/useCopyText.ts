import React from "react";

// `copied` turns on for two seconds after a copy, and stays off when the browser refuses the clipboard.
export const useCopyText = () => {
  const [copied, setCopied] = React.useState(false);

  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch { /* the text stays on screen to copy by hand */ }
  };

  return { copied, copy };
};
