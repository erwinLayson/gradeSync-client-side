import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockNavigate, mockFetchUser, mockPostAPICall, mockValidate } = vi.hoisted(() => ({
  mockNavigate: vi.fn(),
  mockFetchUser: vi.fn(),
  mockPostAPICall: vi.fn(),
  mockValidate: vi.fn(),
}));

vi.mock("react-router-dom", async () => {
  const actual = await vi.importActual<typeof import("react-router-dom")>("react-router-dom");
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  };
});

vi.mock("../hooks/useUser", () => ({
  useUser: () => ({
    fetchUser: mockFetchUser,
  }),
}));

vi.mock("../hooks/useSchoolLogo", () => ({
  useSchoolLogo: () => ({
    schoolLogo: "/mock-school-logo.png",
  }),
}));

vi.mock("../api/api", () => ({
  postAPICall: mockPostAPICall,
}));

vi.mock("../helper/validate", () => ({
  Validate: mockValidate,
}));

import LoginPage from "../pages/LoginPage";
import { SCHOOL_NAME } from "../constant/navigation";

describe("LoginPage split-screen redesign", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    mockFetchUser.mockResolvedValue(undefined);
    mockValidate.mockReturnValue(true);
  });

  it("renders school branding, single heading, remember option, back link, and admin support text", () => {
    render(
      <MemoryRouter>
        <LoginPage />
      </MemoryRouter>
    );

    expect(screen.getByRole("heading", { level: 1, name: "Welcome back" })).toBeInTheDocument();
    expect(screen.getByText("Grade-sync")).toBeInTheDocument();
    expect(screen.getAllByAltText("School logo")).toHaveLength(1);
    expect(screen.getByText(SCHOOL_NAME)).toBeInTheDocument();
    expect(screen.getByLabelText("Remember me")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to home" })).toHaveAttribute("href", "/");
    expect(
      screen.getByText("Trouble signing in? Contact your school administrator.")
    ).toBeInTheDocument();
  });

  it("toggles password visibility and updates aria-pressed state", () => {
    render(
      <MemoryRouter>
        <LoginPage />
      </MemoryRouter>
    );

    const passwordInput = screen.getByLabelText("Password");
    const toggleButton = screen.getByRole("button", { name: "Show password" });

    expect(passwordInput).toHaveAttribute("type", "password");
    expect(toggleButton).toHaveAttribute("aria-pressed", "false");

    fireEvent.click(toggleButton);

    expect(passwordInput).toHaveAttribute("type", "text");
    expect(screen.getByRole("button", { name: "Hide password" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
  });

  it("shows accessible inline validation messages and blocks empty submission", () => {
    render(
      <MemoryRouter>
        <LoginPage />
      </MemoryRouter>
    );

    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));

    expect(screen.getByText("Please enter your email address.")).toBeInTheDocument();
    expect(screen.getByText("Please enter your password.")).toBeInTheDocument();
    expect(screen.getByLabelText("Email")).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByLabelText("Password")).toHaveAttribute("aria-invalid", "true");
    expect(mockPostAPICall).not.toHaveBeenCalled();
  });

  it("submits credentials, stores remembered email, refreshes user, and navigates", async () => {
    mockPostAPICall.mockResolvedValue({
      success: true,
      message: "Signed in",
      data: { id: 1, email: "admin@school.edu", role: "admin" },
    });

    render(
      <MemoryRouter>
        <LoginPage />
      </MemoryRouter>
    );

    fireEvent.change(screen.getByLabelText("Email"), {
      target: { name: "email", value: "admin@school.edu" },
    });
    fireEvent.change(screen.getByLabelText("Password"), {
      target: { name: "password", value: "secret123" },
    });
    fireEvent.click(screen.getByLabelText("Remember me"));
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));

    await waitFor(() => {
      expect(mockPostAPICall).toHaveBeenCalledWith("/users/login", {
        email: "admin@school.edu",
        password: "secret123",
      });
    });

    expect(localStorage.getItem("gradeSync-remembered-email")).toBe("admin@school.edu");
    expect(mockFetchUser).toHaveBeenCalledTimes(1);
    expect(mockNavigate).toHaveBeenCalledWith("/admin/dashboard");
  });

  it("displays an inline alert when sign-in fails", async () => {
    mockPostAPICall.mockRejectedValue({
      response: { data: { message: "Invalid email or password." } },
    });

    render(
      <MemoryRouter>
        <LoginPage />
      </MemoryRouter>
    );

    fireEvent.change(screen.getByLabelText("Email"), {
      target: { name: "email", value: "teacher@school.edu" },
    });
    fireEvent.change(screen.getByLabelText("Password"), {
      target: { name: "password", value: "wrongpass" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent("Invalid email or password.");
    });
    expect(mockNavigate).not.toHaveBeenCalled();
  });
});
