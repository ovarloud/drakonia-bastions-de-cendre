import { ChapterDefinition } from '../../types/game';
import { CHAPTER_1 } from './chapter1';
import { CHAPTER_2 } from './chapter2';
import { CHAPTER_3 } from './chapter3';

export { CHAPTER_1, CHAPTER_2, CHAPTER_3 };

export const CHAPTERS: ChapterDefinition[] = [CHAPTER_1, CHAPTER_2, CHAPTER_3];

export function getChapter(id: number): ChapterDefinition {
  const found = CHAPTERS.find((chapter) => chapter.id === id);
  if (!found) {
    throw new Error(`Chapitre introuvable : ${id}`);
  }
  return found;
}
