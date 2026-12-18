import type { Db } from 'mongodb';

export type AttributionSource = 'existing_metadata' | 'youtube_oembed' | 'manual';
export type CreditStatus = 'verified' | 'needs_review' | 'unavailable';

/** What a lesson shows under one YouTube video (lib/video-credit.js creditView). */
export interface VideoCredit {
  videoId: string;
  title: string | null;
  creatorName: string | null;
  creatorChannelUrl: string | null;
  originalVideoUrl: string;
  attributionSource: AttributionSource | null;
  attributionVerified: boolean;
  status: CreditStatus;
}

export type VideoCredits = Record<string, VideoCredit>;

export interface InventoryRow {
  courseId: string;
  courseTitle: string;
  courseStatus: string | null;
  lessonId: string;
  lessonTitle: string;
  lessonOrder: number | null;
  blockId: string | null;
  url: string | null;
  provider: 'youtube' | 'vimeo' | 'uploaded' | 'other' | 'none';
  videoId: string | null;
  credit: VideoCredit | null;
  lookup?: 'found' | 'unavailable' | 'error' | null;
  status: CreditStatus | 'not_youtube' | 'invalid_link';
}

export interface InventoryTotals {
  embeds: number;
  youtubeEmbeds: number;
  youtubeVideos: number;
  verified: number;
  automatic: number;
  manual: number;
  needsReview: number;
  unavailable: number;
  invalidLinks: number;
  otherProviders: number;
}

export interface Actor { userId: string; email?: string | null; role?: string }

export const COLLECTION: string;
export const SOURCES: readonly AttributionSource[];
export const LIMITS: Readonly<{ name: number; title: number; url: number }>;
export function youtubeVideoId(raw: unknown): string | null;
export function canonicalWatchUrl(videoId: string): string;
export function channelUrl(raw: unknown): string | null;
export function creditId(videoId: string): string;
export function creditStatus(record: unknown): CreditStatus;
export function creditView(record: unknown, videoId: string): VideoCredit;
export function youtubeIdsInBlocks(blocks: unknown): string[];
export function creditsForBlocks(db: Db, blocks: unknown): Promise<VideoCredits>;
export function parseOEmbed(body: unknown): { creatorName: string | null; creatorChannelUrl: string | null; title: string | null } | null;
export function fetchYouTubeOEmbed(videoId: string, options?: { fetchImpl?: typeof fetch; timeoutMs?: number }): Promise<{ status: 'found' | 'unavailable' | 'error'; httpStatus?: number; creatorName?: string | null; creatorChannelUrl?: string | null; title?: string | null }>;
export function mergeLookup(existing: unknown, videoId: string, lookup: unknown, now: Date): Record<string, unknown>;
export function lookupCredits(db: Db, videoIds: string[], options?: { fetchImpl?: typeof fetch; actor?: Actor; now?: () => Date; pauseMs?: number }): Promise<Array<{ videoId: string; lookup: 'found' | 'unavailable' | 'error'; credit: VideoCredit }>>;
export function checkManualCredit(input: unknown, videoId: string): { ok: true; value: { creatorName: string | null; creatorChannelUrl: string | null; originalVideoUrl: string; title: string | null } } | { ok: false; status: number; error: string; field?: string };
export function saveManualCredit(db: Db, videoId: string, input: unknown, options: { actor: Actor; now?: Date }): Promise<{ ok: true; credit: VideoCredit } | { ok: false; status: number; error: string; field?: string }>;
export function lessonVideoRefs(lesson: unknown): Array<{ blockId: string | null; url: string; uploaded: boolean }>;
export function videoInventory(db: Db): Promise<{ rows: InventoryRow[]; totals: InventoryTotals }>;
