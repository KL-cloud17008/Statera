export function parseDrillDuration(dose: string) {
  // Use the low end of a range. Round and rep counts are separate from hold time.
  const match = dose.match(/(\d+(?:\.\d+)?)\s*(?:[-–—]\s*\d+(?:\.\d+)?)?\s*(seconds?|secs?|s|minutes?|mins?|m)\b/i);
  const seconds = match ? Math.round(Number(match[1]) * (/^m/i.test(match[2]) ? 60 : 1)) : 0;
  return {
    seconds: seconds > 0 && seconds <= 3600 ? seconds : 30,
    bilateral: /(?:\b(?:each|per|both)\s+|\/\s*)(?:sides?|legs?|feet|foot|ankles?|arms?|hands?|stances?|directions?)\b/i.test(dose),
  };
}
