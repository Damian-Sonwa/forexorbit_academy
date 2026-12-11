import type { Db } from 'mongodb';

export function freeCourseIds(db: Pick<Db, 'collection'>, courseIds: Array<string | { toString(): string }>): Promise<Set<string>>;
export function freeFirst<T extends { free?: boolean }>(courses: T[]): T[];
