/** Update rules shared with the Android app (see spec/updates.json). Same behaviour as PhoneUse. */
export const RELEASES_URL = 'https://api.github.com/repos/CarlosPeterDev/vanish-ar-studio/releases?per_page=30';
const PREFIX = 'https://github.com/CarlosPeterDev/vanish-ar-studio/releases/download/';

export function isNewer(candidate: string, current: string): boolean {
  const parse = (v: string) => /^v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.]+))?$/.exec(v.trim());
  const a = parse(candidate), b = parse(current);
  if (!a || !b) return false;
  for (let i = 1; i <= 3; i++) if (+a[i] !== +b[i]) return +a[i] > +b[i];
  if (!a[4] || !b[4]) return !a[4] && !!b[4];
  return a[4].localeCompare(b[4], 'en', { numeric: true }) > 0;
}

export interface Update { version: string; notes: string; url: string; name: string; size: number; sumsUrl: string; published: string }
interface Release { tag_name: string; body?: string; draft?: boolean; prerelease?: boolean; published_at?: string; assets?: { name: string; size: number; browser_download_url: string }[] }

/** Newest stable release with an asset for this platform and a checksum file, or null. */
export function findUpdate(releases: Release[], current: string, suffix: string): Update | null {
  let best: Update | null = null;
  for (const r of releases) {
    if (r.draft || r.prerelease || !isNewer(r.tag_name, best?.version ?? current)) continue;
    const asset = r.assets?.find((a) => a.name.endsWith(suffix) && a.browser_download_url.startsWith(PREFIX));
    const sums = r.assets?.find((a) => a.name === 'SHA256SUMS.txt' && a.browser_download_url.startsWith(PREFIX));
    if (!asset || !sums) continue;
    best = { version: r.tag_name, notes: r.body ?? '', url: asset.browser_download_url, name: asset.name, size: asset.size, sumsUrl: sums.browser_download_url, published: r.published_at ?? '' };
  }
  return best;
}

export function checksumFor(sums: string, name: string): string | null {
  for (const line of sums.split('\n')) {
    const m = /^([0-9a-f]{64})\s+\*?(.+?)\s*$/.exec(line);
    if (m && m[2] === name) return m[1];
  }
  return null;
}
