'use client';
import { useState, useTransition, useEffect, useRef } from 'react';
import { Camera, Save, ChevronDown, ChevronUp, AlertCircle, CheckCircle2, Upload, FileText, Trash2, Loader2, Replace } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { signOut } from '@/lib/actions/auth';
import { saveProfile } from '@/app/actions/profile';
import { uploadResume, removeResume, getSignedResumeUrl } from '@/app/actions/resume';
import type { UserProfile, JobType, ExperienceLevel } from '@/lib/types';

const EXPERIENCE_LEVELS: ExperienceLevel[] = ['entry', 'mid', 'senior', 'lead'];
const JOB_TYPE_OPTIONS: JobType[] = ['full_time', 'part_time', 'contract', 'internship'];

interface ProfileFormProps {
  profile: UserProfile;
  applicationCount: number | null;
}

export function ProfileForm({ profile, applicationCount }: ProfileFormProps) {
  const [isEditing, setIsEditing] = useState(false);
  const [expandedSections, setExpandedSections] = useState<Record<string, boolean>>({
    bio: true,
    preferences: true,
    applications: true,
    resume: false,
  });
  const [pending, startTransition] = useTransition();
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // Resume state
  const [signedUrl, setSignedUrl] = useState<string | null>(null);
  const [resumeUploading, setResumeUploading] = useState(false);
  const [resumeReplacing, setResumeReplacing] = useState(false);
  const [resumeRemoving, setResumeRemoving] = useState(false);
  const [resumeFile, setResumeFile] = useState<File | null>(null);
  const [resumeFilename, setResumeFilename] = useState<string | null>(profile.resumeOriginalFilename);
  const [hasResume, setHasResume] = useState(!!profile.resumeStoragePath);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Derive the effective resume URL from props + the fetched signed URL
  // const resumeUrl = profile.resumeStoragePath ? signedUrl : null;

  // Load signed URL when profile has a resume
  useEffect(() => {
    if (!profile.resumeStoragePath) {
      return;
    }
    let cancelled = false;
    getSignedResumeUrl().then((result) => {
      if (cancelled) return;
      if ('url' in result) {
        setSignedUrl(result.url);
      } else {
        setSignedUrl(null);
      }
    }).catch(() => {
      if (!cancelled) setSignedUrl(null);
    });
    return () => { cancelled = true; };
  }, [profile.resumeStoragePath]);

  const [formData, setFormData] = useState<UserProfile>(profile);

  const toggleSection = (section: string) => {
    setExpandedSections((prev) => ({ ...prev, [section]: !prev[section] }));
  };

  const profileCompleteness = Math.round(
    [
      !!formData.fullName,
      !!formData.headline,
      formData.location.trim().length > 0,
      !!formData.bio,
      !!formData.experienceLevel,
      formData.preferredJobTypes.length > 0,
      formData.preferredLocations.length > 0,
    ].filter(Boolean).length / 7 * 100
  );

  const handleChange = (field: string, value: string) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
    setFeedback(null);
  };

  const handleToggleJobType = (jobType: JobType) => {
    setFormData((prev) => ({
      ...prev,
      preferredJobTypes: prev.preferredJobTypes.includes(jobType)
        ? prev.preferredJobTypes.filter((t) => t !== jobType)
        : [...prev.preferredJobTypes, jobType],
    }));
    setFeedback(null);
  };

  const handleSave = () => {
    setFeedback(null);
    startTransition(async () => {
      const payload = new FormData();
      payload.set('fullName', formData.fullName);
      payload.set('headline', formData.headline);
      payload.set('location', formData.location);
      payload.set('bio', formData.bio);
      payload.set('experienceLevel', formData.experienceLevel);
      payload.set('preferredJobTypes', JSON.stringify(formData.preferredJobTypes));
      payload.set('preferredLocations', JSON.stringify(formData.preferredLocations));
      if (formData.desiredSalaryMin !== undefined) {
        payload.set('desiredSalaryMin', String(formData.desiredSalaryMin));
      }
      if (formData.desiredSalaryMax !== undefined) {
        payload.set('desiredSalaryMax', String(formData.desiredSalaryMax));
      }
      payload.set('jobPreferencesKeywords', JSON.stringify(formData.jobPreferencesKeywords));

      const result = await saveProfile(payload);

      if (result.error) {
        setFeedback({ type: 'error', message: result.error });
      } else if (result.success) {
        setIsEditing(false);
        setFeedback({ type: 'success', message: 'Profile saved successfully!' });
        if (result.data) {
          setFormData({
            ...formData,
            fullName: result.data.full_name ?? formData.fullName,
            headline: result.data.headline ?? formData.headline,
            location: result.data.location ?? formData.location,
            bio: result.data.bio ?? formData.bio,
            preferredJobTypes: (result.data.preferred_job_types as JobType[]) ?? formData.preferredJobTypes,
            preferredLocations: (result.data.preferred_locations as string[]) ?? formData.preferredLocations,
            experienceLevel: ((result.data.experience_level as ExperienceLevel | null) ?? formData.experienceLevel) || '',
            desiredSalaryMin: result.data.desired_salary_min ?? undefined,
            desiredSalaryMax: result.data.desired_salary_max ?? undefined,
            jobPreferencesKeywords: (result.data.job_preferences_keywords as string[]) ?? formData.jobPreferencesKeywords,
            profileCompleteness: result.data.profile_completeness ?? formData.profileCompleteness,
          });
        }
        setTimeout(() => setFeedback(null), 3000);
      }
    });
  };

  const handleResumeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] ?? null;
    setResumeFile(file);
    setFeedback(null);
    // Reset the input so the same file can be re-selected if needed
    if (e.target) {
      e.target.value = '';
    }
    if (!file) return;

    const replacing = hasResume;
    if (replacing) {
      setResumeReplacing(true);
    } else {
      setResumeUploading(true);
    }

    const formData = new FormData();
    formData.set('resume', file);
    uploadResume(formData)
      .then((result) => {
        if (!result.success) {
          setFeedback({ type: 'error', message: result.error });
        } else {
          setResumeFile(null);
          setHasResume(true);
          setResumeFilename(file.name);
          // Refresh the signed URL for the new file
          getSignedResumeUrl().then((urlResult) => {
            if ('url' in urlResult) {
              setSignedUrl(urlResult.url);
            } else {
              setSignedUrl(null);
            }
          }).catch(() => setSignedUrl(null));
          if (result.message) {
            setFeedback({ type: 'success', message: result.message });
          } else {
            setFeedback({ type: 'success', message: replacing ? 'Resume replaced successfully!' : 'Resume uploaded successfully!' });
          }
        }
      })
      .catch(() => {
        setFeedback({ type: 'error', message: 'Failed to upload resume.' });
      })
      .finally(() => {
        if (replacing) {
          setResumeReplacing(false);
        } else {
          setResumeUploading(false);
        }
      });
  };

  const handleRemoveResume = async () => {
    setResumeRemoving(true);
    try {
      const result = await removeResume();
      if (!result.success) {
        setFeedback({ type: 'error', message: result.error });
      } else {
        setSignedUrl(null);
        setResumeFile(null);
        setHasResume(false);
        setResumeFilename(null);
        if (result.warning) {
          setFeedback({ type: 'success', message: result.warning });
        } else {
          setFeedback({ type: 'success', message: 'Resume removed successfully!' });
        }
      }
    } catch {
      setFeedback({ type: 'error', message: 'Failed to remove resume.' });
    } finally {
      setResumeRemoving(false);
    }
  };

  return (
    <>
      {/* Page header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight">Profile</h1>
          <p className="mt-0.5 text-sm text-zinc-500">
            Manage your job-hunting identity
          </p>
        </div>
        {profile.id && (isEditing ? (
          <div className="flex gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setFormData(profile);
                setIsEditing(false);
                setFeedback(null);
              }}
              disabled={pending}
            >
              Cancel
            </Button>
            <Button size="sm" onClick={handleSave} disabled={pending}>
              {pending ? 'Saving...' : (
                <>
                  <Save className="mr-2 h-3.5 w-3.5" />
                  Save
                </>
              )}
            </Button>
          </div>
        ) : (
          <Button size="sm" onClick={() => setIsEditing(true)}>
            Edit profile
          </Button>
        ))}
      </div>

      {/* Feedback messages */}
      {feedback && (
        <div
          className={`rounded-2xl px-5 py-4 ${
            feedback.type === 'success'
              ? 'border border-emerald-200 bg-emerald-50 dark:border-emerald-800 dark:bg-emerald-950/30'
              : 'border border-rose-200 bg-rose-50 dark:border-rose-800 dark:bg-rose-950/30'
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.type === 'success' ? (
              <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
            ) : (
              <AlertCircle className="h-4 w-4 text-rose-600 dark:text-rose-400" />
            )}
            <p
              className={`text-sm font-medium ${
                feedback.type === 'success'
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : 'text-rose-700 dark:text-rose-400'
              }`}
            >
              {feedback.message}
            </p>
          </div>
        </div>
      )}

      {/* Profile completeness */}
      <div className="rounded-2xl border border-zinc-100 bg-white p-5 shadow-sm dark:border-zinc-800 dark:bg-zinc-950">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-sm font-bold">Profile completeness</p>
            <p className="text-xs text-zinc-500">
              {profileCompleteness >= 75
                ? 'Great job! Your profile is looking strong.'
                : profileCompleteness >= 50
                ? 'Good progress. Add a few more details.'
                : "Let's fill in a few more fields to improve your matches."}
            </p>
          </div>
          <span className="inline-flex items-center justify-center rounded-full bg-indigo-50 px-3 py-1 text-sm font-bold text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300">
            {profileCompleteness}%
          </span>
        </div>
        <div className="mt-3 h-2 rounded-full bg-zinc-100 dark:bg-zinc-800 overflow-hidden">
          <div
            className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-violet-500 transition-all duration-500"
            style={{ width: `${profileCompleteness}%` }}
          />
        </div>
      </div>

      {/* Profile info card */}
      <div className="rounded-2xl border border-zinc-100 bg-white p-5 shadow-sm dark:border-zinc-800 dark:bg-zinc-950">
        <div className="flex items-start gap-4">
          <div className="relative">
            <div className="flex h-20 w-20 items-center justify-center rounded-full bg-gradient-to-br from-indigo-400 to-violet-500 text-lg font-bold text-white">
              {formData.fullName.split(' ').map((n) => n[0]).join('') || '?'}
            </div>
            {isEditing && (
              <button className="absolute -bottom-1 -right-1 flex h-7 w-7 items-center justify-center rounded-full bg-white shadow-sm ring-2 ring-zinc-100 dark:ring-zinc-800">
                <Camera className="h-3.5 w-3.5 text-zinc-500" />
              </button>
            )}
          </div>
          <div className="min-w-0 flex-1">
            {isEditing ? (
              <Input
                id="fullName"
                value={formData.fullName}
                onChange={(e) => handleChange('fullName', e.target.value)}
                className="text-lg font-bold"
                disabled={pending}
              />
            ) : (
              <h2 className="text-xl font-bold text-zinc-900 dark:text-white">{formData.fullName || 'Your Name'}</h2>
            )}
            {isEditing ? (
              <Input
                id="headline"
                value={formData.headline}
                onChange={(e) => handleChange('headline', e.target.value)}
                className="mt-1"
                disabled={pending}
              />
            ) : (
              <p className="text-sm text-zinc-500 dark:text-zinc-400 font-medium">{formData.headline || 'Add a headline'}</p>
            )}
            {isEditing ? (
              <Input
                id="location"
                value={formData.location}
                onChange={(e) => handleChange('location', e.target.value)}
                className="mt-1"
                placeholder="e.g. San Francisco, CA"
                disabled={pending}
              />
            ) : (
              <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-zinc-400">
                <span>{formData.location || 'Unknown location'}</span>
                <span className="text-zinc-300 dark:text-zinc-600">·</span>
                <span className="capitalize">{formData.experienceLevel || 'Not set'}</span>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Bio */}
      <div className="rounded-2xl border border-zinc-100 bg-white dark:border-zinc-800 dark:bg-zinc-950">
        <button
          onClick={() => toggleSection('bio')}
          className="flex w-full items-center justify-between p-5"
        >
          <h2 className="text-sm font-bold">Bio</h2>
          {expandedSections.bio ? <ChevronUp className="h-4 w-4 text-zinc-400" /> : <ChevronDown className="h-4 w-4 text-zinc-400" />}
        </button>
        {expandedSections.bio && (
          <div className="px-5 pb-5">
            {isEditing ? (
              <Input
                id="bio"
                value={formData.bio}
                onChange={(e) => handleChange('bio', e.target.value)}
                className="mt-1"
                disabled={pending}
              />
            ) : (
              <p className="text-sm text-zinc-600 dark:text-zinc-300 leading-relaxed">
                {formData.bio || 'No bio yet. Tell us about yourself.'}
              </p>
            )}
          </div>
        )}
      </div>

      {/* Preferences */}
      <div className="rounded-2xl border border-zinc-100 bg-white dark:border-zinc-800 dark:bg-zinc-950">
        <button
          onClick={() => toggleSection('preferences')}
          className="flex w-full items-center justify-between p-5"
        >
          <h2 className="text-sm font-bold">Preferences</h2>
          {expandedSections.preferences ? <ChevronUp className="h-4 w-4 text-zinc-400" /> : <ChevronDown className="h-4 w-4 text-zinc-400" />}
        </button>
        {expandedSections.preferences && (
          <div className="px-5 pb-5 space-y-5">
            {/* Experience level */}
            <div>
              <label className="mb-2 block text-xs font-semibold text-zinc-700 dark:text-zinc-300">Experience Level</label>
              {isEditing ? (
                <select
                  value={formData.experienceLevel}
                  onChange={(e) => handleChange('experienceLevel', e.target.value)}
                  className="w-full rounded-xl border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-900 focus:outline-none focus:ring-2 focus:ring-indigo-400/50 dark:border-zinc-700 dark:bg-zinc-950 dark:text-white"
                  disabled={pending}
                >
                  <option value="">Select level</option>
                  {EXPERIENCE_LEVELS.map((l) => (
                    <option key={l} value={l}>{l.charAt(0).toUpperCase() + l.slice(1)}</option>
                  ))}
                </select>
              ) : (
                <p className="text-sm text-zinc-600 dark:text-zinc-300 capitalize">{formData.experienceLevel || 'Not set'}</p>
              )}
            </div>

            {/* Preferred job types */}
            <div>
              <span className="mb-2 block text-xs font-semibold text-zinc-700 dark:text-zinc-300">Preferred Job Types</span>
              <div className="flex flex-wrap gap-2">
                {JOB_TYPE_OPTIONS.map((jt) => (
                  <button
                    key={jt}
                    onClick={() => isEditing && handleToggleJobType(jt)}
                    disabled={!isEditing || pending}
                    className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                      formData.preferredJobTypes.includes(jt)
                        ? 'bg-indigo-600 text-white'
                        : 'bg-zinc-100 text-zinc-600 hover:bg-zinc-200 dark:bg-zinc-800 dark:text-zinc-300'
                    }`}
                  >
                    {jt.replace('_', ' ')}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Resume / CV */}
      <div className="rounded-2xl border border-zinc-100 bg-white dark:border-zinc-800 dark:bg-zinc-950">
        <button
          onClick={() => toggleSection('resume')}
          className="flex w-full items-center justify-between p-5"
        >
          <h2 className="text-sm font-bold">Resume / CV</h2>
          {expandedSections.resume ? <ChevronUp className="h-4 w-4 text-zinc-400" /> : <ChevronDown className="h-4 w-4 text-zinc-400" />}
        </button>
        {expandedSections.resume && (
          <div className="px-5 pb-5 space-y-4">
            <input
              id="resume-file-input"
              ref={fileInputRef}
              type="file"
              accept=".pdf,.doc,.docx"
              onChange={handleResumeChange}
              className="hidden"
            />
            {hasResume ? (
              /* Resume exists: file card */
              <div className="flex flex-col sm:flex-row items-start sm:items-center gap-3">
                <div className="flex items-center gap-2 text-sm text-zinc-600 dark:text-zinc-300">
                  <FileText className="h-4 w-4" />
                  <span className="font-medium">{resumeFilename}</span>
                </div>
                {signedUrl && (
                  <a
                    href={signedUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-sm font-medium text-indigo-600 hover:text-indigo-700 dark:text-indigo-400"
                  >
                    View / Download
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={resumeReplacing}
                  className="inline-flex items-center gap-1.5 text-sm font-medium text-amber-600 hover:text-amber-700 disabled:opacity-50"
                >
                  {resumeReplacing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Replace className="h-3.5 w-3.5" />}
                  {resumeReplacing ? 'Replacing...' : 'Replace'}
                </button>
                <button
                  type="button"
                  onClick={handleRemoveResume}
                  disabled={resumeRemoving}
                  className="inline-flex items-center gap-1.5 text-sm font-medium text-rose-600 hover:text-rose-700 disabled:opacity-50"
                >
                  {resumeRemoving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
                  {resumeRemoving ? 'Removing...' : 'Remove'}
                </button>
              </div>
            ) : (
              /* No resume: single upload button */
              <div className="flex flex-col sm:flex-row items-start sm:items-center gap-3">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={resumeUploading}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
                >
                  <Upload className="h-3.5 w-3.5" />
                  Upload Resume
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* My Applications */}
      <div className="rounded-2xl border border-zinc-100 bg-white dark:border-zinc-800 dark:bg-zinc-950">
        <button
          onClick={() => toggleSection('applications')}
          className="flex w-full items-center justify-between p-5"
        >
          <h2 className="text-sm font-bold">My Applications</h2>
          <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-bold text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300">
            {applicationCount ?? 'Unavailable'}
          </span>
          {expandedSections.applications ? <ChevronUp className="h-4 w-4 text-zinc-400" /> : <ChevronDown className="h-4 w-4 text-zinc-400" />}
        </button>
        {expandedSections.applications && (
          <div className="px-5 pb-5 space-y-3">
            <p className="text-sm text-zinc-500 dark:text-zinc-400">
              {applicationCount === null
                ? 'Unable to load your application count.'
                : applicationCount === 0
                ? 'No applications yet. Start discovering jobs!'
                : `You have ${applicationCount} application${applicationCount === 1 ? '' : 's'}.`}
            </p>
          </div>
        )}
      </div>

      <Button variant="outline" disabled={pending} onClick={() => startTransition(async () => {
        const result = await signOut();
        setFeedback({ type: 'error', message: result.error });
      })}>Sign out</Button>

      {/* Action buttons */}
      {isEditing && (
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={() => { setIsEditing(false); setFeedback(null); }} disabled={pending}>
            Cancel
          </Button>
          <Button size="sm" onClick={handleSave} disabled={pending}>
            {pending ? 'Saving...' : (
              <>
                <Save className="mr-2 h-3.5 w-3.5" />
                Save
              </>
            )}
          </Button>
        </div>
      )}
    </>
  );
}
