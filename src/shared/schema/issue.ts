import { z } from 'zod';

export const ISSUE_CATEGORIES = [
  'employment_economy',
  'healthcare_welfare',
  'education',
  'childcare_family',
  'aging_care',
  'governance',
  'environment_disaster',
  'community_regional',
] as const;
export const IssueCategorySchema = z.enum(ISSUE_CATEGORIES);
export type IssueCategory = z.infer<typeof IssueCategorySchema>;

export const ISSUE_CATEGORY_LABELS: Record<IssueCategory, string> = {
  employment_economy: '雇用・経済',
  healthcare_welfare: '医療・福祉',
  education: '教育・学習',
  childcare_family: '子育て・家族',
  aging_care: '高齢化・介護',
  governance: '行政・制度',
  environment_disaster: '環境・防災',
  community_regional: '地方・コミュニティ',
};

// 社会課題ではない記事の分類。一覧・集計・アイデア生成から除くので、ISSUE_CATEGORIES には含めない。
export const OUT_OF_SCOPE_CATEGORY = 'out_of_scope';

// アイデア生成の対象にする appifiabilityScore の下限
export const IDEA_MIN_APPIFIABILITY = 60;

export const SourceTypeSchema = z.enum(['twitter', 'news_jp', 'news_global', 'gov']);
export const DifficultySchema = z.enum(['low', 'medium', 'high']);

// category と difficulty は未分類・未生成の間は空文字で書き出される。
// アイデア関連の 5 項目は、これらが無い旧データ（data ブランチに残っている）を読み込み時に既定値で補う。
export const IssueSchema = z.object({
  id: z.string(),
  source: z.string(),
  sourceType: SourceTypeSchema,
  originalTitle: z.string(),
  originalUrl: z.string(),
  publishedAt: z.string(),
  rawContent: z.string(),
  summaryJa: z.string(),
  category: z.union([IssueCategorySchema, z.literal(OUT_OF_SCOPE_CATEGORY), z.literal('')]),
  severityScore: z.number(),
  urgencyScore: z.number(),
  appifiabilityScore: z.number(),
  affectedDomain: z.array(z.string()),
  classifiedAt: z.string().nullable(),
  proposedAppIdea: z.string().default(''),
  mvpFeatures: z.array(z.string()).default([]),
  targetUsers: z.string().default(''),
  difficulty: z.union([DifficultySchema, z.literal('')]).default(''),
  ideaGeneratedAt: z.string().nullable().default(null),
  createdAt: z.string(),
  // 失敗した回数。上限に達した課題は以降の分類・アイデア生成の対象から外れる（collector/core/batch.ts）。
  classifyAttempts: z.number().optional(),
  ideaAttempts: z.number().optional(),
});

export const IdeaSchema = IssueSchema.extend({
  appifiabilityScore: z.number().min(IDEA_MIN_APPIFIABILITY),
  ideaGeneratedAt: z.string(),
});

export const CategorySummarySchema = z.object({
  category: IssueCategorySchema,
  count: z.number(),
  avgSeverity: z.number(),
  avgAppifiability: z.number(),
});

export const IssuesFileSchema = z.array(IssueSchema);
export const IdeasFileSchema = z.array(IdeaSchema);
export const CategorySummaryFileSchema = z.array(CategorySummarySchema);

export type Issue = z.infer<typeof IssueSchema>;
export type Idea = z.infer<typeof IdeaSchema>;
export type CategorySummary = z.infer<typeof CategorySummarySchema>;
