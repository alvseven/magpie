import type { Report } from './report';

export type MediaKind = 'image' | 'video' | 'gif' | 'link' | 'text';

export interface Media {
  type: 'photo' | 'video' | 'animated_gif';
  thumb: string;
  videoUrl?: string;
  width?: number;
  height?: number;
}

export interface Link {
  url: string;
  display: string;
  domain: string;
}

export interface ParsedBookmark {
  id: string;
  unavailable: boolean;
  reason?: string;
  sortIndex?: string;
  bookmarkedAt?: number;
  authorId: string;
  authorHandle: string;
  authorName: string;
  authorAvatar: string;
  text: string;
  createdAt: number;
  likes: number;
  reposts: number;
  replies: number;
  views: number;
  media: Media[];
  links: Link[];
  kinds: MediaKind[];
  isReply: boolean;
  quoted?: { handle: string; text: string };
}

export type BookmarkStatus = 'ok' | 'unavailable' | 'gone';

export interface Bookmark extends Omit<ParsedBookmark, 'unavailable'> {
  status: BookmarkStatus;
  order: number;
  tags: string[];
  aiTags?: string[];
  folderIds: string[];
  firstSeenAt: number;
  lastSeenAt: number;
}

export interface Folder {
  id: string;
  name: string;
}

export interface Tag {
  name: string;
  createdAt: number;
}

export interface SyncState {
  status: 'idle' | 'running' | 'error';
  startedAt?: number;
  activeAt?: number;
  finishedAt?: number;
  count?: number;
  tabId?: number;
  phase?: 'main' | 'folders';
  message?: string;
  warning?: string;
  unconfirmed?: boolean;
}

export interface XApiInfo {
  queryIds: Record<string, string>;
}

export interface TimelinePage {
  bookmarks: ParsedBookmark[];
  cursor?: string;
}

export type PageMessage =
  | { kind: 'page'; bookmarks: ParsedBookmark[]; folderId?: string }
  | { kind: 'folders'; folders: Folder[]; append?: boolean }
  | { kind: 'folder-snapshot'; folderId: string; ids: string[] }
  | { kind: 'removed'; ids: string[] }
  | { kind: 'api'; api: XApiInfo }
  | { kind: 'sync-status'; phase: 'need-foreground' | 'main-done' | 'done' | 'error' | 'warning'; message?: string }
  | { kind: 'result'; reqId: string; ok: string[]; failed: string[] }
  | { kind: 'report'; report: Report };

export type BridgeCommand =
  | { kind: 'sync'; phase: 'main' | 'folders'; folderIds: string[] }
  | { kind: 'init'; api: XApiInfo }
  | { kind: 'unbookmark'; reqId: string; ids: string[] };

export const PAGE_SOURCE = 'magpie-page';
export const BRIDGE_SOURCE = 'magpie-bridge';
