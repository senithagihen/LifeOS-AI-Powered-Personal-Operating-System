import {
  ArrowRight,
  CalendarDays,
  CheckSquare,
  Flame,
  FolderKanban,
  ShieldCheck,
  Target,
} from "lucide-react";
import Link from "next/link";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

const PILLARS = [
  {
    icon: CheckSquare,
    title: "Tasks & Projects",
    description:
      "Capture to Inbox, organize with 1-level subtasks, and track Kanban & milestone progress.",
  },
  {
    icon: CalendarDays,
    title: "Time-Blocking Calendar",
    description:
      "Schedule focus blocks with conflict detection and free-slot discovery in your timezone.",
  },
  {
    icon: Target,
    title: "Goals & Habits",
    description:
      "Connect daily routines and numeric/rollup metrics directly to quarterly outcomes.",
  },
  {
    icon: Flame,
    title: "Notes & Analytics",
    description:
      "Link Markdown knowledge to execution items and review real focus and adherence trends.",
  },
] as const;

export default function LandingPage() {
  return (
    <div className="min-h-screen bg-canvas text-ink">
      <header className="sticky top-0 z-20 border-b border-line bg-surface/90 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <Link href="/" className="flex items-center gap-2.5 font-semibold tracking-tight">
            <span className="flex h-8 w-8 items-center justify-center rounded-[8px] bg-brand text-sm font-bold text-white">
              L
            </span>
            <span>LifeOS</span>
          </Link>
          <div className="flex items-center gap-2">
            <ThemeToggle compact />
            <Button variant="ghost" size="sm" asChild>
              <Link href="/sign-in">Sign in</Link>
            </Button>
            <Button size="sm" asChild>
              <Link href="/dashboard">Open workspace</Link>
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-24">
        <section className="mx-auto max-w-3xl text-center">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-3 py-1 text-xs font-medium text-ink-secondary">
            <ShieldCheck className="h-3.5 w-3.5 text-brand" />
            Privacy-first Personal Operating System
          </span>
          <h1 className="mt-6 text-4xl font-bold tracking-tight text-ink sm:text-5xl">
            One calm workspace for daily execution and long-term direction.
          </h1>
          <p className="mt-5 text-base leading-7 text-ink-secondary sm:text-lg">
            Unify tasks, projects, calendar time-blocking, goals, habits, notes, and productivity
            analytics with strict user isolation across Web and Mobile.
          </p>
          <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
            <Button size="lg" asChild>
              <Link href="/sign-up">
                Get started
                <ArrowRight className="h-4 w-4" />
              </Link>
            </Button>
            <Button variant="secondary" size="lg" asChild>
              <Link href="/sign-in">Sign in to workspace</Link>
            </Button>
          </div>
        </section>

        <section className="mt-20 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {PILLARS.map((pillar) => {
            const Icon = pillar.icon;
            return (
              <Card key={pillar.title}>
                <CardHeader>
                  <div className="mb-2 flex h-9 w-9 items-center justify-center rounded-[8px] bg-brand-subtle text-brand">
                    <Icon className="h-4 w-4" />
                  </div>
                  <CardTitle>{pillar.title}</CardTitle>
                  <CardDescription>{pillar.description}</CardDescription>
                </CardHeader>
              </Card>
            );
          })}
        </section>

        <section className="mt-16">
          <Card>
            <CardContent className="flex flex-col items-start justify-between gap-6 p-6 sm:flex-row sm:items-center sm:p-8">
              <div className="flex items-start gap-4">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] bg-elevated text-brand">
                  <FolderKanban className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-base font-semibold text-ink">
                    Built for keyboard precision and cross-device continuity
                  </h2>
                  <p className="mt-1 text-sm text-ink-secondary">
                    Press{" "}
                    <kbd className="rounded border border-line bg-elevated px-1.5 py-0.5 font-mono text-xs">
                      ⌘K
                    </kbd>{" "}
                    anywhere in the workspace for instant Task or Note capture.
                  </p>
                </div>
              </div>
              <Button asChild>
                <Link href="/dashboard">Go to Dashboard</Link>
              </Button>
            </CardContent>
          </Card>
        </section>
      </main>
    </div>
  );
}
