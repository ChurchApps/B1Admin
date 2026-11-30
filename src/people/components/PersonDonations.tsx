import React, { memo, useMemo } from "react";
import type { PersonInterface } from "@churchapps/helpers";
import { DonationPage } from "../../donationComponents";
import { UserHelper } from "@churchapps/apphelper";
import { Box } from "@mui/material";
import { CustomSlot, type SlotContext } from "../../customizations";

interface Props {
  personId: string;
  /** The person record, in scope as `person` for the person.giving slots. */
  person?: PersonInterface | null;
  /** After a customization block saves (e.g. an inlineEdit on a person field). */
  onSaved?: () => void;
}

export const PersonDonations: React.FC<Props> = memo((props) => {
  const { personId, person, onSaved } = props;
  const slotContext = useMemo<SlotContext>(() => ({ entityType: "person", entityId: personId, record: person ?? undefined, onSaved }), [personId, person, onSaved]);
  return (
    <Box
      sx={{
        "& .donationPage": {
          "& .table": {
            width: "100%",
            borderCollapse: "collapse",
            margin: "16px 0"
          },
          "& .table th": {
            backgroundColor: "var(--b1-canvas)",
            padding: "12px 16px",
            textAlign: "left",
            fontWeight: 600,
            color: "text.primary",
            borderBottom: "2px solid",
            borderBottomColor: "divider"
          },
          "& .table td": {
            padding: "12px 16px",
            borderBottom: "1px solid",
            borderBottomColor: "divider",
            color: "text.primary"
          },
          "& .table tbody tr:hover": { backgroundColor: "var(--b1-canvas)" },
          "& .table tbody tr:last-child td": { borderBottom: "none" },
          "& .donationAmount": {
            fontWeight: 600,
            color: "primary.main"
          },
          "& .donationDate": { color: "text.secondary" },
          "& .donationFund": {
            color: "text.primary",
            fontWeight: 500
          },
          "& .totalRow": {
            fontWeight: 600,
            backgroundColor: "action.hover",
            "& td": {
              borderTop: "2px solid",
              borderTopColor: "primary.main",
              color: "primary.main"
            }
          },
          "& .noData": {
            textAlign: "center",
            padding: "32px 16px",
            color: "text.secondary",
            fontStyle: "italic"
          },
          "& .filters": {
            marginBottom: "16px",
            padding: "16px",
            backgroundColor: "var(--b1-canvas)",
            borderRadius: "var(--b1-radius-panel)",
            display: "flex",
            gap: "16px",
            alignItems: "center",
            flexWrap: "wrap"
          },
          "& .filters label": {
            fontWeight: 500,
            color: "text.primary",
            marginRight: "8px"
          },
          "& .filters select": {
            padding: "6px 12px",
            border: "1px solid",
            borderColor: "divider",
            borderRadius: "var(--b1-radius-control)",
            backgroundColor: "background.paper",
            color: "text.primary",
            "&:focus": {
              outline: "none",
              borderColor: "primary.main",
              boxShadow: "0 0 0 2px var(--b1-focus)"
            }
          },
          '& .filters input[type="date"]': {
            padding: "6px 12px",
            border: "1px solid",
            borderColor: "divider",
            borderRadius: "var(--b1-radius-control)",
            backgroundColor: "background.paper",
            color: "text.primary",
            "&:focus": {
              outline: "none",
              borderColor: "primary.main",
              boxShadow: "0 0 0 2px var(--b1-focus)"
            }
          }
        }
      }}>
      <CustomSlot screenId="person.giving" slot="summary.top" context={slotContext} sx={{ mb: 2 }} />
      <div className="donationPage">
        <DonationPage personId={props.personId} church={UserHelper.currentUserChurch?.church} />
      </div>
      <CustomSlot screenId="person.giving" slot="summary.bottom" context={slotContext} sx={{ mt: 2 }} />
    </Box>
  );
});
