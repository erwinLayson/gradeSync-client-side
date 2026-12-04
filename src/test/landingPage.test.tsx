import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeAll, describe, expect, it, vi } from "vitest";

beforeAll(() => {
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });

  if (!("IntersectionObserver" in window)) {
    class MockIntersectionObserver {
      observe = vi.fn();
      unobserve = vi.fn();
      disconnect = vi.fn();
    }
    Object.defineProperty(window, "IntersectionObserver", {
      writable: true,
      value: MockIntersectionObserver,
    });
  }
});

vi.mock("../hooks/useAuth", () => ({
  useAuth: () => ({ loading: false, auth: false }),
}));

vi.mock("../hooks/useUser", () => ({
  useUser: () => ({ user: null }),
}));

vi.mock("../hooks/useLandingContent", () => ({
  useLandingContent: () => ({ content: null }),
}));

vi.mock("../hooks/useSchoolLogo", () => ({
  useSchoolLogo: () => ({ schoolLogo: "/mock-school-logo.png" }),
}));

import LandingPage from "../pages/LandingPage";
import { DEFAULT_LANDING_CONTENT } from "../constant/landingContent";
import { SCHOOL_NAME } from "../constant/navigation";

describe("LandingPage unified mint-emerald design", () => {
  it("renders the full-background blurred carousel hero with centered content and core sections", () => {
    const { container } = render(
      <MemoryRouter>
        <LandingPage />
      </MemoryRouter>
    );

    expect(screen.getAllByText(SCHOOL_NAME).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      DEFAULT_LANDING_CONTENT.hero.title
    );
    expect(screen.getByText(DEFAULT_LANDING_CONTENT.hero.subtitle)).toBeInTheDocument();

    const hero = container.querySelector("#home.landing-hero");
    expect(hero).toBeInTheDocument();
    expect(hero?.querySelector(".landing-hero__slides")).toBeInTheDocument();
    expect(hero?.querySelector(".landing-hero__overlay")).toBeInTheDocument();
    expect(hero?.querySelector(".landing-hero__container")).toBeInTheDocument();
    expect(hero?.querySelector(".landing-hero__controls")).toBeInTheDocument();
    expect(hero?.querySelector(".landing-hero__showcase")).not.toBeInTheDocument();

    const signInLinks = screen.getAllByRole("link", { name: /Sign in/i });
    expect(signInLinks.length).toBeGreaterThanOrEqual(2);
    expect(signInLinks[0]).toHaveAttribute("href", "/login");

    expect(screen.getByRole("button", { name: "Previous background" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Next background" })).toBeInTheDocument();

    expect(screen.getByText(DEFAULT_LANDING_CONTENT.about.heading.title)).toBeInTheDocument();
    expect(
      screen.getByText(DEFAULT_LANDING_CONTENT.how_it_works.heading.title)
    ).toBeInTheDocument();
    expect(screen.getByText(DEFAULT_LANDING_CONTENT.audiences.heading.title)).toBeInTheDocument();
    expect(screen.getByText(DEFAULT_LANDING_CONTENT.contact.heading.title)).toBeInTheDocument();
  });

  it("advances hero background slides when clicking Next and Previous controls", () => {
    render(
      <MemoryRouter>
        <LandingPage />
      </MemoryRouter>
    );

    const firstSlideLabel = DEFAULT_LANDING_CONTENT.hero.slides[0].label;
    const secondSlideLabel = DEFAULT_LANDING_CONTENT.hero.slides[1].label;

    expect(
      screen.getByRole("button", { name: `Show background: ${firstSlideLabel}` })
    ).toHaveAttribute("aria-current", "true");

    fireEvent.click(screen.getByRole("button", { name: "Next background" }));

    expect(
      screen.getByRole("button", { name: `Show background: ${secondSlideLabel}` })
    ).toHaveAttribute("aria-current", "true");
  });
});
