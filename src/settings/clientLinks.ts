// A self-hosted installation never sends its membership token to another origin.
// The optional Compose sites use bare public hostnames or explicit localhost URLs.
function localClient(site?: string) {
  if (!site) return undefined;
  if (/^http:\/\/127\.0\.0\.1:[0-9]{1,5}$/.test(site) && Number(site.split(":")[2]) <= 65535) return site;
  if (/^http:\/\/(transfer|checkin)\.localhost$/.test(site)) return site;
  return /^[a-z0-9][a-z0-9.-]*$/i.test(site) ? "https://" + site : undefined;
}

export function clientLinks(selfhost: boolean, transferSite: string | undefined, checkinSite: string | undefined, churchId: string, jwt?: string) {
  if (selfhost) {
    const transfer = localClient(transferSite);
    return { transfer: transfer && transfer + "/login", checkin: localClient(checkinSite) };
  }
  return { transfer: `https://transfer.b1.church/login?churchId=${encodeURIComponent(churchId)}#jwt=${encodeURIComponent(jwt || "")}`, checkin: undefined };
}
