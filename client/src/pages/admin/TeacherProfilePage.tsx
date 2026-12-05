import { useState, type FormEvent } from 'react';
import { updateMyProfile } from '../../api/auth';
import { ApiRequestError } from '../../api/client';
import { useAuth } from '../../auth/AuthContext';
import { AvatarUploader } from '../../components/profile/AvatarUploader';
import { ChangePasswordForm } from '../../components/profile/ChangePasswordForm';
import { BackLink } from '../../components/layout/BackLink';
import { DashboardShell } from '../../components/layout/DashboardShell';
import { Notice } from '../../components/ui/Notice';
import { PageIntro } from '../../components/ui/PageIntro';

export function TeacherProfilePage() {
  const { session, updateUser } = useAuth();
  const user = session?.user;
  const [fullName, setFullName] = useState(user?.name ?? '');
  const [email, setEmail] = useState(user?.email ?? '');
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [passwordChanged, setPasswordChanged] = useState(false);

  if (!user || !session) return null;
  const hasChanges = fullName.trim() !== user.name || email.trim().toLowerCase() !== (user.email ?? '').toLowerCase();

  const handleSave = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    setSaved(false);
    setIsSaving(true);
    try {
      const updated = await updateMyProfile({ fullName: fullName.trim(), email: email.trim() }, session.token);
      updateUser(updated);
      setFullName(updated.name);
      setEmail(updated.email ?? '');
      setSaved(true);
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : 'Could not save your profile.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <DashboardShell
      title="My profile"
      subtitle="Update your details, profile picture and password."
      actions={<BackLink />}
    >
      <section aria-labelledby="teacher-profile-heading" className="flex flex-col gap-8">
        <PageIntro id="teacher-profile-heading" eyebrow="Account" title="Profile management" description="Students see your name and picture in chat and on their grades." />

        <div className="surface flex flex-wrap items-center gap-5 p-6">
          <AvatarUploader accent="gold">
            <p className="truncate text-xl font-semibold text-parchment">{user.name}</p>
            <p className="mt-1 text-sm text-muted">@{user.username}</p>
          </AvatarUploader>
          <div className="ml-auto"><span className="badge-gold">Teacher</span></div>
        </div>

        <div className="grid gap-6 lg:grid-cols-2">
          <form onSubmit={handleSave} className="surface flex flex-col gap-5 p-6" aria-labelledby="teacher-details-heading">
            <div>
              <h3 id="teacher-details-heading" className="text-lg font-semibold text-parchment">Personal details</h3>
              <p className="mt-1 text-sm text-muted">Your username is fixed and can’t be changed here.</p>
            </div>
            <label className="block">
              <span className="field-label">Full name</span>
              <input required maxLength={120} value={fullName} onChange={(event) => setFullName(event.target.value)} className="field" />
            </label>
            <label className="block">
              <span className="field-label">Email address</span>
              <input required type="email" maxLength={254} value={email} onChange={(event) => setEmail(event.target.value)} className="field" />
            </label>
            <div className="rounded-xl border border-night-border bg-white/[0.02] p-4">
              <p className="text-xs text-muted">Username</p>
              <p className="mt-0.5 text-sm font-medium text-parchment">@{user.username}</p>
            </div>
            {error && <Notice tone="error">{error}</Notice>}
            {saved && !hasChanges && <Notice tone="success">Profile saved.</Notice>}
            <button type="submit" disabled={isSaving || !hasChanges} className="btn-primary sm:self-start">
              {isSaving ? 'Saving…' : 'Save changes'}
            </button>
          </form>

          <div className="surface flex flex-col gap-5 p-6">
            <div>
              <h3 className="text-lg font-semibold text-parchment">Password</h3>
              <p className="mt-1 text-sm text-muted">Enter your current password, then choose a new one.</p>
            </div>
            <ChangePasswordForm onChanged={() => setPasswordChanged(true)} />
            {passwordChanged && <Notice tone="success">Password updated.</Notice>}
          </div>
        </div>
      </section>
    </DashboardShell>
  );
}
