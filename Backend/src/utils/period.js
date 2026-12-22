/**
 * Date ranges from query strings (?from=YYYY-MM-DD&to=YYYY-MM-DD), shared by reports and admin lists.
 */

/** Start of the day (or end of the day for `to`) from a YYYY-MM-DD or ISO string; null when absent or invalid. */
function queryDate(value, endOfDay = false) {
  if (typeof value !== 'string' || !value) return null;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  if (endOfDay && /^\d{4}-\d{2}-\d{2}$/.test(value)) d.setUTCHours(23, 59, 59, 999);
  return d;
}

/**
 * Reads ?from and ?to. Returns { error } when either is present but invalid or from is after to,
 * otherwise { range } where range is a Prisma date filter ({ gte, lte }) or null when no dates were given.
 */
function parsePeriod(query = {}) {
  const from = queryDate(query.from);
  const to = queryDate(query.to, true);
  if ((query.from && !from) || (query.to && !to)) return { error: 'Dates must be in YYYY-MM-DD format' };
  if (from && to && from > to) return { error: 'The start date must not be after the end date' };
  if (!from && !to) return { range: null };
  return { range: { ...(from ? { gte: from } : {}), ...(to ? { lte: to } : {}) } };
}

module.exports = { queryDate, parsePeriod };
