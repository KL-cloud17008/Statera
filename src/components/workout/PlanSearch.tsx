"use client";

import { useState } from "react";
import { Input } from "@/components/ui/input";

export function PlanSearch({ days }: { days: { name: string; movements: string[] }[] }) {
  const [query, setQuery] = useState("");
  const term = query.trim().toLowerCase();
  const matches = term ? days.flatMap(day => day.movements.flatMap((name, index) =>
    name.toLowerCase().includes(term) ? [{ day: day.name, name, index }] : [])) : [];
  return (
    <div className="min-w-0 rounded-panel border border-rule bg-raised">
      <Input type="search" value={query} onChange={event => setQuery(event.target.value)}
        aria-label="Search weekly movements" placeholder="Find a movement across the week…" className="h-12 border-0" />
      {term && (
        <div className="max-h-64 divide-y divide-rule overflow-auto border-t border-rule px-3 text-row">
          <p role="status" className="py-2 text-caption text-secondary">{matches.length} matching exercises</p>
          {matches.map(({ name, day, index }) => (
            <a className="flex min-h-11 min-w-0 items-center gap-3 py-1 hover:text-accent" key={day + index}
              href={`#${day.toLowerCase()}-${index}`}>
              <span className="w-8 shrink-0 text-caption text-secondary">{day.slice(0, 3)}</span>
              <span className="min-w-0">{name}</span>
            </a>
          ))}
        </div>
      )}
    </div>
  );
}
