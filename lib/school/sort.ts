export function getGradeWeight(grade: string | null | undefined): number {
  if (!grade) return 999;
  const g = grade.trim().toLowerCase();
  
  const weights: Record<string, number> = {
    'pg': -4,
    'playgroup': -4,
    'nursery': -3,
    'lkg': -2,
    'ukg': -1
  };
  
  if (g in weights) {
    return weights[g];
  }
  
  const num = Number.parseInt(g, 10);
  if (Number.isFinite(num)) {
    return num;
  }
  
  // For unknown strings, place them at the end, sorted alphabetically
  return 100;
}

export function sortGrades(grades: string[]): string[] {
  return [...grades].sort((a, b) => {
    const wa = getGradeWeight(a);
    const wb = getGradeWeight(b);
    
    if (wa !== wb) {
      return wa - wb;
    }
    
    // If weights are equal (e.g. unknown strings), sort alphabetically
    return a.localeCompare(b);
  });
}

export function sortClasses<T extends { grade?: string | null; section?: string | null }>(classes: T[]): T[] {
  return [...classes].sort((a, b) => {
    const wa = getGradeWeight(a.grade);
    const wb = getGradeWeight(b.grade);
    
    if (wa !== wb) {
      return wa - wb;
    }
    
    // If grades are equal, sort by section
    const sa = (a.section || '').trim().toLowerCase();
    const sb = (b.section || '').trim().toLowerCase();
    return sa.localeCompare(sb);
  });
}
