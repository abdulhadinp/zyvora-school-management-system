export const DEFAULT_GRADE_LEVELS = Array.from({ length: 12 }, (_, index) => String(index + 1));

export function normalizeGradeOptions(grades?: string[] | null) {
  const cleaned = (grades ?? [])
    .map((grade) => grade.trim())
    .filter(Boolean);

  return cleaned.length > 0 ? cleaned : DEFAULT_GRADE_LEVELS;
}

export function parseDelimitedValues(value: string) {
  return value
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}