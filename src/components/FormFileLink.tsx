import React from "react";
import { Link } from "@mui/material";
import { ApiHelper } from "@churchapps/apphelper";

interface Props {
  submissionId?: string;
  questionId?: string;
  fileName: string;
}

// A "File Upload" answer: the file sits privately in the church's connected storage, so the link is minted on click
// for staff who manage the form. The tab opens before the request so popup blockers allow it.
export const FormFileLink: React.FC<Props> = ({ submissionId, questionId, fileName }) => {
  const handleClick = async (e: React.MouseEvent) => {
    e.preventDefault();
    const tab = window.open("about:blank", "_blank");
    try {
      const result: { url?: string } = await ApiHelper.get("/formsubmissions/" + submissionId + "/files/" + questionId + "/link", "MembershipApi");
      if (!result?.url) throw new Error("no link");
      if (tab) {
        tab.opener = null;
        tab.location.href = result.url;
      } else window.location.assign(result.url);
    } catch {
      tab?.close();
    }
  };

  if (!submissionId || !questionId) return <>{fileName}</>;
  return <Link href="#" onClick={handleClick} data-testid={"form-file-link-" + questionId} sx={{ wordBreak: "break-word" }}>{fileName}</Link>;
};
