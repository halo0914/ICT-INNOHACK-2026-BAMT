/** Browser hints are optional user preferences, never a source of order or calendar data. */
export const BAMT_NLP_LABELS = Object.freeze({
  meal: Object.freeze(['light', 'protein', 'no-fried', 'mild', 'small', 'balanced', 'diet', 'bulk']),
  shift: Object.freeze(['day', 'night', 'off', 'repeat', 'hours', 'exception', 'unclear']),
});

export function bamtNlpHints(payload, domain) {
  const allow = BAMT_NLP_LABELS[domain];
  if (!allow || !payload || typeof payload !== 'object' || Array.isArray(payload)
    || payload.version !== 1 || payload.domain !== domain
    || Object.keys(payload).some(key => !['version', 'domain', 'labels'].includes(key))
    || !Array.isArray(payload.labels) || payload.labels.length > allow.length
    || !payload.labels.every(label => allow.includes(label))) return null;
  return [...new Set(payload.labels)];
}
