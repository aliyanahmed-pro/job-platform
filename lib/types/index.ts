// Shared TypeScript types for the job platform
// These mirror the database schema defined in the blueprint

export type JobType = 'full_time' | 'part_time' | 'contract' | 'internship';
export type ExperienceLevel = 'entry' | 'mid' | 'senior' | 'lead';
export type WorkMode = 'remote' | 'hybrid' | 'onsite';
export type JobSource = 'curated' | 'user_manual' | 'user_imported' | 'user_pasted' | 'csv_imported';
export type JobAction = 'passed' | 'saved';

export const APPLICATION_STATUSES = [
  'wishlist', 'applied', 'interview', 'offer', 'hired', 'rejected', 'no_response', 'withdrawn',
] as const;
export type ApplicationStatus = typeof APPLICATION_STATUSES[number];
export const COMMUNICATION_DIRECTIONS = ['inbound', 'outbound'] as const;
export type CommunicationDirection = typeof COMMUNICATION_DIRECTIONS[number];

export interface Job {
  id: string;
  title: string;
  company: string;
  companyLogo?: string;
  location: string;
  salaryMin?: number;
  salaryMax?: number;
  jobType: JobType | null;
  experienceLevel: ExperienceLevel | null;
  workMode: WorkMode | null;
  description: string;
  requirements: string[];
  // Actual source/employer posting date; null when unknown (not the row's created_at).
  postedAt: string | null;
  source: JobSource;
  createdByUserId?: string;
  // Legacy shared/curated value; never a personalized score.
  matchScore?: number;
}

// Request-derived data only; never mapped from jobs.match_score.
export interface PersonalizedMatch {
  personalizedMatchScore?: number | null;
}
export type PersonalizedJob = Omit<Job, 'matchScore'> & PersonalizedMatch;
export interface SavedJobItem extends PersonalizedJob {
  savedAt: string;
}

export interface UserProfile {
  id: string;
  fullName: string;
  headline: string;
  location: string;
  bio: string;
  resumeUrl?: string;
  resumeStoragePath: string | null;
  resumeOriginalFilename: string | null;
  preferredJobTypes: JobType[];
  preferredLocations: string[];
  experienceLevel: ExperienceLevel | '';
  desiredSalaryMin?: number;
  desiredSalaryMax?: number;
  jobPreferencesKeywords: string[];
  profileCompleteness: number;
  createdAt: string;
  updatedAt: string;
}

export interface JobActionRecord {
  id: string;
  userId: string;
  jobId: string;
  action: JobAction;
  createdAt: string;
}

export interface Application {
  id: string;
  userId: string;
  jobId: string | null;
  job?: Job;
  appliedAt: string | null;
  status: ApplicationStatus;
  notes: string | null;
  externalApplyUrl?: string | null;
  aiResumeTailoring?: string | null;
  aiCoverLetterDraft?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ApplicationCommunication {
  id: string;
  userId: string;
  applicationId: string;
  direction: CommunicationDirection;
  subject: string | null;
  contentSnippet: string | null;
  communicationDate: string | null;
  createdAt: string;
}

export interface User {
  id: string;
  email: string;
  createdAt: string;
}

// Utility types
export type JobListItem = Pick<
  Job,
  'id' | 'title' | 'company' | 'companyLogo' | 'location' | 'salaryMin' | 'salaryMax' | 'jobType' | 'workMode' | 'postedAt'
> & { savedAt?: string };

export type JobCardItem = Pick<
  PersonalizedJob,
  | 'id'
  | 'title'
  | 'company'
  | 'companyLogo'
  | 'location'
  | 'salaryMin'
  | 'salaryMax'
  | 'jobType'
  | 'experienceLevel'
  | 'workMode'
  | 'description'
  | 'requirements'
  | 'postedAt'
  | 'personalizedMatchScore'
>;

// Form state helpers
export type AuthFormState = {
  error?: string;
  success?: boolean;
};

export type JobActionState = {
  error?: string;
  success?: boolean;
  jobId?: string;
};
