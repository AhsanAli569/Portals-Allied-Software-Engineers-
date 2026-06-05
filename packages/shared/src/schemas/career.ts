import { z } from "zod";

const cnic = z.string().regex(/^\d{5}-?\d{7}-?\d$/, "Invalid CNIC format");
const mobile = z.string().regex(/^\+?\d{10,15}$/, "Invalid mobile number");

export const ApplicantRegisterSchema = z.object({
  name: z.string().min(2).max(120),
  fatherName: z.string().min(2).max(120),
  cnic: cnic,
  dob: z.coerce.date(),
  mobile: mobile,
  email: z.string().email().max(254),
  password: z.string().min(8).max(128),
});
export type ApplicantRegisterInput = z.infer<typeof ApplicantRegisterSchema>;

export const OtpVerifySchema = z.object({
  email: z.string().email(),
  code: z.string().regex(/^\d{6}$/, "Code must be 6 digits"),
});
export type OtpVerifyInput = z.infer<typeof OtpVerifySchema>;

export const OtpResendSchema = z.object({
  email: z.string().email(),
});

export const ApplicantLoginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8).max(128),
});

export const ApplicantProfileSchema = z.object({
  address: z.string().max(255).optional(),
  city: z.string().max(120).optional(),
  country: z.string().max(120).optional(),
  education: z.string().max(2000).optional(),
  skills: z.string().max(2000).optional(),
  bio: z.string().max(2000).optional(),
});
export type ApplicantProfileInput = z.infer<typeof ApplicantProfileSchema>;

export const ApplicationCreateSchema = z.object({
  type: z.enum(["INTERN", "EMPLOYEE"]),
  position: z.string().min(2).max(120),
  coverLetter: z.string().max(5000).optional(),
});
export type ApplicationCreateInput = z.infer<typeof ApplicationCreateSchema>;

export const ApplicationStatusUpdateSchema = z.object({
  status: z.enum(["UNDER_REVIEW", "SHORTLISTED", "REJECTED"]),
  reviewNote: z.string().max(2000).optional(),
});

export const ScheduleInterviewSchema = z.object({
  interviewAt: z.coerce.date(),
  reviewNote: z.string().max(2000).optional(),
});

export const HireApplicantSchema = z.object({
  // For INTERN
  programTrack: z.string().min(1).max(120).optional(),
  startDate: z.coerce.date().optional(),
  endDate: z.coerce.date().optional(),
  // For EMPLOYEE
  designation: z.string().min(1).max(120).optional(),
  department: z.string().min(1).max(120).optional(),
  joinedAt: z.coerce.date().optional(),
});
export type HireApplicantInput = z.infer<typeof HireApplicantSchema>;
