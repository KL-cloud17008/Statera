import type { Metadata } from "next";
import Link from "next/link";
import { addDaysToDateString } from "@/lib/dates";
import { getTrainingJournal } from "@/actions/training-journal";
import { TrainingJournal } from "@/components/workout/TrainingJournal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Notice, PageTitle } from "@/components/ui/ledger";

export const metadata: Metadata = { title: "Training journal | Athanor" };

export default async function TrainingJournalPage({ searchParams }: { searchParams: Promise<{ date?: string }> }) {
  const { date } = await searchParams;
  const journal = await getTrainingJournal(date ?? "");
  if (!journal) return null;
  return <>
    <PageTitle title="Training journal" action={<Button asChild variant="link" size="sm" className="min-h-11 px-0 text-accent"><Link href="/workout">Training</Link></Button>} />
    {journal.available ? <>
      <form action="/workout/journal" className="flex min-w-0 flex-wrap items-end gap-3 rounded-panel border border-rule bg-raised p-4 sm:p-5">
        <label className="grid gap-2 text-caption text-secondary">Journal date <Input type="date" name="date" required max={journal.today} defaultValue={journal.date} className="min-h-12 min-w-40" /></label>
        <Button type="submit" variant="secondary" className="min-h-12">Open date</Button>
        <Button asChild variant="ghost" className="min-h-12"><Link href="/workout/journal">Today</Link></Button>
        <Button asChild variant="ghost" className="min-h-12"><Link href={`/workout/journal?date=${addDaysToDateString(journal.today, -1)}`}>Yesterday</Link></Button>
      </form>
      <TrainingJournal key={journal.date} date={journal.date} recovery={journal.recovery} supplements={journal.supplements} />
    </> : <Notice className="mt-6">The training journal is temporarily unavailable.</Notice>}
  </>;
}
