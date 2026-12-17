import {
    FiCalendar,
    FiCheck,
    FiEdit3,
    FiGrid,
    FiLock,
    FiPlus,
    FiRefreshCw,
    FiRotateCcw,
    FiSave,
    FiUserCheck,
    FiUsers,
    FiX,
    FiXCircle,
} from "react-icons/fi";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useSearchParams } from "react-router-dom";

import { getAPICall, postAPICall } from "../../api/api";
import { patchSingleStudentAttendance } from "../../api/amendments";
import { ModalDialog } from "../../components/ModalDialog";
import { PageHeader, PageSection, PageShell } from "../../components/PageLayout";
import { RequestAmendmentModal } from "../../components/RequestAmendmentModal";
import Skeleton from "../../components/Skeleton";
import { useAcademicSettings } from "../../hooks/useAcademicSettings";
import { useMyAmendments } from "../../hooks/useMyAmendments";
import { useUser } from "../../hooks/useUser";
import { toast } from "../../helper/toast";

import type { FacultyDetails, FacultySubjectDetails } from "../../constant/faculties";
import type {
    AttendanceMatrix,
    AttendanceSavePayload,
    AttendanceStatus,
    QuarterFilter,
    SchoolYearOption,
} from "../../constant/attendance";

import "../../style/facultyAttendance.css";

// ================= Types =================


/** A school year filter value: a specific year id, or "all". */
type SchoolYearFilter = number | "all";

/** The "Create Attendance" dialog's fields. */
interface CreateAttendanceForm {
    classSubjectId: number | null;
    /** Local yyyy-mm-dd. */
    date: string;
    quarter: number;
}

// ================= Helpers =================

// `as const` keeps these as the literal "all" so comparisons narrow the filter
// types (a `QuarterFilter`-typed constant would not).
const ALL_QUARTERS = "all" as const;
const ALL_SCHOOL_YEARS = "all" as const;

// Local yyyy-mm-dd for the date input value.
function toDateInputValue(date: Date): string {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
}

function parseDateInput(value: string): Date | null {
    if (!value) return null;
    const date = new Date(`${value}T00:00:00`);
    return Number.isNaN(date.getTime()) ? null : date;
}

// Human label like "Monday, August 12, 2026"
function formatLongDate(value: string): string {
    const date = parseDateInput(value);
    if (!date) return "";
    return new Intl.DateTimeFormat("en-US", {
        weekday: "long",
        month: "long",
        day: "numeric",
        year: "numeric",
    }).format(date);
}

// Compact column header, e.g. "Sep 9".
function formatShortDate(value: string): string {
    const date = parseDateInput(value);
    if (!date) return value;
    return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" }).format(date);
}

// Column header second line, e.g. "Wed".
function formatWeekday(value: string): string {
    const date = parseDateInput(value);
    if (!date) return "";
    return new Intl.DateTimeFormat("en-US", { weekday: "short" }).format(date);
}

// A yyyy-mm-dd date input value that is also a real calendar date.
function isValidDateInput(value: string): boolean {
    return /^\d{4}-\d{2}-\d{2}$/.test(value) && parseDateInput(value) !== null;
}

// Inclusive first/last day of the current month — the "This Month" shortcut.
function currentMonthRange(): { from: string; to: string } {
    const now = new Date();
    return {
        from: toDateInputValue(new Date(now.getFullYear(), now.getMonth(), 1)),
        to: toDateInputValue(new Date(now.getFullYear(), now.getMonth() + 1, 0)),
    };
}

// Stable identity for one grid cell (a student on a date).
function cellKey(enrollmentId: number, date: string): string {
    return `${enrollmentId}|${date}`;
}

// Identity of the current filter selection. The grid is "loading" whenever the
// key it has loaded does not match the requested one — which is why the fetch
// effect never needs a synchronous setState just to flip a spinner.
function gridKey(
    subjectId: number | null,
    schoolYear: SchoolYearFilter,
    quarter: QuarterFilter,
    from: string,
    to: string,
): string {
    return `${subjectId ?? "none"}|${schoolYear}|${quarter}|${from}|${to}`;
}

// Shared empty arrays: a fresh [] on every render would give the derived row
// stats a new identity each time and defeat the memo below.
const NO_STUDENTS: AttendanceMatrix["students"] = [];
const NO_DATES: AttendanceMatrix["dates"] = [];
// Shared empty list for "no day is waiting to be recorded" (see pendingDays).
const NO_PENDING_DATES: string[] = [];

/** Reads a positive integer out of a URL/select value, else null. */
function toPositiveInt(value: string | null): number | null {
    if (!value || value === "all") return null;
    const parsed = Number(value);
    return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
}

/** Formats student name in "lastname, firstname middlename" format */
function formatStudentName(student: AttendanceMatrix["students"][number]): string {
    if (student.lastname && student.firstname) {
        const middle = student.middlename ? ` ${student.middlename}` : "";
        const suffix = student.suffix ? ` ${student.suffix}` : "";
        return `${student.lastname}, ${student.firstname}${middle}${suffix}`;
    }
    if (student.fullname.includes(",")) {
        return student.fullname;
    }
    const parts = student.fullname.trim().split(/\s+/);
    if (parts.length >= 2) {
        const last = parts[parts.length - 1];
        const rest = parts.slice(0, parts.length - 1).join(" ");
        return `${last}, ${rest}`;
    }
    return student.fullname;
}

export default function FacultyAttendance() {
    const { user, loading: userLoading } = useUser();
    const { quarters, currentQuarter, settings, loading: settingsLoading } = useAcademicSettings();
    const [searchParams, setSearchParams] = useSearchParams();

    // ==================== State ====================
    const [faculty, setFaculty] = useState<FacultyDetails | null>(null);
    const [subjectDetails, setSubjectDetails] = useState<FacultySubjectDetails[] | null>(null);
    const [selectedSubjectId, setSelectedSubjectId] = useState<number | null>(() =>
        toPositiveInt(searchParams.get("subject")),
    );
    // Available school years, used by the grid's school-year filter.
    const [schoolYears, setSchoolYears] = useState<SchoolYearOption[]>([]);
    const [loading, setLoading] = useState(true);

    // ---- Filters (initialised from the URL so a refresh/back keeps them) ----
    const [quarterFilter, setQuarterFilter] = useState<QuarterFilter>(
        () => toPositiveInt(searchParams.get("quarter")) ?? ALL_QUARTERS,
    );
    const [schoolYearFilter, setSchoolYearFilter] = useState<SchoolYearFilter>(
        () => toPositiveInt(searchParams.get("year")) ?? ALL_SCHOOL_YEARS,
    );
    const [dateFrom, setDateFrom] = useState<string>(() => searchParams.get("from") ?? "");
    const [dateTo, setDateTo] = useState<string>(() => searchParams.get("to") ?? "");

    // The defaults below are applied once, and only when the URL did not already
    // carry an explicit choice — so a bookmarked view is never overwritten.
    const quarterFromUrlRef = useRef(searchParams.get("quarter") !== null);
    const schoolYearFromUrlRef = useRef(searchParams.get("year") !== null);

    // ---- The grid ----
    const [matrix, setMatrix] = useState<AttendanceMatrix | null>(null);
    // Pristine cell state from the server: "enrollmentId:date" -> status
    const [serverCells, setServerCells] = useState<Record<string, AttendanceStatus>>({});
    // Editable draft cell state: "enrollmentId:date" -> status
    const [cells, setCells] = useState<Record<string, AttendanceStatus>>({});
    // The filter key the current matrix/cells belong to; loading is derived from
    // it (see matrixLoading below).
    const [loadedKey, setLoadedKey] = useState<string | null>(null);
    const [savingBulk, setSavingBulk] = useState(false);
    // Guards against stale responses when switching subject/filters quickly.
    const matrixRequestRef = useRef(0);

    // ---- "Create Attendance" dialog ----
    // The server only returns dates that already have a record, so a day with
    // no records has no column and therefore no cell to mark. This dialog opens
    // one: the faculty picks the subject, the date and the quarter, and the day
    // is added as an (empty) column of that grid. Nothing is written until a
    // cell is marked, exactly like any other day.
    const [createOpen, setCreateOpen] = useState(false);
    const [createForm, setCreateForm] = useState<CreateAttendanceForm>({
        classSubjectId: null,
        date: "",
        quarter: currentQuarter ?? 1,
    });
    const [createError, setCreateError] = useState<string | null>(null);
    // True while the dialog checks whether that day already has records.
    const [createChecking, setCreateChecking] = useState(false);
    // Days opened by that dialog and not yet recorded, keyed by the grid they
    // belong to. An entry is dropped once the server reports the date (i.e. the
    // first cell was saved), so the column stops being "pending" by itself.
    const [pendingDays, setPendingDays] = useState<Record<string, string[]>>({});
    // The button that opened the dialog; ModalDialog returns focus to it.
    const createTriggerRef = useRef<HTMLButtonElement>(null);

    // ==================== Amendment Workflow & Permissions ====================
    const { hasActivePermission, getPendingRequest, refresh: refreshAmendments } = useMyAmendments();
    const [amendmentTarget, setAmendmentTarget] = useState<{
        student: AttendanceMatrix["students"][number];
        date: string;
        currentStatus: AttendanceStatus | null;
    } | null>(null);

    const isQuarterLocked = Boolean(
        settings?.submissionsLocked ||
        (quarterFilter !== ALL_QUARTERS && currentQuarter && Number(quarterFilter) < currentQuarter) ||
        (quarterFilter !== ALL_QUARTERS && matrix?.isSubjectSubmitted)
    );

    async function handleSaveAmendedAttendance(
        student: AttendanceMatrix["students"][number],
        date: string,
        newStatus: AttendanceStatus
    ) {
        if (!selectedSubjectId || quarterFilter === ALL_QUARTERS) return;
        try {
            await patchSingleStudentAttendance(selectedSubjectId, student.enrollmentId, {
                date,
                status: newStatus,
                quarter: Number(quarterFilter),
                reason: "Teacher updated attendance with approved amendment",
            });
            toast.success("Amended attendance saved successfully.");
            setCells((prev) => ({ ...prev, [cellKey(student.enrollmentId, date)]: newStatus }));
            setServerCells((prev) => ({ ...prev, [cellKey(student.enrollmentId, date)]: newStatus }));
            refreshAmendments();
        } catch {
            // Handled by API error interceptor
        }
    }

    // ==================== Load faculty + subject assignments + school years ====================
    useEffect(() => {
        if (userLoading) return;
        let cancelled = false;

        async function loadFaculty() {
            if (!user) return;
            try {
                const facultyRes = await getAPICall<FacultyDetails>(`/faculties/by-user/${user.id}`, {
                    toast: false,
                });
                if (cancelled) return;
                const facultyData = facultyRes.data ?? null;
                setFaculty(facultyData);
                if (!facultyData) {
                    setLoading(false);
                    return;
                }

                const [subjectsRes, schoolYearsRes] = await Promise.all([
                    getAPICall<FacultySubjectDetails[]>(`/faculties/${facultyData.id}/subjects`, {
                        toast: false,
                    }),
                    getAPICall<SchoolYearOption[]>("/schoolYear", { toast: false }),
                ]);
                if (cancelled) return;
                const subjects = subjectsRes.data ?? [];
                const years = schoolYearsRes.data ?? [];
                setSubjectDetails(subjects);
                setSchoolYears(years);

                // Default the school-year filter to the ACTIVE year so records
                // from another year can never leak into the default view.
                if (!schoolYearFromUrlRef.current) {
                    schoolYearFromUrlRef.current = true;
                    const active = years.find((sy) => Number(sy.isActive) === 1);
                    if (active) setSchoolYearFilter(active.id);
                }

                if (subjects.length > 0) {
                    // Keep a subject from the URL when it is still one the faculty
                    // teaches; otherwise fall back to the first one.
                    setSelectedSubjectId((prev) =>
                        prev !== null && subjects.some((s) => s.classSubjectId === prev)
                            ? prev
                            : subjects[0]!.classSubjectId,
                    );
                }
            } catch {
                // Error toast is handled by the API interceptor
            } finally {
                if (!cancelled) setLoading(false);
            }
        }

        loadFaculty();
        return () => {
            cancelled = true;
        };
    }, [user, userLoading]);

    // ==================== Derived: subjects taught (flat, sorted by class) ====================
    const subjects = useMemo<FacultySubjectDetails[]>(() => {
        if (!subjectDetails) return [];
        return [...subjectDetails].sort((a, b) => {
            if (a.classId !== b.classId) return a.classId - b.classId;
            return a.subjectName.localeCompare(b.subjectName);
        });
    }, [subjectDetails]);

    const selectedSubject =
        subjects.find((s) => s.classSubjectId === selectedSubjectId) ?? null;

    const prevCurrentQuarterRef = useRef<number>(currentQuarter);

    // Default the quarter filter to the school's current quarter once the real
    // setting has loaded (the hook falls back to 1 while loading).
    // When the active quarter advances, update the filter to the new quarter.
    useEffect(() => {
        if (settingsLoading) return;
        if (!quarterFromUrlRef.current) {
            quarterFromUrlRef.current = true;
            setQuarterFilter(currentQuarter);
            prevCurrentQuarterRef.current = currentQuarter;
            return;
        }
        if (prevCurrentQuarterRef.current !== currentQuarter) {
            setQuarterFilter(currentQuarter);
            prevCurrentQuarterRef.current = currentQuarter;
        }
    }, [settingsLoading, currentQuarter]);

    // Reflect the active filters in the URL (replace, so Back isn't spammed).
    useEffect(() => {
        const params = new URLSearchParams();
        if (selectedSubjectId !== null) params.set("subject", String(selectedSubjectId));
        if (quarterFilter !== ALL_QUARTERS) params.set("quarter", String(quarterFilter));
        if (schoolYearFilter !== ALL_SCHOOL_YEARS) params.set("year", String(schoolYearFilter));
        if (dateFrom) params.set("from", dateFrom);
        if (dateTo) params.set("to", dateTo);
        setSearchParams(params, { replace: true });
    }, [selectedSubjectId, quarterFilter, schoolYearFilter, dateFrom, dateTo, setSearchParams]);

    // ==================== Load the grid ====================
    // A partially-filled range (from > to) can never match a record, so it is
    // reported inline instead of being sent — no pointless request, no error toast.
    const rangeInvalid = Boolean(dateFrom && dateTo && dateFrom > dateTo);

    useEffect(() => {
        if (selectedSubjectId === null) return;
        // A from > to range can never match a record, so the request is skipped
        // (no error toast) and the render shows an inline warning instead.
        if (rangeInvalid) return;

        const requestId = ++matrixRequestRef.current;
        const key = gridKey(selectedSubjectId, schoolYearFilter, quarterFilter, dateFrom, dateTo);

        const params = new URLSearchParams({ classSubjectId: String(selectedSubjectId) });
        if (schoolYearFilter !== ALL_SCHOOL_YEARS) params.set("schoolYearId", String(schoolYearFilter));
        if (quarterFilter !== ALL_QUARTERS) params.set("quarter", String(quarterFilter));
        if (dateFrom) params.set("dateFrom", dateFrom);
        if (dateTo) params.set("dateTo", dateTo);

        getAPICall<AttendanceMatrix>(`/attendance/range?${params.toString()}`, { toast: false })
            .then((response) => {
                if (matrixRequestRef.current !== requestId) return;
                const data = response.data ?? null;
                setMatrix(data);
                const seeded: Record<string, AttendanceStatus> = {};
                for (const record of data?.records ?? []) {
                    if (record.status === "present" || record.status === "absent") {
                        seeded[cellKey(record.enrollmentId, record.date)] = record.status;
                    }
                }
                setServerCells(seeded);
                setCells(seeded);

                // A day opened from "Create Attendance" stops being pending as
                // soon as the server reports it: the first saved cell turned it
                // into an ordinary, recorded column.
                const fetchedDates = data?.dates ?? NO_PENDING_DATES;
                if (fetchedDates.length > 0) {
                    setPendingDays((prev) => {
                        const pending = prev[key];
                        if (!pending || pending.length === 0) return prev;
                        const remaining = pending.filter((date) => !fetchedDates.includes(date));
                        if (remaining.length === pending.length) return prev;
                        const next = { ...prev };
                        if (remaining.length === 0) delete next[key];
                        else next[key] = remaining;
                        return next;
                    });
                }
            })
            .catch(() => {
                if (matrixRequestRef.current !== requestId) return;
                setMatrix(null);
                setServerCells({});
                setCells({});
            })
            .finally(() => {
                if (matrixRequestRef.current === requestId) setLoadedKey(key);
            });
    }, [selectedSubjectId, schoolYearFilter, quarterFilter, dateFrom, dateTo, rangeInvalid]);

    // ==================== Derived: grid stats ====================
    // A backwards range must not keep showing the previous filters' rows, and
    // the grid is still "loading" until the fetched key matches the requested one.
    const requestedKey = gridKey(selectedSubjectId, schoolYearFilter, quarterFilter, dateFrom, dateTo);
    const effectiveMatrix = rangeInvalid ? null : matrix;
    const students = effectiveMatrix?.students ?? NO_STUDENTS;
    const dates = effectiveMatrix?.dates ?? NO_DATES;

    // The columns the grid actually shows: every recorded day, plus any day the
    // faculty just opened from "Create Attendance" that has no record yet. This
    // is the only place a not-yet-recorded day can come from.
    //
    // Newest day first, so the day being recorded is the first column instead of
    // being pushed off the right edge of the grid. The API still returns the days
    // oldest first; only the display order changes, which keeps the cells, the
    // header and the pending-day merge in the same order as each other.
    const pendingForKey = pendingDays[requestedKey] ?? NO_PENDING_DATES;
    const gridDates = useMemo(() => {
        const merged = new Set(dates);
        for (const date of pendingForKey) merged.add(date);
        return [...merged].sort().reverse();
    }, [dates, pendingForKey]);

    const matrixLoading = selectedSubjectId !== null && !rangeInvalid && loadedKey !== requestedKey;

    // A specific quarter must be selected to write: every attendance row stores
    // the faculty-chosen quarter, so "All quarters" is a read-only view.
    // If the selected quarter is locked, bulk edits are disabled.
    const canEdit = quarterFilter !== ALL_QUARTERS && !isQuarterLocked;
    const busy = savingBulk;

    // Track dirty keys and modified dates for bulk saving
    const dirtyKeys = useMemo(() => {
        const set = new Set<string>();
        for (const k of Object.keys(cells)) {
            if (cells[k] !== serverCells[k]) {
                set.add(k);
            }
        }
        for (const k of Object.keys(serverCells)) {
            if (cells[k] !== serverCells[k]) {
                set.add(k);
            }
        }
        return set;
    }, [cells, serverCells]);

    const unsavedCount = dirtyKeys.size;
    const dirtyDates = useMemo(() => {
        const dates = new Set<string>();
        for (const k of dirtyKeys) {
            const parts = k.split("|");
            if (parts[1]) dates.add(parts[1]);
        }
        return Array.from(dates);
    }, [dirtyKeys]);

    // Warn on accidental tab close when there are unsaved attendance changes
    useEffect(() => {
        if (unsavedCount === 0) return;
        const handler = (e: BeforeUnloadEvent) => {
            e.preventDefault();
            e.returnValue = "";
        };
        window.addEventListener("beforeunload", handler);
        return () => window.removeEventListener("beforeunload", handler);
    }, [unsavedCount]);

    const rowStats = useMemo(() => {
        const stats = new Map<number, { present: number; recorded: number }>();
        for (const student of students) {
            let present = 0;
            let recorded = 0;
            for (const date of gridDates) {
                const status = cells[cellKey(student.enrollmentId, date)];
                if (!status) continue;
                recorded++;
                if (status === "present") present++;
            }
            stats.set(student.enrollmentId, { present, recorded });
        }
        return stats;
    }, [students, gridDates, cells]);

    const totals = useMemo(() => {
        let present = 0;
        let recorded = 0;
        for (const stats of rowStats.values()) {
            present += stats.present;
            recorded += stats.recorded;
        }
        return {
            present,
            recorded,
            absent: recorded - present,
            // Display-only percentage, computed the same way the daily sheet did.
            rate: recorded > 0 ? Math.round((present / recorded) * 1000) / 10 : null,
        };
    }, [rowStats]);

    // ==================== Grid handlers ====================

    // Set a cell's draft attendance value (1 for present, 0 for absent, undefined for cleared)
    function handleSetCellValue(enrollmentId: number, date: string, status: AttendanceStatus | undefined) {
        if (!canEdit || busy) return;
        const key = cellKey(enrollmentId, date);
        setCells((prev) => {
            const next = { ...prev };
            if (status === undefined) {
                delete next[key];
            } else {
                next[key] = status;
            }
            return next;
        });
    }

    // Fast keyboard focus navigation between inputs
    function focusCell(sIdx: number, dIdx: number) {
        const clampedS = Math.max(0, Math.min(students.length - 1, sIdx));
        const clampedD = Math.max(0, Math.min(gridDates.length - 1, dIdx));
        const el = document.getElementById(`att-cell-${clampedS}-${clampedD}`) as HTMLInputElement | null;
        el?.focus();
        el?.select();
    }

    // Fill one date column with 1 (present) for all students in draft
    function handleMarkDatePresent(date: string) {
        if (!canEdit || busy || students.length === 0) return;
        setCells((prev) => {
            const next = { ...prev };
            for (const student of students) {
                next[cellKey(student.enrollmentId, date)] = "present";
            }
            return next;
        });
    }

    // Bulk save all unsaved attendance entries across modified dates
    async function handleBulkSaveAttendance() {
        if (!canEdit || selectedSubjectId === null || busy || dirtyKeys.size === 0) return;
        setSavingBulk(true);
        const quarter = quarterFilter;
        try {
            for (const date of dirtyDates) {
                const entries: { enrollmentId: number; status: "present" | "absent" }[] = [];
                for (const student of students) {
                    const key = cellKey(student.enrollmentId, date);
                    const status = cells[key];
                    if (status === "present" || status === "absent") {
                        entries.push({
                            enrollmentId: student.enrollmentId,
                            status,
                        });
                    }
                }
                await postAPICall<AttendanceSavePayload, unknown>(
                    "/attendance",
                    {
                        classSubjectId: selectedSubjectId,
                        date,
                        quarter,
                        entries,
                    },
                    { toast: false }
                );
            }
            setServerCells({ ...cells });

            // Merge the saved days into the local matrix so a day that was just
            // opened from "Create Attendance" (a pending column) stays on screen
            // once its pending marker is dropped below. Without this the column
            // — and its freshly saved statuses — would vanish until a refresh.
            const savedDates = new Set(dirtyDates);
            const savedRecords: AttendanceMatrix["records"] = [];
            for (const date of dirtyDates) {
                for (const student of students) {
                    const status = cells[cellKey(student.enrollmentId, date)];
                    if (status === "present" || status === "absent") {
                        savedRecords.push({
                            enrollmentId: student.enrollmentId,
                            date,
                            status,
                            quarter,
                        });
                    }
                }
            }
            const savedCells = new Set(savedRecords.map((r) => cellKey(r.enrollmentId, r.date)));
            setMatrix((prev) => {
                if (!prev) return prev;
                return {
                    ...prev,
                    dates: [...new Set([...prev.dates, ...savedDates])].sort(),
                    records: [
                        ...prev.records.filter((r) => !savedCells.has(cellKey(r.enrollmentId, r.date))),
                        ...savedRecords,
                    ],
                };
            });

            const key = gridKey(selectedSubjectId, schoolYearFilter, quarterFilter, dateFrom, dateTo);
            setPendingDays((prev) => {
                const pending = prev[key];
                if (!pending || pending.length === 0) return prev;
                const remaining = pending.filter((d) => !dirtyDates.includes(d));
                if (remaining.length === pending.length) return prev;
                const next = { ...prev };
                if (remaining.length === 0) delete next[key];
                else next[key] = remaining;
                return next;
            });
            toast.success(`Attendance successfully recorded! (${dirtyKeys.size} ${dirtyKeys.size === 1 ? "entry" : "entries"} saved across ${dirtyDates.length} ${dirtyDates.length === 1 ? "date" : "dates"})`);
        } catch {
            toast.error("Failed to save attendance. Please try again.");
        } finally {
            setSavingBulk(false);
        }
    }

    // Discard draft changes and restore pristine server values
    function handleDiscardChanges() {
        if (dirtyKeys.size === 0) return;
        setCells({ ...serverCells });
        toast.info("Unsaved attendance changes discarded.");
    }

    // ==================== "Create Attendance" dialog ====================

    // Opens with the grid's current context preselected, so recording a day for
    // the subject already on screen stays a two-tap action.
    function openCreateDialog() {
        setCreateError(null);
        const defaultQuarter =
            quarterFilter !== ALL_QUARTERS && Number(quarterFilter) >= currentQuarter
                ? Number(quarterFilter)
                : currentQuarter;
        setCreateForm({
            classSubjectId: selectedSubjectId ?? subjects[0]?.classSubjectId ?? null,
            date: toDateInputValue(new Date()),
            quarter: defaultQuarter,
        });
        setCreateOpen(true);
    }

    function closeCreateDialog() {
        setCreateOpen(false);
        setCreateError(null);
    }

    // "Create" writes nothing itself: it opens the chosen day as an empty column
    // of the grid (switching subject/quarter to match) so its cells — and the
    // header tick that fills the whole class — can save statuses one at a time.
    //
    // Before that it asks the server what already exists for that subject on
    // that exact date, in any quarter: attendance rows are unique per
    // (subject, student, date) and a save re-tags the quarter, so quietly
    // opening a day that belongs to another quarter would move it.
    async function handleCreateAttendance(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        const { classSubjectId, date, quarter } = createForm;

        const target = subjects.find((subject) => subject.classSubjectId === classSubjectId) ?? null;
        if (!target) {
            setCreateError("Pick the subject this attendance is for.");
            return;
        }
        if (quarter < currentQuarter) {
            setCreateError(`Quarter ${quarter} is locked. Attendance cannot be recorded for past quarters.`);
            return;
        }
        if (!isValidDateInput(date)) {
            setCreateError("Pick the date this attendance is for.");
            return;
        }
        if (date > toDateInputValue(new Date())) {
            setCreateError("Attendance cannot be recorded for a future date.");
            return;
        }
        if (createChecking) return;

        setCreateChecking(true);
        try {
            const params = new URLSearchParams({
                classSubjectId: String(classSubjectId),
                dateFrom: date,
                dateTo: date,
            });
            const response = await getAPICall<AttendanceMatrix>(
                `/attendance/range?${params.toString()}`,
                { toast: false },
            );
            const existing = response.data?.records ?? [];
            const otherQuarter = existing.find(
                (record) => record.quarter !== null && record.quarter !== quarter,
            );

            // A day already recorded under a different quarter is not a new
            // day; it is that quarter's to edit.
            if (otherQuarter) {
                setCreateError(
                    `${formatLongDate(date)} is already recorded for Quarter ${otherQuarter.quarter}. Pick Quarter ${otherQuarter.quarter} to edit that day.`,
                );
                return;
            }

            // A day that already has attendance for this subject is not a new
            // day: creating it again would overwrite the saved records, so the
            // dialog reports the conflict and stays open instead.
            if (existing.length > 0) {
                setCreateError(
                    `Attendance for ${formatLongDate(date)} has already been created. Pick a different date.`,
                );
                return;
            }

            const key = gridKey(classSubjectId, schoolYearFilter, quarter, dateFrom, dateTo);
            const alreadyPending = (pendingDays[key] ?? NO_PENDING_DATES).includes(date);

            // Show the subject/quarter the day belongs to, even when it is
            // already on the grid (the click is still a navigation, not a no-op).
            setSelectedSubjectId(classSubjectId);
            setQuarterFilter(quarter);

            if (alreadyPending) {
                closeCreateDialog();
                toast.info(`${formatLongDate(date)} is already open on the grid.`);
                return;
            }

            setPendingDays((prev) => ({
                ...prev,
                [key]: [...(prev[key] ?? NO_PENDING_DATES), date].sort(),
            }));
            closeCreateDialog();
            toast.success(
                `${formatLongDate(date)} opened for ${target.subjectName} — mark students to record it.`,
            );
        } catch {
            // The API interceptor already reported it; keep the dialog open.
            setCreateError("Could not check that date. Try again.");
        } finally {
            setCreateChecking(false);
        }
    }

    function applyThisMonth() {
        const { from, to } = currentMonthRange();
        setDateFrom(from);
        setDateTo(to);
    }

    function resetFilters() {
        setQuarterFilter(currentQuarter);
        const active = schoolYears.find((sy) => Number(sy.isActive) === 1);
        setSchoolYearFilter(active ? active.id : ALL_SCHOOL_YEARS);
        setDateFrom("");
        setDateTo("");
    }

    // Human label for the grid's own filter state, used in the card subtitle.
    const gridFilterLabel = useMemo(() => {
        const parts: string[] = [];
        const sy = schoolYears.find((s) => s.id === schoolYearFilter);
        parts.push(
            schoolYearFilter === ALL_SCHOOL_YEARS || !sy
                ? "All school years"
                : `SY ${sy.startYear}-${sy.endYear}`,
        );
        parts.push(quarterFilter === ALL_QUARTERS ? "All quarters" : `Quarter ${quarterFilter}`);
        if (dateFrom || dateTo) {
            parts.push(
                `${dateFrom ? formatShortDate(dateFrom) : "start"} – ${dateTo ? formatShortDate(dateTo) : "today"}`,
            );
        } else {
            parts.push("All dates");
        }
        return parts.join(" · ");
    }, [schoolYearFilter, quarterFilter, dateFrom, dateTo, schoolYears]);

    // ==================== Hero banner content ====================
    const heroEyebrow = selectedSubject
        ? `Grade ${selectedSubject.classGradeLevel} &middot; ${selectedSubject.classSection}`
        : "Class Attendance";

    const heroName = selectedSubject
        ? `${selectedSubject.subjectName} Attendance`
        : "Class Attendance";

    const heroRole = selectedSubject
        ? `${selectedSubject.subjectCode} &middot; Classroom #${selectedSubject.classId}`
        : "Select a subject to record attendance";

    // ==================== Loading ====================
    if (userLoading || loading) {
        return (
            <PageShell className="faculty-attendance" busy label="Loading attendance">
                <PageSection className="faculty-attendance__card" flush>
                    <div className="p-5">
                        <Skeleton lines={6} gap="1rem" />
                    </div>
                </PageSection>
            </PageShell>
        );
    }

    // ==================== Empty states ====================
    if (!faculty || subjects.length === 0) {
        return (
            <PageShell className="faculty-attendance">
                <PageSection
                    className="faculty-attendance__card"
                    title="Class Attendance"
                    description={faculty ? "No subjects assigned yet" : "Faculty profile not found"}
                >
                    <div className="faculty-attendance__sheet-wrap flex flex-col items-center justify-center py-10 text-center">
                        <span className="faculty-attendance__stat-icon inline-flex h-12 w-12 items-center justify-center rounded-full text-lg" aria-hidden="true">
                            <FiUsers />
                        </span>
                        <p className="faculty-attendance__empty-title mt-3 text-sm font-bold">
                            {faculty ? "No subjects assigned" : "No faculty profile found"}
                        </p>
                        <p className="faculty-attendance__empty-text mt-1 text-[0.8125rem] text-gray-500">
                            {faculty
                                ? "Subjects you teach will appear here once you are assigned to a class and subject."
                                : "Your account is not linked to a faculty record yet. Contact the administrator."}
                        </p>
                    </div>
                </PageSection>
            </PageShell>
        );
    }

    return (
        <PageShell className="faculty-attendance">
            {/* ==================== Header ==================== */}
            <PageHeader
                title={heroName}
                description={heroRole}
                meta={`${heroEyebrow}${matrixLoading ? "" : ` · ${gridDates.length} days recorded`}`}
            />

                <>
                    {/* ==================== Locked Quarter Alert Banner ==================== */}
                    {isQuarterLocked && (
                        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-amber-50 p-4 dark:bg-amber-950/30">
                            <div className="flex items-center gap-3">
                                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-amber-100 text-amber-700 dark:bg-amber-900/50 dark:text-amber-300">
                                    <FiLock className="w-5 h-5" aria-hidden="true" />
                                </span>
                                <div>
                                    <h4 className="text-xs font-bold text-amber-900 dark:text-amber-200">
                                        Quarter {quarterFilter} Attendance is Locked {
                                            settings?.submissionsLocked
                                                ? "(Submissions Locked)"
                                                : matrix?.isSubjectSubmitted
                                                ? "(Grades Submitted)"
                                                : "(Past Quarter)"
                                        }
                                    </h4>
                                    <p className="mt-0.5 text-xs text-amber-700 dark:text-amber-400">
                                        {matrix?.isSubjectSubmitted
                                            ? "Quarter attendance records for this class subject have already been submitted. To modify an individual student's attendance, click the amendment icon on their cell to submit an Amendment Request."
                                            : "Historical attendance records cannot be bulk-edited. To modify an individual student's attendance, click the amendment icon on their cell to submit an Amendment Request."
                                        }
                                    </p>
                                </div>
                            </div>
                        </div>
                    )}

                    {/* ==================== Toolbar: subject + school year + quarter + date range ==================== */}
                    <div className="faculty-attendance__toolbar flex flex-wrap items-end justify-between gap-3 rounded-xl bg-white p-4 shadow-sm">
                        <div className="faculty-attendance__filters flex flex-wrap items-end gap-3">
                            <div className="flex flex-col gap-1">
                                <label className="faculty-attendance__filter-label text-[0.625rem] font-bold uppercase tracking-[0.08em]" htmlFor="attendance-subject">
                                    Subject
                                </label>
                                <select
                                    id="attendance-subject"
                                    className="faculty-attendance__day inline-flex cursor-pointer rounded-lg px-3.5 py-2 text-[0.8125rem] font-bold"
                                    value={selectedSubjectId ?? ""}
                                    onChange={(event) => setSelectedSubjectId(Number(event.target.value))}
                                >
                                    {subjects.map((subject) => (
                                        <option key={subject.classSubjectId} value={subject.classSubjectId}>
                                            {subject.subjectName} · Grade {subject.classGradeLevel} {subject.classSection}
                                        </option>
                                    ))}
                                </select>
                            </div>

                            <div className="flex flex-col gap-1">
                                <label className="faculty-attendance__filter-label text-[0.625rem] font-bold uppercase tracking-[0.08em]" htmlFor="attendance-school-year">
                                    School Year
                                </label>
                                <select
                                    id="attendance-school-year"
                                    className="faculty-attendance__day inline-flex cursor-pointer rounded-lg px-3.5 py-2 text-[0.8125rem] font-bold"
                                    value={schoolYearFilter}
                                    onChange={(event) => {
                                        const nextVal =
                                            event.target.value === "all" ? ALL_SCHOOL_YEARS : Number(event.target.value);
                                        setSchoolYearFilter(nextVal);
                                        if (nextVal !== ALL_SCHOOL_YEARS) {
                                            const nextSy = schoolYears.find((s) => s.id === nextVal);
                                            const nextNumQ = nextSy?.numQuarters ?? quarters.length;
                                            if (quarterFilter !== ALL_QUARTERS && Number(quarterFilter) > nextNumQ) {
                                                setQuarterFilter(ALL_QUARTERS);
                                            }
                                        }
                                    }}
                                >
                                    <option value="all">All School Years</option>
                                    {schoolYears.map((sy) => (
                                        <option key={sy.id} value={sy.id}>
                                            SY {sy.startYear}-{sy.endYear}
                                            {Number(sy.isActive) === 1 ? " (Active)" : ""}
                                        </option>
                                    ))}
                                </select>
                            </div>

                            <div className="flex flex-col gap-1">
                                <span className="faculty-attendance__filter-label text-[0.625rem] font-bold uppercase tracking-[0.08em]">
                                    Quarter
                                </span>
                                <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter by quarter">
                                    <button
                                        type="button"
                                        className={`faculty-attendance__day inline-flex cursor-pointer rounded-lg px-3.5 py-2 text-[0.6875rem] font-bold${
                                            quarterFilter === ALL_QUARTERS ? " faculty-attendance__day--active" : ""
                                        }`}
                                        onClick={() => setQuarterFilter(ALL_QUARTERS)}
                                        aria-pressed={quarterFilter === ALL_QUARTERS}
                                    >
                                        All
                                    </button>
                                    {(() => {
                                        const selectedFilterYear =
                                            schoolYearFilter === ALL_SCHOOL_YEARS
                                                ? null
                                                : schoolYears.find((s) => s.id === schoolYearFilter) ?? null;
                                        const filterQuarterCount =
                                            schoolYearFilter === ALL_SCHOOL_YEARS
                                                ? 4
                                                : selectedFilterYear?.numQuarters ?? quarters.length;
                                        return Array.from({ length: filterQuarterCount }, (_, i) => i + 1);
                                    })().map((quarter) => (
                                        <button
                                            key={quarter}
                                            type="button"
                                            className={`faculty-attendance__day inline-flex cursor-pointer rounded-lg px-3.5 py-2 text-[0.6875rem] font-bold${
                                                quarterFilter === quarter ? " faculty-attendance__day--active" : ""
                                            }`}
                                            onClick={() => setQuarterFilter(quarter)}
                                            aria-pressed={quarterFilter === quarter}
                                        >
                                            Q{quarter}
                                        </button>
                                    ))}
                                </div>
                            </div>

                            <div className="flex flex-col gap-1">
                                <label className="faculty-attendance__filter-label text-[0.625rem] font-bold uppercase tracking-[0.08em]" htmlFor="attendance-from">
                                    From
                                </label>
                                <div className="faculty-attendance__today inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-[0.6875rem] font-bold">
                                    <FiCalendar aria-hidden="true" />
                                    <input
                                        id="attendance-from"
                                        type="date"
                                        className="bg-transparent font-bold outline-none"
                                        value={dateFrom}
                                        max={dateTo || toDateInputValue(new Date())}
                                        onChange={(event) => setDateFrom(event.target.value)}
                                    />
                                </div>
                            </div>

                            <div className="flex flex-col gap-1">
                                <label className="faculty-attendance__filter-label text-[0.625rem] font-bold uppercase tracking-[0.08em]" htmlFor="attendance-to">
                                    To
                                </label>
                                <div className="faculty-attendance__today inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-[0.6875rem] font-bold">
                                    <FiCalendar aria-hidden="true" />
                                    <input
                                        id="attendance-to"
                                        type="date"
                                        className="bg-transparent font-bold outline-none"
                                        value={dateTo}
                                        min={dateFrom || undefined}
                                        max={toDateInputValue(new Date())}
                                        onChange={(event) => setDateTo(event.target.value)}
                                    />
                                </div>
                            </div>
                        </div>

                        <div className="flex items-center gap-2">
                            <button
                                type="button"
                                ref={createTriggerRef}
                                className={`faculty-attendance__save faculty-attendance__save--primary inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3.5 py-2 text-[0.8125rem] font-bold ${
                                    isQuarterLocked ? "opacity-50 cursor-not-allowed" : ""
                                }`}
                                onClick={openCreateDialog}
                                disabled={subjects.length === 0 || isQuarterLocked}
                                title={isQuarterLocked ? "Quarter is locked — attendance dates cannot be added" : undefined}
                            >
                                <FiPlus aria-hidden="true" />
                                Create Attendance
                            </button>
                            <button
                                type="button"
                                className="faculty-attendance__save inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3.5 py-2 text-[0.8125rem] font-bold"
                                onClick={applyThisMonth}
                            >
                                <FiCalendar aria-hidden="true" />
                                This Month
                            </button>
                            <button
                                type="button"
                                className="faculty-attendance__foot-btn inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3.5 py-2 text-[0.8125rem] font-bold"
                                onClick={resetFilters}
                            >
                                <FiRefreshCw aria-hidden="true" />
                                Reset
                            </button>
                        </div>
                    </div>

                    {/* ==================== Quick stats (scoped to the filters) ==================== */}
                    <div className="faculty-attendance__stats grid grid-cols-2 gap-3 lg:grid-cols-4">
                        <div className="faculty-attendance__stat flex items-center gap-3 rounded-xl p-4">
                            <span className="faculty-attendance__stat-icon faculty-attendance__stat-icon--total inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-base" aria-hidden="true">
                                <FiUsers />
                            </span>
                            <div className="min-w-0">
                                <span className="faculty-attendance__stat-label block text-[0.625rem] font-bold uppercase tracking-[0.08em]">Students</span>
                                <span className="faculty-attendance__stat-value mt-0.5 block text-[1.125rem] font-bold">{students.length}</span>
                            </div>
                        </div>
                        <div className="faculty-attendance__stat flex items-center gap-3 rounded-xl p-4">
                            <span className="faculty-attendance__stat-icon inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-base" aria-hidden="true">
                                <FiGrid />
                            </span>
                            <div className="min-w-0">
                                <span className="faculty-attendance__stat-label block text-[0.625rem] font-bold uppercase tracking-[0.08em]">Days Recorded</span>
                                <span className="faculty-attendance__stat-value mt-0.5 block text-[1.125rem] font-bold">{gridDates.length}</span>
                            </div>
                        </div>
                        <div className="faculty-attendance__stat flex items-center gap-3 rounded-xl p-4">
                            <span className="faculty-attendance__stat-icon faculty-attendance__stat-icon--absent inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-base" aria-hidden="true">
                                <FiXCircle />
                            </span>
                            <div className="min-w-0">
                                <span className="faculty-attendance__stat-label block text-[0.625rem] font-bold uppercase tracking-[0.08em]">Absences</span>
                                <span className="faculty-attendance__stat-value mt-0.5 block text-[1.125rem] font-bold">{totals.absent}</span>
                            </div>
                        </div>
                        <div className="faculty-attendance__stat flex items-center gap-3 rounded-xl p-4">
                            <span className="faculty-attendance__stat-icon faculty-attendance__stat-icon--present inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-base" aria-hidden="true">
                                <FiUserCheck />
                            </span>
                            <div className="min-w-0">
                                <span className="faculty-attendance__stat-label block text-[0.625rem] font-bold uppercase tracking-[0.08em]">Present Rate</span>
                                <span className="faculty-attendance__stat-value mt-0.5 block text-[1.125rem] font-bold">
                                    {totals.rate === null ? "—" : `${totals.rate}%`}
                                </span>
                            </div>
                        </div>
                    </div>

                    {/* ==================== Spreadsheet grid ==================== */}
                    <div className="faculty-attendance__card overflow-hidden rounded-2xl bg-white shadow-sm">
                        <div className="faculty-attendance__card-head flex flex-wrap items-center justify-between gap-4 p-5">
                            <div className="faculty-attendance__card-heading min-w-0">
                                <h3 className="faculty-attendance__card-title text-base font-bold">Attendance Record</h3>
                                <p className="faculty-attendance__card-subtitle mt-1 text-[0.8125rem]">
                                    {students.length} students &middot; {gridDates.length} days &middot; newest first
                                    {selectedSubject ? ` &middot; ${selectedSubject.subjectName}` : ""}
                                    &middot; {gridFilterLabel}
                                </p>
                            </div>
                            <div className="flex flex-wrap items-center gap-4">
                                <div className="faculty-attendance__legend flex flex-wrap items-center gap-3 text-[0.6875rem] font-bold">
                                    <span className="faculty-attendance__legend-item inline-flex items-center gap-1.5">
                                        <span className="faculty-attendance__legend-swatch faculty-attendance__legend-swatch--present inline-flex items-center justify-center font-bold text-[0.6875rem]" aria-hidden="true">
                                            1
                                        </span>
                                        [1] Present
                                    </span>
                                    <span className="faculty-attendance__legend-item inline-flex items-center gap-1.5">
                                        <span className="faculty-attendance__legend-swatch faculty-attendance__legend-swatch--absent inline-flex items-center justify-center font-bold text-[0.6875rem]" aria-hidden="true">
                                            0
                                        </span>
                                        [0] Absent
                                    </span>
                                    <span className="faculty-attendance__legend-item inline-flex items-center gap-1.5">
                                        <span className="faculty-attendance__legend-swatch faculty-attendance__legend-swatch--none inline-flex items-center justify-center font-bold text-[0.6875rem]" aria-hidden="true">
                                            ·
                                        </span>
                                        [·] Not recorded
                                    </span>
                                </div>

                                {canEdit && (
                                    <div className="flex items-center gap-2">
                                        {unsavedCount > 0 && (
                                            <button
                                                type="button"
                                                onClick={handleDiscardChanges}
                                                disabled={savingBulk}
                                                className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--border-control,#c2cdc6)] bg-white px-3 py-1.5 text-xs font-semibold text-gray-700 transition hover:bg-[var(--surface-subtle)] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50"
                                                title="Discard unsaved changes"
                                            >
                                                <FiRotateCcw className="text-xs" aria-hidden="true" />
                                                Discard
                                            </button>
                                        )}
                                        <button
                                            type="button"
                                            onClick={handleBulkSaveAttendance}
                                            disabled={savingBulk || unsavedCount === 0 || !canEdit}
                                            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-bold shadow-sm transition ${
                                                unsavedCount > 0 && !savingBulk && canEdit
                                                    ? "cursor-pointer bg-emerald-600 text-white hover:bg-emerald-700 active:scale-[0.98] ring-2 ring-emerald-400/50"
                                                    : "bg-gray-100 text-gray-400 cursor-not-allowed"
                                            }`}
                                        >
                                            <FiSave className="text-xs" aria-hidden="true" />
                                            {savingBulk ? "Recording..." : unsavedCount > 0 ? `Record Attendance (${unsavedCount})` : "Record Attendance"}
                                        </button>
                                    </div>
                                )}
                            </div>
                        </div>

                        {/* Why the grid is read-only / why nothing is shown. */}
                        {!canEdit && (
                            <p className="faculty-attendance__hint px-5 py-3 text-[0.8125rem]">
                                Showing every quarter — pick a specific quarter (or use Create Attendance) to record or change attendance.
                            </p>
                        )}
                        {rangeInvalid ? (
                            <div className="faculty-attendance__sheet-wrap flex flex-col items-center justify-center px-6 py-14 text-center">
                                <span className="faculty-attendance__empty-icon inline-flex h-12 w-12 items-center justify-center rounded-full text-lg" aria-hidden="true">
                                    <FiCalendar />
                                </span>
                                <p className="faculty-attendance__empty-title mt-3 text-sm font-bold">Invalid date range</p>
                                <p className="faculty-attendance__empty-text mt-1 text-[0.8125rem] text-gray-500">
                                    The “From” date is after the “To” date, so there is nothing to show. Adjust the range.
                                </p>
                            </div>
                        ) : matrixLoading ? (
                            <div className="faculty-attendance__sheet-wrap p-6" aria-busy="true">
                                <div className="h-40 animate-pulse rounded-xl bg-gray-100" aria-hidden="true" />
                            </div>
                        ) : students.length === 0 ? (
                            <div className="faculty-attendance__sheet-wrap flex flex-col items-center justify-center px-6 py-14 text-center">
                                <span className="faculty-attendance__stat-icon inline-flex h-12 w-12 items-center justify-center rounded-full text-lg" aria-hidden="true">
                                    <FiUsers />
                                </span>
                                <p className="faculty-attendance__empty-title mt-3 text-sm font-bold">No students enrolled</p>
                                <p className="faculty-attendance__empty-text mt-1 text-[0.8125rem] text-gray-500">
                                    No students are enrolled in this class for the selected school year.
                                </p>
                            </div>
                        ) : gridDates.length === 0 ? (
                            <div className="faculty-attendance__sheet-wrap flex flex-col items-center justify-center px-6 py-14 text-center">
                                <span className="faculty-attendance__empty-icon inline-flex h-12 w-12 items-center justify-center rounded-full text-lg" aria-hidden="true">
                                    <FiCalendar />
                                </span>
                                <p className="faculty-attendance__empty-title mt-3 text-sm font-bold">No attendance recorded for these filters</p>
                                <p className="faculty-attendance__empty-text mt-1 text-[0.8125rem] text-gray-500">
                                    Days only appear once they have a record, so open a day to start recording — or try another school year, quarter or date range.
                                </p>
                                <button
                                    type="button"
                                    className="faculty-attendance__save faculty-attendance__save--primary mt-4 inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3.5 py-2 text-[0.8125rem] font-bold"
                                    onClick={openCreateDialog}
                                    disabled={subjects.length === 0}
                                >
                                    <FiPlus aria-hidden="true" />
                                    Create Attendance
                                </button>
                            </div>
                        ) : (
                            <div className="faculty-attendance__grid-wrap overflow-x-auto">
                                <table className="faculty-attendance__grid border-collapse text-sm">
                                    <thead>
                                        <tr>
                                            <th
                                                scope="col"
                                                className="faculty-attendance__grid-student-col px-4 py-2 text-left text-[0.6875rem] font-semibold uppercase tracking-[0.06em]"
                                            >
                                                Student
                                            </th>
                                            {gridDates.map((date) => (
                                                <th
                                                    key={date}
                                                    scope="col"
                                                    className="faculty-attendance__grid-th px-1 py-2 text-center text-[0.6875rem] font-semibold"
                                                    title={
                                                        pendingForKey.includes(date)
                                                            ? `${formatLongDate(date)} — new day, not recorded yet`
                                                            : formatLongDate(date)
                                                    }
                                                >
                                                    <span className="faculty-attendance__grid-date block whitespace-nowrap">
                                                        {formatShortDate(date)}
                                                    </span>
                                                    <span className="faculty-attendance__grid-weekday block text-[0.5625rem] font-normal uppercase">
                                                        {formatWeekday(date)}
                                                    </span>
                                                    {pendingForKey.includes(date) && (
                                                        <span className="faculty-attendance__grid-new block text-[0.5rem] font-bold uppercase">
                                                            New
                                                        </span>
                                                    )}
                                                    {canEdit && (
                                                        <button
                                                            type="button"
                                                            className="faculty-attendance__grid-all inline-flex cursor-pointer items-center justify-center rounded"
                                                            onClick={() => handleMarkDatePresent(date)}
                                                            disabled={busy}
                                                            aria-label={`Mark all students present on ${formatLongDate(date)}`}
                                                            title={`Mark all students present on ${formatLongDate(date)}`}
                                                        >
                                                            <FiCheck aria-hidden="true" />
                                                        </button>
                                                    )}
                                                </th>
                                            ))}
                                            <th
                                                scope="col"
                                                className="faculty-attendance__grid-th px-3 py-2 text-center text-[0.6875rem] font-semibold uppercase tracking-[0.06em]"
                                            >
                                                Present
                                            </th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {students.map((student, studentIndex) => {
                                            const stats = rowStats.get(student.enrollmentId) ?? { present: 0, recorded: 0 };
                                            const rate =
                                                stats.recorded > 0
                                                    ? Math.round((stats.present / stats.recorded) * 1000) / 10
                                                    : null;
                                            return (
                                                <tr key={student.enrollmentId}>
                                                    <th scope="row" className="faculty-attendance__grid-student-col px-4 py-1.5 text-left">
                                                        <span className="faculty-attendance__student-cell flex items-center gap-2.5 text-left">
                                                            <span className="min-w-0">
                                                                <span className="faculty-attendance__student-name block truncate text-[0.8125rem] font-bold">
                                                                    {formatStudentName(student)}
                                                                </span>
                                                                <span className="faculty-attendance__student-lrn mt-0.5 block font-mono text-[0.625rem]">
                                                                    {student.studentLrn}
                                                                </span>
                                                            </span>
                                                        </span>
                                                    </th>

                                                    {gridDates.map((date, dateIndex) => {
                                                        const key = cellKey(student.enrollmentId, date);
                                                        const status = cells[key];
                                                        const isDirty = dirtyKeys.has(key);
                                                        const displayVal = status === "present" ? "1" : status === "absent" ? "0" : "";
                                                        const label = status === "present" ? "Present (1)" : status === "absent" ? "Absent (0)" : "Not recorded";

                                                        const hasPermission = quarterFilter !== ALL_QUARTERS && selectedSubjectId !== null && hasActivePermission({
                                                            enrollmentId: student.enrollmentId,
                                                            quarter: Number(quarterFilter),
                                                            recordType: "attendance",
                                                            classSubjectId: selectedSubjectId,
                                                        });
                                                        const pendingReq = quarterFilter !== ALL_QUARTERS && selectedSubjectId !== null && getPendingRequest({
                                                            enrollmentId: student.enrollmentId,
                                                            quarter: Number(quarterFilter),
                                                            recordType: "attendance",
                                                            classSubjectId: selectedSubjectId,
                                                        });
                                                        const isStudentLocked = isQuarterLocked || Boolean(student.isSubmitted);
                                                        const isCellLocked = isStudentLocked && !hasPermission;
                                                        const isDisabled = (!canEdit && !hasPermission) || isCellLocked || savingBulk;

                                                        return (
                                                            <td key={date} className="faculty-attendance__grid-cell px-1 py-1.5 text-center">
                                                                <div className="relative inline-flex items-center justify-center">
                                                                    <input
                                                                        id={`att-cell-${studentIndex}-${dateIndex}`}
                                                                        type="text"
                                                                        inputMode="numeric"
                                                                        pattern="[01]*"
                                                                        maxLength={1}
                                                                        value={displayVal}
                                                                        placeholder="·"
                                                                        disabled={isDisabled}
                                                                        className={`faculty-attendance__input-cell faculty-attendance__input-cell--${
                                                                            status ?? "none"
                                                                        }${isDirty ? " faculty-attendance__input-cell--dirty" : ""}${
                                                                            hasPermission ? " ring-2 ring-emerald-500 bg-emerald-50/50" : ""
                                                                        }${isCellLocked ? " cursor-not-allowed bg-slate-100 opacity-70" : ""}`}
                                                                        onFocus={(e) => e.target.select()}
                                                                        onKeyDown={(e) => {
                                                                            if (isStudentLocked && hasPermission) {
                                                                                if (e.key === "1") {
                                                                                    e.preventDefault();
                                                                                    handleSaveAmendedAttendance(student, date, "present");
                                                                                    focusCell(studentIndex + 1, dateIndex);
                                                                                } else if (e.key === "0") {
                                                                                    e.preventDefault();
                                                                                    handleSaveAmendedAttendance(student, date, "absent");
                                                                                    focusCell(studentIndex + 1, dateIndex);
                                                                                }
                                                                                return;
                                                                            }
                                                                            if (e.key === "1") {
                                                                                e.preventDefault();
                                                                                handleSetCellValue(student.enrollmentId, date, "present");
                                                                                focusCell(studentIndex + 1, dateIndex);
                                                                            } else if (e.key === "0") {
                                                                                e.preventDefault();
                                                                                handleSetCellValue(student.enrollmentId, date, "absent");
                                                                                focusCell(studentIndex + 1, dateIndex);
                                                                            } else if (e.key === "Backspace" || e.key === "Delete") {
                                                                                e.preventDefault();
                                                                                handleSetCellValue(student.enrollmentId, date, undefined);
                                                                            } else if (e.key === "Enter" || e.key === "ArrowDown") {
                                                                                e.preventDefault();
                                                                                focusCell(studentIndex + 1, dateIndex);
                                                                            } else if (e.key === "ArrowUp") {
                                                                                e.preventDefault();
                                                                                focusCell(studentIndex - 1, dateIndex);
                                                                            } else if (e.key === "ArrowRight") {
                                                                                e.preventDefault();
                                                                                focusCell(studentIndex, dateIndex + 1);
                                                                            } else if (e.key === "ArrowLeft") {
                                                                                e.preventDefault();
                                                                                focusCell(studentIndex, dateIndex - 1);
                                                                            }
                                                                        }}
                                                                        onChange={(e) => {
                                                                            const raw = e.target.value.trim();
                                                                            const char = raw.slice(-1);
                                                                            if (isStudentLocked && hasPermission) {
                                                                                if (char === "1") {
                                                                                    handleSaveAmendedAttendance(student, date, "present");
                                                                                    focusCell(studentIndex + 1, dateIndex);
                                                                                } else if (char === "0") {
                                                                                    handleSaveAmendedAttendance(student, date, "absent");
                                                                                    focusCell(studentIndex + 1, dateIndex);
                                                                                }
                                                                                return;
                                                                            }
                                                                            if (char === "1") {
                                                                                handleSetCellValue(student.enrollmentId, date, "present");
                                                                                focusCell(studentIndex + 1, dateIndex);
                                                                            } else if (char === "0") {
                                                                                handleSetCellValue(student.enrollmentId, date, "absent");
                                                                                focusCell(studentIndex + 1, dateIndex);
                                                                            } else if (char === "") {
                                                                                handleSetCellValue(student.enrollmentId, date, undefined);
                                                                            }
                                                                        }}
                                                                        aria-label={`${formatStudentName(student)} on ${formatLongDate(date)}: ${label}. Type 1 for Present, 0 for Absent, Backspace to clear.`}
                                                                        title={`${formatShortDate(date)}: ${label} (Type 1 for Present, 0 for Absent)`}
                                                                    />
                                                                    {isDirty && (
                                                                        <span
                                                                            className="pointer-events-none absolute -top-1 -right-1 h-2 w-2 rounded-full bg-amber-500 ring-1 ring-white"
                                                                            title="Unsaved change"
                                                                            aria-hidden="true"
                                                                        />
                                                                    )}
                                                                    {isCellLocked && (
                                                                        pendingReq ? (
                                                                            <span
                                                                                title="Amendment request pending review"
                                                                                className="pointer-events-none absolute -top-1 -right-1 inline-flex h-3 w-3 items-center justify-center rounded-full bg-amber-500 text-white text-[8px]"
                                                                            >
                                                                                •
                                                                            </span>
                                                                        ) : (
                                                                            <button
                                                                                type="button"
                                                                                title="Request Amendment"
                                                                                aria-label={`Request amendment for ${formatStudentName(student)} on ${formatShortDate(date)}`}
                                                                                onClick={() =>
                                                                                    setAmendmentTarget({
                                                                                        student,
                                                                                        date,
                                                                                        currentStatus: status ?? null,
                                                                                    })
                                                                                }
                                                                                className="absolute -top-1.5 -right-1.5 inline-flex h-5 w-5 cursor-pointer items-center justify-center rounded-full border border-amber-300 bg-amber-100 text-amber-800 shadow-sm transition hover:bg-amber-200 active:scale-90"
                                                                            >
                                                                                <FiEdit3 className="w-2.5 h-2.5" aria-hidden="true" />
                                                                            </button>
                                                                        )
                                                                    )}
                                                                </div>
                                                            </td>
                                                        );
                                                    })}

                                                    <td className="faculty-attendance__grid-cell faculty-attendance__grid-cell--summary px-3 py-1.5 text-center">
                                                        {stats.recorded === 0 ? (
                                                            <span className="text-gray-400">—</span>
                                                        ) : (
                                                            <span className="font-mono text-[0.75rem] font-bold">
                                                                {stats.present}
                                                                <span className="text-gray-400">/{stats.recorded}</span>
                                                                {rate !== null && (
                                                                    <span className="ml-1 text-[0.6875rem] font-semibold text-gray-500">
                                                                        {rate}%
                                                                    </span>
                                                                )}
                                                            </span>
                                                        )}
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>
                        )}

                        {/* ==================== Grid footer ==================== */}
                        <div className="faculty-attendance__card-foot flex flex-wrap items-center justify-between gap-3 p-5">
                            <p className="faculty-attendance__foot-note flex items-center gap-2 text-[0.8125rem]">
                                <FiUserCheck aria-hidden="true" />
                                Range present rate: <strong>{totals.present} of {totals.recorded}</strong> recorded days
                                {totals.rate !== null ? ` · ${totals.rate}%` : ""}
                            </p>
                            <p className="faculty-attendance__foot-note flex items-center gap-2 text-[0.8125rem]">
                                <FiCalendar aria-hidden="true" />
                                {canEdit
                                    ? "Type 1 for Present, 0 for Absent, Backspace to clear. Press Enter/Arrows to navigate. Click 'Record Attendance' to save in bulk."
                                    : "Pick a quarter to edit attendance — or use Create Attendance to open a day."}
                            </p>
                        </div>
                    </div>

                    {/* Floating sticky bar for unsaved changes */}
                    {canEdit && unsavedCount > 0 && (
                        <div className="fixed bottom-6 right-6 z-40 flex items-center gap-3 rounded-[var(--radius-md,10px)] border border-[var(--border-subtle,#e4e9e6)] bg-white/95 p-3 shadow-[var(--shadow-lg)] backdrop-blur-md">
                            <div className="flex items-center gap-2">
                                <span className="inline-flex h-2.5 w-2.5 rounded-full bg-emerald-500 animate-pulse" />
                                <span className="text-xs font-semibold text-gray-800">
                                    <strong className="font-bold text-emerald-700">{unsavedCount}</strong> unsaved attendance change{unsavedCount === 1 ? "" : "s"} across {dirtyDates.length} day{dirtyDates.length === 1 ? "" : "s"}
                                </span>
                            </div>
                            <div className="flex items-center gap-2">
                                <button
                                    type="button"
                                    onClick={handleDiscardChanges}
                                    disabled={savingBulk}
                                    className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[var(--border-control,#c2cdc6)] bg-white px-2.5 py-1 text-xs font-semibold text-gray-700 transition hover:bg-[var(--surface-subtle)] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50"
                                >
                                    <FiRotateCcw className="text-xs" />
                                    Discard
                                </button>
                                <button
                                    type="button"
                                    onClick={handleBulkSaveAttendance}
                                    disabled={savingBulk || unsavedCount === 0 || !canEdit}
                                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-[var(--radius-sm,6px)] bg-[var(--primary,#0d432b)] px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-[var(--primary-hover,#093220)] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50"
                                >
                                    <FiSave className="text-xs" />
                                    {savingBulk ? "Recording..." : `Record Attendance (${unsavedCount})`}
                                </button>
                            </div>
                        </div>
                    )}

                    {/* ==================== Create-attendance dialog ==================== */}
                    {/* A day with no records has no column, and a column is the only
                        way to mark a student — so this dialog is how a brand-new
                        day is opened. It writes nothing on its own. */}
                    <ModalDialog
                        open={createOpen}
                        onClose={closeCreateDialog}
                        labelledById="faculty-attendance-create-title"
                        scrollable
                        maxWidth="max-w-[30rem]"
                        className="faculty-attendance__modal-panel w-full rounded-[var(--radius-lg,14px)] border border-[var(--border-subtle,#e4e9e6)] bg-white shadow-[var(--shadow-xl)]"
                        restoreFocusRef={createTriggerRef}
                    >
                        <form className="flex h-full max-h-[calc(90dvh-2.5rem)] flex-col" onSubmit={handleCreateAttendance} noValidate>
                            <header className="faculty-attendance__modal-header shrink-0 flex items-start justify-between gap-4 bg-[var(--surface-tint)] p-6 pb-4">
                                <div className="min-w-0">
                                    <span className="faculty-attendance__modal-eyebrow text-[0.625rem] font-bold uppercase tracking-[0.08em]">
                                        New record
                                    </span>
                                    <h3 id="faculty-attendance-create-title" className="faculty-attendance__modal-title mt-0.5 text-xl font-bold">
                                        Create Attendance
                                    </h3>
                                    <p className="faculty-attendance__modal-subtitle mt-1 text-[0.8125rem]">
                                        Open a day for a subject, then mark each student present or absent.
                                    </p>
                                </div>
                                <button
                                    type="button"
                                    className="faculty-attendance__modal-close grid h-9 w-9 shrink-0 place-items-center rounded-full text-lg cursor-pointer text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900"
                                    onClick={closeCreateDialog}
                                    aria-label="Close dialog"
                                >
                                    <FiX aria-hidden="true" />
                                </button>
                            </header>

                            <div className="min-h-0 flex-1 overflow-y-auto p-6">
                                <div className="flex flex-col gap-1.5">
                                    <label
                                        htmlFor="attendance-create-subject"
                                        className="faculty-attendance__form-label text-[0.8125rem] font-semibold"
                                    >
                                        Subject
                                    </label>
                                    <select
                                        id="attendance-create-subject"
                                        className="faculty-attendance__form-input w-full cursor-pointer rounded-lg px-3 py-2.5 text-sm"
                                        autoFocus
                                        value={createForm.classSubjectId ?? ""}
                                        onChange={(event) =>
                                            setCreateForm((prev) => ({
                                                ...prev,
                                                classSubjectId: event.target.value ? Number(event.target.value) : null,
                                            }))
                                        }
                                    >
                                        {subjects.length === 0 && <option value="">No subjects assigned</option>}
                                        {subjects.map((subject) => (
                                            <option key={subject.classSubjectId} value={subject.classSubjectId}>
                                                {subject.subjectName} · Grade {subject.classGradeLevel} {subject.classSection}
                                            </option>
                                        ))}
                                    </select>
                                </div>

                                <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
                                    <div className="flex flex-col gap-1.5">
                                        <label
                                            htmlFor="attendance-create-date"
                                            className="faculty-attendance__form-label text-[0.8125rem] font-semibold"
                                        >
                                            Date
                                        </label>
                                        <input
                                            id="attendance-create-date"
                                            type="date"
                                            className="faculty-attendance__form-input w-full rounded-lg px-3 py-2.5 text-sm"
                                            value={createForm.date}
                                            max={toDateInputValue(new Date())}
                                            onChange={(event) =>
                                                setCreateForm((prev) => ({ ...prev, date: event.target.value }))
                                            }
                                        />
                                    </div>

                                    <div className="flex flex-col gap-1.5">
                                        <label
                                            htmlFor="attendance-create-quarter"
                                            className="faculty-attendance__form-label text-[0.8125rem] font-semibold"
                                        >
                                            Quarter
                                        </label>
                                        <select
                                            id="attendance-create-quarter"
                                            className="faculty-attendance__form-input w-full cursor-pointer rounded-lg px-3 py-2.5 text-sm"
                                            value={createForm.quarter}
                                            onChange={(event) =>
                                                setCreateForm((prev) => ({ ...prev, quarter: Number(event.target.value) }))
                                            }
                                        >
                                            {quarters
                                                .filter((quarter) => quarter >= currentQuarter)
                                                .map((quarter) => (
                                                    <option key={quarter} value={quarter}>
                                                        Quarter {quarter}
                                                    </option>
                                                ))}
                                        </select>
                                    </div>
                                </div>

                                {createError && (
                                    <p className="faculty-attendance__form-error mt-3 text-[0.8125rem]" role="alert">
                                        {createError}
                                    </p>
                                )}

                                <p className="faculty-attendance__form-note mt-4 text-[0.8125rem]">
                                    Nothing is saved yet: the day is added as a new column. Mark students there — or use
                                    the ✓ in its header to mark the whole class present at once.
                                </p>
                            </div>

                            <div className="faculty-attendance__form-footer shrink-0 flex items-center justify-end gap-2 bg-[var(--surface-tint)] p-4 px-6">
                                <button
                                    type="button"
                                    className="faculty-attendance__form-cancel inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3.5 py-2 text-[0.8125rem] font-bold"
                                    onClick={closeCreateDialog}
                                >
                                    Cancel
                                </button>
                                <button
                                    type="submit"
                                    className="faculty-attendance__form-submit inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3.5 py-2 text-[0.8125rem] font-bold"
                                    disabled={subjects.length === 0 || createChecking}
                                >
                                    <FiPlus aria-hidden="true" />
                                    {createChecking ? "Checking…" : "Create"}
                                </button>
                            </div>
                        </form>
                    </ModalDialog>

                    {/* ==================== Request Amendment Modal ==================== */}
                    {amendmentTarget && selectedSubject && quarterFilter !== ALL_QUARTERS && (
                        <RequestAmendmentModal
                            isOpen={Boolean(amendmentTarget)}
                            onClose={() => setAmendmentTarget(null)}
                            onSuccess={() => {
                                setAmendmentTarget(null);
                                refreshAmendments();
                            }}
                            recordType="attendance"
                            studentId={amendmentTarget.student.studentId}
                            studentName={formatStudentName(amendmentTarget.student)}
                            studentLrn={amendmentTarget.student.studentLrn}
                            enrollmentId={amendmentTarget.student.enrollmentId}
                            classSubjectId={selectedSubject.classSubjectId}
                            subjectName={selectedSubject.subjectName}
                            classroomId={selectedSubject.classId}
                            classSection={selectedSubject.classSection}
                            quarter={Number(quarterFilter)}
                            currentValueDisplay={
                                amendmentTarget.currentStatus
                                    ? `${amendmentTarget.date}: ${amendmentTarget.currentStatus}`
                                    : `${amendmentTarget.date}: Not recorded`
                            }
                            proposedValueLabel="Proposed Attendance Status"
                            proposedValuePlaceholder="e.g. Present (or Excused)"
                        />
                    )}
                </>
        </PageShell>
    );
}
