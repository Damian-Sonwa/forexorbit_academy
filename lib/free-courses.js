'use strict';

/**
 * Free courses: a course is free when it has lessons and every one of them is a free preview
 * (lesson.isFreePreview === true, set in the builder). Such a course never asks for payment
 * (lib/course-lesson-list.js isFreePreviewSlot), so the catalogue can say "Free" and list it first.
 * Worked out from the lessons on each read: no course field to keep in step, no data migration.
 */

/** The ids (strings) of the given courses that are free. A failed lookup means "none are free". */
async function freeCourseIds(db, courseIds) {
  const ids = [...new Set((courseIds || []).map(String).filter(Boolean))];
  if (!ids.length) return new Set();
  try {
    const rows = await db.collection('lessons').aggregate([
      { $match: { courseId: { $in: ids } } },
      { $group: { _id: '$courseId', total: { $sum: 1 }, free: { $sum: { $cond: [{ $eq: ['$isFreePreview', true] }, 1, 0] } } } },
    ]).toArray();
    return new Set(rows.filter((r) => r.total > 0 && r.free === r.total).map((r) => String(r._id)));
  } catch {
    return new Set();
  }
}

/** Free courses first, otherwise the order given (stable). */
function freeFirst(courses) {
  return courses
    .map((course, index) => ({ course, index }))
    .sort((a, b) => Number(Boolean(b.course.free)) - Number(Boolean(a.course.free)) || a.index - b.index)
    .map((x) => x.course);
}

module.exports = { freeCourseIds, freeFirst };
