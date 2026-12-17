import { useEffect, useRef, useState } from "react";
import {
    FiAlertCircle,
    FiAlertTriangle,
    FiCheck,
    FiCheckCircle,
    FiChevronDown,
    FiInfo,
    FiRefreshCw,
    FiSave,
} from "react-icons/fi";

import { useUser } from "../../hooks/useUser";
import { invalidateSchoolInfoCache } from "../../hooks/useSchoolInfo";
import { notifyAcademicSettingsUpdated } from "../../hooks/useAcademicSettings";
import { getAPICall, patchAPICall, putAPICall } from "../../api/api.js";
import { ConfirmDialog } from "../../components/ConfirmDialog";
import SchoolLogoUploader from "../../components/SchoolLogoUploader";
import SignaturePad from "../../components/SignaturePad";
import { PageHeader, PageSection, PageShell } from "../../components/PageLayout";

import type { SchoolInfoProps } from "../../constant/schoolInfo.js";
import type { GradeWeights } from "../../constant/gradingWeights.js";
import type { SchoolYear } from "../../constant/schoolYear.js";

import "../../style/adminSettings.css";

// ==================== Admin Settings ====================
// All four sections are wired to the backend:
//   • School Information → GET/PATCH /school-info
//   • Academic Year      → GET/PATCH /academic-settings + PATCH /schoolYear/:id/activate
//   • Grading Weights    → GET/PATCH /grading-weight-defaults
//   • Login Credentials  → PUT /users/:id

interface AcademicSettingsData {
    id: number;
    currentQuarter: number;
    numQuarters: number;
    enrollmentOpen: boolean | number;
    submissionsLocked: boolean | number;
}


export default function AdminSettings() {
    const { user } = useUser();

    const [savedSection, setSavedSection] = useState<string | null>(null);
    const [credentialError, setCredentialError] = useState<string | null>(null);
    const [submitting, setSubmitting] = useState(false);
    const savedTimer = useRef<number | null>(null);

    /* ==================== School Information ==================== */
    const [schoolLoading, setSchoolLoading] = useState(true);
    const [schoolSaving, setSchoolSaving] = useState(false);
    const [schoolError, setSchoolError] = useState<string | null>(null);
    const [schoolForm, setSchoolForm] = useState({
        schoolId: "",
        name: "",
        district: "",
        division: "",
        region: "",
        principal: "",
        address: ""
    });

    useEffect(() => {
        let cancelled = false;
        async function loadSchoolInfo() {
            try {
                const response = await getAPICall<SchoolInfoProps>("/school-info", { toast: false });
                if (cancelled || !response.data) return;
                const info = response.data;
                setSchoolForm({
                    schoolId: String(info.schoolId),
                    name: info.name ?? "",
                    district: info.district ?? "",
                    division: info.division ?? "",
                    region: info.region ?? "",
                    principal: info.principal ?? "",
                    address: info.address ?? ""
                });
            } catch {
                // Error toast is handled by the axios interceptor in api.ts
            } finally {
                if (!cancelled) setSchoolLoading(false);
            }
        }
        loadSchoolInfo();
        return () => { cancelled = true; };
    }, []);

    function handleSchoolChange(event: React.ChangeEvent<HTMLInputElement>) {
        const { name, value } = event.currentTarget;
        setSchoolForm((prev) => ({ ...prev, [name]: value }));
    }

    async function handleSaveSchool(event: React.FormEvent<HTMLFormElement>) {
        event.preventDefault();
        const { schoolId, name, district, division, region } = schoolForm;
        if (!schoolId.trim() || Number.isNaN(Number(schoolId)) || Number(schoolId) <= 0) {
            setSchoolError("School ID must be a valid number.");
            return;
        }
        if (!name.trim() || !district.trim() || !division.trim() || !region.trim()) {
            setSchoolError("All fields are required.");
            return;
        }

        setSchoolError(null);
        setSchoolSaving(true);
        try {
            await patchAPICall("/school-info", {
                schoolId: Number(schoolId),
                name: name.trim(),
                district: district.trim(),
                division: division.trim(),
                region: region.trim(),
                principal: schoolForm.principal.trim() || null,
                address: schoolForm.address.trim() || null
            });
            // Refresh the sidebar/header school name immediately.
            invalidateSchoolInfoCache();
            window.dispatchEvent(new Event("school-info-updated"));
            handleSave("school");
        } catch {
            // Error toast is handled by the axios interceptor in api.ts
        } finally {
            setSchoolSaving(false);
        }
    }

    /* ==================== Grading Weights ==================== */
    const [weightsLoading, setWeightsLoading] = useState(true);
    const [weightsSaving, setWeightsSaving] = useState(false);
    const [weightsError, setWeightsError] = useState<string | null>(null);
    const [weightsForm, setWeightsForm] = useState<Record<keyof GradeWeights, string>>({
        writtenWorkWeight: "",
        performanceTaskWeight: "",
        quarterlyAssessmentWeight: "",
        attendanceWeight: ""
    });

    useEffect(() => {
        let cancelled = false;
        async function loadWeights() {
            try {
                const response = await getAPICall<GradeWeights>("/grading-weight-defaults", { toast: false });
                if (cancelled || !response.data) return;
                const weights = response.data;
                setWeightsForm({
                    writtenWorkWeight: String(weights.writtenWorkWeight),
                    performanceTaskWeight: String(weights.performanceTaskWeight),
                    quarterlyAssessmentWeight: String(weights.quarterlyAssessmentWeight),
                    attendanceWeight: String(weights.attendanceWeight)
                });
            } catch {
                // Error toast is handled by the axios interceptor in api.ts
            } finally {
                if (!cancelled) setWeightsLoading(false);
            }
        }
        loadWeights();
        return () => { cancelled = true; };
    }, []);

    function handleWeightsChange(event: React.ChangeEvent<HTMLInputElement>) {
        const { name, value } = event.currentTarget;
        setWeightsForm((prev) => ({ ...prev, [name]: value }));
    }

    function weightValue(key: keyof GradeWeights): number {
        const raw = weightsForm[key].trim();
        if (raw === "") return Number.NaN;
        return Number(raw);
    }

    function weightDisplay(key: keyof GradeWeights): string {
        const value = weightValue(key);
        return Number.isNaN(value) ? "—" : String(Math.round(value * 100) / 100);
    }

    function barWidth(key: keyof GradeWeights): number {
        const value = weightValue(key);
        return Number.isNaN(value) ? 0 : Math.min(100, Math.max(0, value));
    }

    const weightsTotal = (() => {
        const keys: (keyof GradeWeights)[] = [
            "writtenWorkWeight",
            "performanceTaskWeight",
            "quarterlyAssessmentWeight",
            "attendanceWeight"
        ];
        let sum = 0;
        for (const key of keys) {
            const value = weightValue(key);
            if (Number.isNaN(value)) return Number.NaN;
            sum += value;
        }
        return sum;
    })();

    async function handleSaveWeights(event: React.FormEvent<HTMLFormElement>) {
        event.preventDefault();

        const keys: (keyof GradeWeights)[] = [
            "writtenWorkWeight",
            "performanceTaskWeight",
            "quarterlyAssessmentWeight",
            "attendanceWeight"
        ];
        const values = keys.map((key) => weightValue(key));

        if (values.some(Number.isNaN)) {
            setWeightsError("All weight fields must be numbers.");
            return;
        }
        if (values.some((value) => value < 0)) {
            setWeightsError("All weights must be 0 or greater.");
            return;
        }
        const total = values.reduce((sum, value) => sum + value, 0);
        if (Math.abs(total - 100) > 0.001) {
            setWeightsError(`Weights total ${Math.round(total * 100) / 100}, but they must total exactly 100.`);
            return;
        }

        setWeightsError(null);
        setWeightsSaving(true);
        try {
            await patchAPICall("/grading-weight-defaults", {
                writtenWorkWeight: weightValue("writtenWorkWeight"),
                performanceTaskWeight: weightValue("performanceTaskWeight"),
                quarterlyAssessmentWeight: weightValue("quarterlyAssessmentWeight"),
                attendanceWeight: weightValue("attendanceWeight")
            });
            handleSave("weights");
        } catch {
            // Error toast is handled by the axios interceptor in api.ts
        } finally {
            setWeightsSaving(false);
        }
    }

    /* ==================== Academic Year ==================== */
    const [academicLoading, setAcademicLoading] = useState(true);
    const [academicSaving, setAcademicSaving] = useState(false);
    const [academicError, setAcademicError] = useState<string | null>(null);
    // NOTE: the form deliberately does NOT carry `currentQuarter`. This panel
    // has no quarter field — advancement belongs to the Submission Tracker — and
    // echoing a loaded quarter back on every unrelated save would silently
    // rewind the quarter if it had been advanced in another tab in the meantime.
    const [academicForm, setAcademicForm] = useState({
        enrollmentOpen: true,
        submissionsLocked: false
    });
    interface GradingImpactSummary {
        schoolYearId: number;
        status: string;
        numQuarters: number;
        currentQuarter: number;
        enrollmentsCount: number;
        recordedGradesCount: number;
        quarter4Counts: Record<string, number>;
        hasQuarter4Data: boolean;
    }

    const [numQuarters, setNumQuarters] = useState(4);
    const [numQuartersSaving, setNumQuartersSaving] = useState(false);
    const [q4Warning, setQ4Warning] = useState<Record<string, number> | null>(null);
    const [pendingPeriodChange, setPendingPeriodChange] = useState<{
        targetNumQuarters: number;
        schoolYearId: number;
        impact: GradingImpactSummary;
    } | null>(null);
    const [schoolYears, setSchoolYears] = useState<SchoolYear[]>([]);
    const [selectedSchoolYearId, setSelectedSchoolYearId] = useState("");
    // The school year that was active when the page loaded — used to sync
    // the dropdown after activation succeeds.
    const [, setInitialActiveSchoolYearId] = useState("");

    useEffect(() => {
        let cancelled = false;
        async function loadAcademicSettings() {
            try {
                const [settingsResponse, yearsResponse] = await Promise.all([
                    getAPICall<AcademicSettingsData>("/academic-settings", { toast: false }),
                    getAPICall<SchoolYear[]>("/schoolYear", { toast: false })
                ]);
                if (cancelled) return;

                const settings = settingsResponse.data;
                if (settings) {
                    setAcademicForm({
                        enrollmentOpen: Boolean(settings.enrollmentOpen),
                        submissionsLocked: Boolean(settings.submissionsLocked)
                    });
                    setNumQuarters(settings.numQuarters ?? 4);
                }

                const years = yearsResponse.data ?? [];
                setSchoolYears(years);
                const active = years.find((sy) => Boolean(sy.isActive));
                const initialYear = active ?? years[0] ?? null;
                const initialId = initialYear ? String(initialYear.id) : "";
                setSelectedSchoolYearId(initialId);
                setInitialActiveSchoolYearId(initialId);
                if (typeof initialYear?.numQuarters === "number") {
                    setNumQuarters(initialYear.numQuarters);
                }
            } catch {
                // Error toast is handled by the axios interceptor in api.ts
            } finally {
                if (!cancelled) setAcademicLoading(false);
            }
        }
        loadAcademicSettings();
        return () => { cancelled = true; };
    }, []);

    const selectedSchoolYear = schoolYears.find((sy) => String(sy.id) === selectedSchoolYearId) ?? null;

    function handleSelectSchoolYear(nextId: string) {
        setSelectedSchoolYearId(nextId);
        setQ4Warning(null);
        setPendingPeriodChange(null);
        const match = schoolYears.find((sy) => String(sy.id) === nextId);
        if (typeof match?.numQuarters === "number") {
            setNumQuarters(match.numQuarters);
        }
    }

    // ============ School-year completion (gates faculty role changes) ============
    // PATCH /schoolYear/:id/status is the OFFICIAL completion switch (plan §7).
    // While the governing year is not 'completed' every faculty role change is
    // refused server-side with 409; this control is what an admin uses to let
    // the school year roll over.
    const [schoolYearStatusSaving, setSchoolYearStatusSaving] = useState(false);
    const [confirmCompleteOpen, setConfirmCompleteOpen] = useState(false);

    async function handleToggleSchoolYearStatus(target: SchoolYear) {
        if (schoolYearStatusSaving || !target) return;
        const nextStatus = target.status === "completed" ? "ongoing" : "completed";
        setSchoolYearStatusSaving(true);
        try {
            const response = await patchAPICall<{ status: string }, SchoolYear[]>(
                `/schoolYear/${target.id}/status`,
                { status: nextStatus },
                { toast: true }
            );
            const refreshed = response.data;
            if (refreshed) {
                setSchoolYears(refreshed);
            }
            setConfirmCompleteOpen(false);
        } catch {
            // Error toast is handled by the axios interceptor in api.ts
        } finally {
            setSchoolYearStatusSaving(false);
        }
    }

    const selectedYearCompleted = selectedSchoolYear?.status === "completed";

    // ============ School-year activation ============
    const [activatingSchoolYear, setActivatingSchoolYear] = useState(false);
    const [confirmActivateOpen, setConfirmActivateOpen] = useState(false);

    async function handleActivateSchoolYear(targetId: string | number) {
        if (activatingSchoolYear || !targetId) return;
        setActivatingSchoolYear(true);
        try {
            const response = await patchAPICall<object, SchoolYear[]>(
                `/schoolYear/${targetId}/activate`,
                {},
                { toast: true }
            );
            const refreshed = response.data;
            if (refreshed) {
                setSchoolYears(refreshed);
                const active = refreshed.find((sy) => Boolean(sy.isActive));
                setInitialActiveSchoolYearId(active ? String(active.id) : String(targetId));
                if (active && typeof active.numQuarters === "number" && String(active.id) === selectedSchoolYearId) {
                    setNumQuarters(active.numQuarters);
                }
            }
            notifyAcademicSettingsUpdated();
            setConfirmActivateOpen(false);
        } catch {
            // Error toast handled by axios interceptor in api.ts
        } finally {
            setActivatingSchoolYear(false);
        }
    }

    function handleAcademicChange(event: React.ChangeEvent<HTMLSelectElement>) {
        const { name, value } = event.currentTarget;
        if (name === "enrollmentOpen") {
            setAcademicForm((prev) => ({ ...prev, enrollmentOpen: value === "open" }));
        } else if (name === "submissionsLocked") {
            setAcademicForm((prev) => ({ ...prev, submissionsLocked: value === "locked" }));
        }
    }

    async function handleSaveAcademic(event: React.FormEvent<HTMLFormElement>) {
        event.preventDefault();
        setAcademicError(null);
        setAcademicSaving(true);
        try {
            // Only the settings this panel actually edits. `currentQuarter` is
            // intentionally omitted so this save can never move the quarter.
            await patchAPICall("/academic-settings", {
                enrollmentOpen: academicForm.enrollmentOpen ? 1 : 0,
                submissionsLocked: academicForm.submissionsLocked ? 1 : 0
            });

            // Always activate the chosen school year — ensures the database
            // reflects the selection even if no year was previously active
            // or the user didn't change the dropdown.
            if (selectedSchoolYearId) {
                const response = await patchAPICall<object, SchoolYear[]>(
                    `/schoolYear/${selectedSchoolYearId}/activate`,
                    {},
                    { toast: false }
                );
                const refreshed = response.data;
                if (refreshed) {
                    setSchoolYears(refreshed);
                    const active = refreshed.find((sy) => Boolean(sy.isActive));
                    setInitialActiveSchoolYearId(active ? String(active.id) : selectedSchoolYearId);
                }
                notifyAcademicSettingsUpdated();
            }

            handleSave("academic");
        } catch {
            // Error toast is handled by the axios interceptor in api.ts
        } finally {
            setAcademicSaving(false);
        }
    }

    async function handleSaveNumQuarters(newNum: number, confirmForce?: boolean) {
        if (selectedYearCompleted) return;
        const effectiveCurrent = typeof selectedSchoolYear?.numQuarters === "number"
            ? selectedSchoolYear.numQuarters
            : numQuarters;
        if (newNum === effectiveCurrent && !confirmForce) return;

        setNumQuartersSaving(true);
        setQ4Warning(null);
        if (confirmForce) {
            setPendingPeriodChange(null);
        }

        try {
            if (selectedSchoolYear) {
                if (!confirmForce) {
                    const impactResponse = await getAPICall<GradingImpactSummary>(
                        `/schoolYear/${selectedSchoolYear.id}/grading-impact`,
                        { toast: false }
                    );
                    const impact = impactResponse.data;
                    const needsConfirmation = impact && (
                        (newNum === 3 && impact.hasQuarter4Data) ||
                        impact.enrollmentsCount > 0 ||
                        impact.recordedGradesCount > 0
                    );
                    if (needsConfirmation && impact) {
                        setPendingPeriodChange({
                            targetNumQuarters: newNum,
                            schoolYearId: selectedSchoolYear.id,
                            impact,
                        });
                        return;
                    }
                }

                const response = await patchAPICall<
                    { numQuarters: number; confirmForce?: boolean },
                    {
                        settings?: AcademicSettingsData & { quarter4Warning?: Record<string, number> };
                        schoolYears?: SchoolYear[];
                        quarter4Warning?: Record<string, number>;
                    }
                >(
                    `/schoolYear/${selectedSchoolYear.id}/academic-config`,
                    { numQuarters: newNum, ...(confirmForce ? { confirmForce: true } : {}) },
                    { toast: true }
                );

                const warning = response.data?.quarter4Warning ?? response.data?.settings?.quarter4Warning;
                if (warning) {
                    setQ4Warning(warning);
                    return;
                }

                if (response.data?.schoolYears) {
                    setSchoolYears(response.data.schoolYears);
                } else {
                    setSchoolYears((prev) =>
                        prev.map((sy) => (sy.id === selectedSchoolYear.id ? { ...sy, numQuarters: newNum } : sy))
                    );
                }
                setNumQuarters(newNum);
                setPendingPeriodChange(null);
                notifyAcademicSettingsUpdated();
                handleSave("academic");
                return;
            }

            const response = await patchAPICall<
                { numQuarters: number; confirmForce?: boolean },
                AcademicSettingsData & { quarter4Warning?: Record<string, number> }
            >(
                "/academic-settings",
                { numQuarters: newNum, ...(confirmForce ? { confirmForce: true } : {}) },
                { toast: false }
            );

            // If backend returns a Q4 warning, show confirmation dialog
            if (response.data?.quarter4Warning) {
                setQ4Warning(response.data.quarter4Warning);
                return;
            }

            setNumQuarters(newNum);
            notifyAcademicSettingsUpdated();
            handleSave("academic");
        } catch {
            // Error toast is handled by the axios interceptor in api.ts
        } finally {
            setNumQuartersSaving(false);
        }
    }

    function handleSave(section: string) {
        if (savedTimer.current !== null) {
            window.clearTimeout(savedTimer.current);
        }
        setSavedSection(section);
        savedTimer.current = window.setTimeout(() => setSavedSection(null), 2000);
    }

    async function handleSaveCredentials(event: React.FormEvent<HTMLFormElement>) {
        event.preventDefault();
        // Capture the form element before any await — event.currentTarget is
        // nulled by React once the handler yields, so it can't be used after.
        const form = event.currentTarget;
        const formData = new FormData(form);
        const currentPassword = String(formData.get("settings-current-password") ?? "");
        const newPassword = String(formData.get("settings-new-password") ?? "");
        const confirmPassword = String(formData.get("settings-confirm-password") ?? "");

        if (newPassword !== confirmPassword) {
            setCredentialError("New password and confirmation do not match.");
            return;
        }
        if (newPassword.length < 8) {
            setCredentialError("New password must be at least 8 characters long.");
            return;
        }
        if (!user?.id) {
            setCredentialError("Account information is still loading. Please try again.");
            return;
        }

        setCredentialError(null);
        setSubmitting(true);
        try {
            // Existing endpoint: verifies currentPassword before applying the change.
            // The body uses `password` (the endpoint's field name), not `newPassword`.
            // The user stays signed in after a successful password change.
            await putAPICall(`/users/${user.id}`, { currentPassword, password: newPassword });
            form.reset();
            handleSave("credentials");
        } catch {
            // Error toast is handled by the axios interceptor in api.ts
        } finally {
            setSubmitting(false);
        }
    }

    return (
        <PageShell className="settings">
            {/* ==================== Header ==================== */}
            <PageHeader
                title="School Settings"
                description="Manage school information, the academic year, and grading defaults."
                meta={selectedSchoolYear ? `SY ${selectedSchoolYear.startYear}–${selectedSchoolYear.endYear}` : "SY —"}
            />

            {/* ==================== School Information ==================== */}
            <PageSection
                className="settings__card"
                title="School Information"
                description="Official details shown on reports, forms, and the sidebar."
                flush
            >
                <form className="grid grid-cols-1 gap-4 p-5 sm:grid-cols-2" onSubmit={handleSaveSchool}>
                    <div className="settings__field flex flex-col gap-1.5">
                        <label htmlFor="settings-school-id" className="settings__field-label text-[0.6875rem] font-bold uppercase tracking-[0.08em]">School ID</label>
                        <input
                            id="settings-school-id"
                            name="schoolId"
                            type="text"
                            inputMode="numeric"
                            className="settings__input w-full rounded-lg px-3 py-2.5 text-sm"
                            value={schoolForm.schoolId}
                            onChange={handleSchoolChange}
                            disabled={schoolLoading}
                        />
                    </div>
                    <div className="settings__field flex flex-col gap-1.5">
                        <label htmlFor="settings-school-name" className="settings__field-label text-[0.6875rem] font-bold uppercase tracking-[0.08em]">School Name</label>
                        <input
                            id="settings-school-name"
                            name="name"
                            type="text"
                            className="settings__input w-full rounded-lg px-3 py-2.5 text-sm"
                            value={schoolForm.name}
                            onChange={handleSchoolChange}
                            disabled={schoolLoading}
                        />
                    </div>
                    <div className="settings__field flex flex-col gap-1.5">
                        <label htmlFor="settings-district" className="settings__field-label text-[0.6875rem] font-bold uppercase tracking-[0.08em]">District</label>
                        <input
                            id="settings-district"
                            name="district"
                            type="text"
                            className="settings__input w-full rounded-lg px-3 py-2.5 text-sm"
                            value={schoolForm.district}
                            onChange={handleSchoolChange}
                            disabled={schoolLoading}
                        />
                    </div>
                    <div className="settings__field flex flex-col gap-1.5">
                        <label htmlFor="settings-division" className="settings__field-label text-[0.6875rem] font-bold uppercase tracking-[0.08em]">Division</label>
                        <input
                            id="settings-division"
                            name="division"
                            type="text"
                            className="settings__input w-full rounded-lg px-3 py-2.5 text-sm"
                            value={schoolForm.division}
                            onChange={handleSchoolChange}
                            disabled={schoolLoading}
                        />
                    </div>
                    <div className="settings__field flex flex-col gap-1.5">
                        <label htmlFor="settings-region" className="settings__field-label text-[0.6875rem] font-bold uppercase tracking-[0.08em]">Region</label>
                        <input
                            id="settings-region"
                            name="region"
                            type="text"
                            className="settings__input w-full rounded-lg px-3 py-2.5 text-sm"
                            value={schoolForm.region}
                            onChange={handleSchoolChange}
                            disabled={schoolLoading}
                        />
                    </div>
                    <div className="settings__field flex flex-col gap-1.5">
                        <label htmlFor="settings-principal" className="settings__field-label text-[0.6875rem] font-bold uppercase tracking-[0.08em]">Principal</label>
                        <input
                            id="settings-principal"
                            name="principal"
                            type="text"
                            className="settings__input w-full rounded-lg px-3 py-2.5 text-sm"
                            value={schoolForm.principal}
                            onChange={handleSchoolChange}
                            disabled={schoolLoading}
                        />
                    </div>
                    <div className="settings__field flex flex-col gap-1.5">
                        <label htmlFor="settings-address" className="settings__field-label text-[0.6875rem] font-bold uppercase tracking-[0.08em]">Address</label>
                        <input
                            id="settings-address"
                            name="address"
                            type="text"
                            className="settings__input w-full rounded-lg px-3 py-2.5 text-sm"
                            value={schoolForm.address}
                            onChange={handleSchoolChange}
                            disabled={schoolLoading}
                        />
                    </div>

                    <footer className="settings__footer col-span-full mt-2 flex flex-wrap items-center justify-between gap-3 pt-5">
                        <div className="min-w-0">
                            {schoolError ? (
                                <p className="settings__error flex items-center gap-2 text-[0.8125rem] font-semibold" role="alert">
                                    <FiInfo className="shrink-0" aria-hidden="true" />
                                    {schoolError}
                                </p>
                            ) : (
                                <p className="settings__note flex items-center gap-2 text-[0.8125rem]">
                                    <FiInfo className="settings__note-icon" aria-hidden="true" />
                                    Changes are saved to the database.
                                </p>
                            )}
                        </div>
                        <div className="flex items-center gap-3">
                            {savedSection === "school" && (
                                <span className="settings__saved inline-flex items-center gap-1.5 text-[0.8125rem] font-semibold">
                                    <FiCheck aria-hidden="true" />
                                    Changes saved
                                </span>
                            )}
                            <button
                                type="submit"
                                disabled={schoolLoading || schoolSaving}
                                className="settings__btn inline-flex items-center gap-1.5 rounded-lg px-4 py-2.5 text-[0.8125rem] font-semibold disabled:cursor-not-allowed disabled:opacity-60"
                            >
                                <FiSave aria-hidden="true" />
                                {schoolSaving ? "Saving…" : "Save Changes"}
                            </button>
                        </div>
                    </footer>
                </form>

                {/* School logo — uploaded image stored in the database. */}
                <SchoolLogoUploader />

                {/* Authorized signature — drawn on a canvas, stored in the database. */}
                <SignaturePad />
            </PageSection>

            {/* ==================== Academic Period ==================== */}
            <PageSection
                className="settings__card"
                title="Academic Period"
                description="Configure the number of grading quarters independently for each school year."
            >
                <div>
                    {schoolYears.length > 0 && (
                        <div className="mb-4 flex flex-col gap-1.5 sm:max-w-xs">
                            <label htmlFor="settings-period-school-year" className="settings__field-label text-[0.6875rem] font-bold uppercase tracking-[0.08em]">
                                Target School Year
                            </label>
                            <select
                                id="settings-period-school-year"
                                className="settings__select w-full rounded-lg px-3 py-2 text-sm"
                                value={selectedSchoolYearId}
                                onChange={(event) => handleSelectSchoolYear(event.target.value)}
                                disabled={academicLoading || numQuartersSaving}
                            >
                                {schoolYears.map((sy) => (
                                    <option key={sy.id} value={sy.id}>
                                        SY {sy.startYear}–{sy.endYear}
                                        {sy.isActive ? " (Active)" : ""}
                                        {sy.status === "completed" ? " (Completed)" : ""}
                                    </option>
                                ))}
                            </select>
                        </div>
                    )}
                    {selectedYearCompleted && selectedSchoolYear && (
                        <div className="mb-4 rounded-lg bg-amber-50 p-3 text-xs text-amber-800" role="status">
                            <strong>SY {selectedSchoolYear.startYear}–{selectedSchoolYear.endYear}</strong> is marked as <strong>Completed</strong>. Its grading structure is locked so historical student records and averages remain unchanged.
                        </div>
                    )}
                    <p className="settings__field-label mb-3 text-[0.6875rem] font-bold uppercase tracking-[0.08em]">Grading Periods</p>
                    <div className="flex flex-col gap-3">
                        <label className={`settings__radio-label flex items-center gap-3 rounded-lg p-3 ${selectedYearCompleted ? "cursor-not-allowed opacity-70" : "cursor-pointer"} ${numQuarters === 3 ? "settings__radio-label--active bg-[var(--primary-light)]" : "bg-[var(--surface-tint)]"}`}>
                            <input
                                type="radio"
                                name="numQuarters"
                                value={3}
                                checked={numQuarters === 3}
                                onChange={() => {}}
                                onClick={() => handleSaveNumQuarters(3)}
                                disabled={numQuartersSaving || academicLoading || selectedYearCompleted}
                                className="settings__radio"
                            />
                            <div>
                                <span className="text-sm font-semibold">3 Quarters</span>
                                <span className="ml-2 text-[0.75rem] text-[var(--text-muted)]">Quarter 1, Quarter 2, Quarter 3</span>
                            </div>
                        </label>
                        <label className={`settings__radio-label flex items-center gap-3 rounded-lg p-3 ${selectedYearCompleted ? "cursor-not-allowed opacity-70" : "cursor-pointer"} ${numQuarters === 4 ? "settings__radio-label--active bg-[var(--primary-light)]" : "bg-[var(--surface-tint)]"}`}>
                            <input
                                type="radio"
                                name="numQuarters"
                                value={4}
                                checked={numQuarters === 4}
                                onChange={() => {}}
                                onClick={() => handleSaveNumQuarters(4)}
                                disabled={numQuartersSaving || academicLoading || selectedYearCompleted}
                                className="settings__radio"
                            />
                            <div>
                                <span className="text-sm font-semibold">4 Quarters</span>
                                <span className="ml-2 text-[0.75rem] text-[var(--text-muted)]">Quarter 1, Quarter 2, Quarter 3, Quarter 4</span>
                            </div>
                        </label>
                    </div>
                    <p className="mt-3 text-[0.8125rem] text-[var(--text-muted)]">
                        Current configuration{selectedSchoolYear ? ` for SY ${selectedSchoolYear.startYear}–${selectedSchoolYear.endYear}` : ""}: <strong>{numQuarters} Quarters</strong>
                    </p>
                </div>

                {/* Safe Grading-Period Switch Confirmation Dialog */}
                {pendingPeriodChange && (
                    <div className="p-5 pt-0">
                        <div className="rounded-lg bg-amber-50 p-4" role="alert">
                            <p className="mb-2 text-sm font-semibold text-amber-800">
                                Confirm grading structure change ({pendingPeriodChange.impact.numQuarters} → {pendingPeriodChange.targetNumQuarters} Quarters)
                            </p>
                            <p className="mb-2 text-[0.8125rem] text-amber-800">
                                This school year already contains active academic data:
                            </p>
                            <ul className="mb-3 list-inside list-disc text-[0.8125rem] text-amber-700">
                                {pendingPeriodChange.impact.enrollmentsCount > 0 && (
                                    <li>{pendingPeriodChange.impact.enrollmentsCount} student enrollment(s)</li>
                                )}
                                {pendingPeriodChange.impact.recordedGradesCount > 0 && (
                                    <li>{pendingPeriodChange.impact.recordedGradesCount} recorded grade entry/entries</li>
                                )}
                                {pendingPeriodChange.targetNumQuarters === 3 && pendingPeriodChange.impact.quarter4Counts.assessments > 0 && (
                                    <li>{pendingPeriodChange.impact.quarter4Counts.assessments} Quarter 4 assessment(s)</li>
                                )}
                                {pendingPeriodChange.targetNumQuarters === 3 && pendingPeriodChange.impact.quarter4Counts.scores > 0 && (
                                    <li>{pendingPeriodChange.impact.quarter4Counts.scores} Quarter 4 student score(s)</li>
                                )}
                                {pendingPeriodChange.targetNumQuarters === 3 && pendingPeriodChange.impact.quarter4Counts.attendance > 0 && (
                                    <li>{pendingPeriodChange.impact.quarter4Counts.attendance} Quarter 4 attendance record(s)</li>
                                )}
                                {pendingPeriodChange.targetNumQuarters === 3 && pendingPeriodChange.impact.quarter4Counts.dailyAttendance > 0 && (
                                    <li>{pendingPeriodChange.impact.quarter4Counts.dailyAttendance} Quarter 4 daily attendance record(s)</li>
                                )}
                                {pendingPeriodChange.targetNumQuarters === 3 && pendingPeriodChange.impact.quarter4Counts.submissions > 0 && (
                                    <li>{pendingPeriodChange.impact.quarter4Counts.submissions} Quarter 4 submitted record(s)</li>
                                )}
                            </ul>
                            <p className="mb-3 text-[0.8125rem] text-amber-700">
                                Existing student grades and records will be preserved in the database and previous school years will not be affected.
                            </p>
                            <div className="flex gap-2">
                                <button
                                    type="button"
                                    className="settings__btn rounded-lg bg-[var(--primary-dark)] px-4 py-2 text-sm font-semibold text-white hover:bg-[var(--primary-deep)]"
                                    onClick={() => handleSaveNumQuarters(pendingPeriodChange.targetNumQuarters, true)}
                                    disabled={numQuartersSaving}
                                >
                                    {numQuartersSaving ? "Saving…" : `Confirm switch to ${pendingPeriodChange.targetNumQuarters} quarters`}
                                </button>
                                <button
                                    type="button"
                                    className="settings__btn settings__btn--ghost rounded-lg px-4 py-2 text-sm font-semibold"
                                    onClick={() => setPendingPeriodChange(null)}
                                    disabled={numQuartersSaving}
                                >
                                    Cancel
                                </button>
                            </div>
                        </div>
                    </div>
                )}

                {/* Q4 Data Warning Dialog */}
                {q4Warning && (
                    <div className="p-5 pt-0">
                        <div className="rounded-lg bg-amber-50 p-4">
                            <p className="mb-2 text-sm font-semibold text-amber-800">Quarter 4 contains existing data</p>
                            <ul className="mb-3 list-inside list-disc text-[0.8125rem] text-amber-700">
                                {q4Warning.assessments > 0 && <li>{q4Warning.assessments} assessment(s)</li>}
                                {q4Warning.scores > 0 && <li>{q4Warning.scores} student score(s)</li>}
                                {q4Warning.attendance > 0 && <li>{q4Warning.attendance} attendance record(s)</li>}
                                {q4Warning.dailyAttendance > 0 && <li>{q4Warning.dailyAttendance} daily attendance record(s)</li>}
                                {q4Warning.submissions > 0 && <li>{q4Warning.submissions} submitted record(s)</li>}
                            </ul>
                            <p className="mb-3 text-[0.8125rem] text-amber-700">
                                Switching to 3 quarters will hide Quarter 4 from this school year&apos;s views, while preserving all data in the database.
                            </p>
                            <div className="flex gap-2">
                                <button
                                    type="button"
                                    className="settings__btn rounded-lg bg-[var(--primary-dark)] px-4 py-2 text-sm font-semibold text-white hover:bg-[var(--primary-deep)]"
                                    onClick={() => handleSaveNumQuarters(3, true)}
                                    disabled={numQuartersSaving}
                                >
                                    {numQuartersSaving ? "Saving…" : "I understand, switch to 3 quarters"}
                                </button>
                                <button
                                    type="button"
                                    className="settings__btn settings__btn--ghost rounded-lg px-4 py-2 text-sm font-semibold"
                                    onClick={() => setQ4Warning(null)}
                                    disabled={numQuartersSaving}
                                >
                                    Cancel
                                </button>
                            </div>
                        </div>
                    </div>
                )}
            </PageSection>

            {/* ==================== Academic Year ==================== */}
            <PageSection
                className="settings__card"
                title="Academic Year"
                description="Set the active school year and quarter used across the system."
                flush
            >
                <form className="grid grid-cols-1 gap-4 p-5 sm:grid-cols-2 lg:grid-cols-3" onSubmit={handleSaveAcademic}>
                    {schoolYears.length > 0 && !schoolYears.some((sy) => Boolean(sy.isActive)) && (
                        <div className="col-span-full rounded-xl bg-amber-50 p-4 text-sm text-amber-900" role="alert">
                            <div className="flex items-center gap-2 font-bold text-amber-950">
                                <FiAlertTriangle className="shrink-0 text-amber-600 text-lg" aria-hidden="true" />
                                No School Year is Currently Active
                            </div>
                            <p className="mt-1 text-xs text-amber-800">
                                Quarter advancement, student enrollment, and active gradebook submissions require an active school year.
                                Select a school year below and click <strong>"Set as Active"</strong> to restore operational status.
                            </p>
                        </div>
                    )}
                    <div className="settings__field flex flex-col gap-1.5">
                        <label htmlFor="settings-school-year" className="settings__field-label text-[0.6875rem] font-bold uppercase tracking-[0.08em]">School Year</label>
                        <select
                            id="settings-school-year"
                            className="settings__select w-full rounded-lg px-3 py-2.5 text-sm"
                            value={selectedSchoolYearId}
                            onChange={(event) => handleSelectSchoolYear(event.target.value)}
                            disabled={academicLoading}
                        >
                            {schoolYears.length > 0 ? (
                                schoolYears.map((sy) => (
                                    <option key={sy.id} value={sy.id}>
                                        SY {sy.startYear}–{sy.endYear}
                                    </option>
                                ))
                            ) : (
                                <option value="">Loading…</option>
                            )}
                        </select>
                        <div className="mt-1.5 flex flex-wrap items-center gap-2">
                            {selectedSchoolYear?.isActive ? (
                                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-800">
                                    <FiCheckCircle className="text-emerald-600" aria-hidden="true" />
                                    Active Term
                                </span>
                            ) : (
                                <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800">
                                    <FiAlertCircle className="text-amber-600" aria-hidden="true" />
                                    Inactive
                                </span>
                            )}
                            {!selectedSchoolYear?.isActive && selectedSchoolYear && (
                                <button
                                    type="button"
                                    className="cursor-pointer rounded-lg bg-[var(--primary,#1b4d3e)] px-3 py-1.5 text-xs font-bold text-white transition hover:opacity-90 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60"
                                    onClick={() => setConfirmActivateOpen(true)}
                                    disabled={activatingSchoolYear || academicLoading}
                                >
                                    {activatingSchoolYear ? "Activating…" : "Set as Active"}
                                </button>
                            )}
                        </div>
                    </div>
                    <div className="settings__field flex flex-col gap-1.5">
                        <span className="settings__field-label text-[0.6875rem] font-bold uppercase tracking-[0.08em]">School Year Status</span>
                        <div className="flex flex-wrap items-center gap-2">
                            <span
                                className={`settings__status ${selectedYearCompleted ? "settings__status--closed" : "settings__status--open"}`}
                            >
                                <span
                                    className={`settings__status-dot ${selectedYearCompleted ? "settings__status-dot--closed" : ""}`}
                                    aria-hidden="true"
                                />
                                {selectedSchoolYear
                                    ? (selectedYearCompleted ? "Completed" : "Ongoing")
                                    : "—"}
                            </span>
                            <button
                                type="button"
                                className="cursor-pointer rounded-lg border border-[var(--border-control,#c2cdc6)] bg-white px-3 py-2 text-[0.75rem] font-semibold text-[var(--text-dark)] transition hover:border-[var(--border-control-hover,#8a9b90)] hover:bg-[var(--surface-subtle)] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60"
                                onClick={() => {
                                    if (!selectedSchoolYear) return;
                                    if (selectedSchoolYear.status === "completed") {
                                        handleToggleSchoolYearStatus(selectedSchoolYear);
                                    } else {
                                        setConfirmCompleteOpen(true);
                                    }
                                }}
                                disabled={schoolYearStatusSaving || academicLoading || !selectedSchoolYear}
                            >
                                {schoolYearStatusSaving
                                    ? "Saving…"
                                    : selectedYearCompleted
                                        ? "Reopen school year"
                                        : "Complete school year"}
                            </button>
                        </div>
                        <p className="text-[0.75rem] leading-relaxed text-[var(--neutral-text-muted, #6b7280)]">
                            Completing a school year clears all active classroom rosters, marks student enrollments as completed, and unlocks faculty roles for the next term.
                        </p>
                    </div>
                    <div className="settings__field flex flex-col gap-1.5">
                        <label htmlFor="settings-submissions-lock" className="settings__field-label text-[0.6875rem] font-bold uppercase tracking-[0.08em]">Grade Submissions</label>
                        <div
                            className={`settings__status ${academicForm.submissionsLocked ? "settings__status--closed" : "settings__status--open"}`}
                        >
                            <span
                                className={`settings__status-dot ${academicForm.submissionsLocked ? "settings__status-dot--closed" : ""}`}
                                aria-hidden="true"
                            />
                            <select
                                id="settings-submissions-lock"
                                name="submissionsLocked"
                                className="settings__status-select"
                                value={academicForm.submissionsLocked ? "locked" : "unlocked"}
                                onChange={handleAcademicChange}
                                disabled={academicLoading}
                                aria-label="Grade submissions status"
                            >
                                <option value="unlocked">Open — Faculties can submit</option>
                                <option value="locked">Locked — Submissions blocked</option>
                            </select>
                            <FiChevronDown className="settings__status-chevron" aria-hidden="true" />
                        </div>
                    </div>
                    <div className="settings__field flex flex-col gap-1.5">
                        <label htmlFor="settings-enrollment-status" className="settings__field-label text-[0.6875rem] font-bold uppercase tracking-[0.08em]">Enrollment Status</label>
                        <div
                            className={`settings__status ${academicForm.enrollmentOpen ? "settings__status--open" : "settings__status--closed"}`}
                        >
                            <span
                                className={`settings__status-dot ${academicForm.enrollmentOpen ? "" : "settings__status-dot--closed"}`}
                                aria-hidden="true"
                            />
                            <select
                                id="settings-enrollment-status"
                                name="enrollmentOpen"
                                className="settings__status-select"
                                value={academicForm.enrollmentOpen ? "open" : "closed"}
                                onChange={handleAcademicChange}
                                disabled={academicLoading}
                                aria-label="Enrollment status"
                            >
                                <option value="open">Open</option>
                                <option value="closed">Closed</option>
                            </select>
                            <FiChevronDown className="settings__status-chevron" aria-hidden="true" />
                        </div>
                    </div>

                    <footer className="settings__footer col-span-full mt-2 flex flex-wrap items-center justify-between gap-3 pt-5">
                        <div className="min-w-0">
                            {academicError ? (
                                <p className="settings__error flex items-center gap-2 text-[0.8125rem] font-semibold" role="alert">
                                    <FiInfo className="shrink-0" aria-hidden="true" />
                                    {academicError}
                                </p>
                            ) : (
                                <p className="settings__note flex items-center gap-2 text-[0.8125rem]">
                            <FiInfo className="settings__note-icon" aria-hidden="true" />
                            Closing enrollment blocks new enrollments on the Enrollments page. Locking grade submissions prevents faculties from submitting quarterly student records.
                                </p>
                            )}
                        </div>
                        <div className="flex items-center gap-3">
                            {savedSection === "academic" && (
                                <span className="settings__saved inline-flex items-center gap-1.5 text-[0.8125rem] font-semibold">
                                    <FiCheck aria-hidden="true" />
                                    Changes saved
                                </span>
                            )}
                            <button
                                type="submit"
                                disabled={academicLoading || academicSaving}
                                className="settings__btn inline-flex items-center gap-1.5 rounded-lg px-4 py-2.5 text-[0.8125rem] font-semibold disabled:cursor-not-allowed disabled:opacity-60"
                            >
                                <FiSave aria-hidden="true" />
                                {academicSaving ? "Saving…" : "Save Changes"}
                            </button>
                        </div>
                    </footer>
                </form>
            </PageSection>

            {/* ==================== Grading Weights ==================== */}
            <PageSection
                className="settings__card"
                title="Grading Weights"
                description="DepEd DO 8, s. 2015 defaults applied to new class subjects."
                flush
            >
                <form onSubmit={handleSaveWeights}>
                    <div className="grid grid-cols-1 gap-4 p-5 sm:grid-cols-2 lg:grid-cols-4">
                        <div className="settings__field flex flex-col gap-1.5">
                            <label htmlFor="settings-weight-ww" className="settings__field-label text-[0.6875rem] font-bold uppercase tracking-[0.08em]">Written Work</label>
                            <div className="relative">
                                <input
                                    id="settings-weight-ww"
                                    name="writtenWorkWeight"
                                    type="number"
                                    min="0"
                                    max="100"
                                    className="settings__input w-full rounded-lg px-3 py-2.5 pr-10 text-sm"
                                    value={weightsForm.writtenWorkWeight}
                                    onChange={handleWeightsChange}
                                    disabled={weightsLoading}
                                />
                                <span className="settings__suffix pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-sm" aria-hidden="true">%</span>
                            </div>
                        </div>
                        <div className="settings__field flex flex-col gap-1.5">
                            <label htmlFor="settings-weight-pt" className="settings__field-label text-[0.6875rem] font-bold uppercase tracking-[0.08em]">Performance Tasks</label>
                            <div className="relative">
                                <input
                                    id="settings-weight-pt"
                                    name="performanceTaskWeight"
                                    type="number"
                                    min="0"
                                    max="100"
                                    className="settings__input w-full rounded-lg px-3 py-2.5 pr-10 text-sm"
                                    value={weightsForm.performanceTaskWeight}
                                    onChange={handleWeightsChange}
                                    disabled={weightsLoading}
                                />
                                <span className="settings__suffix pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-sm" aria-hidden="true">%</span>
                            </div>
                        </div>
                        <div className="settings__field flex flex-col gap-1.5">
                            <label htmlFor="settings-weight-qa" className="settings__field-label text-[0.6875rem] font-bold uppercase tracking-[0.08em]">Quarterly Assessment</label>
                            <div className="relative">
                                <input
                                    id="settings-weight-qa"
                                    name="quarterlyAssessmentWeight"
                                    type="number"
                                    min="0"
                                    max="100"
                                    className="settings__input w-full rounded-lg px-3 py-2.5 pr-10 text-sm"
                                    value={weightsForm.quarterlyAssessmentWeight}
                                    onChange={handleWeightsChange}
                                    disabled={weightsLoading}
                                />
                                <span className="settings__suffix pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-sm" aria-hidden="true">%</span>
                            </div>
                        </div>
                        <div className="settings__field flex flex-col gap-1.5">
                            <label htmlFor="settings-weight-att" className="settings__field-label text-[0.6875rem] font-bold uppercase tracking-[0.08em]">Attendance</label>
                            <div className="relative">
                                <input
                                    id="settings-weight-att"
                                    name="attendanceWeight"
                                    type="number"
                                    min="0"
                                    max="100"
                                    className="settings__input w-full rounded-lg px-3 py-2.5 pr-10 text-sm"
                                    value={weightsForm.attendanceWeight}
                                    onChange={handleWeightsChange}
                                    disabled={weightsLoading}
                                />
                                <span className="settings__suffix pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-sm" aria-hidden="true">%</span>
                            </div>
                        </div>
                    </div>

                    {/* Distribution bar + total */}
                    <div className="px-5 pb-2">
                        <div className="settings__weights-bar flex h-2.5 w-full overflow-hidden rounded-full" aria-hidden="true">
                            <span className="settings__weights-seg settings__weights-seg--ww block h-full" style={{ width: `${barWidth("writtenWorkWeight")}%` }} />
                            <span className="settings__weights-seg settings__weights-seg--pt block h-full" style={{ width: `${barWidth("performanceTaskWeight")}%` }} />
                            <span className="settings__weights-seg settings__weights-seg--qa block h-full" style={{ width: `${barWidth("quarterlyAssessmentWeight")}%` }} />
                            {barWidth("attendanceWeight") > 0 && (
                                <span className="settings__weights-seg settings__weights-seg--att block h-full" style={{ width: `${barWidth("attendanceWeight")}%` }} />
                            )}
                        </div>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-x-5 gap-y-2 px-5 pb-5 text-[0.75rem] font-semibold">
                        <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
                            <span className="flex items-center gap-1.5 text-[#176B3A]">
                                <span className="settings__legend-dot settings__legend-dot--ww" aria-hidden="true" />
                                Written Work {weightDisplay("writtenWorkWeight")}%
                            </span>
                            <span className="flex items-center gap-1.5 text-[#176B3A]">
                                <span className="settings__legend-dot settings__legend-dot--pt" aria-hidden="true" />
                                Performance Tasks {weightDisplay("performanceTaskWeight")}%
                            </span>
                            <span className="flex items-center gap-1.5 text-[#B45309]">
                                <span className="settings__legend-dot settings__legend-dot--qa" aria-hidden="true" />
                                Quarterly Assessment {weightDisplay("quarterlyAssessmentWeight")}%
                            </span>
                            <span className="flex items-center gap-1.5 text-[#64748B]">
                                <span className="settings__legend-dot settings__legend-dot--off" aria-hidden="true" />
                                Attendance {weightDisplay("attendanceWeight")}%
                            </span>
                        </div>
                        <span
                            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[0.6875rem] font-bold ${
                                Number.isNaN(weightsTotal)
                                    ? "bg-[#FEF2F2] text-[#EF4444]"
                                    : Math.abs(weightsTotal - 100) <= 0.001
                                      ? "bg-[#EAF5EE] text-[#176B3A]"
                                      : "bg-[#FEF3C7] text-[#B45309]"
                            }`}
                        >
                            Total: {Number.isNaN(weightsTotal) ? "—" : Math.round(weightsTotal * 100) / 100}%
                        </span>
                    </div>

                    <footer className="settings__footer flex flex-wrap items-center justify-between gap-3 bg-[var(--surface-tint)] p-5">
                        <div className="min-w-0">
                            {weightsError ? (
                                <p className="settings__error flex items-center gap-2 text-[0.8125rem] font-semibold" role="alert">
                                    <FiInfo className="shrink-0" aria-hidden="true" />
                                    {weightsError}
                                </p>
                            ) : (
                                <p className="settings__note flex items-center gap-2 text-[0.8125rem]">
                                    <FiInfo className="settings__note-icon" aria-hidden="true" />
                                    Defaults apply to class subjects that haven't customized their weights; faculties can override per subject in their gradebook. Weights must total exactly 100.
                                </p>
                            )}
                        </div>
                        <div className="flex items-center gap-3">
                            {savedSection === "weights" && (
                                <span className="settings__saved inline-flex items-center gap-1.5 text-[0.8125rem] font-semibold">
                                    <FiCheck aria-hidden="true" />
                                    Changes saved
                                </span>
                            )}
                            <button
                                type="submit"
                                disabled={weightsLoading || weightsSaving}
                                className="settings__btn inline-flex items-center gap-1.5 rounded-lg px-4 py-2.5 text-[0.8125rem] font-semibold disabled:cursor-not-allowed disabled:opacity-60"
                            >
                                <FiSave aria-hidden="true" />
                                {weightsSaving ? "Saving…" : "Save Changes"}
                            </button>
                        </div>
                    </footer>
                </form>
            </PageSection>

            {/* ==================== Login Credentials ==================== */}
            <PageSection
                className="settings__card"
                title="Login Credentials"
                description="Update the email and password you use to sign in to your admin account."
                flush
            >
                <form onSubmit={handleSaveCredentials}>
                    <div className="grid grid-cols-1 gap-4 p-5 sm:grid-cols-2">
                        <div className="settings__field flex flex-col gap-1.5">
                            <label htmlFor="settings-login-email" className="settings__field-label text-[0.6875rem] font-bold uppercase tracking-[0.08em]">Login Email</label>
                            <input
                                id="settings-login-email"
                                name="settings-login-email"
                                type="email"
                                className="settings__input w-full rounded-lg px-3 py-2.5 text-sm"
                                value={user?.email}
                                readOnly
                            />
                        </div>
                        <div className="settings__field flex flex-col gap-1.5">
                            <label htmlFor="settings-current-password" className="settings__field-label text-[0.6875rem] font-bold uppercase tracking-[0.08em]">Current Password</label>
                            <input id="settings-current-password" name="settings-current-password" type="password" className="settings__input w-full rounded-lg px-3 py-2.5 text-sm" placeholder="••••••••" autoComplete="current-password" />
                        </div>
                        <div className="settings__field flex flex-col gap-1.5">
                            <label htmlFor="settings-new-password" className="settings__field-label text-[0.6875rem] font-bold uppercase tracking-[0.08em]">New Password</label>
                            <input id="settings-new-password" name="settings-new-password" type="password" className="settings__input w-full rounded-lg px-3 py-2.5 text-sm" placeholder="At least 8 characters" autoComplete="new-password" />
                        </div>
                        <div className="settings__field flex flex-col gap-1.5">
                            <label htmlFor="settings-confirm-password" className="settings__field-label text-[0.6875rem] font-bold uppercase tracking-[0.08em]">Confirm New Password</label>
                            <input id="settings-confirm-password" name="settings-confirm-password" type="password" className="settings__input w-full rounded-lg px-3 py-2.5 text-sm" placeholder="Repeat the new password" autoComplete="new-password" />
                        </div>
                    </div>

                    <div className="px-5 pb-5">
                        <p className="settings__note flex items-start gap-2 text-[0.8125rem]">
                            <FiInfo className="settings__note-icon mt-0.5 shrink-0" aria-hidden="true" />
                            Passwords must be at least 8 characters long. You'll stay signed in after updating your password.
                        </p>
                        <p className="settings__note mt-2 flex items-start gap-2 text-[0.8125rem]">
                            <FiInfo className="settings__note-icon mt-0.5 shrink-0" aria-hidden="true" />
                            Email changes are not supported yet — the login email is read-only.
                        </p>
                    </div>

                    <footer className="settings__footer flex flex-wrap items-center justify-between gap-3 bg-[var(--surface-tint)] p-5">
                        <div className="min-w-0">
                            {credentialError ? (
                                <p className="settings__error flex items-center gap-2 text-[0.8125rem] font-semibold" role="alert">
                                    <FiInfo className="shrink-0" aria-hidden="true" />
                                    {credentialError}
                                </p>
                            ) : (
                                <p className="settings__note flex items-center gap-2 text-[0.8125rem]">
                                    <FiInfo className="settings__note-icon" aria-hidden="true" />
                                    You'll stay signed in after updating your password.
                                </p>
                            )}
                        </div>
                        <div className="flex items-center gap-3">
                            {savedSection === "credentials" && (
                                <span className="settings__saved inline-flex items-center gap-1.5 text-[0.8125rem] font-semibold">
                                    <FiCheck aria-hidden="true" />
                                    Credentials updated
                                </span>
                            )}
                            <button
                                type="submit"
                                disabled={submitting}
                                className="settings__btn inline-flex items-center gap-1.5 rounded-lg px-4 py-2.5 text-[0.8125rem] font-semibold disabled:cursor-not-allowed disabled:opacity-60"
                            >
                                <FiSave aria-hidden="true" />
                                {submitting ? "Updating…" : "Update Credentials"}
                            </button>
                        </div>
                    </footer>
                </form>
            </PageSection>
            {/* School Year Activation Confirmation Dialog */}
            <ConfirmDialog
                open={confirmActivateOpen}
                title={selectedSchoolYear ? `Set SY ${selectedSchoolYear.startYear}–${selectedSchoolYear.endYear} as Active?` : "Activate School Year?"}
                description="Activating this school year will make it the operational term across the entire system. Ongoing enrollments and quarterly gradebook submissions will point to this school year. Any previously active school year will be set to Inactive. Historical grade records will remain completely intact."
                confirmLabel={activatingSchoolYear ? "Activating…" : "Set as Active"}
                confirmIcon={activatingSchoolYear ? <FiRefreshCw className="animate-spin" aria-hidden="true" /> : <FiCheck aria-hidden="true" />}
                tone="primary"
                pending={activatingSchoolYear}
                onConfirm={() => selectedSchoolYear && handleActivateSchoolYear(selectedSchoolYear.id)}
                onClose={() => setConfirmActivateOpen(false)}
            />
            {/* School Year Completion Confirmation Dialog */}
            <ConfirmDialog
                open={confirmCompleteOpen}
                title={selectedSchoolYear ? `Complete SY ${selectedSchoolYear.startYear}–${selectedSchoolYear.endYear}?` : "Complete school year?"}
                description="Completing this school year will finalize the term. It will verify that all student quarterly grades have been submitted, clear active student rosters across all classrooms, and mark enrollments as completed. Faculty roles will be unlocked for the next school year. Permanent grade records and submission audit trails are preserved."
                confirmLabel={schoolYearStatusSaving ? "Completing…" : "Complete School Year"}
                confirmIcon={schoolYearStatusSaving ? <FiRefreshCw className="animate-spin" aria-hidden="true" /> : <FiCheck aria-hidden="true" />}
                tone="danger"
                pending={schoolYearStatusSaving}
                onConfirm={() => selectedSchoolYear && handleToggleSchoolYearStatus(selectedSchoolYear)}
                onClose={() => setConfirmCompleteOpen(false)}
            />
        </PageShell>
    );
}
