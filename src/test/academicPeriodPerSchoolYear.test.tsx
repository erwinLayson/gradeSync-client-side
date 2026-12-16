import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";

import StudentPastGradesModal, { type PastGradesView } from "../pages/admin/StudentPastGradesModal";
import EnrollmentWorkspace from "../components/EnrollmentWorkspace";
import RegisterStudentRecords from "../pages/register/RegisterStudentRecords";
import AdminSettings from "../pages/admin/AdminSettings";
import * as apiModule from "../api/api";
import { getSubjectSubmissionSummary } from "../api/studentRecord";

vi.mock("../api/api", () => ({
    API: {
        defaults: { baseURL: "http://localhost/api" },
        get: vi.fn(),
    },
    getAPICall: vi.fn(),
    postAPICall: vi.fn(),
    patchAPICall: vi.fn(),
    putAPICall: vi.fn(),
    deleteAPICall: vi.fn(),
}));

vi.mock("../api/studentRecord", () => ({
    getSubjectSubmissionSummary: vi.fn(),
    getSubjectClassRecords: vi.fn(),
}));

vi.mock("../components/SignaturePad", () => ({
    default: function MockSignaturePad() {
        return <div data-testid="signature-pad" />;
    },
}));

vi.mock("../components/SchoolLogoUploader", () => ({
    default: function MockSchoolLogoUploader() {
        return <div data-testid="logo-uploader" />;
    },
}));

vi.mock("../hooks/useUser", () => ({
    useUser: () => ({
        user: { id: 1, email: "admin@school.edu", role: "admin" },
        loading: false,
    }),
}));

vi.mock("../hooks/useAcademicSettings", () => ({
    useAcademicSettings: () => ({
        settings: {
            id: 1,
            currentQuarter: 3,
            numQuarters: 3,
            enrollmentOpen: 1,
            submissionsLocked: 0,
        },
        numQuarters: 3,
        currentQuarter: 3,
        quarters: [1, 2, 3],
        loading: false,
    }),
    notifyAcademicSettingsUpdated: vi.fn(),
}));

vi.mock("../hooks/useSchoolInfo", () => ({
    invalidateSchoolInfoCache: vi.fn(),
}));

const mockedGet = vi.mocked(apiModule.getAPICall);
const mockedPatch = vi.mocked(apiModule.patchAPICall);
const mockedSubjectSummary = vi.mocked(getSubjectSubmissionSummary);

describe("Per-school-year academic quarter rendering and safeguards", () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it("renders 4-quarter and 3-quarter historical report tables independently in StudentPastGradesModal", async () => {
        const payload: PastGradesView = {
            student: {
                id: 10,
                lrn: "123456789012",
                email: "student@school.edu",
                fullname: "Dela Cruz, Juan",
            },
            classes: [
                {
                    enrollmentId: 101,
                    classId: 11,
                    section: "Rizal",
                    gradeLevel: 7,
                    schoolYearId: 1,
                    schoolYear: "2025-2026",
                    adviser: "Adviser One",
                    numQuarters: 4,
                    generalAverage: 89,
                    subjects: [
                        {
                            name: "Mathematics",
                            code: "MATH7",
                            unit: 3,
                            quarters: [85, 87, 89, 95],
                            final: 89,
                            remarks: "Passed",
                        },
                    ],
                },
                {
                    enrollmentId: 102,
                    classId: 12,
                    section: "Bonifacio",
                    gradeLevel: 8,
                    schoolYearId: 2,
                    schoolYear: "2026-2027",
                    adviser: "Adviser Two",
                    numQuarters: 3,
                    generalAverage: 92,
                    subjects: [
                        {
                            name: "Science",
                            code: "SCI8",
                            unit: 3,
                            quarters: [90, 92, 94],
                            final: 92,
                            remarks: "Passed",
                        },
                    ],
                },
            ],
        };

        mockedGet.mockResolvedValue({ data: payload } as never);

        render(
            <StudentPastGradesModal
                open={true}
                onClose={vi.fn()}
                studentId={10}
                studentName="Dela Cruz, Juan"
            />
        );

        await waitFor(() => {
            expect(screen.getByText(/Grade 7 — Rizal/i)).toBeInTheDocument();
        });

        const tables = screen.getAllByRole("table");
        expect(tables).toHaveLength(2);

        // 2025-2026 (4 Quarters): displays Q1..Q4 and Q4 value 95.00
        const table4Q = within(tables[0]!);
        expect(table4Q.getByText("Q4")).toBeInTheDocument();
        expect(table4Q.getByText("95.00")).toBeInTheDocument();

        // 2026-2027 (3 Quarters): displays Q1..Q3 only (no Q4 header)
        const table3Q = within(tables[1]!);
        expect(table3Q.getByText("Q3")).toBeInTheDocument();
        expect(table3Q.queryByText("Q4")).not.toBeInTheDocument();
    });

    it("renders dynamic quarter columns per year in EnrollmentWorkspace completed-year accordions", async () => {
        const user = userEvent.setup();
        mockedGet.mockImplementation(async (url: string) => {
            if (url === "/academic-settings") {
                return {
                    data: { id: 1, currentQuarter: 1, numQuarters: 3, enrollmentOpen: 1, submissionsLocked: 0 },
                } as never;
            }
            if (url === "/schoolYear") {
                return {
                    data: [{ id: 2, startYear: "2026", endYear: "2027", isActive: 1, status: "ongoing", numQuarters: 3 }],
                } as never;
            }
            if (url.includes("/students/not-enrolled")) {
                return {
                    data: [{ id: 10, fullname: "Dela Cruz, Juan", lrn: "123456789012", status: "completed", isEnrolled: false }],
                } as never;
            }
            if (url.includes("/classrooms")) {
                return { data: [] } as never;
            }
            if (url === "/students/10/past-submitted-grades") {
                return {
                    data: {
                        student: { id: 10, lrn: "123456789012", email: "s@s.edu", fullname: "Dela Cruz, Juan" },
                        classes: [
                            {
                                enrollmentId: 101,
                                classId: 11,
                                section: "Rizal",
                                gradeLevel: 7,
                                schoolYearId: 1,
                                schoolYear: "2025-2026",
                                adviser: null,
                                numQuarters: 4,
                                generalAverage: 89,
                                subjects: [
                                    { name: "Math", code: "M7", unit: 3, quarters: [85, 87, 89, 95], final: 89, remarks: "Passed" },
                                ],
                            },
                            {
                                enrollmentId: 102,
                                classId: 12,
                                section: "Bonifacio",
                                gradeLevel: 8,
                                schoolYearId: 2,
                                schoolYear: "2026-2027",
                                adviser: null,
                                numQuarters: 3,
                                generalAverage: 91,
                                subjects: [
                                    { name: "Science", code: "S8", unit: 3, quarters: [89, 91, 93], final: 91, remarks: "Passed" },
                                ],
                            },
                        ],
                    },
                } as never;
            }
            return { data: {} } as never;
        });

        render(<EnrollmentWorkspace />);

        const searchInput = await screen.findByPlaceholderText(/Search/i);
        await user.type(searchInput, "Dela Cruz");

        await waitFor(
            () => {
                expect(screen.getByText(/Dela Cruz, Juan/i)).toBeInTheDocument();
            },
            { timeout: 3000 }
        );

        await user.click(screen.getByText(/Dela Cruz, Juan/i));

        await waitFor(() => {
            expect(screen.getByText("2025-2026")).toBeInTheDocument();
            expect(screen.getByText("2026-2027")).toBeInTheDocument();
        });

        // One accordion is auto-expanded (highest gradeLevel = Grade 8); expand Grade 7 too
        const btn2025 = screen.getByRole("button", { name: /2025-2026/i });
        if (screen.queryByText("Quarter 4") === null) {
            await user.click(btn2025);
        }

        const tables = screen.getAllByRole("table");
        expect(tables).toHaveLength(2);
        expect(within(tables[0]!).getByText("Quarter 4")).toBeInTheDocument();
        expect(within(tables[1]!).getByText("Quarter 3")).toBeInTheDocument();
        expect(within(tables[1]!).queryByText("Quarter 4")).not.toBeInTheDocument();
    });

    it("adapts RegisterStudentRecords quarter columns and filter when switching between a 3-quarter and 4-quarter year", async () => {
        const user = userEvent.setup();
        mockedGet.mockImplementation(async (url: string) => {
            if (url === "/academic-settings") {
                return {
                    data: { id: 1, currentQuarter: 3, numQuarters: 3, enrollmentOpen: 1, submissionsLocked: 0 },
                } as never;
            }
            if (url === "/schoolYear") {
                return {
                    data: [
                        { id: 1, startYear: "2025", endYear: "2026", isActive: 0, status: "completed", numQuarters: 4 },
                        { id: 2, startYear: "2026", endYear: "2027", isActive: 1, status: "ongoing", numQuarters: 3 },
                    ],
                } as never;
            }
            if (url.startsWith("/student-records/summary")) {
                return { data: [] } as never;
            }
            return { data: {} } as never;
        });
        mockedSubjectSummary.mockResolvedValue({ success: true, message: "OK", data: [] } as never);

        render(
            <MemoryRouter>
                <RegisterStudentRecords />
            </MemoryRouter>
        );

        await waitFor(() => {
            expect(screen.getByLabelText("Filter by Quarter")).toBeInTheDocument();
        });

        // Initially on active 3-quarter SY 2026-2027 -> only Q1..Q3 in Quarter select
        const quarterSelect = screen.getByLabelText("Filter by Quarter");
        expect(within(quarterSelect).queryByText(/Quarter 4/i)).not.toBeInTheDocument();

        // Switch School Year filter to historical 4-quarter SY 2025-2026
        const yearSelect = screen.getByLabelText("Filter by School Year");
        await user.selectOptions(yearSelect, "1");

        await waitFor(() => {
            expect(within(screen.getByLabelText("Filter by Quarter")).getByText(/Quarter 4/i)).toBeInTheDocument();
        });
    });

    it("locks completed years and requires confirmation when switching an ongoing year with enrollments/Q4 data in AdminSettings", async () => {
        const user = userEvent.setup();
        mockedGet.mockImplementation(async (url: string) => {
            if (url === "/school-info") {
                return {
                    data: { name: "Test High", schoolId: "123", district: "D1", division: "Div1", region: "R1", logoUrl: null },
                } as never;
            }
            if (url === "/grading-weight-defaults") {
                return { data: [] } as never;
            }
            if (url === "/academic-settings") {
                return {
                    data: { id: 1, currentQuarter: 2, numQuarters: 4, enrollmentOpen: 1, submissionsLocked: 0 },
                } as never;
            }
            if (url === "/schoolYear") {
                return {
                    data: [
                        { id: 1, startYear: "2024", endYear: "2025", isActive: 0, status: "completed", numQuarters: 3, currentQuarter: 3 },
                        { id: 2, startYear: "2025", endYear: "2026", isActive: 1, status: "ongoing", numQuarters: 4, currentQuarter: 2 },
                    ],
                } as never;
            }
            if (url === "/schoolYear/2/grading-impact") {
                return {
                    data: {
                        schoolYearId: 2,
                        status: "ongoing",
                        numQuarters: 4,
                        currentQuarter: 2,
                        enrollmentsCount: 12,
                        recordedGradesCount: 4,
                        quarter4Counts: { assessments: 2, scores: 5, attendance: 0, dailyAttendance: 0, submissions: 0 },
                        hasQuarter4Data: true,
                    },
                } as never;
            }
            return { data: {} } as never;
        });

        mockedPatch.mockResolvedValue({
            data: {
                settings: { id: 1, currentQuarter: 2, numQuarters: 3, enrollmentOpen: 1, submissionsLocked: 0 },
                schoolYears: [
                    { id: 1, startYear: "2024", endYear: "2025", isActive: 0, status: "completed", numQuarters: 3, currentQuarter: 3 },
                    { id: 2, startYear: "2025", endYear: "2026", isActive: 1, status: "ongoing", numQuarters: 3, currentQuarter: 2 },
                ],
            },
        } as never);

        render(
            <MemoryRouter>
                <AdminSettings />
            </MemoryRouter>
        );

        await waitFor(() => {
            expect(screen.getByLabelText("Target School Year")).toBeInTheDocument();
        });

        // Verify completed SY 2024-2025 locks the period radios and displays 3 Quarters
        await user.selectOptions(screen.getByLabelText("Target School Year"), "1");
        expect(screen.getByText(/historical student records and averages remain unchanged/i)).toBeInTheDocument();
        const radio3 = screen.getByRole("radio", { name: /3 Quarters/i });
        const radio4 = screen.getByRole("radio", { name: /4 Quarters/i });
        expect(radio3).toBeChecked();
        expect(radio3).toBeDisabled();
        expect(radio4).toBeDisabled();

        // Switch back to ongoing SY 2025-2026 (4 Quarters) and click 3 Quarters -> confirmation dialog appears first
        await user.selectOptions(screen.getByLabelText("Target School Year"), "2");
        expect(radio4).toBeChecked();
        expect(radio3).not.toBeDisabled();

        await user.click(radio3);

        await waitFor(() => {
            expect(screen.getByText(/Confirm grading structure change \(4 → 3 Quarters\)/i)).toBeInTheDocument();
        });
        expect(mockedPatch).not.toHaveBeenCalled();

        // Confirm the change -> sends PATCH /schoolYear/2/academic-config with confirmForce: true
        await user.click(screen.getByRole("button", { name: /Confirm switch to 3 quarters/i }));

        await waitFor(() => {
            expect(mockedPatch).toHaveBeenCalledWith(
                "/schoolYear/2/academic-config",
                { numQuarters: 3, confirmForce: true },
                expect.anything()
            );
        });
    });
});
