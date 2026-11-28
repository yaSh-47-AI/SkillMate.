import { z } from 'zod';
import { asyncHandler } from '../utils/errors.js';
import {
  getUserProfileById,
  saveOnboardingProfile,
  updateUserProfile,
} from '../services/userService.js';

const skillEntrySchema = z.union([
  z.string().trim().min(1).max(80),
  z.object({
    name: z.string().trim().min(1).max(80),
    proficiency: z.enum(['beginner', 'intermediate', 'advanced']).optional(),
  }),
]);

const onboardingSchema = z.object({
  college: z
    .string({ required_error: 'College or university is required' })
    .trim()
    .min(2, 'Please enter your college or school')
    .max(160),
  city: z
    .string({ required_error: 'City is required' })
    .trim()
    .min(2, 'Please enter your city')
    .max(120),
  bio: z
    .string()
    .trim()
    .max(280, 'Bio must be 280 characters or fewer')
    .default(''),
  skillsHave: z
    .array(skillEntrySchema)
    .min(1, 'Select at least 1 skill you can teach or share')
    .max(10, 'You can add up to 10 skills you have'),
  skillsWant: z
    .array(skillEntrySchema)
    .min(1, 'Select at least 1 skill you want to learn')
    .max(10, 'You can add up to 10 skills you want to learn'),
});

const updateProfileSchema = z.object({
  fullName: z.string().trim().min(2).max(120).optional(),
  college: z.string().trim().min(2).max(160).optional(),
  city: z.string().trim().min(2).max(120).optional(),
  bio: z.string().trim().max(280).optional(),
  skillsHave: z.array(skillEntrySchema).min(1).max(10).optional(),
  skillsWant: z.array(skillEntrySchema).min(1).max(10).optional(),
});

export const completeOnboarding = asyncHandler(async (req, res) => {
  const payload = onboardingSchema.parse(req.body);
  const user = await saveOnboardingProfile(req.user.id, payload);
  res.json({ user });
});

export const getMyProfile = asyncHandler(async (req, res) => {
  const user = await getUserProfileById(req.user.id);
  res.json({ user });
});

export const patchMyProfile = asyncHandler(async (req, res) => {
  const payload = updateProfileSchema.parse(req.body);
  const user = await updateUserProfile(req.user.id, payload);
  res.json({ user });
});
