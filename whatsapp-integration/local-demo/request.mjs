const machinePatterns = [
  /\bseed\s+drill\b|सीड\s*ड्रिल/i,
  /\b(?:tractor|rotavator)\b|ट्रैक्टर|ट्रेक्टर|रोटावेटर/i,
  /\b(?:combine|harvester)\b|हार्वेस्टर|कंबाइन/i,
];

export function indiaDate(now) {
  const parts = new Intl.DateTimeFormat('en', {
    timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(now);
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return `${values.year}-${values.month}-${values.day}`;
}

export function extractRequest(input, now) {
  const text = input.replace(/[०-९]/g, digit => String(digit.charCodeAt(0) - 0x0966));
  const choices = machinePatterns.flatMap((pattern, index) => pattern.test(text) ? [index] : []);
  if (choices.length !== 1) return null;

  const quantityMatches = [...text.matchAll(/(?<![\w.+-])(\d+(?:\.\d+)?)\s*(hours?\b|hrs?\b|घंटे|घंटा|acres?\b|एकड़)/gi)];
  const quantityMatch = quantityMatches.length === 1 ? quantityMatches[0] : null;
  const isHourly = quantityMatch && /^(?:h|घ)/i.test(quantityMatch[2]);
  const quantity = quantityMatch && isHourly === (choices[0] === 1) ? Number(quantityMatch[1]) : null;
  const dates = [...text.matchAll(/\b(?:\d{4}-\d{2}-\d{2}|\d{2}[ /.-]\d{2}[ /.-]\d{4})\b/g)];
  const relative = [
    /\btoday\b|(?<![\p{L}\p{M}])आज(?![\p{L}\p{M}])/iu.test(text),
    /\btomorrow\b|(?<![\p{L}\p{M}])कल(?![\p{L}\p{M}])/iu.test(text),
  ];
  let date = null;
  if (dates.length === 1 && !relative.some(Boolean)) date = dates[0][0];
  if (dates.length === 0 && relative.filter(Boolean).length === 1) {
    const day = new Date(indiaDate(now) + 'T00:00:00Z');
    day.setUTCDate(day.getUTCDate() + Number(relative[1]));
    date = day.toISOString().slice(0, 10);
  }
  return { machineIndex: choices[0], quantity, date };
}
