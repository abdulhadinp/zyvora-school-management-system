-- Auto-generate student_code and employee_id for records that don't have one yet.
-- Safe to run multiple times (only updates rows where the field is blank/null).
--
-- FIX NOTES:
--   joining_date is a DATE column  → cannot use TRIM() or regex on it.
--                                    Use IS NULL check and EXTRACT(YEAR FROM ...) instead.
--   employee_id  is a TEXT column  → TRIM() is fine.
--   student_code is a TEXT column  → TRIM() is fine.

BEGIN;

-- ─── STUDENTS ────────────────────────────────────────────────────────────────

WITH student_base AS (
  SELECT
    s.id,
    s.school_id,
    s.created_at,
    COALESCE(c.academic_year, s.academic_year, '') AS academic_year_text,
    COALESCE(c.grade,   s.grade,   '')             AS grade_text,
    COALESCE(c.section, s.section, '')             AS section_text
  FROM students s
  LEFT JOIN classes c
    ON  c.id        = s.class_id
    AND c.school_id = s.school_id
  WHERE COALESCE(TRIM(s.student_code), '') = ''
),
student_year_parts AS (
  SELECT
    b.*,
    regexp_split_to_array(b.academic_year_text, '[^0-9]+') AS yparts
  FROM student_base b
),
student_norm AS (
  SELECT
    p.id,
    p.created_at,
    p.school_id,
    CASE
      WHEN COALESCE(p.yparts[1], '') <> '' AND COALESCE(p.yparts[2], '') <> ''
        THEN RIGHT(p.yparts[1], 2) || RIGHT(p.yparts[2], 2)
      WHEN COALESCE(p.yparts[1], '') <> ''
        THEN RIGHT(p.yparts[1], 2)
      ELSE RIGHT(EXTRACT(YEAR FROM NOW())::text, 2)
    END AS year_token,
    COALESCE(NULLIF(UPPER(regexp_replace(p.grade_text,   '[^A-Za-z0-9]', '', 'g')), ''), 'G') AS grade_token,
    NULLIF(UPPER(regexp_replace(p.section_text, '[^A-Za-z0-9]', '', 'g')), '')                AS section_token
  FROM student_year_parts p
),
student_prefix AS (
  SELECT
    n.id,
    n.created_at,
    n.school_id,
    'STD-' || n.year_token || '-' || n.grade_token
      || COALESCE('-' || n.section_token, '')
      || '-' AS prefix
  FROM student_norm n
),
student_existing_max AS (
  SELECT
    s.school_id,
    regexp_replace(s.student_code, '([0-9]+)$', '') AS prefix,
    MAX((regexp_match(s.student_code, '([0-9]+)$'))[1]::int) AS max_seq
  FROM students s
  WHERE s.student_code LIKE 'STD-%'
  GROUP BY s.school_id, regexp_replace(s.student_code, '([0-9]+)$', '')
),
student_numbered AS (
  SELECT
    p.id,
    p.prefix,
    ROW_NUMBER() OVER (PARTITION BY p.school_id, p.prefix ORDER BY p.created_at, p.id)
      + COALESCE(em.max_seq, 0) AS seq
  FROM student_prefix p
  LEFT JOIN student_existing_max em
    ON  em.school_id = p.school_id
    AND em.prefix    = p.prefix
)
UPDATE students s
SET    student_code = n.prefix || LPAD(n.seq::text, 4, '0')
FROM   student_numbered n
WHERE  s.id = n.id;

-- ─── TEACHERS ────────────────────────────────────────────────────────────────
-- joining_date is a real DATE column → cannot TRIM or regex it.
-- We use IS NULL to detect missing date and EXTRACT(YEAR FROM ...) to get the year.

WITH teacher_base AS (
  SELECT
    t.id,
    t.school_id,
    t.created_at,
    -- joining_date is DATE: use IS NULL check, then EXTRACT year as integer → text
    RIGHT(
      EXTRACT(YEAR FROM COALESCE(t.joining_date, NOW()::date))::int::text,
      2
    ) AS year_token
  FROM teachers t
  WHERE COALESCE(TRIM(t.employee_id), '') = ''
),
teacher_prefix AS (
  SELECT
    b.id,
    b.school_id,
    b.created_at,
    'TCH-' || b.year_token || '-' AS prefix
  FROM teacher_base b
),
teacher_existing_max AS (
  SELECT
    t.school_id,
    regexp_replace(t.employee_id, '([0-9]+)$', '') AS prefix,
    MAX((regexp_match(t.employee_id, '([0-9]+)$'))[1]::int) AS max_seq
  FROM teachers t
  WHERE t.employee_id LIKE 'TCH-%'
  GROUP BY t.school_id, regexp_replace(t.employee_id, '([0-9]+)$', '')
),
teacher_numbered AS (
  SELECT
    p.id,
    p.prefix,
    ROW_NUMBER() OVER (PARTITION BY p.school_id, p.prefix ORDER BY p.created_at, p.id)
      + COALESCE(em.max_seq, 0) AS seq
  FROM teacher_prefix p
  LEFT JOIN teacher_existing_max em
    ON  em.school_id = p.school_id
    AND em.prefix    = p.prefix
)
UPDATE teachers t
SET    employee_id = n.prefix || LPAD(n.seq::text, 4, '0')
FROM   teacher_numbered n
WHERE  t.id = n.id;

COMMIT;
