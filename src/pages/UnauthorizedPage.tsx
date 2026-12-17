import { Link } from "react-router-dom";
import { FiArrowLeft, FiLock } from "react-icons/fi";

import { useUser } from "../hooks/useUser";
import { dashboardPathFor } from "../constant/navigation";

/**
 * Rendered by ProtectedRoutes when an authenticated user opens a route their
 * role is not allowed to see (previously this target route did not exist, so
 * the user landed on a blank page).
 */
export default function UnauthorizedPage() {
  const { user } = useUser();
  const dashboardPath = user ? dashboardPathFor(user) : "/login";

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#f4f6f5] px-6 py-12">
      <section className="w-full max-w-md rounded-[14px] border border-[#e4e9e6] bg-white p-8 text-center">
        <span
          className="mx-auto inline-flex h-14 w-14 items-center justify-center rounded-full bg-amber-50 text-2xl text-amber-600"
          aria-hidden="true"
        >
          <FiLock />
        </span>

        <h1 className="mt-4 text-xl font-bold text-slate-800">Access denied</h1>
        <p className="mt-2 text-sm text-slate-500">
          Your account does not have permission to view this page.
        </p>

        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <Link
            to={dashboardPath}
            className="inline-flex items-center rounded-lg bg-[var(--primary)] px-4 py-2 text-sm font-bold text-white transition-all hover:bg-[var(--primary-dark)] active:scale-[0.98]"
          >
            Go to my dashboard
          </Link>
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-control,#c5d0c9)] bg-white px-4 py-2 text-sm font-bold text-slate-700 transition-all hover:border-[var(--border-control-hover,#8e9e94)] hover:bg-[var(--surface-subtle)] active:scale-[0.98]"
          >
            <FiArrowLeft aria-hidden="true" />
            Back to home
          </Link>
        </div>
      </section>
    </main>
  );
}
