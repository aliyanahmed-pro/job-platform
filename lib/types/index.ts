// Shared TypeScript types for the job platform
// These mirror the database schema defined in the blueprint

export type JobType = 'full_time' | 'part_time' | 'contract' | 'internship';
export type ExperienceLevel = 'entry' | 'mid' | 'senior' | 'lead';
export type WorkMode = 'remote' | 'hybrid' | 'onsite';
export type JobSource = 'curated' | 'user_manual' | 'user_imported' | 'user_pasted' | 'csv_imported';
export type JobAction = 'passed' | 'saved';

export type ApplicationStatus =
  | 'wishlist'
  | 'applied'
  | 'interview'
  | 'offer'
  | 'hired'
  | 'rejected'
  | 'no_response'
  | 'withdrawn';

export interface Job {
  id: string;
  title: string;
  company: string;
  companyLogo?: string;
  location: string;
  salaryMin?: number;
  salaryMax?: number;
  jobType: JobType;
  experienceLevel: ExperienceLevel;
  workMode: WorkMode;
  description: string;
  requirements: string[];
  // Actual source/employer posting date; null when unknown (not the row's created_at).
  postedAt: string | null;
  source: JobSource;
  createdByUserId?: string;
  matchScore?: number;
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
  jobId: string;
  job?: Job;
  appliedAt: string | null;
  status: ApplicationStatus;
  notes: string;
  externalApplyUrl?: string;
  aiResumeTailoring?: string;
  aiCoverLetterDraft?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ApplicationCommunication {
  id: string;
  userId: string;
  applicationId: string;
  direction: 'inbound' | 'outbound';
  subject: string;
  contentSnippet: string;
  communicationDate: string;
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
  Job,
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
  | 'matchScore'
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
