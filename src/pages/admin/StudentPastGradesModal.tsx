import { FiBookOpen, FiCheckCircle, FiCalendar, FiX } from "react-icons/fi";
import { Fragment, useState, useEffect, useId } from "react";

import { ModalDialog } from "../../components/ModalDialog";
import { getAPICall } from "../../api/api";
import type { ComponentBreakdown } from "../../constant/studentClasses";

interface PastGradesModalProps {
    studentId: number;
    studentName: string;
    open: boolean;
    onClose: () => void;
}

export default function StudentPastGradesModal({
    studentId,
    studentName,
    open,
    onClose,
}: PastGradesModalProps) {
    const titleId = useId();
    const descId = useId();
    const [data, setData] = useState<PastGradesView | null>(null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        if (!open) {
            return;
        }

        let cancelled = false;
        setLoading(true);
        setError(null);

        getAPICall<PastGradesView>(`/students/${studentId}/past-submitted-grades`, { toast: false })
            .then((response) => {
                if (!cancelled) {
                    if (response.data) {
                        setData(response.data);
                        setError(null);
                    } else {
                        // Keep the modal usable even when there is no cached data yet.
                        setData(null);
                    }
                }
            })
            .catch(() => {
                if (!cancelled) {
                    setError("Couldn't load the student's past grades.");
                    setData(null);
                }
            })
            .finally(() => {
                if (!cancelled) {
                    setLoading(false);
                }
            });

        return () => {
            cancelled = true;
        };
    }, [open, studentId]);

    return (
        <ModalDialog
            open={open}
            onClose={onClose}
            labelledById={titleId}
            describedById={descId}
            scrollable
            maxWidth="max-w-3xl"
        >
            <div className="flex h-full max-h-[calc(90dvh-2.5rem)] flex-col" role="document">
                {/* Fixed Header */}
                <header className="shrink-0 flex items-start justify-between gap-3 border-b border-[var(--border-subtle,#e4e9e6)] pb-4">
                    <div>
                        <h2 id={titleId} className="flex items-center gap-2 text-base font-bold">
                            <FiBookOpen aria-hidden="true" />
                            Past Submitted Grades
                        </h2>
                        <p id={descId} className="text-sm text-neutral-600 mt-1">
                            {studentName ? `Previously submitted school-year grades for ${studentName}.` : "Previously submitted school-year grades."}
                        </p>
                    </div>
                    <button
                        type="button"
                        className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-[var(--border-subtle,#e4e9e6)] bg-white text-neutral-500 transition hover:border-[var(--border-control,#c2cdc6)] hover:bg-neutral-100 hover:text-neutral-800 active:scale-95"
                        onClick={onClose}
                        aria-label="Close past grades dialog"
                    >
                        <FiX aria-hidden="true" className="h-5 w-5" />
                    </button>
                </header>

                {/* Scrollable Body */}
                <div className="min-h-0 flex-1 overflow-y-auto py-4 pr-1">
                    {loading && (
                        <div className="flex items-center gap-2 rounded-xl bg-[var(--surface-tint)] px-4 py-6 text-center text-sm text-neutral-600">
                            <FiCalendar className="animate-spin shrink-0" aria-hidden="true" />
                            Loading past grades…
                        </div>
                    )}

                    {error && (
                        <div className="flex items-start gap-3 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-800">
                            <span className="mt-0.5 shrink-0">{error}</span>
                        </div>
                    )}

                    {data && data.classes.length === 0 && !loading && (
                        <div className="flex items-center gap-2 rounded-xl bg-[var(--surface-tint)] px-4 py-6 text-center text-sm text-neutral-600">
                            <FiBookOpen className="shrink-0" aria-hidden="true" />
                            No submitted past grades found for this student.
                        </div>
                    )}

                    {data && data.classes.length > 0 && (
                        <ul className="flex flex-col gap-4">
                            {data.classes.map((cls) => {
                                const qCount = cls.numQuarters ?? (cls.subjects[0]?.quarters.length || 4);
                                const quarterNumbers = Array.from({ length: qCount }, (_, i) => i + 1);
                                return (
                                <li key={cls.enrollmentId} className="flex flex-col gap-3">
                                    <article className="rounded-[var(--radius-md,10px)] border border-[var(--border-subtle,#e4e9e6)] bg-[var(--surface-tint,#f8faf9)] p-4">
                                        <header className="flex flex-wrap items-start justify-between gap-3 pb-3">
                                            <div className="flex min-w-0 items-start gap-3">
                                                <span className="shrink-0 rounded-[var(--radius-sm,6px)] border border-[var(--border-subtle,#e4e9e6)] bg-white p-2 text-base text-[var(--primary,#0d432b)]" aria-hidden="true">
                                                    <FiBookOpen />
                                                </span>
                                                <div className="min-w-0">
                                                    <p className="font-semibold text-sm text-[var(--text-dark,#17211d)]">
                                                        Grade {cls.gradeLevel} — {cls.section}
                                                    </p>
                                                    <p className="text-xs text-[var(--text-muted,#68736d)]">
                                                        {cls.schoolYear}
                                                        {cls.adviser ? ` · Adviser: ${cls.adviser}` : ""}
                                                        {` · ${qCount} Quarters`}
                                                    </p>
                                                </div>
                                            </div>
                                            {cls.generalAverage !== null && (
                                                <div className="shrink-0 rounded-full border border-[var(--border-subtle,#e4e9e6)] bg-white px-3 py-1 text-center text-xs font-semibold tabular-nums text-[var(--primary,#0d432b)]">
                                                    Gen. Avg: {cls.generalAverage.toFixed(2)}
                                                </div>
                                            )}
                                        </header>

                                        <table className="mt-1 w-full overflow-hidden rounded-[var(--radius-sm,6px)] border border-[var(--border-subtle,#e4e9e6)] bg-white text-left text-xs">
                                            <thead>
                                                <tr className="bg-[var(--surface-subtle)]">
                                                    <th className="px-2 py-2 font-semibold uppercase text-[0.625rem] tracking-wide">Subject</th>
                                                    <th className="px-2 py-2 font-semibold uppercase text-[0.625rem] tracking-wide">Code</th>
                                                    {quarterNumbers.map((qNum) => (
                                                        <th key={qNum} className="px-2 py-2 font-semibold uppercase text-[0.625rem] tracking-wide">
                                                            Q{qNum}
                                                        </th>
                                                    ))}
                                                    <th className="px-2 py-2 font-semibold uppercase text-[0.625rem] tracking-wide">Final</th>
                                                </tr>
                                            </thead>
                                            <tbody>
                                                {cls.subjects.map((subject) => {
                                                    const final = subject.final;
                                                    const isPassed = typeof final === "number" && final >= 75;
                                                    const isFailed = typeof final === "number" && final < 75;
                                                    const hasComponents = (subject.componentBreakdown?.length ?? 0) > 0;

                                                    return (
                                                        <Fragment key={subject.code}>
                                                            <tr className="even:bg-[var(--surface-tint)]">
                                                                <td className={`px-2 py-2 ${hasComponents ? "font-semibold" : "font-medium"}`}>
                                                                    {subject.name}
                                                                </td>
                                                                <td className="px-2 py-2 text-neutral-600">{subject.code}</td>
                                                                {quarterNumbers.map((qNum, idx) => {
                                                                    const q = subject.quarters[idx] ?? null;
                                                                    return (
                                                                        <td
                                                                            key={qNum}
                                                                            className={`px-2 py-2 text-center tabular-nums ${hasComponents ? "font-semibold" : ""}`}
                                                                        >
                                                                            {q === null ? "—" : q.toFixed(2)}
                                                                        </td>
                                                                    );
                                                                })}
                                                                <td className="px-2 py-2">
                                                                    {final === null ? (
                                                                        <span className="text-neutral-400">—</span>
                                                                    ) : (
                                                                        <span
                                                                            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-semibold tabular-nums ${
                                                                                isPassed
                                                                                    ? "bg-green-100 text-green-800"
                                                                                    : isFailed
                                                                                        ? "bg-red-100 text-red-800"
                                                                                        : "bg-neutral-100 text-neutral-800"
                                                                            }`}
                                                                        >
                                                                            {typeof final === "number" ? (
                                                                                <>
                                                                                    {final.toFixed(2)}
                                                                                    {isPassed ? <FiCheckCircle aria-hidden="true" /> : isFailed ? <FiX aria-hidden="true" /> : null}
                                                                                </>
                                                                            ) : (
                                                                                final
                                                                            )}
                                                                        </span>
                                                                    )}
                                                                </td>
                                                            </tr>
                                                            {(subject.componentBreakdown ?? []).map((comp) => (
                                                                <tr
                                                                    key={`${subject.code}-${comp.componentId}`}
                                                                    className="bg-[var(--surface-bg,#f4f6f5)]/70 text-[11px] text-neutral-600"
                                                                >
                                                                    <td className="py-1.5 pl-5 pr-2">
                                                                        <span>└ {comp.name}</span>
                                                                        {comp.weight !== null && (
                                                                            <span className="ml-1.5 rounded bg-white px-1.5 py-0.5 text-[10px] font-semibold text-neutral-500 border border-[var(--border-subtle,#e4e9e6)]">
                                                                                {comp.weight}%
                                                                            </span>
                                                                        )}
                                                                    </td>
                                                                    <td className="px-2 py-1.5 text-neutral-500">{comp.code}</td>
                                                                    {quarterNumbers.map((qNum, idx) => {
                                                                        const q = comp.grades[idx] ?? null;
                                                                        return (
                                                                            <td key={qNum} className="px-2 py-1.5 text-center tabular-nums">
                                                                                {q === null ? "—" : q.toFixed(2)}
                                                                            </td>
                                                                        );
                                                                    })}
                                                                    <td className="px-2 py-1.5 font-medium tabular-nums text-neutral-700">
                                                                        {typeof comp.final === "number" ? comp.final.toFixed(2) : "—"}
                                                                    </td>
                                                                </tr>
                                                            ))}
                                                        </Fragment>
                                                    );
                                                })}
                                            </tbody>
                                        </table>
                                    </article>
                                </li>
                                );
                            })}
                        </ul>
                    )}
                </div>

                {/* Fixed Footer */}
                <footer className="shrink-0 flex items-center justify-between pt-3">
                    <p className="text-[0.6875rem] text-neutral-500">
                        Showing only school years with submitted/frozen grades.
                    </p>
                    <button
                        type="button"
                        onClick={onClose}
                        className="cursor-pointer rounded-lg border border-[var(--border-control,#c2cdc6)] bg-white px-4 py-1.5 text-xs font-semibold text-neutral-700 transition hover:border-[var(--border-control-hover,#8a9b90)] hover:bg-[var(--surface-subtle)] active:scale-[0.98]"
                    >
                        Close
                    </button>
                </footer>
            </div>
        </ModalDialog>
    );
}

// Compact API view used by this modal. Kept separate from the broader
// StudentClassesData type because the enrollment screen only needs the
// submitted/frozen snapshot, not the full live gradebook payload.
export interface PastGradesView {
    student: {
        id: number;
        lrn: string;
        email: string;
        fullname: string;
    };
    classes: PastClass[];
}

export interface PastClass {
    enrollmentId: number;
    classId: number;
    section: string;
    gradeLevel: number;
    schoolYearId: number;
    schoolYear: string;
    adviser: string | null;
    numQuarters?: number;
    subjects: PastSubject[];
    generalAverage: number | null;
}

export interface PastSubject {
    name: string;
    code: string;
    unit: number | null;
    quarters: (number | null)[];
    final: number | null;
    remarks: string | null;
    componentBreakdown?: ComponentBreakdown[];
}
