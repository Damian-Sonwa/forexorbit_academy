/**
 * Which third party, if any, serves a lesson video URL. YouTube and Vimeo players are third-party
 * embeds that need the visitor's consent (components/VideoPlayer.tsx, Cookie Policy /cookies);
 * direct video files from our own storage do not.
 */
export function thirdPartyVideoHost(url: string): 'YouTube' | 'Vimeo' | null {
  let host = '';
  try { host = new URL(url).hostname.toLowerCase(); } catch { return null; }
  if (host === 'youtu.be' || host === 'youtube.com' || host.endsWith('.youtube.com') || host === 'youtube-nocookie.com' || host.endsWith('.youtube-nocookie.com')) return 'YouTube';
  if (host === 'vimeo.com' || host.endsWith('.vimeo.com')) return 'Vimeo';
  return null;
}
