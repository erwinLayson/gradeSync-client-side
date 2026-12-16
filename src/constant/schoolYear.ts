export type SchoolYearStatus = "ongoing" | "completed";

export interface SchoolYear {
    id: number;
    startYear: string;
    endYear: string;
    isActive?: boolean | number;
    status?: SchoolYearStatus | string;
    numQuarters?: number;
    currentQuarter?: number;
}

export interface ActiveSchoolYearResponse {
    activeSchoolYear: SchoolYear | null;
    hasActive: boolean;
}

