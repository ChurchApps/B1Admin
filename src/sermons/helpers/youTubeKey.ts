const YOUTUBE_PATH_KEYS = ["live", "shorts", "embed", "video", "v"];

// Reads the video ID out of any YouTube link (watch, youtu.be, live, shorts, embed, Studio, mobile),
// ignoring tracking text after it. Anything that is not a YouTube link comes back trimmed and unchanged.
export const getYouTubeKey = (input: string): string => {
  const value = (input || "").trim();
  if (!/^(https?:\/\/)?([\w-]+\.)*(youtube\.com|youtu\.be)\//i.test(value)) return value;
  let url: URL;
  try { url = new URL(/^https?:\/\//i.test(value) ? value : "https://" + value); } catch { return value; }
  const host = url.hostname.toLowerCase();
  const segments = url.pathname.split("/").filter(Boolean);
  if (host === "youtu.be") return segments[0] || value;
  const v = url.searchParams.get("v");
  if (v) return v;
  const idx = segments.findIndex(s => YOUTUBE_PATH_KEYS.includes(s.toLowerCase()));
  if (idx >= 0 && segments[idx + 1]) return segments[idx + 1];
  return value;
};
