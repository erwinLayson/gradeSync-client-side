import { useEffect, useState } from "react";
import { FiSave } from "react-icons/fi";

import { useUser } from "../../hooks/useUser";
import { getAPICall, patchAPICall, putAPICall } from "../../api/api";
import { toast } from "../../helper/toast";
import { PageHeader, PageSection, PageShell } from "../../components/PageLayout";
import Skeleton from "../../components/Skeleton";


import "../../style/facultySettings.css";

// ==================== Types ====================

interface FacultyProfile {
    id: number;
    userId: number;
    email: string;
    firstname: string;
    middlename: string;
    lastname: string;
    suffix: string | null;
    fullname: string;
}

interface PasswordForm {
    currentPassword: string;
    newPassword: string;
    confirmPassword: string;
}

// ==================== Component ====================

export default function FacultySettings() {
    const { user } = useUser();

    // Profile state
    const [profile, setProfile] = useState<FacultyProfile | null>(null);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);

    // Password state
    const [passwordForm, setPasswordForm] = useState<PasswordForm>({
        currentPassword: "",
        newPassword: "",
        confirmPassword: "",
    });
    const [changingPassword, setChangingPassword] = useState(false);

    // ==================== Fetch Profile ====================
    useEffect(() => {
        async function fetchProfile() {
            if (!user?.id) return;
            try {
                const response = await getAPICall<FacultyProfile>(
                    `/faculties/by-user/${user.id}`
                );
                setProfile(response.data ?? null);
            } catch {
                // Error toast handled by API interceptor
            } finally {
                setLoading(false);
            }
        }
        fetchProfile();
    }, [user?.id]);

    // ==================== Profile Handlers ====================
    async function handleSaveProfile(e: React.FormEvent) {
        e.preventDefault();
        if (!profile || saving) return;

        setSaving(true);
        try {
            await patchAPICall(
                `/faculties/${profile.id}`,
                {
                    email: profile.email,
                    firstname: profile.firstname,
                    middlename: profile.middlename,
                    lastname: profile.lastname,
                    suffix: profile.suffix,
                },
                { toast: false }
            );
            toast.success("Profile updated successfully");
        } catch {
            // Error toast handled by API interceptor
        } finally {
            setSaving(false);
        }
    }

    function handleProfileChange(field: keyof FacultyProfile, value: string) {
        setProfile((prev) => (prev ? { ...prev, [field]: value } : null));
    }

    // ==================== Password Handlers ====================
    async function handleChangePassword(e: React.FormEvent) {
        e.preventDefault();
        if (!profile || changingPassword) return;

        if (!passwordForm.currentPassword || !passwordForm.newPassword) {
            toast.warning("Please fill in all password fields");
            return;
        }

        if (passwordForm.newPassword !== passwordForm.confirmPassword) {
            toast.warning("New passwords do not match");
            return;
        }

        if (passwordForm.newPassword.length < 8) {
            toast.warning("Password must be at least 8 characters");
            return;
        }

        setChangingPassword(true);
        try {
            await putAPICall(
                `/users/${profile.userId}`,
                {
                    currentPassword: passwordForm.currentPassword,
                    password: passwordForm.newPassword,
                },
                { toast: false }
            );
            toast.success("Password changed successfully");
            setPasswordForm({
                currentPassword: "",
                newPassword: "",
                confirmPassword: "",
            });
        } catch {
            // Error toast handled by API interceptor
        } finally {
            setChangingPassword(false);
        }
    }

    // ====================
    if (loading) {
        return (
            <PageShell className="faculty-settings" busy>
                <div className="faculty-settings__header">
                    <div className="skeleton__bar" style={{ width: "8rem", height: "1.5rem" }} />
                    <div className="skeleton__bar mt-2" style={{ width: "14rem", height: "0.875rem" }} />
                </div>
                <PageSection className="faculty-settings__card" flush>
                    <div className="p-5">
                        <Skeleton lines={4} gap="1rem" />
                    </div>
                </PageSection>
                <PageSection className="faculty-settings__card" flush>
                    <div className="p-5">
                        <Skeleton lines={2} gap="1rem" />
                    </div>
                </PageSection>
            </PageShell>
        );
    }

    return (
        <PageShell className="faculty-settings">
            {/* Header */}
            <PageHeader title="Settings" description="Manage your profile and preferences" />

            {/* Profile Section */}
            <PageSection
                className="faculty-settings__card"
                title="Profile Information"
                description="Update your personal details"
                flush
            >
                <form onSubmit={handleSaveProfile} className="p-5">
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        {/* First Name */}
                        <div className="flex flex-col gap-1.5">
                            <label htmlFor="fs-firstname" className="text-sm font-semibold">First Name</label>
                            <input
                                id="fs-firstname"
                                type="text"
                                value={profile?.firstname ?? ""}
                                onChange={(e) => handleProfileChange("firstname", e.target.value)}
                                className="rounded-lg bg-[var(--surface-subtle)] px-3 py-2.5 text-sm focus:bg-white"
                            />
                        </div>

                        {/* Middle Name */}
                        <div className="flex flex-col gap-1.5">
                            <label htmlFor="fs-middlename" className="text-sm font-semibold">Middle Name</label>
                            <input
                                id="fs-middlename"
                                type="text"
                                value={profile?.middlename ?? ""}
                                onChange={(e) => handleProfileChange("middlename", e.target.value)}
                                className="rounded-lg bg-[var(--surface-subtle)] px-3 py-2.5 text-sm focus:bg-white"
                            />
                        </div>

                        {/* Last Name */}
                        <div className="flex flex-col gap-1.5">
                            <label htmlFor="fs-lastname" className="text-sm font-semibold">Last Name</label>
                            <input
                                id="fs-lastname"
                                type="text"
                                value={profile?.lastname ?? ""}
                                onChange={(e) => handleProfileChange("lastname", e.target.value)}
                                className="rounded-lg bg-[var(--surface-subtle)] px-3 py-2.5 text-sm focus:bg-white"
                            />
                        </div>

                        {/* Suffix */}
                        <div className="flex flex-col gap-1.5">
                            <label htmlFor="fs-suffix" className="text-sm font-semibold">Suffix (Optional)</label>
                            <select
                                id="fs-suffix"
                                value={profile?.suffix ?? ""}
                                onChange={(e) => handleProfileChange("suffix", e.target.value)}
                                className="rounded-lg bg-[var(--surface-subtle)] px-3 py-2.5 text-sm focus:bg-white"
                            >
                                <option value="">None</option>
                                <option value="Jr.">Jr.</option>
                                <option value="Sr.">Sr.</option>
                                <option value="II">II</option>
                                <option value="III">III</option>
                                <option value="IV">IV</option>
                                <option value="V">V</option>
                            </select>
                        </div>

                        {/* Email */}
                        <div className="flex flex-col gap-1.5 sm:col-span-2">
                            <label htmlFor="fs-email" className="text-sm font-semibold">Email</label>
                            <input
                                id="fs-email"
                                type="email"
                                value={profile?.email ?? ""}
                                onChange={(e) => handleProfileChange("email", e.target.value)}
                                className="rounded-lg bg-[var(--surface-subtle)] px-3 py-2.5 text-sm focus:bg-white"
                            />
                            <p className="text-xs text-neutral-400">This is also your login email</p>
                        </div>
                    </div>

                    <div className="mt-5 flex justify-end">
                        <button
                            type="submit"
                            disabled={saving}
                            className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-[var(--primary,#0d432b)] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[var(--primary-hover,#093220)] active:scale-[0.98] disabled:opacity-50"
                        >
                            <FiSave size={16} />
                            {saving ? "Saving..." : "Save Profile"}
                        </button>
                    </div>
                </form>
            </PageSection>

            {/* Password Section */}
            <PageSection
                className="faculty-settings__card"
                title="Change Password"
                description="Update your account password"
                flush
            >
                <form onSubmit={handleChangePassword} className="p-5">
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                        {/* Current Password */}
                        <div className="flex flex-col gap-1.5">
                            <label htmlFor="fs-current-pw" className="text-sm font-semibold">Current Password</label>
                            <input
                                id="fs-current-pw"
                                type="password"
                                value={passwordForm.currentPassword}
                                onChange={(e) =>
                                    setPasswordForm((prev) => ({ ...prev, currentPassword: e.target.value }))
                                }
                                className="rounded-lg bg-[var(--surface-subtle)] px-3 py-2.5 text-sm focus:bg-white"
                            />
                        </div>

                        {/* New Password */}
                        <div className="flex flex-col gap-1.5">
                            <label htmlFor="fs-new-pw" className="text-sm font-semibold">New Password</label>
                            <input
                                id="fs-new-pw"
                                type="password"
                                value={passwordForm.newPassword}
                                onChange={(e) =>
                                    setPasswordForm((prev) => ({ ...prev, newPassword: e.target.value }))
                                }
                                className="rounded-lg bg-[var(--surface-subtle)] px-3 py-2.5 text-sm focus:bg-white"
                            />
                        </div>

                        {/* Confirm Password */}
                        <div className="flex flex-col gap-1.5">
                            <label htmlFor="fs-confirm-pw" className="text-sm font-semibold">Confirm New Password</label>
                            <input
                                id="fs-confirm-pw"
                                type="password"
                                value={passwordForm.confirmPassword}
                                onChange={(e) =>
                                    setPasswordForm((prev) => ({ ...prev, confirmPassword: e.target.value }))
                                }
                                className="rounded-lg bg-[var(--surface-subtle)] px-3 py-2.5 text-sm focus:bg-white"
                            />
                        </div>
                    </div>

                    <div className="mt-5 flex justify-end">
                        <button
                            type="submit"
                            disabled={changingPassword}
                            className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-orange-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-orange-700 active:scale-[0.98] disabled:opacity-50"
                        >
                            <FiSave size={16} />
                            {changingPassword ? "Changing..." : "Change Password"}
                        </button>
                    </div>
                </form>
            </PageSection>


        </PageShell>
    );
}
