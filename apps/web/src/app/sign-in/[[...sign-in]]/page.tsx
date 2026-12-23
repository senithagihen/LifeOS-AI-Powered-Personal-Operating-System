import { SignIn } from "@clerk/nextjs";
import Link from "next/link";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export const dynamic = "force-dynamic";

export default function SignInPage() {
  const clerkConfigured = Boolean(process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY);

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-canvas px-4 py-12">
      <Link href="/" className="mb-6 flex items-center gap-2 font-semibold text-ink">
        <span className="flex h-8 w-8 items-center justify-center rounded-[8px] bg-brand text-sm font-bold text-white">
          L
        </span>
        <span>LifeOS</span>
      </Link>

      {clerkConfigured ? (
        <SignIn fallbackRedirectUrl="/dashboard" signUpUrl="/sign-up" />
      ) : (
        <Card className="w-full max-w-md">
          <CardHeader>
            <CardTitle>Clerk authentication not configured</CardTitle>
            <CardDescription>
              Set <code className="font-mono">NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY</code> and{" "}
              <code className="font-mono">CLERK_SECRET_KEY</code> in your{" "}
              <code className="font-mono">.env</code> file to enable authentication.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Link href="/" className="text-xs font-medium text-brand hover:underline">
              Return to home
            </Link>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
