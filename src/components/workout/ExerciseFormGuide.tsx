import { getExerciseFormGuide } from "@/lib/exercise-form-guides";

export function ExerciseFormGuide({ name, cues, expanded = false }: { name: string; cues?: string | null; expanded?: boolean }) {
  const guide = getExerciseFormGuide(name);
  if (!guide && !cues) return null;

  const body = (
    <div className="space-y-3 rounded-control border border-rule bg-sunken/40 p-3 text-caption leading-relaxed text-secondary">
      {guide ? <dl className="grid gap-2.5">
        <div><dt className="font-semibold text-primary">Setup</dt><dd className="mt-0.5">{guide.setup}</dd></div>
        <div><dt className="font-semibold text-primary">Movement</dt><dd className="mt-0.5">{guide.movement}</dd></div>
        <div><dt className="font-semibold text-primary">Common mistake</dt><dd className="mt-0.5">{guide.commonMistake}</dd></div>
      </dl> : null}
      {guide?.video ? (
        <a
          href={guide.video.url}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-11 items-center font-medium text-accent underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-accent"
        >
          {guide.video.label}
        </a>
      ) : null}
      {cues ? (
        <p className="border-l-2 border-accent pl-2.5">
          <span className="block font-semibold text-primary">Session cues</span>
          {cues}
        </p>
      ) : null}
    </div>
  );
  if (expanded) return body;
  return (
    <details className="text-caption text-secondary">
      <summary className="flex min-h-11 cursor-pointer items-center font-medium text-primary focus-visible:outline-2 focus-visible:outline-accent">
        Form guide
      </summary>
      <div className="mt-1.5 pb-1">{body}</div>
    </details>
  );
}
