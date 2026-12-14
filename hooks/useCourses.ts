/**
 * useCourses Hook
 * Manages course data and enrollment
 */

import { useState, useEffect, useRef } from 'react';
import { apiClient, isUnauthorizedError } from '@/lib/api-client';

export interface Course {
  _id?: string;
  id?: string;
  /** Readable URL segment for public courses (lib/course-slug.js). */
  slug?: string;
  title: string;
  description: string;
  category: string;
  difficulty: 'beginner' | 'intermediate' | 'advanced';
  thumbnail?: string;
  instructorId?: string;
  /** Course builder details (optional). */
  summary?: string;
  objectives?: string[];
  prerequisites?: string;
  estimatedHours?: number;
  modules?: Array<{ id: string; title: string }>;
  /** Every lesson is a free preview, so the whole course is free (lib/free-courses.js). */
  free?: boolean;
  /** Lifecycle state (lib/course-lifecycle.js). */
  status?: 'draft' | 'in_review' | 'published' | 'archived';
  /** Changes this member may make; staff only. */
  availableTransitions?: Array<'draft' | 'in_review' | 'published' | 'archived'>;
  /** When the student first completed the course; kept when lessons are added later. */
  completedAt?: string | null;
  progress?: number;
  enrolled?: boolean;
  /** The student holds the full-course entitlement (paid or granted). Students only. */
  owned?: boolean;
  /** The student's active enrollment has a recorded completion. Students only. */
  completed?: boolean;
  lessons?: Array<{
    _id?: string;
    title: string;
    description: string;
    summary?: string;
    videoUrl?: string;
    pdfUrl?: string;
    type: 'video' | 'pdf' | 'interactive';
    order: number;
    content?: string;
    resources?: Array<{
      type: 'pdf' | 'link' | 'slide';
      url: string;
      title: string;
    }>;
  }>;
}

/**
 * `initialCourses` (from a pre-rendered page) are shown straight away; the live list is still
 * fetched in the background so enrollment state and filters stay current.
 */
export function useCourses(
  filters?: { category?: string; difficulty?: string; search?: string },
  options?: { initialCourses?: Course[] }
) {
  const [courses, setCourses] = useState<Course[]>(options?.initialCourses ?? []);
  const [loading, setLoading] = useState(!(options?.initialCourses && options.initialCourses.length > 0));
  const [error, setError] = useState<string | null>(null);
  const requestId = useRef(0);

  const fetchCourses = async () => {
    const current = ++requestId.current;
    try {
      setLoading(true);
      const params = new URLSearchParams();
      if (filters?.category) params.append('category', filters.category);
      if (filters?.difficulty) params.append('difficulty', filters.difficulty);
      if (filters?.search) params.append('search', filters.search);

      const data = await apiClient.get<Course[]>(`/courses?${params.toString()}`);
      if (requestId.current !== current) return;
      setCourses(data);
      setError(null);
    } catch (err: any) {
      if (requestId.current !== current) return;
      setError(err.message || 'Failed to fetch courses');
    } finally {
      if (requestId.current === current) setLoading(false);
    }
  };

  useEffect(() => {
    fetchCourses();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filters?.category, filters?.difficulty, filters?.search]);

  // Errors keep the API response, so callers can show the server's message.
  const enroll = async (courseId: string) => {
    await apiClient.post(`/courses/${courseId}/enroll`);
    await fetchCourses();
  };

  const unenroll = async (courseId: string) => {
    await apiClient.delete(`/courses/${courseId}/enroll`);
    await fetchCourses();
  };

  return { courses, loading, error, enroll, unenroll, refetch: fetchCourses };
}

/** `enabled` lets pages wait for auth so guests never hit the auth-only course endpoint. */
export function useCourse(courseId: string | string[] | undefined, enabled = true) {
  const [course, setCourse] = useState<Course | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!enabled || !courseId || Array.isArray(courseId)) return;

    const fetchCourse = async () => {
      try {
        setLoading(true);
        const data = await apiClient.get<Course>(`/courses/${courseId}?lessons=none`);
        setCourse(data);
        setError(null);
      } catch (err: any) {
        // A 401 triggers the api-client login redirect; keep the loading state instead of flashing an error.
        if (isUnauthorizedError(err)) return;
        setError(err.message || 'Failed to fetch course');
      }
      setLoading(false);
    };

    fetchCourse();
  }, [courseId, enabled]);

  // Expose a refetch function so pages can refresh course data on socket events
  const refetch = async () => {
    if (!enabled || !courseId || Array.isArray(courseId)) return;
    try {
      const data = await apiClient.get<Course>(`/courses/${courseId}?lessons=none`);
      setCourse(data);
      setError(null);
    } catch (err: any) {
      if (isUnauthorizedError(err)) return;
      setError(err.message || 'Failed to fetch course');
    }
    setLoading(false);
  };

  return { course, loading, error, refetch };
}

