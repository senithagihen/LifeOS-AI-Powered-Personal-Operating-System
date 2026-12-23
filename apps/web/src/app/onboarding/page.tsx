"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { CompleteOnboardingSchema, type CompleteOnboardingInput } from "@lifeos/shared";
import { Check, Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import * as React from "react";
import { useForm } from "react-hook-form";
import type { z } from "zod";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { ErrorState } from "@/components/ui/states";
import { useCompleteOnboarding, useUserProfile } from "@/hooks/use-user-profile";
import { cn } from "@/lib/cn";

const FOCUS_OPTIONS = ["Work", "Learning", "Health", "Finance", "Personal", "Creative"] as const;

export default function OnboardingPage() {
  const router = useRouter();
  const profileQuery = useUserProfile();
  const completeOnboarding = useCompleteOnboarding();
  const [step, setStep] = React.useState<1 | 2 | 3>(1);

  const detectedTz = React.useMemo(() => {
    try {
      return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
    } catch {
      return "UTC";
    }
  }, []);

  const {
    register,
    handleSubmit,
    watch,
    setValue,
    trigger,
    formState: { errors },
  } = useForm<z.input<typeof CompleteOnboardingSchema>, unknown, CompleteOnboardingInput>({
    resolver: zodResolver(CompleteOnboardingSchema),
    defaultValues: {
      displayName: "",
      timezone: detectedTz,
      weekStartsOn: 1,
      workHoursStart: "09:00",
      workHoursEnd: "17:30",
      focusAreas: ["Work", "Health"],
    },
  });

  React.useEffect(() => {
    if (profileQuery.data) {
      if (profileQuery.data.onboardingCompleted) {
        router.replace("/dashboard");
        return;
      }
      setValue("displayName", profileQuery.data.displayName);
      if (profileQuery.data.timezone && profileQuery.data.timezone !== "UTC") {
        setValue("timezone", profileQuery.data.timezone);
      }
    }
  }, [profileQuery.data, router, setValue]);

  const selectedFocusAreas = watch("focusAreas") ?? [];

  const toggleFocusArea = (area: string) => {
    const next = selectedFocusAreas.includes(area)
      ? selectedFocusAreas.filter((item) => item !== area)
      : [...selectedFocusAreas, area];
    setValue("focusAreas", next, { shouldValidate: true });
  };

  const handleNext = async () => {
    if (step === 1) {
      const ok = await trigger(["displayName", "timezone"]);
      if (ok) setStep(2);
    } else if (step === 2) {
      const ok = await trigger(["workHoursStart", "workHoursEnd", "weekStartsOn"]);
      if (ok) setStep(3);
    }
  };

  const onSubmit = async (values: CompleteOnboardingInput) => {
    await completeOnboarding.mutateAsync(values);
    router.replace("/dashboard");
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-canvas px-4 py-12">
      <Card className="w-full max-w-xl">
        <CardHeader>
          <div className="mb-3 flex items-center gap-2">
            {[1, 2, 3].map((idx) => (
              <div
                key={idx}
                className={cn(
                  "h-1.5 flex-1 rounded-full transition-colors",
                  idx <= step ? "bg-brand" : "bg-elevated",
                )}
              />
            ))}
          </div>
          <CardTitle className="text-xl">Set up your LifeOS workspace</CardTitle>
          <CardDescription>
            Step {step} of 3 — Configure your identity, timezone, and daily working rhythm.
          </CardDescription>
        </CardHeader>

        <CardContent>
          {profileQuery.isError ? (
            <div className="mb-4">
              <ErrorState
                message={profileQuery.error.message}
                onRetry={() => void profileQuery.refetch()}
              />
            </div>
          ) : null}

          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
            {step === 1 ? (
              <div className="space-y-4">
                <div>
                  <label
                    htmlFor="displayName"
                    className="mb-1 block text-xs font-medium text-ink-secondary"
                  >
                    Display name
                  </label>
                  <Input
                    id="displayName"
                    placeholder="Alex Rivera"
                    aria-invalid={Boolean(errors.displayName)}
                    {...register("displayName")}
                  />
                  {errors.displayName ? (
                    <p className="mt-1 text-xs text-danger">{errors.displayName.message}</p>
                  ) : null}
                </div>

                <div>
                  <label
                    htmlFor="timezone"
                    className="mb-1 block text-xs font-medium text-ink-secondary"
                  >
                    IANA Timezone
                  </label>
                  <Input
                    id="timezone"
                    placeholder="America/New_York"
                    aria-invalid={Boolean(errors.timezone)}
                    {...register("timezone")}
                  />
                  {errors.timezone ? (
                    <p className="mt-1 text-xs text-danger">{errors.timezone.message}</p>
                  ) : null}
                </div>
              </div>
            ) : null}

            {step === 2 ? (
              <div className="space-y-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="workHoursStart"
                      className="mb-1 block text-xs font-medium text-ink-secondary"
                    >
                      Working hours start
                    </label>
                    <Input
                      id="workHoursStart"
                      type="time"
                      aria-invalid={Boolean(errors.workHoursStart)}
                      {...register("workHoursStart")}
                    />
                    {errors.workHoursStart ? (
                      <p className="mt-1 text-xs text-danger">{errors.workHoursStart.message}</p>
                    ) : null}
                  </div>
                  <div>
                    <label
                      htmlFor="workHoursEnd"
                      className="mb-1 block text-xs font-medium text-ink-secondary"
                    >
                      Working hours end
                    </label>
                    <Input
                      id="workHoursEnd"
                      type="time"
                      aria-invalid={Boolean(errors.workHoursEnd)}
                      {...register("workHoursEnd")}
                    />
                    {errors.workHoursEnd ? (
                      <p className="mt-1 text-xs text-danger">{errors.workHoursEnd.message}</p>
                    ) : null}
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="weekStartsOn"
                    className="mb-1 block text-xs font-medium text-ink-secondary"
                  >
                    Week starts on
                  </label>
                  <Select id="weekStartsOn" {...register("weekStartsOn", { valueAsNumber: true })}>
                    <option value={1}>Monday</option>
                    <option value={0}>Sunday</option>
                  </Select>
                </div>
              </div>
            ) : null}

            {step === 3 ? (
              <div>
                <p className="mb-2 text-xs font-medium text-ink-secondary">
                  Select primary focus areas
                </p>
                <div className="flex flex-wrap gap-2">
                  {FOCUS_OPTIONS.map((area) => {
                    const selected = selectedFocusAreas.includes(area);
                    return (
                      <button
                        key={area}
                        type="button"
                        onClick={() => toggleFocusArea(area)}
                        className={cn(
                          "inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors",
                          selected
                            ? "border-brand bg-brand-subtle text-brand"
                            : "border-line bg-surface text-ink-secondary hover:bg-elevated",
                        )}
                      >
                        {selected ? <Check className="h-3 w-3" /> : null}
                        {area}
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : null}

            {completeOnboarding.error ? (
              <p role="alert" className="text-xs text-danger">
                {completeOnboarding.error.message}
              </p>
            ) : null}

            <div className="flex items-center justify-between pt-4">
              {step > 1 ? (
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => setStep((s) => (s === 3 ? 2 : 1))}
                >
                  Back
                </Button>
              ) : (
                <span />
              )}

              {step < 3 ? (
                <Button type="button" onClick={() => void handleNext()}>
                  Continue
                </Button>
              ) : (
                <Button type="submit" disabled={completeOnboarding.isPending}>
                  {completeOnboarding.isPending ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : null}
                  Complete setup
                </Button>
              )}
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
