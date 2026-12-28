const INDIA_OFFSET_MS = 330 * 60 * 1000;

function indiaParts(date) {
  return Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
    })
      .formatToParts(date)
      .filter((p) => p.type !== 'literal')
      .map((p) => [p.type, Number(p.value)])
  );
}

function indiaMidnight(year, month, day) {
  return new Date(Date.UTC(year, month - 1, day) - INDIA_OFFSET_MS);
}

function buildDateRangeFilter(query = {}, dateField = 'created') {
  const { datePreset, fromDate, toDate } = query;
  if (!datePreset && !fromDate && !toDate) return {};

  const now = new Date();
  const { year, month, day } = indiaParts(now);
  let from = null;
  let to = null;

  if (datePreset === 'today') {
    from = indiaMidnight(year, month, day);
    to = new Date(from.getTime() + 24 * 60 * 60 * 1000);
  } else if (datePreset === 'week') {
    const weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
    const diff = (weekday + 6) % 7; // Monday start
    const todayStart = indiaMidnight(year, month, day);
    from = new Date(todayStart.getTime() - diff * 24 * 60 * 60 * 1000);
    to = new Date(todayStart.getTime() + 24 * 60 * 60 * 1000);
  } else if (datePreset === 'month') {
    from = indiaMidnight(year, month, 1);
    to = indiaMidnight(month === 12 ? year + 1 : year, month === 12 ? 1 : month + 1, 1);
  } else if (datePreset === 'year') {
    from = indiaMidnight(year, 1, 1);
    to = indiaMidnight(year + 1, 1, 1);
  } else if (fromDate || toDate) {
    if (fromDate) from = new Date(fromDate);
    if (toDate) to = new Date(new Date(toDate).getTime() + 24 * 60 * 60 * 1000);
  }

  if (!from && !to) return {};
  const range = {};
  if (from && !isNaN(from.getTime())) range.$gte = from;
  if (to && !isNaN(to.getTime())) range.$lt = to;
  return Object.keys(range).length > 0 ? { [dateField]: range } : {};
}

module.exports = { buildDateRangeFilter };
