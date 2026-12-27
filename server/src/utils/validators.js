import { z } from 'zod';

const phoneRegex = /^[+]?[0-9\s\-()]{7,18}$/;

export const registerSchema = z.object({
  fullName: z.string().trim().min(2, 'Full name is required').max(100),
  email: z.string().trim().toLowerCase().email('Enter a valid email address').max(160),
  phone: z.string().trim().regex(phoneRegex, 'Enter a valid phone number').max(20),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .max(128)
    .regex(/[A-Za-z]/, 'Password must contain at least one letter')
    .regex(/[0-9]/, 'Password must contain at least one number'),
  role: z.enum(['family', 'volunteer']).default('family'),
  organization: z.string().trim().max(140).optional().or(z.literal('')),
  assignedState: z.string().trim().max(80).optional().or(z.literal('')),
  assignedDistrict: z.string().trim().max(80).optional().or(z.literal('')),
  preferredLang: z.enum(['en', 'hi']).default('en'),
  consentAccepted: z.literal(true, {
    errorMap: () => ({ message: 'Privacy and child-protection consent is required' }),
  }),
});

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email('Enter a valid email address'),
  password: z.string().min(1, 'Password is required'),
});

export const createReportSchema = z.object({
  reportType: z.enum(['missing', 'found']),
  isMinor: z.coerce.boolean().default(true),
  personName: z.string().trim().max(120).optional().or(z.literal('')),
  approxAgeMin: z.coerce.number().int().min(0).max(110),
  approxAgeMax: z.coerce.number().int().min(0).max(110),
  gender: z.enum(['female', 'male', 'other', 'unknown']),
  heightCm: z.preprocess(
    (v) => (v === '' || v === null || v === undefined ? null : Number(v)),
    z.number().int().min(30).max(240).nullable().optional()
  ),
  complexionMarks: z.string().trim().max(400).optional().or(z.literal('')),
  clothingDesc: z.string().trim().max(500).optional().or(z.literal('')),
  languagesSpoken: z.string().trim().max(200).optional().or(z.literal('')),
  medicalNotes: z.string().trim().max(600).optional().or(z.literal('')),
  incidentAt: z.string().trim().min(4, 'Date/time is required').max(40),
  state: z.string().trim().min(2, 'State is required').max(80),
  district: z.string().trim().min(2, 'District/city is required').max(80),
  landmarkPublic: z.string().trim().min(2, 'Area or landmark is required').max(180),
  exactAddress: z.string().trim().max(300).optional().or(z.literal('')),
  lat: z.preprocess(
    (v) => (v === '' || v === null || v === undefined ? null : Number(v)),
    z.number().min(5).max(38).nullable().optional()
  ),
  lng: z.preprocess(
    (v) => (v === '' || v === null || v === undefined ? null : Number(v)),
    z.number().min(66).max(99).nullable().optional()
  ),
  shelterOrStation: z.string().trim().max(200).optional().or(z.literal('')),
  policeRefNo: z.string().trim().max(80).optional().or(z.literal('')),
  contactPhone: z.string().trim().regex(phoneRegex, 'Enter a valid emergency contact phone').max(20),
  guardianRelation: z.string().trim().max(80).optional().or(z.literal('')),
  urgency: z.enum(['standard', 'urgent', 'critical_minor']).default('standard'),
  consentChildProtection: z.coerce.boolean().refine((v) => v === true, {
    message: 'Child protection declaration must be acknowledged',
  }),
}).refine((data) => data.approxAgeMax >= data.approxAgeMin, {
  message: 'Maximum age must be greater than or equal to minimum age',
  path: ['approxAgeMax'],
}).refine((data) => data.reportType === 'found' || (data.personName && data.personName.trim().length >= 2), {
  message: 'Full name is required for missing person reports',
  path: ['personName'],
});

export const statusUpdateSchema = z.object({
  status: z.enum([
    'submitted',
    'under_review',
    'verified_active',
    'match_in_review',
    'needs_info',
    'reunified',
    'closed',
    'rejected',
  ]),
  urgency: z.enum(['standard', 'urgent', 'critical_minor']).optional(),
  policeRefNo: z.string().trim().max(80).optional().or(z.literal('')),
  adminNotes: z.string().trim().max(1000).optional().or(z.literal('')),
  publicSummaryEn: z.string().trim().max(260).optional().or(z.literal('')),
  publicSummaryHi: z.string().trim().max(260).optional().or(z.literal('')),
  notifyFamily: z.boolean().default(true),
});

export const eventNoteSchema = z.object({
  note: z.string().trim().min(3, 'Note must be at least 3 characters').max(1000),
  eventType: z.enum(['sighting_update', 'shelter_checkin', 'verification_note', 'family_update']).default('verification_note'),
  publicSummaryEn: z.string().trim().max(260).optional().or(z.literal('')),
  publicSummaryHi: z.string().trim().max(260).optional().or(z.literal('')),
  isPublicMilestone: z.boolean().default(false),
});

export const matchDecisionSchema = z.object({
  status: z.enum([
    'pending_review',
    'escalated_to_police',
    'escalated_to_family',
    'confirmed_reunification',
    'dismissed',
  ]),
  reviewNotes: z.string().trim().max(1000).optional().or(z.literal('')),
});

export const volunteerStatusSchema = z.object({
  verificationStatus: z.enum(['pending', 'verified', 'suspended']),
  assignedState: z.string().trim().max(80).optional().or(z.literal('')),
  assignedDistrict: z.string().trim().max(80).optional().or(z.literal('')),
});
