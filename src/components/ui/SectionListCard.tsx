import React, { type ReactNode } from "react";
import { Box, Button, Card, Stack, Typography } from "@mui/material";
import type { SxProps, Theme } from "@mui/material";
import { Add as AddIcon } from "@mui/icons-material";
import { Loading } from "@churchapps/apphelper";
import { CountChip } from "./CountChip";
import { EmptyState } from "./EmptyState";

interface SectionListEmpty {
  icon: ReactNode;
  title: string;
  description?: string;
  action?: ReactNode;
}

interface SectionListCardProps {
  "data-testid"?: string;
  icon: ReactNode;
  title: string;
  count: number;
  onAdd?: () => void;
  addLabel?: string;
  addButtonVariant?: "text" | "outlined" | "contained";
  addButtonSize?: "small" | "medium" | "large";
  addButtonTestId?: string;
  loading?: boolean;
  empty: SectionListEmpty;
  cardSx?: SxProps<Theme>;
  children?: ReactNode;
}

export const SectionListCard: React.FC<SectionListCardProps> = ({ "data-testid": testId, icon, title, count, onAdd, addLabel, addButtonVariant = "outlined", addButtonSize = "medium", addButtonTestId, loading, empty, cardSx, children }) => (
  <Card sx={cardSx} data-testid={testId}>
    <Stack className="om-head" direction="row" justifyContent="space-between" alignItems="center" spacing={{ xs: 1.5, md: 2 }} useFlexGap flexWrap="wrap" sx={{ px: { xs: 2, md: 3 }, pt: { xs: 2, md: 3 }, pb: 2 }}>
      <Stack direction="row" spacing={1} alignItems="center" sx={{ minWidth: 0 }}>
        {React.cloneElement(icon as React.ReactElement<{ className?: string; sx?: SxProps<Theme> }>, { className: "om-icon", sx: { color: "text.secondary", fontSize: 20 } })}
        <Typography className="om-title" variant="h3" component="h2" sx={{ overflowWrap: "anywhere" }}>{title}</Typography>
        {count > 0 && <CountChip count={count} />}
      </Stack>
      {onAdd && (
        <Button variant={addButtonVariant} size={addButtonSize} startIcon={<AddIcon />} onClick={onAdd} data-testid={addButtonTestId}>
          {addLabel}
        </Button>
      )}
    </Stack>
    {loading ? <Loading /> : count === 0 ? (
      <Box sx={{ px: { xs: 2, md: 3 }, pb: { xs: 2, md: 3 } }}>
        <EmptyState variant="plain" icon={empty.icon} title={empty.title} description={empty.description} action={empty.action} />
      </Box>
    ) : children}
  </Card>
);
