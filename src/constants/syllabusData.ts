import { Chapter, Question, SamhitaDef } from '../types';
import {
  RAW_TREE_DEFINITIONS,
  SYLLABUS_GROUPS,
} from '../data/syllabusTaxonomy';

export const GROUPS = [...SYLLABUS_GROUPS];

export const RAW_TREE: SamhitaDef[] = RAW_TREE_DEFINITIONS;

export function buildSyllabus(): { chapters: Chapter[]; questionMap: Record<string | number, Question> } {
  const chapters: Chapter[] = [];
  const questionMap: Record<string | number, Question> = {};

  RAW_TREE.forEach((samhita, si) => {
    samhita.sthanas.forEach((sthana, ti) => {
      const sthanaName = sthana[0];
      const chapterCount = sthana[1];

      for (let n = 1; n <= chapterCount; n++) {
        const chapterId = chapters.length;
        const chapter: Chapter = {
          id: chapterId,
          name: `Chapter ${n}`,
          sam: samhita.name,
          sth: sthanaName,
          n: n,
          si: si,
          key: `${si}-${ti}`,
          qs: [],
        };
        chapters.push(chapter);
      }
    });
  });

  return { chapters, questionMap };
}

export const { chapters: ALL_CHAPTERS, questionMap: ALL_QUESTIONS } = buildSyllabus();

export function getChapterPath(chapter: Chapter): string {
  return `${chapter.sam} › ${chapter.sth} › Ch ${chapter.n}`;
}
