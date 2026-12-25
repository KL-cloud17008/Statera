import { ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";

type Movement = { exerciseName: string; sets: number; skippedReason?: string };

export function ExerciseSelector({ exercises, index, sets, disabled, onSelect, id }: {
  exercises: Movement[];
  index: number;
  sets: { exerciseName: string }[];
  disabled: boolean;
  onSelect: (index: number) => void;
  id: string;
}) {
  return (
    <div className="exercise-selector">
      <button type="button" aria-label="Previous exercise" disabled={disabled || index <= 0} onClick={() => onSelect(index - 1)}>
        <ChevronLeft size={18} aria-hidden />
      </button>
      <label>
        <span aria-hidden>{exercises[index].exerciseName}</span>
        <ChevronDown size={16} aria-hidden />
        <select id={id} aria-label="Choose exercise" value={exercises[index].exerciseName} disabled={disabled}
          onChange={event => onSelect(event.currentTarget.selectedIndex)}>
          {exercises.map(({ exerciseName, sets: count, skippedReason }, i) => (
            <option key={exerciseName} value={exerciseName}>
              {i + 1}. {exerciseName} · {skippedReason ? "Skipped" : `${sets.filter(s => s.exerciseName === exerciseName).length}/${count}`}
            </option>
          ))}
        </select>
      </label>
      <button type="button" aria-label="Next exercise" disabled={disabled || index === exercises.length - 1} onClick={() => onSelect(index + 1)}>
        <ChevronRight size={18} aria-hidden />
      </button>
    </div>
  );
}
