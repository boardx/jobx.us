// Only internal numeric weights reach SQL. The user's filters remain bound parameters.
export const baseline = [6, 5, 3, 1, 5, -12, 3, 5, 0.6, 0, 0, 0] as const
export const recommended: readonly number[] = baseline
export function scoreSql(weights: readonly number[] = recommended) {
  if (weights.length !== 12 || !weights.every(Number.isFinite))
    throw Error('Invalid internal ranking weights')
  const conditions = [
    "title LIKE '%machine learning%' OR title LIKE '%AI %' OR title LIKE '%research engineer%' OR title LIKE '%AI'",
    "salary!=''",
    'length(title)<42',
    "workplace!='Unspecified'",
    "category IN ('Engineering','Research','Design','Product','Data')",
    "title LIKE '%director%' OR title LIKE '%head of%' OR (title LIKE '%manager%' AND category='Engineering') OR title LIKE '%VP %'",
    "title LIKE '%engineer%' OR category IN ('Design','Data')",
    "title LIKE '%intern %' OR title LIKE '%new grad%' OR title LIKE '%associate %' OR title LIKE '%junior %'",
    '',
    "title LIKE '%senior %' OR title LIKE '%principal %' OR title LIKE '%staff %' OR title LIKE '%lead %' OR title LIKE '%sr. %'",
    "instr(skills,',')>0",
    "title LIKE '%forward deployed%' OR title LIKE '%solutions engineer%' OR title LIKE '%applied AI%' OR title LIKE '%product manager%'",
  ]
  return (
    '(' +
    conditions
      .map((condition, i) =>
        condition
          ? '(CASE WHEN ' + condition + ' THEN ' + weights[i] + ' ELSE 0 END)'
          : 'IFNULL(julianday(posted_at),0)*' + weights[i],
      )
      .join(' + ') +
    ')'
  )
}
export function orderBy(weights: readonly number[] = recommended) {
  const score = scoreSql(weights)
  return `row_number() OVER (PARTITION BY company ORDER BY ${score} DESC,id),${score} DESC,id`
}
