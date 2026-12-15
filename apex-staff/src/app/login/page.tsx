import { StaffLoginForm } from "@/components/staff/StaffLoginForm";

export const metadata = { title: "Team Login | Apex Leads" };

export default function StaffLoginPage({
  searchParams,
}: {
  searchParams: { error?: string };
}) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-white px-6">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,rgba(16,185,129,0.15),transparent_60%)]" />
      <div className="relative w-full max-w-sm rounded-2xl border border-zinc-200 bg-white p-8 shadow-2xl backdrop-blur">
        <p className="text-center text-xs font-semibold uppercase tracking-[0.2em] text-emerald-700">
          Apex Leads
        </p>
        <h1 className="mt-2 text-center text-2xl font-semibold text-zinc-900">
          Team portal
        </h1>
        <p className="mt-1 text-center text-sm text-zinc-600">
          Enter your work email and we&apos;ll send you a login link.
        </p>
        {searchParams.error ? (
          <p className="mt-4 rounded-lg border border-rose-300 bg-rose-50 px-3 py-2 text-center text-xs text-rose-800">
            That login link didn&apos;t work or has expired. Enter your email to get a new one.
          </p>
        ) : null}
        <div className="mt-6">
          <StaffLoginForm />
        </div>
      </div>
    </div>
  );
}
