import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  FiAlertCircle,
  FiEye,
  FiEyeOff,
  FiLock,
  FiLogIn,
  FiMail,
} from "react-icons/fi";
import {
  FaChartBar,
  FaGraduationCap,
  FaShieldAlt,
  FaUsers,
} from "react-icons/fa";
import logo1 from "../assets/logo1.webp";
import { Validate } from "../helper/validate";
import { postAPICall } from "../api/api";
import { SCHOOL_NAME, dashboardPathFor } from "../constant/navigation";
import { useUser } from "../hooks/useUser";
import { useSchoolLogo } from "../hooks/useSchoolLogo";
import type { UserRoles } from "../constant/users";
import "../style/loginPage.css";

interface LoginCredentials {
  email: string;
  password: string;
}

interface LoginResponse {
  id?: number;
  email?: string;
  role?: UserRoles;
  facultyRole?: string;
}

type FieldName = keyof LoginCredentials;
type FieldErrors = Partial<Record<FieldName, string>>;

const REMEMBERED_EMAIL_KEY = "gradeSync-remembered-email";
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function validateField(name: FieldName, value: string): string | undefined {
  const trimmed = value.trim();
  if (name === "email") {
    if (!trimmed) return "Please enter your email address.";
    if (!EMAIL_PATTERN.test(trimmed)) return "Please enter a valid email address.";
    return undefined;
  }

  if (!trimmed) return "Please enter your password.";
  return undefined;
}

function getFieldErrors(credentials: LoginCredentials): FieldErrors {
  const email = validateField("email", credentials.email);
  const password = validateField("password", credentials.password);
  const errors: FieldErrors = {};
  if (email) errors.email = email;
  if (password) errors.password = password;
  return errors;
}

function extractAuthError(err: unknown): string {
  if (err && typeof err === "object" && "response" in err) {
    const response = (err as { response?: { data?: { message?: unknown } } }).response;
    if (typeof response?.data?.message === "string" && response.data.message.trim()) {
      return response.data.message;
    }
  }
  if (err instanceof Error && err.message.trim()) {
    return err.message;
  }
  return "Sign in failed. Please check your credentials and try again.";
}

function CampusBackdrop() {
  return (
    <svg
      className="login-brand__campus"
      viewBox="0 0 800 520"
      preserveAspectRatio="xMidYMax slice"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="campusSkyWash" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#0f512c" stopOpacity="0" />
          <stop offset="55%" stopColor="#0c4625" stopOpacity="0.28" />
          <stop offset="100%" stopColor="#073119" stopOpacity="0.82" />
        </linearGradient>
        <linearGradient id="campusRoof" x1="0" y1="0" x2="1" y2="0.2">
          <stop offset="0%" stopColor="#65a882" stopOpacity="0.45" />
          <stop offset="100%" stopColor="#357953" stopOpacity="0.65" />
        </linearGradient>
        <linearGradient id="campusFacade" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#b8dec7" stopOpacity="0.48" />
          <stop offset="100%" stopColor="#4f916b" stopOpacity="0.28" />
        </linearGradient>
      </defs>

      <path
        d="M0,410 Q180,355 390,395 T800,365 L800,520 L0,520 Z"
        fill="#1e6b3f"
        opacity="0.34"
      />

      <g transform="translate(80, 145) rotate(-5 350 180)">
        <polygon points="75,92 670,38 688,58 64,114" fill="url(#campusRoof)" />
        <polygon points="76,112 674,58 674,270 76,304" fill="url(#campusFacade)" />
        <polygon points="76,184 674,142 674,154 76,196" fill="#175b34" opacity="0.52" />

        <g fill="#0c4827" opacity="0.48">
          <polygon points="108,125 162,120 162,162 108,167" />
          <polygon points="184,118 238,113 238,155 184,160" />
          <polygon points="260,111 314,106 314,148 260,153" />
          <polygon points="348,103 402,98 402,140 348,145" />
          <polygon points="424,96 478,91 478,133 424,138" />
          <polygon points="500,89 554,84 554,126 500,131" />
          <polygon points="576,82 630,77 630,119 576,124" />
        </g>

        <g fill="#083b1f" opacity="0.55">
          <polygon points="108,208 162,203 162,248 108,253" />
          <polygon points="184,201 238,196 238,241 184,246" />
          <polygon points="260,194 314,189 314,234 260,239" />
          <polygon points="348,186 402,181 402,226 348,231" />
          <polygon points="424,179 478,174 478,219 424,224" />
          <polygon points="500,172 554,167 554,212 500,217" />
          <polygon points="576,165 630,160 630,205 576,210" />
        </g>
      </g>

      <g fill="#0c4f2a">
        <circle cx="48" cy="405" r="78" opacity="0.62" />
        <circle cx="122" cy="442" r="88" opacity="0.72" />
        <circle cx="220" cy="472" r="72" opacity="0.68" />
        <circle cx="355" cy="468" r="68" opacity="0.58" />
        <circle cx="478" cy="458" r="82" opacity="0.65" />
        <circle cx="605" cy="442" r="92" opacity="0.6" />
        <circle cx="715" cy="415" r="85" opacity="0.55" />
      </g>

      <g fill="#1c7442" opacity="0.45">
        <circle cx="72" cy="368" r="48" />
        <circle cx="150" cy="410" r="56" />
        <circle cx="332" cy="436" r="46" />
        <circle cx="456" cy="418" r="52" />
        <circle cx="584" cy="404" r="58" />
      </g>

      <rect width="800" height="520" fill="url(#campusSkyWash)" />
    </svg>
  );
}

function LoginPage() {
  const navigate = useNavigate();
  const { fetchUser } = useUser();
  const { schoolLogo } = useSchoolLogo();

  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(() =>
    Boolean(localStorage.getItem(REMEMBERED_EMAIL_KEY))
  );
  const [loginCredentials, setLoginCredentials] = useState<LoginCredentials>(() => ({
    email: localStorage.getItem(REMEMBERED_EMAIL_KEY) ?? "",
    password: "",
  }));
  const [touched, setTouched] = useState<Partial<Record<FieldName, boolean>>>({});
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const logoSrc = schoolLogo ?? logo1;

  function handleFieldChange(e: React.ChangeEvent<HTMLInputElement>) {
    const { name, value } = e.currentTarget;
    const fieldName = name as FieldName;

    setLoginCredentials((prev) => ({ ...prev, [fieldName]: value }));

    if (formError) {
      setFormError(null);
    }

    if (fieldErrors[fieldName] || touched[fieldName]) {
      const nextError = validateField(fieldName, value);
      setFieldErrors((prev) => ({ ...prev, [fieldName]: nextError }));
    }
  }

  function handleFieldBlur(e: React.FocusEvent<HTMLInputElement>) {
    const { name, value } = e.currentTarget;
    const fieldName = name as FieldName;
    setTouched((prev) => ({ ...prev, [fieldName]: true }));
    setFieldErrors((prev) => ({
      ...prev,
      [fieldName]: validateField(fieldName, value),
    }));
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);

    const errors = getFieldErrors(loginCredentials);
    if (errors.email || errors.password) {
      setTouched({ email: true, password: true });
      setFieldErrors(errors);
      Validate(loginCredentials);
      return;
    }

    if (!Validate(loginCredentials)) return;

    try {
      setLoading(true);

      const response = await postAPICall<LoginCredentials, LoginResponse>(
        "/users/login",
        loginCredentials
      );

      const responseData = response.data;
      if (!responseData || !responseData.role) {
        setFormError("Unable to verify your account role. Please contact your school administrator.");
        return;
      }

      if (rememberMe && loginCredentials.email.trim()) {
        localStorage.setItem(REMEMBERED_EMAIL_KEY, loginCredentials.email.trim());
      } else {
        localStorage.removeItem(REMEMBERED_EMAIL_KEY);
      }

      await fetchUser();

      const userRole = responseData.role as UserRoles;
      const dashboard = dashboardPathFor({
        role: userRole,
        facultyRole: responseData.facultyRole,
      });

      navigate(dashboard);
    } catch (err) {
      setFormError(extractAuthError(err));
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="login-page">
      {/* Left section: school branding, platform intro, campus visual & curved split */}
      <aside className="login-brand" aria-label="Grade-sync platform overview">
        <CampusBackdrop />
        <div className="login-brand__atmosphere" aria-hidden="true" />

        <div className="login-brand__content">
          <div className="login-brand__header">
            <div className="login-brand__school-row">
              <span className="login-brand__crest">
                <img
                  src={logoSrc}
                  alt=""
                  aria-hidden="true"
                  className="login-brand__crest-img"
                />
              </span>
              <span className="login-brand__school-name">{SCHOOL_NAME}</span>
            </div>
            <span className="login-brand__rule" aria-hidden="true" />
          </div>

          <div className="login-brand__hero">
            <p className="login-brand__eyebrow">Welcome to</p>
            <p className="login-brand__title">Grade-sync</p>
            <p className="login-brand__description">
              Access your account to manage grades, track student performance, and more.
            </p>
          </div>

          <ul className="login-brand__pillars">
            <li className="login-brand__pillar">
              <FaChartBar className="login-brand__pillar-icon" aria-hidden="true" />
              <span className="login-brand__pillar-label">Track Performance</span>
            </li>
            <li className="login-brand__pillar">
              <FaUsers className="login-brand__pillar-icon" aria-hidden="true" />
              <span className="login-brand__pillar-label">Manage Students</span>
            </li>
            <li className="login-brand__pillar">
              <FaShieldAlt className="login-brand__pillar-icon" aria-hidden="true" />
              <span className="login-brand__pillar-label">Secure &amp; Reliable</span>
            </li>
          </ul>
        </div>

        {/* Sweeping dual-layer S-wave transition into the white auth surface */}
        <svg
          className="login-brand__curve"
          viewBox="0 0 180 900"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <path
            d="M88,0 C28,220 20,460 58,690 C80,810 56,870 12,900 L180,900 L180,0 Z"
            fill="rgba(167, 217, 185, 0.72)"
          />
          <path
            d="M136,0 C78,210 56,435 88,675 C106,800 76,865 26,900 L180,900 L180,0 Z"
            fill="#ffffff"
          />
        </svg>
      </aside>

      {/* Right section: borderless authentication form */}
      <section className="login-auth" aria-labelledby="login-heading">
        <div className="login-auth__decor" aria-hidden="true">
          <span className="login-auth__tile login-auth__tile--lg" />
          <span className="login-auth__tile login-auth__tile--md" />
          <span className="login-auth__tile login-auth__tile--sm" />
        </div>
        <div className="login-auth__center">
          <div className="login-auth__container">
            <header className="login-auth__header">
              <div className="login-auth__logo-wrap">
                <img
                  src={logoSrc}
                  alt="School logo"
                  className="login-auth__logo"
                />
              </div>

              <p className="login-auth__mobile-brand">
                {SCHOOL_NAME} · Grade-sync
              </p>

              <h1 id="login-heading" className="login-auth__heading">
                Welcome back
              </h1>
              <p className="login-auth__subtitle">
                Sign in to continue to your account
              </p>
            </header>

            {formError ? (
              <div className="login-alert" role="alert">
                <FiAlertCircle className="login-alert__icon" aria-hidden="true" />
                <span>{formError}</span>
              </div>
            ) : null}

            <form className="login-form" onSubmit={handleSubmit} noValidate>
              {/* Email */}
              <div className="login-field">
                <label htmlFor="login-email" className="login-field__label">
                  Email
                </label>
                <div
                  className={`login-field__control${fieldErrors.email ? " login-field__control--error" : ""
                    }`}
                >
                  <FiMail className="login-field__icon" aria-hidden="true" />
                  <input
                    id="login-email"
                    name="email"
                    type="email"
                    className="login-field__input"
                    value={loginCredentials.email}
                    onChange={handleFieldChange}
                    onBlur={handleFieldBlur}
                    placeholder="Enter your email address"
                    autoComplete="email"
                    autoCorrect="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    enterKeyHint="next"
                    aria-invalid={Boolean(fieldErrors.email)}
                    aria-describedby={fieldErrors.email ? "login-email-error" : undefined}
                  />
                </div>
                {fieldErrors.email ? (
                  <p id="login-email-error" className="login-field__error">
                    {fieldErrors.email}
                  </p>
                ) : null}
              </div>

              {/* Password */}
              <div className="login-field">
                <label htmlFor="login-password" className="login-field__label">
                  Password
                </label>
                <div
                  className={`login-field__control${fieldErrors.password ? " login-field__control--error" : ""
                    }`}
                >
                  <FiLock className="login-field__icon" aria-hidden="true" />
                  <input
                    id="login-password"
                    name="password"
                    type={showPassword ? "text" : "password"}
                    className="login-field__input login-field__input--password"
                    value={loginCredentials.password}
                    onChange={handleFieldChange}
                    onBlur={handleFieldBlur}
                    placeholder="Enter your password"
                    autoComplete="current-password"
                    enterKeyHint="done"
                    aria-invalid={Boolean(fieldErrors.password)}
                    aria-describedby={
                      fieldErrors.password ? "login-password-error" : undefined
                    }
                  />
                  <button
                    type="button"
                    className="login-field__toggle"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    aria-pressed={showPassword}
                  >
                    {showPassword ? (
                      <FiEyeOff aria-hidden="true" />
                    ) : (
                      <FiEye aria-hidden="true" />
                    )}
                  </button>
                </div>
                {fieldErrors.password ? (
                  <p id="login-password-error" className="login-field__error">
                    {fieldErrors.password}
                  </p>
                ) : null}
              </div>

              {/* Remember me */}
              <div className="login-options">
                <label htmlFor="login-remember" className="login-remember">
                  <input
                    id="login-remember"
                    type="checkbox"
                    className="login-remember__input"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.currentTarget.checked)}
                  />
                  <span className="login-remember__label">Remember me</span>
                </label>
              </div>

              {/* Primary submit action */}
              <button
                type="submit"
                className="login-submit"
                disabled={loading}
              >
                <FiLogIn className="login-submit__icon" aria-hidden="true" />
                <span>{loading ? "Signing in..." : "Sign in"}</span>
              </button>
            </form>

            <footer className="login-auth__footer">
              <div className="login-divider" aria-hidden="true">
                <span className="login-divider__line" />
                <span className="login-divider__text">or</span>
                <span className="login-divider__line" />
              </div>

              <div className="login-support">
                <FaGraduationCap className="login-support__icon" aria-hidden="true" />
                <p className="login-support__text">
                  Trouble signing in? Contact your school administrator.
                </p>
              </div>

              <Link to="/" className="login-auth__back-link">
                <span>Back to home</span>
              </Link>

              <p className="login-auth__meta">
                Grade-sync &bull; {SCHOOL_NAME}
              </p>
            </footer>
          </div>
        </div>
      </section>
    </main>
  );
}

export default LoginPage;
