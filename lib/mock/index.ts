import type {
  Job,
  UserProfile,
  Application,
  JobActionRecord,
  ApplicationCommunication,
} from '@/lib/types';

// ---------------------------------------------------------------------------
// Mock User Profile
// ---------------------------------------------------------------------------
export const mockUser: UserProfile = {
  id: 'user-001',
  fullName: 'Alex Rivera',
  headline: 'Senior Frontend Engineer',
  location: 'Austin, TX',
  bio: 'Passionate about building delightful user experiences with React and TypeScript. 8 years of experience in web development.',
  resumeStoragePath: null,
  resumeOriginalFilename: null,
  preferredJobTypes: ['full_time'],
  preferredLocations: ['Remote', 'Austin, TX', 'San Francisco, CA'],
  experienceLevel: 'senior',
  desiredSalaryMin: 140000,
  desiredSalaryMax: 180000,
  jobPreferencesKeywords: ['frontend', 'react', 'typescript', 'javascript', 'web'],
  profileCompleteness: 75,
  createdAt: '2024-01-15T10:00:00Z',
  updatedAt: '2024-06-01T14:30:00Z',
};

// ---------------------------------------------------------------------------
// Mock Jobs
// ---------------------------------------------------------------------------
export const mockJobs: Job[] = [
  {
    id: 'job-001',
    title: 'Senior Frontend Engineer',
    company: 'Stripe',
    companyLogo: 'https://logo.clearbit.com/stripe.com',
    location: 'San Francisco, CA / Remote',
    salaryMin: 160000,
    salaryMax: 220000,
    jobType: 'full_time',
    experienceLevel: 'senior',
    workMode: 'hybrid',
    description:
      'Join Stripe\'s frontend platform team to build the tools and infrastructure that power millions of businesses accepting payments online. You\'ll work on our dashboard, APIs, and developer experience — crafting interfaces that handle complex financial data with clarity and precision.',
    requirements: [
      '5+ years of frontend engineering experience',
      'Expert proficiency in React and TypeScript',
      'Experience with large-scale web applications',
      'Strong understanding of web performance and accessibility',
      'Excellent communication and collaboration skills',
    ],
    postedAt: '2024-08-10T09:00:00Z',
    source: 'curated',
    matchScore: 94,
  },
  {
    id: 'job-002',
    title: 'Full Stack Developer',
    company: 'Vercel',
    companyLogo: 'https://logo.clearbit.com/vercel.com',
    location: 'Remote',
    salaryMin: 130000,
    salaryMax: 170000,
    jobType: 'full_time',
    experienceLevel: 'mid',
    workMode: 'remote',
    description:
      'At Vercel, you\'ll help build the platform that powers the modern web. From the Next.js framework to deployment infrastructure, our tools reach millions of developers every day. We\'re looking for full stack engineers who care deeply about developer experience and web performance.',
    requirements: [
      '3+ years of full stack development experience',
      'Proficiency with React and Node.js',
      'Familiarity with serverless architectures',
      'Experience with databases and API design',
      'Passion for web standards and open source',
    ],
    postedAt: '2024-08-12T11:00:00Z',
    source: 'curated',
    matchScore: 88,
  },
  {
    id: 'job-003',
    title: 'Lead UI Engineer',
    company: 'Figma',
    companyLogo: 'https://logo.clearbit.com/figma.com',
    location: 'New York, NY',
    salaryMin: 180000,
    salaryMax: 240000,
    jobType: 'full_time',
    experienceLevel: 'lead',
    workMode: 'hybrid',
    description:
      'Lead the design systems and UI engineering team at Figma. You\'ll define how millions of designers and developers interact with our product every day. This role sits at the intersection of design and engineering — you\'ll ship features, establish patterns, and mentor a team of talented engineers.',
    requirements: [
      '7+ years of UI engineering experience',
      'Deep expertise in design systems and component architecture',
      'Experience leading engineering teams',
      'Strong visual design sensibility',
      'Track record of shipping high-quality products',
    ],
    postedAt: '2024-08-08T08:00:00Z',
    source: 'curated',
    matchScore: 82,
  },
  {
    id: 'job-004',
    title: 'Frontend Engineer — Growth',
    company: 'Notion',
    companyLogo: 'https://logo.clearbit.com/notion.so',
    location: 'San Francisco, CA',
    salaryMin: 145000,
    salaryMax: 195000,
    jobType: 'full_time',
    experienceLevel: 'senior',
    workMode: 'hybrid',
    description:
      'Help shape the future of productivity tools at Notion. Our Growth team focuses on onboarding, activation, and retention — areas where thoughtful UI engineering has massive impact. You\'ll collaborate closely with product, design, and data to ship experiments that help millions work better.',
    requirements: [
      '4+ years of frontend engineering experience',
      'Strong React and TypeScript skills',
      'Experience with A/B testing and experimentation',
      'Data-driven mindset with strong analytical skills',
      'Excellent product sense and attention to detail',
    ],
    postedAt: '2024-08-14T10:00:00Z',
    source: 'curated',
    matchScore: 91,
  },
  {
    id: 'job-005',
    title: 'Software Engineer — Web Platform',
    company: 'Linear',
    companyLogo: 'https://logo.clearbit.com/linear.app',
    location: 'Remote',
    salaryMin: 150000,
    salaryMax: 200000,
    jobType: 'full_time',
    experienceLevel: 'mid',
    workMode: 'remote',
    description:
      'Linear is building the future of project management tools for software teams. Join our Web Platform team to create fast, beautiful, and keyboard-driven experiences. We obsess over performance and craftsmanship — if you believe software can be both powerful and elegant, you\'ll feel right at home.',
    requirements: [
      '3+ years of software engineering experience',
      'Proficiency in TypeScript and React',
      'Passion for performance and user experience',
      'Understanding of modern web APIs and browser internals',
      'Love for keyboard shortcuts and efficient workflows',
    ],
    postedAt: '2024-08-11T09:00:00Z',
    source: 'curated',
    matchScore: 87,
  },
  {
    id: 'job-006',
    title: 'React Native Developer',
    company: 'Duolingo',
    companyLogo: 'https://logo.clearbit.com/duolingo.com',
    location: 'Pittsburgh, PA / Remote',
    salaryMin: 120000,
    salaryMax: 160000,
    jobType: 'full_time',
    experienceLevel: 'mid',
    workMode: 'hybrid',
    description:
      'Duolingo\'s mobile app is used by over 500 million people to learn languages. Join our engineering team to build features that make language learning delightful, gamified, and effective. You\'ll work on React Native across iOS and Android, pushing the boundaries of what mobile web experiences can be.',
    requirements: [
      '2+ years of React Native experience',
      'Experience shipping mobile apps on both iOS and Android',
      'Proficiency in JavaScript/TypeScript',
      'Understanding of native mobile development',
      'Enthusiasm for language learning and education',
    ],
    postedAt: '2024-08-09T14:00:00Z',
    source: 'curated',
    matchScore: 73,
  },
  {
    id: 'job-007',
    title: 'Staff Engineer — Infrastructure',
    company: 'Cloudflare',
    companyLogo: 'https://logo.clearbit.com/cloudflare.com',
    location: 'Austin, TX / Remote',
    salaryMin: 200000,
    salaryMax: 280000,
    jobType: 'full_time',
    experienceLevel: 'lead',
    workMode: 'remote',
    description:
      'Cloudflare is reimagining how the internet works. As a Staff Engineer on our Infrastructure team, you\'ll architect and build the systems that protect and accelerate millions of websites. This is high-scale, high-impact work — you\'ll solve hard problems at the intersection of networking, distributed systems, and developer tooling.',
    requirements: [
      '10+ years of software engineering experience',
      'Deep expertise in distributed systems and networking',
      'Experience with systems programming (Rust, Go, C++)',
      'Track record of technical leadership and mentorship',
      'Understanding of internet protocols and CDN architecture',
    ],
    postedAt: '2024-08-07T08:00:00Z',
    source: 'curated',
    matchScore: 65,
  },
  {
    id: 'job-008',
    title: 'Frontend Engineer — Design Systems',
    company: 'Shopify',
    companyLogo: 'https://logo.clearbit.com/shopify.com',
    location: 'Toronto, ON / Remote',
    salaryMin: 130000,
    salaryMax: 175000,
    jobType: 'full_time',
    experienceLevel: 'senior',
    workMode: 'hybrid',
    description:
      'Shopify\'s Polaris Design System serves thousands of developers building commerce experiences for millions of merchants. You\'ll extend and maintain the component library, establish accessibility standards, and champion developer experience. This role bridges design and engineering to ensure consistency across the Shopify ecosystem.',
    requirements: [
      '4+ years of frontend engineering with design systems focus',
      'Expert knowledge of accessibility standards (WCAG)',
      'Experience with component library development',
      'Strong CSS and visual design skills',
      'Collaborative approach to cross-functional work',
    ],
    postedAt: '2024-08-13T10:00:00Z',
    source: 'curated',
    matchScore: 85,
  },
  {
    id: 'job-009',
    title: 'Software Engineering Intern',
    company: 'Airbnb',
    companyLogo: 'https://logo.clearbit.com/airbnb.com',
    location: 'San Francisco, CA',
    salaryMin: 55000,
    salaryMax: 70000,
    jobType: 'internship',
    experienceLevel: 'entry',
    workMode: 'onsite',
    description:
      'Spend your summer building features used by millions of travelers and hosts on Airbnb\'s platform. Our internship program pairs you with an experienced mentor on a real project — you\'ll ship code to production and present your work to the company at the end of the summer. We look for curious, driven students who love solving problems at scale.',
    requirements: [
      'Currently enrolled in a CS or related degree program',
      'Familiarity with at least one programming language',
      'Internship or project experience preferred',
      'Strong problem-solving and communication skills',
      'Passion for travel and community',
    ],
    postedAt: '2024-08-15T09:00:00Z',
    source: 'curated',
    matchScore: 60,
  },
  {
    id: 'job-010',
    title: 'Contract UX Engineer',
    company: 'GitHub',
    companyLogo: 'https://logo.clearbit.com/github.com',
    location: 'Remote',
    salaryMin: 100,
    salaryMax: 140,
    jobType: 'contract',
    experienceLevel: 'mid',
    workMode: 'remote',
    description:
      'GitHub is looking for a contract UX Engineer to help redesign the code review experience. You\'ll prototype new interactions, build high-fidelity UI components, and collaborate with designers and PMs to bring ideas to life. This is a 6-month contract with potential for extension. Ideal for someone who loves both the craft of design and the craft of code.',
    requirements: [
      '4+ years of frontend or full stack experience',
      'Strong prototyping skills (Figma, code-based)',
      'Experience with design systems and component libraries',
      'Excellent eye for visual and interaction design',
      'Ability to work independently and ship quickly',
    ],
    postedAt: '2024-08-14T16:00:00Z',
    source: 'curated',
    matchScore: 79,
  },
];

// ---------------------------------------------------------------------------
// Mock Job Actions
// ---------------------------------------------------------------------------
export const mockJobActions: JobActionRecord[] = [
  { id: 'action-001', userId: 'user-001', jobId: 'job-002', action: 'saved', createdAt: '2024-08-12T12:00:00Z' },
  { id: 'action-002', userId: 'user-001', jobId: 'job-003', action: 'passed', createdAt: '2024-08-09T09:00:00Z' },
];

// ---------------------------------------------------------------------------
// Mock Applications
// ---------------------------------------------------------------------------
export const mockApplications: Application[] = [
  {
    id: 'app-001',
    userId: 'user-001',
    jobId: 'job-001',
    appliedAt: '2024-08-11T10:00:00Z',
    status: 'interview',
    notes: 'First round scheduled for next Thursday at 2pm PST.',
    externalApplyUrl: 'https://stripe.com/jobs/apply',
    createdAt: '2024-08-11T10:00:00Z',
    updatedAt: '2024-08-13T15:00:00Z',
  },
  {
    id: 'app-002',
    userId: 'user-001',
    jobId: 'job-004',
    appliedAt: '2024-08-14T11:00:00Z',
    status: 'applied',
    notes: 'Applied after the info session. Really excited about the Growth team\'s focus on onboarding.',
    createdAt: '2024-08-14T11:00:00Z',
    updatedAt: '2024-08-14T11:00:00Z',
  },
  {
    id: 'app-003',
    userId: 'user-001',
    jobId: 'job-005',
    appliedAt: '2024-08-10T09:00:00Z',
    status: 'rejected',
    notes: 'Went with a different candidate who had more experience with keyboard-driven UX.',
    createdAt: '2024-08-10T09:00:00Z',
    updatedAt: '2024-08-15T10:00:00Z',
  },
];

// ---------------------------------------------------------------------------
// Mock Communications
// ---------------------------------------------------------------------------
export const mockCommunications: ApplicationCommunication[] = [
  {
    id: 'comm-001',
    userId: 'user-001',
    applicationId: 'app-001',
    direction: 'inbound',
    subject: 'Interview Invitation — Stripe Frontend Engineer',
    contentSnippet: 'Hi Alex, we were impressed by your background and would love to invite you to a 45-minute technical screen...',
    communicationDate: '2024-08-13T10:00:00Z',
    createdAt: '2024-08-13T10:00:00Z',
  },
  {
    id: 'comm-002',
    userId: 'user-001',
    applicationId: 'app-001',
    direction: 'outbound',
    subject: 'Re: Interview Invitation — Stripe Frontend Engineer',
    contentSnippet: 'Hi there, thank you for reaching out! I\'m excited about the opportunity. Thursday at 2pm PST works perfectly...',
    communicationDate: '2024-08-13T14:00:00Z',
    createdAt: '2024-08-13T14:00:00Z',
  },
  {
    id: 'comm-003',
    userId: 'user-001',
    applicationId: 'app-003',
    direction: 'inbound',
    subject: 'Update on Your Application — Linear',
    contentSnippet: 'Hi Alex, thank you for taking the time to apply for the Web Platform role. After careful consideration...',
    communicationDate: '2024-08-15T09:00:00Z',
    createdAt: '2024-08-15T09:00:00Z',
  },
];

// ---------------------------------------------------------------------------
// Utility helpers for mock data
// ---------------------------------------------------------------------------
export function getJobById(id: string): Job | undefined {
  return mockJobs.find((j) => j.id === id);
}

export function getJobsForDiscover(excludeIds: string[] = []): Job[] {
  return mockJobs.filter((j) => !excludeIds.includes(j.id));
}

export function getSavedJobs(): Job[] {
  const savedIds = mockJobActions
    .filter((a) => a.action === 'saved')
    .map((a) => a.jobId);
  return mockJobs.filter((j) => savedIds.includes(j.id));
}

export function getApplicationWithJob(app: Application): Application {
  const job = app.jobId ? getJobById(app.jobId) : undefined;
  return { ...app, job };
}

export const APPLICATION_STATUS_LABELS: Record<string, string> = {
  wishlist: 'Wishlist',
  applied: 'Applied',
  interview: 'Interview',
  offer: 'Offer',
  hired: 'Hired',
  rejected: 'Rejected',
  no_response: 'No Response',
  withdrawn: 'Withdrawn',
};

export const JOB_TYPE_LABELS: Record<string, string> = {
  full_time: 'Full-time',
  part_time: 'Part-time',
  contract: 'Contract',
  internship: 'Internship',
};

export const WORK_MODE_LABELS: Record<string, string> = {
  remote: 'Remote',
  hybrid: 'Hybrid',
  onsite: 'On-site',
};

export const EXPERIENCE_LEVEL_LABELS: Record<string, string> = {
  entry: 'Entry Level',
  mid: 'Mid Level',
  senior: 'Senior',
  lead: 'Lead / Principal',
};
