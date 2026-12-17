import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";

import StudentPastGradesModal, { type PastGradesView } from "../pages/admin/StudentPastGradesModal";
import StudentProspectus from "../pages/student/StudentProspectus";
import StudentManagement from "../components/StudentManagement";
import FacultyStudentRecords from "../pages/faculty/FacultyStudentRecords";
import RegisterStudentRecords from "../pages/register/RegisterStudentRecords";
import type { StudentClassesData } from "../constant/studentClasses";
import type { SubjectClassRecordResponse, TeacherSubjectOption } from "../constant/studentRecord";

vi.mock("../api/api", () => ({
    getAPICall: vi.fn(),
    postAPICall: vi.fn().mockResolvedValue({ data: {} }),
    putAPICall: vi.fn().mockResolvedValue({ data: {} }),
    patchAPICall: vi.fn().mockResolvedValue({ data: {} }),
    deleteAPICall: vi.fn().mockResolvedValue({ data: {} }),
}));

vi.mock("../api/studentRecord", () => ({
    getMyAssignedSubjects: vi.fn(),
    getSubjectClassRecords: vi.fn(),
    submitSubjectRecords: vi.fn(),
    submitSingleStudentSubjectRecord: vi.fn(),
    reopenSubjectRecord: vi.fn(),
    getSubjectStudentAmendData: vi.fn(),
    getSubjectSubmissionSummary: vi.fn(),
}));

vi.mock("../hooks/useAcademicSettings", () => ({
    useAcademicSettings: () => ({
        quarters: [1, 2, 3, 4],
        numQuarters: 4,
        currentQuarter: 1,
        loading: false,
    }),
    notifyAcademicSettingsUpdated: vi.fn(),
}));

vi.mock("../hooks/useMyAmendments", () => ({
    useMyAmendments: () => ({
        permissions: [],
        pendingRequests: [],
        hasActivePermission: vi.fn().mockReturnValue(false),
        getPendingRequest: vi.fn().mockReturnValue(undefined),
        refresh: vi.fn(),
    }),
}));

vi.mock("../hooks/useTeacherSubjects", () => ({
    useTeacherSubjects: vi.fn(),
}));

import { getAPICall } from "../api/api";
import { getSubjectClassRecords, getSubjectSubmissionSummary } from "../api/studentRecord";
import { useTeacherSubjects } from "../hooks/useTeacherSubjects";

const compositeStudentClassesFixture: StudentClassesData = {
    student: { id: 1, lrn: "123456789001", email: "alex@student.edu", fullname: "Alex R. Garcia" },
    classes: [
        {
            enrollmentId: 50,
            classId: 10,
            section: "Section A - G7",
            gradeLevel: 7,
            schoolYearId: 9,
            schoolYear: "2024-2025",
            adviser: "Juan M. Dela Cruz",
            numQuarters: 3,
            generalAverage: 90.08,
            subjects: [
                {
                    classSubjectId: null,
                    subjectId: null,
                    name: "Mathematics",
                    code: "MATH101",
                    unit: null,
                    faculty: null,
                    quarters: [89, 90, 91],
                    final: 90,
                    remarks: "Passed",
                    assessments: [],
                    attendance: [],
                },
                {
                    classSubjectId: null,
                    subjectId: null,
                    name: "MAPEH",
                    code: "MAPEH101",
                    unit: null,
                    faculty: null,
                    quarters: [89.25, 90.25, 91.25],
                    final: 90.25,
                    remarks: "Passed",
                    assessments: [],
                    attendance: [],
                    componentBreakdown: [
                        { componentId: 1, name: "Music", code: "MAPEH-M", weight: 25, grades: [88, 89, 90], final: 89, remarks: "Passed" },
                        { componentId: 2, name: "Arts", code: "MAPEH-A", weight: 25, grades: [90.5, 91.5, 92.5], final: 91.5, remarks: "Passed" },
                    ],
                },
            ],
        },
    ],
};

describe("End-to-End Sub-Subject Frontend UI Support", () => {
    beforeEach(() => {
        vi.clearAllMocks();
        vi.mocked(useTeacherSubjects).mockReturnValue({
            subjects: [],
            selectedSubjectId: null,
            selectedSubject: null,
            setSelectedSubjectId: vi.fn(),
            loading: false,
            error: null,
            refetchSubjects: vi.fn(),
        });
    });

    it("renders parent MAPEH and nested component rows in StudentPastGradesModal", async () => {
        const pastPayload: PastGradesView = {
            student: compositeStudentClassesFixture.student,
            classes: compositeStudentClassesFixture.classes.map((cls) => ({
                enrollmentId: cls.enrollmentId,
                classId: cls.classId,
                section: cls.section,
                gradeLevel: cls.gradeLevel,
                schoolYearId: cls.schoolYearId,
                schoolYear: cls.schoolYear,
                adviser: cls.adviser,
                numQuarters: cls.numQuarters,
                generalAverage: cls.generalAverage,
                subjects: cls.subjects.map((s) => ({
                    name: s.name,
                    code: s.code,
                    unit: s.unit,
                    quarters: s.quarters,
                    final: s.final,
                    remarks: s.remarks,
                    componentBreakdown: s.componentBreakdown,
                })),
            })),
        };

        vi.mocked(getAPICall).mockResolvedValueOnce({ success: true, message: "OK", data: pastPayload });

        render(
            <StudentPastGradesModal studentId={1} studentName="Alex R. Garcia" open onClose={vi.fn()} />
        );

        expect(await screen.findByText("MAPEH")).toBeInTheDocument();
        expect(screen.getByText("└ Music")).toBeInTheDocument();
        expect(screen.getByText("└ Arts")).toBeInTheDocument();
        expect(screen.getAllByText("25%")).toHaveLength(2);
    });

    it("renders composite componentBreakdown rows in StudentProspectus", async () => {
        vi.mocked(getAPICall).mockImplementation(async (url: string) => {
            if (url === "/students/prospectus") {
                return { success: true, message: "OK", data: compositeStudentClassesFixture };
            }
            return { success: true, message: "OK", data: null };
        });

        render(<StudentProspectus />);

        expect(await screen.findByText("MAPEH")).toBeInTheDocument();
        expect(screen.getByText("└ Music")).toBeInTheDocument();
        expect(screen.getByText("└ Arts")).toBeInTheDocument();
        expect(screen.getAllByText("91.5").length).toBeGreaterThanOrEqual(2);
    });

    it("aligns header, parent subject row, and component sub-row column counts in StudentManagement", async () => {
        vi.mocked(getAPICall).mockImplementation(async (url: string) => {
            if (url === "/schoolYear") {
                return { success: true, message: "OK", data: [] };
            }
            if (url === "/students/1/students") {
                return {
                    success: true,
                    message: "OK",
                    data: {
                        id: 1,
                        lrn: "123456789001",
                        email: "alex@student.edu",
                        firstname: "Alex",
                        middlename: "R.",
                        lastname: "Garcia",
                        suffix: null,
                        birthdate: "2011-01-01",
                        sex: "Male",
                        status: "active",
                    },
                };
            }
            if (url === "/students/1/academic-history") {
                return { success: true, message: "OK", data: compositeStudentClassesFixture };
            }
            return { success: true, message: "OK", data: { students: [], total: 0 } };
        });

        const { container } = render(
            <MemoryRouter initialEntries={["/admin/students/1"]}>
                <Routes>
                    <Route path="/admin/students/:studentId" element={<StudentManagement basePath="/admin/students" />} />
                </Routes>
            </MemoryRouter>
        );

        expect(await screen.findByText("└ Music")).toBeInTheDocument();
        const table = container.querySelector("table.data-table")!;
        const headerCols = table.querySelectorAll("thead th").length;
        const bodyRows = Array.from(table.querySelectorAll("tbody tr"));
        expect(bodyRows.length).toBeGreaterThan(2);
        for (const row of bodyRows) {
            expect(row.querySelectorAll("td").length).toBe(headerCols);
        }
    });

    it("renders component sub-rows under student rows in FacultyStudentRecords subject view", async () => {
        const mapehSubject: TeacherSubjectOption = {
            classSubjectId: 202,
            subjectId: 7,
            subjectName: "MAPEH",
            subjectCode: "MAPEH101",
            subjectUnit: 2,
            classId: 2,
            classSection: "Section B - G7",
            classGradeLevel: 7,
            totalStudents: 1,
            submissionStatus: { 1: "pending", 2: "pending", 3: "pending", 4: "pending" },
        };

        const mapehResponse: SubjectClassRecordResponse = {
            classSubjectId: 202,
            subjectId: 7,
            subjectName: "MAPEH",
            subjectCode: "MAPEH101",
            classId: 2,
            classSection: "Section B - G7",
            classGradeLevel: 7,
            quarter: 1,
            hasComponents: true,
            isSubjectSubmitted: false,
            submittedAt: null,
            submittedBy: null,
            students: [
                {
                    enrollmentId: 301,
                    studentId: 2,
                    studentLrn: "123456789002",
                    fullname: "Beatriz Mercado",
                    studentSex: "Female",
                    writtenWorkScore: 89,
                    performanceTaskScore: 91,
                    quarterlyAssessmentScore: 88,
                    attendancePresentDays: 10,
                    attendanceTotalDays: 10,
                    attendanceRate: 100,
                    quarterGrade: 89.5,
                    componentGrades: [
                        {
                            componentId: 11,
                            componentName: "Music",
                            componentCode: "MAPEH-M",
                            weight: 50,
                            quarterGrade: 91,
                            writtenWorkScore: 90,
                            performanceTaskScore: 92,
                            quarterlyAssessmentScore: 90,
                        },
                        {
                            componentId: 12,
                            componentName: "Arts",
                            componentCode: "MAPEH-A",
                            weight: 50,
                            quarterGrade: 88,
                            writtenWorkScore: 88,
                            performanceTaskScore: 90,
                            quarterlyAssessmentScore: 86,
                        },
                    ],
                    source: "computed",
                    isFrozen: false,
                    status: "pending",
                    submittedAt: null,
                    hasActiveAmendment: false,
                },
            ],
            progress: { total: 1, submitted: 0, pending: 1 },
        };

        vi.mocked(useTeacherSubjects).mockReturnValue({
            subjects: [mapehSubject],
            selectedSubjectId: 202,
            selectedSubject: mapehSubject,
            setSelectedSubjectId: vi.fn(),
            loading: false,
            error: null,
            refetchSubjects: vi.fn(),
        });
        vi.mocked(getAPICall).mockImplementation(async (url: string) => {
            if (url.includes("/academic-settings")) {
                return { success: true, message: "OK", data: { submissionsLocked: false } };
            }
            if (url.includes("/student-records/my-class")) {
                throw new Error("Not an adviser");
            }
            return { success: true, message: "OK", data: null };
        });
        vi.mocked(getSubjectClassRecords).mockResolvedValueOnce({
            success: true,
            message: "OK",
            data: mapehResponse,
        });

        render(<FacultyStudentRecords />);

        expect(await screen.findByText("Beatriz Mercado")).toBeInTheDocument();
        expect(screen.getByText("└ Music")).toBeInTheDocument();
        expect(screen.getByText("└ Arts")).toBeInTheDocument();
        expect(screen.getByText("89.50")).toBeInTheDocument();
        expect(screen.getAllByText("91.00").length).toBeGreaterThanOrEqual(2);
        expect(screen.getAllByText("88.00").length).toBeGreaterThanOrEqual(2);
    });

    it("renders component sub-rows in RegisterStudentRecords subject drilldown modal", async () => {
        vi.mocked(getAPICall).mockImplementation(async (url: string) => {
            if (url === "/schoolYear") {
                return { success: true, message: "OK", data: [{ id: 1, startYear: 2026, endYear: 2027, isActive: true }] };
            }
            if (url === "/academic-settings") {
                return { success: true, message: "OK", data: { id: 1, currentQuarter: 1, numQuarters: 4, enrollmentOpen: true, submissionsLocked: false } };
            }
            if (url.startsWith("/student-records/summary")) {
                return { success: true, message: "OK", data: [] };
            }
            return { success: true, message: "OK", data: null };
        });

        vi.mocked(getSubjectSubmissionSummary).mockResolvedValueOnce({
            success: true,
            message: "OK",
            data: [
                {
                    classSubjectId: 202,
                    subjectId: 7,
                    subjectName: "MAPEH",
                    subjectCode: "MAPEH101",
                    classId: 2,
                    classSection: "Section B - G7",
                    classGradeLevel: 7,
                    teacherId: 8,
                    teacherName: "Rosa C. Lopez",
                    totalStudents: 1,
                    submitted: { 1: 1, 2: 0, 3: 0, 4: 0 },
                    statusByQuarter: { 1: "submitted", 2: "pending", 3: "pending", 4: "pending" },
                },
            ],
        });

        vi.mocked(getSubjectClassRecords).mockResolvedValueOnce({
            success: true,
            message: "OK",
            data: {
                classSubjectId: 202,
                subjectId: 7,
                subjectName: "MAPEH",
                subjectCode: "MAPEH101",
                classId: 2,
                classSection: "Section B - G7",
                classGradeLevel: 7,
                quarter: 1,
                hasComponents: true,
                isSubjectSubmitted: true,
                submittedAt: "2026-10-15T10:00:00Z",
                submittedBy: 8,
                students: [
                    {
                        enrollmentId: 301,
                        studentId: 2,
                        studentLrn: "123456789002",
                        fullname: "Beatriz Mercado",
                        studentSex: "Female",
                        writtenWorkScore: null,
                        performanceTaskScore: null,
                        quarterlyAssessmentScore: null,
                        attendancePresentDays: 10,
                        attendanceTotalDays: 10,
                        attendanceRate: 100,
                        quarterGrade: 90.25,
                        componentGrades: [
                            { componentId: 11, componentName: "Music", componentCode: "MAPEH-M", weight: null, quarterGrade: 91 },
                            { componentId: 12, componentName: "Arts", componentCode: "MAPEH-A", weight: null, quarterGrade: 89.5 },
                        ],
                        source: "frozen",
                        isFrozen: true,
                        status: "submitted",
                        submittedAt: "2026-10-15T10:00:00Z",
                        hasActiveAmendment: false,
                    },
                ],
                progress: { total: 1, submitted: 1, pending: 0 },
            },
        });

        render(<RegisterStudentRecords />);

        const q1Cell = await screen.findByTitle("Click to inspect Quarter 1 student submissions for MAPEH");
        fireEvent.click(q1Cell);

        await waitFor(() => expect(screen.getByText("Beatriz Mercado")).toBeInTheDocument());
        expect(screen.getByText("└ Music")).toBeInTheDocument();
        expect(screen.getByText("└ Arts")).toBeInTheDocument();
        expect(screen.getByText("90.25")).toBeInTheDocument();
        expect(screen.getByText("91.00")).toBeInTheDocument();
    });
});
