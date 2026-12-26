import { z } from 'zod';
import { ImportanceSchema, TECH_CATEGORIES } from '../../../shared/schema/tech';
import { ALL_CATEGORIES } from './logic/categories';

// 不正な値は URL を手で書き換えた結果なので、エラーにせず未指定として扱う
export const articlesSearchSchema = z.object({
  // 未指定は security。全カテゴリは 'all' で表す
  category: z.enum([...TECH_CATEGORIES, ALL_CATEGORIES]).optional().catch(undefined),
  importance: ImportanceSchema.optional().catch(undefined),
  q: z.string().optional().catch(undefined),
  // 使用技術に関係ありだけを表示する
  mine: z.boolean().optional().catch(undefined),
  page: z.number().int().min(1).optional().catch(undefined),
});
export type ArticlesSearch = z.output<typeof articlesSearchSchema>;

export const digestSearchSchema = z.object({
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .catch(undefined),
});
export type DigestSearch = z.output<typeof digestSearchSchema>;
