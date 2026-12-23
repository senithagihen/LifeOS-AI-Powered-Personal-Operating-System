import Link from "next/link";
import { AppShell } from "@/components/layout/app-shell";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export const dynamic = "force-dynamic";

export default function AuthenticatedAppLayout({ children }: { children: React.ReactNode }) {
  const clerkConfigured = Boolean(process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY);

  if (!clerkConfigured) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-canvas p-6">
        <Card className="w-full max-w-md">
          <CardHeader>
            <CardTitle>Authentication Configuration Required</CardTitle>
            <CardDescription>
              Configure Clerk environment variables (
              <code className="font-mono">NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY</code> and{" "}
              <code className="font-mono">CLERK_SECRET_KEY</code>) to access protected LifeOS
              routes.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Link href="/sign-in" className="text-xs font-medium text-brand hover:underline">
              Go to Sign-In
            </Link>
          </CardContent>
        </Card>
      </div>
    );
  }

  return <AppShell>{children}</AppShell>;
}
