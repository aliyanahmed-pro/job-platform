'use client';
import { useState } from 'react';
import { Camera, Save, ChevronDown, ChevronUp } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { mockUser, mockApplications } from '@/lib/mock';
import type { UserProfile, JobType, ExperienceLevel } from '@/lib/types';

const EXPERIENCE_LEVELS: ExperienceLevel[] = ['entry', 'mid', 'senior', 'lead'];
const JOB_TYPE_OPTIONS: JobType[] = ['full_time', 'part_time', 'contract', 'internship'];

export default function ProfilePage() {
  const [profile, setProfile] = useState<UserProfile>(mockUser);
  const [isEditing, setIsEditing] = useState(false);
  const [expandedSections, setExpandedSections] = useState<Record<string, boolean>>({
    bio: true,
    preferences: true,
    applications: true,
  });

  const toggleSection = (section: string) => {
    setExpandedSections((prev) => ({ ...prev, [section]: !prev[section] }));
  };

  const profileCompleteness = Math.round(
    [
      profile.fullName,
      profile.headline,
      profile.location,
      profile.bio,
      profile.experienceLevel,
      profile.preferredJobTypes.length > 0,
      profile.preferredLocations.length > 0,
    ].filter(Boolean).length / 7 * 100
  );

  const handleChange = (field: string, value: string) => {
    setProfile((prev) => ({ ...prev, [field]: value }));
  };

  const handleToggleJobType = (jobType: JobType) => {
    setProfile((prev) => ({
      ...prev,
      preferredJobTypes: prev.preferredJobTypes.includes(jobType)
        ? prev.preferredJobTypes.filter((t) => t !== jobType)
        : [...prev.preferredJobTypes, jobType],
    }));
  };

  const handleSave = () => {
    setIsEditing(false);
  };

  return (
    <div className="flex flex-col gap-6 max-w-4xl">
      {/* Page header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight">Profile</h1>
          <p className="mt-0.5 text-sm text-zinc-500">
            Manage your job-hunting identity
          </p>
        </div>
        {isEditing ? (
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={() => setIsEditing(false)}>
              Cancel
            </Button>
            <Button size="sm" onClick={handleSave}>
              <Save className="mr-2 h-3.5 w-3.5" />
              Save
            </Button>
          </div>
        ) : (
          <Button size="sm" onClick={() => setIsEditing(true)}>
            Edit profile
          </Button>
        )}
      </div>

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
                : 'Let&apos;s fill in a few more fields to improve your matches.'}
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
              {profile.fullName.split(' ').map((n) => n[0]).join('')}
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
                value={profile.fullName}
                onChange={(e) => handleChange('fullName', e.target.value)}
                className="text-lg font-bold"
              />
            ) : (
              <h2 className="text-xl font-bold text-zinc-900 dark:text-white">{profile.fullName}</h2>
            )}
            {isEditing ? (
              <Input
                id="headline"
                value={profile.headline}
                onChange={(e) => handleChange('headline', e.target.value)}
                className="mt-1"
              />
            ) : (
              <p className="text-sm text-zinc-500 dark:text-zinc-400 font-medium">{profile.headline}</p>
            )}
            <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-zinc-400">
              <span>{profile.location}</span>
              <span className="text-zinc-300 dark:text-zinc-600">·</span>
              <span className="capitalize">{profile.experienceLevel}</span>
            </div>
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
                value={profile.bio}
                onChange={(e) => handleChange('bio', e.target.value)}
                className="mt-1"
              />
            ) : (
              <p className="text-sm text-zinc-600 dark:text-zinc-300 leading-relaxed">
                {profile.bio || 'No bio yet. Tell us about yourself.'}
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
              <select
                value={profile.experienceLevel}
                onChange={(e) => handleChange('experienceLevel', e.target.value)}
                className="w-full rounded-xl border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-900 focus:outline-none focus:ring-2 focus:ring-indigo-400/50 dark:border-zinc-700 dark:bg-zinc-950 dark:text-white"
              >
                {EXPERIENCE_LEVELS.map((l) => (
                  <option key={l} value={l}>{l.charAt(0).toUpperCase() + l.slice(1)}</option>
                ))}
              </select>
            </div>

            {/* Preferred job types */}
            <div>
              <span className="mb-2 block text-xs font-semibold text-zinc-700 dark:text-zinc-300">Preferred Job Types</span>
              <div className="flex flex-wrap gap-2">
                {JOB_TYPE_OPTIONS.map((jt) => (
                  <button
                    key={jt}
                    onClick={() => handleToggleJobType(jt)}
                    className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                      profile.preferredJobTypes.includes(jt)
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

      {/* My Applications */}
      <div className="rounded-2xl border border-zinc-100 bg-white dark:border-zinc-800 dark:bg-zinc-950">
        <button
          onClick={() => toggleSection('applications')}
          className="flex w-full items-center justify-between p-5"
        >
          <h2 className="text-sm font-bold">My Applications</h2>
          <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-bold text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300">
            {mockApplications.length}
          </span>
          {expandedSections.applications ? <ChevronUp className="h-4 w-4 text-zinc-400" /> : <ChevronDown className="h-4 w-4 text-zinc-400" />}
        </button>
        {expandedSections.applications && (
          <div className="px-5 pb-5 space-y-3">
            {mockApplications.length === 0 ? (
              <p className="text-sm text-zinc-500 dark:text-zinc-400">No applications yet. Start discovering jobs!</p>
            ) : (
              mockApplications.map((app) => {
                const labels = {
                  wishlist: 'Wishlist',
                  applied: 'Applied',
                  interview: 'Interview',
                  offer: 'Offer',
                  hired: 'Hired',
                  rejected: 'Rejected',
                  no_response: 'No Response',
                  withdrawn: 'Withdrawn',
                };
                return (
                  <div key={app.id} className="flex items-center justify-between rounded-xl border border-zinc-100 px-4 py-3 dark:border-zinc-800">
                    <div>
                      <p className="text-sm font-bold text-zinc-900 dark:text-white">
                        {app.job?.title ?? 'Unknown'} · {app.job?.company ?? 'Unknown'}
                      </p>
                      <p className="text-xs text-zinc-500 dark:text-zinc-400">
                        Applied {new Date(app.appliedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
                      </p>
                    </div>
                    <span className="rounded-full bg-zinc-100 px-2 py-0.5 text-[10px] font-bold text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
                      {labels[app.status]}
                    </span>
                  </div>
                );
              })
            )}
          </div>
        )}
      </div>
    </div>
  );
}
