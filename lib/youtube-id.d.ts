export const VIDEO_ID: RegExp;
export function parseHttpUrl(raw: unknown): URL | null;
export function isYouTubeHost(host: string): boolean;
export function youtubeVideoId(raw: unknown): string | null;
export function canonicalWatchUrl(videoId: string): string;
