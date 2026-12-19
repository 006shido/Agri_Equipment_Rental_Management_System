export function currentWeekDailyTotals(invoices, now = new Date()) {
  const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));

  return Array.from({ length: 7 }, (_, index) => {
    const date = new Date(monday);
    date.setDate(monday.getDate() + index);
    const nextDate = new Date(date);
    nextDate.setDate(date.getDate() + 1);
    const start = date.getTime();
    const end = nextDate.getTime();
    const total = invoices.reduce((sum, invoice) => {
      const createdAt = Date.parse(invoice.created_at);
      return createdAt >= start && createdAt < end ? sum + invoice.total : sum;
    }, 0);

    return {
      date,
      label: date.toLocaleDateString('en-IN', { weekday: 'short' }),
      total
    };
  });
}

export function smoothLinePath(points) {
  if (!points.length) return '';

  const format = (value) => Number(value.toFixed(2));
  let path = `M ${format(points[0].x)} ${format(points[0].y)}`;

  for (let index = 0; index < points.length - 1; index += 1) {
    const start = points[index];
    const end = points[index + 1];
    const before = points[index - 1] || start;
    const after = points[index + 2] || end;
    const control1X = start.x + (end.x - before.x) / 6;
    const control1Y = start.y + (end.y - before.y) / 6;
    const control2X = end.x - (after.x - start.x) / 6;
    const control2Y = end.y - (after.y - start.y) / 6;

    path += ` C ${format(control1X)} ${format(control1Y)} ${format(control2X)} ${format(control2Y)} ${format(end.x)} ${format(end.y)}`;
  }

  return path;
}
