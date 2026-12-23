import React from "react";
import { ApiHelper } from "@churchapps/apphelper";
import type { ApiListType } from "@churchapps/helpers";

// What a failed ApiHelper call may carry: an Error message and/or an HTTP status.
export type SendDialogError = { message?: string; status?: number; response?: { status?: number } } | null | undefined;

// What /send answers. A large send is still going out when it does; jobId is where to ask how far it is.
export interface SendJob { jobId?: string; finished?: boolean; pendingCount?: number }

const POLL_MS = 3000;

// A new key for every press of Send, so the Api can tell a repeated request from a second message.
const newSendKey = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");

interface UseSendDialogOptions {
  previewUrl: string | null;
  // Sent as a POST body when set, for previews keyed by a list of people too long for a URL.
  previewBody?: Record<string, unknown>;
  sendUrl: string;
  buildPayload: () => Record<string, unknown> | null;
  fallbackError: string;
  apiName?: ApiListType;
  buildError?: (err: SendDialogError) => string;
}

// ApiHelper throws the Api's JSON body as the message.
const readError = (err: SendDialogError) => {
  try { return JSON.parse(err?.message || "").error as string; } catch { return err?.message; }
};

interface UseSendDialogResult<TPreview, TResult> {
  sending: boolean;
  result: TResult | null;
  error: string;
  preview: TPreview | null;
  loadingPreview: boolean;
  handleSend: () => Promise<void>;
}

export function useSendDialog<TPreview = unknown, TResult = unknown>(options: UseSendDialogOptions): UseSendDialogResult<TPreview, TResult> {
  const { previewUrl, previewBody, sendUrl, buildPayload, fallbackError, apiName = "MessagingApi", buildError } = options;
  const previewBodyJson = previewBody ? JSON.stringify(previewBody) : "";
  const [sending, setSending] = React.useState(false);
  const [result, setResult] = React.useState<TResult | null>(null);
  const [error, setError] = React.useState("");
  const [preview, setPreview] = React.useState<TPreview | null>(null);
  const [loadingPreview, setLoadingPreview] = React.useState(false);

  React.useEffect(() => {
    if (!previewUrl) return;
    setLoadingPreview(true);
    (previewBodyJson ? ApiHelper.post(previewUrl, JSON.parse(previewBodyJson), apiName) : ApiHelper.get(previewUrl, apiName))
      .then((data: TPreview) => setPreview(data))
      .catch(() => setPreview(null))
      .finally(() => setLoadingPreview(false));
  }, [previewUrl, previewBodyJson, apiName]);

  const job = result as SendJob | null;
  const jobId = job?.finished === false ? job.jobId : undefined;
  React.useEffect(() => {
    if (!jobId) return;
    let checking = false;
    const timer = setInterval(async () => {
      if (checking) return;
      checking = true;
      try {
        const latest = await ApiHelper.get(sendUrl + "/" + jobId, apiName);
        if (latest?.jobId) setResult(latest);
      } catch { /* the send goes on without us; ask again */ }
      checking = false;
    }, POLL_MS);
    return () => clearInterval(timer);
  }, [jobId, sendUrl, apiName]);

  // Kept until the send is accepted: pressing Send again after a lost answer finds the first send instead of repeating it.
  const openSend = React.useRef<{ message: string; sendKey: string } | null>(null);

  // State alone lets a fast double-click through before the disabled button re-renders.
  const sendingRef = React.useRef(false);

  const handleSend = async () => {
    if (sendingRef.current) return;
    const payload = buildPayload();
    if (!payload) return;
    sendingRef.current = true;
    setSending(true);
    setError("");
    const message = JSON.stringify(payload);
    if (openSend.current?.message !== message) openSend.current = { message, sendKey: newSendKey() };
    try {
      const resp = await ApiHelper.post(sendUrl, { ...payload, sendKey: openSend.current.sendKey }, apiName);
      openSend.current = null;
      if (resp?.error) setError(resp.error);
      else setResult(resp ?? ({} as TResult));
    } catch (caught) {
      const err = caught as SendDialogError;
      setError(buildError ? buildError({ ...err, message: readError(err), status: err?.status }) : (readError(err) || fallbackError));
    } finally {
      sendingRef.current = false;
      setSending(false);
    }
  };

  return { sending, result, error, preview, loadingPreview, handleSend };
}
