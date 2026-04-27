import NepaliDate from 'nepali-date-converter';

export type SchoolDateFormat = 'ad' | 'bs';

function toDate(value: string | Date | number) {
  if (value instanceof Date) {
    return value;
  }

  return new Date(value);
}

export function formatSchoolDate(value: string | Date | number, dateFormat: SchoolDateFormat = 'ad') {
  const date = toDate(value);

  if (Number.isNaN(date.getTime())) {
    return '';
  }

  if (dateFormat === 'bs') {
    return NepaliDate.fromAD(date).format('ddd DD MMMM YYYY', 'np');
  }

  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric'
  }).format(date);
}

export function formatSchoolDateTime(value: string | Date | number, dateFormat: SchoolDateFormat = 'ad') {
  const date = toDate(value);

  if (Number.isNaN(date.getTime())) {
    return '';
  }

  const timePart = new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit',
    minute: '2-digit'
  }).format(date);

  return `${formatSchoolDate(date, dateFormat)} ${timePart}`.trim();
}

export function getCurrentAcademicYearLabel(dateFormat: SchoolDateFormat = 'ad') {
  const currentYear = dateFormat === 'bs' ? NepaliDate.now().getYear() : new Date().getFullYear();
  return `${currentYear}-${currentYear + 1}`;
}

function parseAcademicYearStart(academicYear: string) {
  const match = academicYear.match(/\d{4}/);
  if (!match) {
    return null;
  }

  const parsed = Number.parseInt(match[0], 10);
  return Number.isFinite(parsed) ? parsed : null;
}

export function isAcademicYearForFormat(academicYear: string, dateFormat: SchoolDateFormat = 'ad') {
  const startYear = parseAcademicYearStart(academicYear);

  if (!startYear) {
    return true;
  }

  // Practical separator for South Asian school contexts: AD years are typically below 2060, BS years above.
  return dateFormat === 'bs' ? startYear >= 2060 : startYear < 2060;
}