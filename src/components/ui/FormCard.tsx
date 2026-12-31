import React, { type ReactNode } from "react";
import { Card, Box, Stack, Typography, Button, Icon } from "@mui/material";
import { HelpIcon, Locale } from "@churchapps/apphelper";
import { LoadingButton } from "./LoadingButton";

interface FormCardProps {
  id?: string;
  title: string;
  /** Material icon name ("volunteer_activism") or an icon element. */
  icon?: ReactNode;
  help?: string;
  children: ReactNode;
  onSave?: () => void;
  onCancel?: () => void;
  onDelete?: () => void;
  saveText?: string;
  cancelText?: string;
  deleteText?: string;
  saveTestId?: string;
  deleteTestId?: string;
  /** Extra footer buttons rendered next to Delete. */
  footerActions?: ReactNode;
  /** Extra buttons rendered between Cancel and Save. */
  saveActions?: ReactNode;
  isSubmitting?: boolean;
  disabled?: boolean;
  /** Saved values are still loading: the fields can't be used and Save is off. */
  loading?: boolean;
  headerActions?: ReactNode;
  stickyFooter?: boolean;
  "data-testid"?: string;
  elevation?: number;
}

export const FormCard: React.FC<FormCardProps> = (props) => {
  const icon = typeof props.icon === "string" ? <Icon sx={{ fontSize: 20, color: "text.secondary" }}>{props.icon}</Icon> : props.icon;
  const hasFooter = props.onSave || props.onCancel || props.onDelete || props.footerActions;

  return (
    <Card id={props.id} data-testid={props["data-testid"]} elevation={props.elevation} sx={{ mb: props.elevation === 0 ? 0 : 3, position: "relative" }}>

      {props.help && <HelpIcon article={props.help} />}
      <Box className="om-head" sx={{ px: { xs: 2, md: 3 }, pt: { xs: 2, md: 3 }, pb: 2 }}>
        <Stack direction="row" justifyContent="space-between" alignItems="center" spacing={{ xs: 1.5, md: 2 }} useFlexGap flexWrap="wrap">
          <Stack direction="row" spacing={1} alignItems="center" sx={{ minWidth: 0 }}>
            {icon && <Box className="om-icon" sx={{ display: "flex", color: "text.secondary", "& .MuiSvgIcon-root": { fontSize: 20 } }}>{icon}</Box>}
            <Typography id={props.id ? props.id + "-title" : undefined} className="om-title" variant="h3" component="h2" sx={{ overflowWrap: "anywhere" }}>{props.title}</Typography>
          </Stack>
          {props.headerActions}
        </Stack>
      </Box>
      <Box className="om-body" inert={!!props.loading} sx={{ px: { xs: 2, md: 3 }, pb: hasFooter ? 1 : { xs: 2, md: 3 }, "& > *:not(:last-child)": { mb: 2 } }}>{props.children}</Box>
      {hasFooter && (
        <Box className="om-foot" sx={{ px: { xs: 2, md: 3 }, py: 2, ...(props.stickyFooter ? { position: "sticky", bottom: 0, borderTop: 1, borderColor: "divider", backgroundColor: "background.paper", zIndex: 2 } : {}) }}>
          <Stack direction="row" spacing={1} alignItems="center" justifyContent="flex-end" flexWrap="wrap" useFlexGap>
            {props.onDelete && (
              <Button id="delete" color="error" onClick={props.onDelete} data-testid={props.deleteTestId} aria-label={props.deleteText || Locale.label("common.delete")}>
                {props.deleteText || Locale.label("common.delete")}
              </Button>
            )}
            {props.footerActions}
            <Box sx={{ flex: 1 }} />
            {props.onCancel && <Button variant="outlined" onClick={props.onCancel}>{props.cancelText || Locale.label("common.cancel")}</Button>}
            {props.saveActions}
            {props.onSave && (
              <LoadingButton variant="contained" loading={!!props.isSubmitting} disabled={props.disabled || props.loading} onClick={props.onSave} data-testid={props.saveTestId}>
                {props.saveText || Locale.label("common.save")}
              </LoadingButton>
            )}
          </Stack>
        </Box>
      )}
    </Card>
  );
};
