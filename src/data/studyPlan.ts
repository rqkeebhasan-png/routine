import type {
  ExamItem,
  RoutinePhase,
  SubjectCode,
  SubjectMeta,
} from '../types';

export const SUBJECTS: Record<SubjectCode, SubjectMeta> = {
  CHE: {
    code: 'CHE',
    nameEn: 'Chemistry',
    nameBn: 'রসায়ন',
    shortEn: 'CHE',
    shortBn: 'রসায়ন',
    color: '#10B981',
    softBg: 'rgba(16, 185, 129, 0.12)',
    borderColor: 'rgba(16, 185, 129, 0.35)',
    examDate: '2027-01-04',
  },
  EEE: {
    code: 'EEE',
    nameEn: 'Basic Electrical',
    nameBn: 'বেসিক ইলেকট্রিক্যাল',
    shortEn: 'EEE',
    shortBn: 'ইইই',
    color: '#F59E0B',
    softBg: 'rgba(245, 158, 11, 0.12)',
    borderColor: 'rgba(245, 158, 11, 0.35)',
    examDate: '2027-01-10',
  },
  PHY: {
    code: 'PHY',
    nameEn: 'Physics',
    nameBn: 'পদার্থবিজ্ঞান',
    shortEn: 'PHY',
    shortBn: 'ফিজিক্স',
    color: '#38BDF8',
    softBg: 'rgba(56, 189, 248, 0.12)',
    borderColor: 'rgba(56, 189, 248, 0.35)',
    examDate: '2027-01-14',
  },
  MAT: {
    code: 'MAT',
    nameEn: 'Calculus',
    nameBn: 'ক্যালকুলাস',
    shortEn: 'MAT',
    shortBn: 'ম্যাথ',
    color: '#A78BFA',
    softBg: 'rgba(167, 139, 250, 0.12)',
    borderColor: 'rgba(167, 139, 250, 0.35)',
    examDate: '2027-01-18',
  },
  CIT: {
    code: 'CIT',
    nameEn: 'Structured Programming',
    nameBn: 'স্ট্রাকচার্ড প্রোগ্রামিং',
    shortEn: 'CIT',
    shortBn: 'সিআইটি',
    color: '#FB7185',
    softBg: 'rgba(251, 113, 133, 0.12)',
    borderColor: 'rgba(251, 113, 133, 0.35)',
    examDate: '2027-01-25',
  },
  RECALL: {
    code: 'RECALL',
    nameEn: 'Review',
    nameBn: 'রিভিশন',
    shortEn: 'Review',
    shortBn: 'রিভিশন',
    color: '#818CF8',
    softBg: 'rgba(129, 140, 248, 0.12)',
    borderColor: 'rgba(129, 140, 248, 0.35)',
  },
  EXAM: {
    code: 'EXAM',
    nameEn: 'Theory Exam',
    nameBn: 'থিওরি পরীক্ষা',
    shortEn: 'Exam',
    shortBn: 'পরীক্ষা',
    color: '#F43F5E',
    softBg: 'rgba(244, 63, 94, 0.14)',
    borderColor: 'rgba(244, 63, 94, 0.42)',
  },
  LAB: {
    code: 'LAB',
    nameEn: 'Practical Lab',
    nameBn: 'ব্যবহারিক পরীক্ষা',
    shortEn: 'Lab',
    shortBn: 'ল্যাব',
    color: '#2DD4BF',
    softBg: 'rgba(45, 212, 191, 0.12)',
    borderColor: 'rgba(45, 212, 191, 0.35)',
  },
};

export const CORE_STUDY_SUBJECTS: SubjectCode[] = ['CHE', 'EEE', 'PHY', 'MAT', 'CIT'];

/**
 * Exact Theory Exam Schedule from exam_study_plan_bangla (1).pdf (সকাল ১০টা থেকে)
 */
export const THEORY_EXAMS: ExamItem[] = [
  {
    id: 'theory-che',
    date: '2027-01-04',
    type: 'theory',
    subjectCode: 'CHE',
    titleEn: 'Chemistry (CHE)',
    titleBn: 'রসায়ন (CHE)',
    timeEn: 'From 10:00 AM',
    timeBn: 'সকাল ১০টা থেকে',
    startMinutes: 600,
    endMinutes: 780,
    nextStudySubject: 'EEE',
  },
  {
    id: 'theory-eee',
    date: '2027-01-10',
    type: 'theory',
    subjectCode: 'EEE',
    titleEn: 'Basic Electrical (EEE)',
    titleBn: 'বেসিক ইলেকট্রিক্যাল (EEE)',
    timeEn: 'From 10:00 AM',
    timeBn: 'সকাল ১০টা থেকে',
    startMinutes: 600,
    endMinutes: 780,
    nextStudySubject: 'PHY',
  },
  {
    id: 'theory-phy',
    date: '2027-01-14',
    type: 'theory',
    subjectCode: 'PHY',
    titleEn: 'Physics (PHY)',
    titleBn: 'পদার্থবিজ্ঞান (PHY)',
    timeEn: 'From 10:00 AM',
    timeBn: 'সকাল ১০টা থেকে',
    startMinutes: 600,
    endMinutes: 780,
    nextStudySubject: 'MAT',
  },
  {
    id: 'theory-mat',
    date: '2027-01-18',
    type: 'theory',
    subjectCode: 'MAT',
    titleEn: 'Calculus (MAT)',
    titleBn: 'ক্যালকুলাস (MAT)',
    timeEn: 'From 10:00 AM',
    timeBn: 'সকাল ১০টা থেকে',
    startMinutes: 600,
    endMinutes: 780,
    nextStudySubject: 'CIT',
  },
  {
    id: 'theory-cit',
    date: '2027-01-25',
    type: 'theory',
    subjectCode: 'CIT',
    titleEn: 'Structured Programming (CIT)',
    titleBn: 'স্ট্রাকচার্ড প্রোগ্রামিং (CIT)',
    timeEn: 'From 10:00 AM',
    timeBn: 'সকাল ১০টা থেকে',
    startMinutes: 600,
    endMinutes: 780,
  },
];

/**
 * Exact Practical & Oral Exam Schedule from exam_study_plan_bangla (1).pdf (গ্রুপ C, সম্ভবত দুপুর ২টা–৪টা)
 */
export const PRACTICAL_EXAMS: ExamItem[] = [
  {
    id: 'prac-phy',
    date: '2027-01-27',
    type: 'practical',
    subjectCode: 'PHY',
    titleEn: 'Physics Lab',
    titleBn: 'ফিজিক্স ল্যাব',
    timeEn: 'Likely 2:00–4:00 PM',
    timeBn: 'সম্ভবত দুপুর ২টা–৪টা',
    startMinutes: 840,
    endMinutes: 960,
    group: 'C',
    tentative: true,
  },
  {
    id: 'prac-ed',
    date: '2027-01-31',
    type: 'practical',
    subjectCode: 'LAB',
    titleEn: 'Engineering Drawing',
    titleBn: 'ইঞ্জিনিয়ারিং ড্রয়িং',
    timeEn: 'Likely 2:00–4:00 PM',
    timeBn: 'সম্ভবত দুপুর ২টা–৪টা',
    startMinutes: 840,
    endMinutes: 960,
    group: 'C',
    tentative: true,
  },
  {
    id: 'prac-che',
    date: '2027-02-03',
    type: 'practical',
    subjectCode: 'CHE',
    titleEn: 'Chemistry Lab',
    titleBn: 'কেমিস্ট্রি ল্যাব',
    timeEn: 'Likely 2:00–4:00 PM',
    timeBn: 'সম্ভবত দুপুর ২টা–৪টা',
    startMinutes: 840,
    endMinutes: 960,
    group: 'C',
    tentative: true,
  },
  {
    id: 'prac-eee',
    date: '2027-02-07',
    type: 'practical',
    subjectCode: 'EEE',
    titleEn: 'Electrical Lab',
    titleBn: 'ইলেকট্রিক্যাল ল্যাব',
    timeEn: 'Likely 2:00–4:00 PM',
    timeBn: 'সম্ভবত দুপুর ২টা–৪টা',
    startMinutes: 840,
    endMinutes: 960,
    group: 'C',
    tentative: true,
  },
  {
    id: 'prac-cit',
    date: '2027-02-16',
    type: 'practical',
    subjectCode: 'CIT',
    titleEn: 'Programming Lab',
    titleBn: 'প্রোগ্রামিং ল্যাব',
    timeEn: 'Likely 2:00–4:00 PM',
    timeBn: 'সম্ভবত দুপুর ২টা–৪টা',
    startMinutes: 840,
    endMinutes: 960,
    group: 'C',
    tentative: true,
  },
  {
    id: 'oral-comp',
    date: '2027-03-16',
    type: 'oral',
    subjectCode: 'LAB',
    titleEn: 'Oral Comprehensive',
    titleBn: 'মৌখিক (Oral Comprehensive)',
    timeEn: 'Verify on notice board',
    timeBn: 'নোটিশ বোর্ডে সময় নিশ্চিত করো',
    startMinutes: 600,
    endMinutes: 720,
    group: 'C',
    tentative: true,
  },
];

export const ALL_EXAMS: ExamItem[] = [...THEORY_EXAMS, ...PRACTICAL_EXAMS];

/**
 * Exact Day-by-Day Subject Allocations from exam_study_plan_bangla (1).pdf (দিনভিত্তিক বণ্টন).
 * Each subject becomes ONE complete continuous timer block using its exact total hours.
 *
 * NOTE on Jan 10 & Jan 14: Per the PDF exam-day rule
 * ("পরীক্ষার দিন (৪, ১০, ১৪, ১৮ জানুয়ারি): পরীক্ষার পর বিশ্রাম, তারপর পরের বিষয় ৪–৫ ঘণ্টা।"),
 * exam-day schedules take precedence on Jan 4, 10, 14, and 18.
 */
export const ROUTINE_PHASES: RoutinePhase[] = [
  {
    id: 'phase-che',
    startDate: '2026-12-30',
    endDate: '2027-01-03',
    labelEn: 'Dec 30 – Jan 3',
    labelBn: '৩০ ডিসেম্বর – ৩ জানুয়ারি',
    allocations: [
      { subject: 'CHE', hours: 7, role: 'primary', labelEn: 'Primary Subject', labelBn: 'প্রধান বিষয়' },
      { subject: 'CIT', hours: 3, role: 'secondary', labelEn: 'Secondary Subject', labelBn: 'দ্বিতীয় বিষয়' },
    ],
  },
  {
    id: 'phase-eee',
    startDate: '2027-01-05',
    endDate: '2027-01-09',
    labelEn: 'Jan 5 – Jan 9',
    labelBn: '৫–৯ জানুয়ারি',
    allocations: [
      { subject: 'EEE', hours: 6, role: 'primary', labelEn: 'Primary Subject', labelBn: 'প্রধান বিষয়' },
      { subject: 'MAT', hours: 2.5, role: 'secondary', labelEn: 'Secondary Subject', labelBn: 'দ্বিতীয় বিষয়' },
      { subject: 'CIT', hours: 1.5, role: 'tertiary', labelEn: 'Tertiary Subject', labelBn: 'তৃতীয় বিষয়' },
    ],
  },
  {
    id: 'phase-phy',
    startDate: '2027-01-10',
    endDate: '2027-01-13',
    labelEn: 'Jan 10 – Jan 13',
    labelBn: '১০–১৩ জানুয়ারি',
    allocations: [
      { subject: 'PHY', hours: 6, role: 'primary', labelEn: 'Primary Subject', labelBn: 'প্রধান বিষয়' },
      { subject: 'MAT', hours: 3, role: 'secondary', labelEn: 'Secondary Subject', labelBn: 'দ্বিতীয় বিষয়' },
      { subject: 'CIT', hours: 1, role: 'tertiary', labelEn: 'Tertiary Subject', labelBn: 'তৃতীয় বিষয়' },
    ],
  },
  {
    id: 'phase-mat',
    startDate: '2027-01-14',
    endDate: '2027-01-17',
    labelEn: 'Jan 14 – Jan 17',
    labelBn: '১৪–১৭ জানুয়ারি',
    allocations: [
      { subject: 'MAT', hours: 8, role: 'primary', labelEn: 'Primary Subject', labelBn: 'প্রধান বিষয়' },
      { subject: 'CIT', hours: 2, role: 'secondary', labelEn: 'Secondary Subject', labelBn: 'দ্বিতীয় বিষয়' },
    ],
  },
  {
    id: 'phase-cit',
    startDate: '2027-01-19',
    endDate: '2027-01-24',
    labelEn: 'Jan 19 – Jan 24',
    labelBn: '১৯–২৪ জানুয়ারি',
    allocations: [
      { subject: 'CIT', hours: 10, role: 'primary', labelEn: 'Primary Subject', labelBn: 'প্রধান বিষয়' },
    ],
  },
];

/**
 * Exact date-specific CIT notes from exam_study_plan_bangla (1).pdf (বিষয়ভিত্তিক কাজ)
 */
export const CIT_DAILY_TOPICS: Record<string, { en: string; bn: string }> = {
  '2027-01-19': { en: 'Decision & Loop', bn: 'ডিসিশন ও লুপ' },
  '2027-01-20': { en: 'Array', bn: 'অ্যারে' },
  '2027-01-21': { en: 'String', bn: 'স্ট্রিং' },
  '2027-01-22': {
    en: 'Functions & remaining final syllabus topics',
    bn: 'ফাংশন ও ফাইনাল সিলেবাসের বাকি টপিক',
  },
  '2027-01-23': {
    en: 'Past questions & handwritten program revision',
    bn: 'বিগত প্রশ্ন, হাতে প্রোগ্রাম লিখে রিভিশন',
  },
  '2027-01-24': {
    en: 'Past questions & handwritten program revision',
    bn: 'বিগত প্রশ্ন, হাতে প্রোগ্রাম লিখে রিভিশন',
  },
};

export const PLAN_META = {
  titleEn: '1st Semester Final: Daily Study Timer',
  titleBn: 'প্রথম সেমিস্টার ফাইনাল: দৈনিক পড়ার টাইমার',
  subtitleEn: 'PSTU CSE, Session 2025–26 · Dynamic PDF schedule (Asia/Dhaka)',
  subtitleBn: 'PSTU CSE, সেশন ২০২৫–২৬ · PDF অনুযায়ী দিনভিত্তিক রুটিন (বাংলাদেশ সময়)',
  noticeWarningEn:
    'Verify the final routine, exact exam times, and your group on the department notice board.',
  noticeWarningBn: 'নোটিশ বোর্ডে চূড়ান্ত রুটিন, পরীক্ষার সময় ও নিজের গ্রুপ মিলিয়ে নাও।',
  examDayRuleEn:
    'Exam days (Jan 4, 10, 14, 18): Rest after the exam, then study the next subject for 4–5 hours.',
  examDayRuleBn:
    'পরীক্ষার দিন (৪, ১০, ১৪, ১৮ জানুয়ারি): পরীক্ষার পর বিশ্রাম, তারপর পরের বিষয় ৪–৫ ঘণ্টা।',
  planStartDate: '2026-12-30',
  planEndDate: '2027-03-16',
  theoryEndDate: '2027-01-25',
  githubRepoUrl: 'https://github.com/rqkeebhasan-png/routine',
};
