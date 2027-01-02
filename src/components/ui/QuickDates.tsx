import { useQuickEntry } from "./useQuickEntry";
import { addDaysToDateString } from "@/lib/dates";

export function QuickDates({ date, today, onChange, quickInput }: {
  quickInput?: string;
  date: string;
  today: string;
  onChange: (value: string) => void;
}) {
  useQuickEntry(Boolean(quickInput), quickInput ?? "", () => onChange(today));
  return (
    <div className="flex gap-1">
      {[[today, "Today"], [addDaysToDateString(today, -1), "Yesterday"]].map(([value, label]) => (
        <button key={label} type="button" aria-pressed={value === date}
          className="min-h-11 min-w-11 rounded-control px-2 text-caption font-medium text-secondary hover:bg-sunken aria-pressed:bg-accent-subtle aria-pressed:text-accent"
          onClick={() => onChange(value)}>
          {label}
        </button>
      ))}
    </div>
  );
}
