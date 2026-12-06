import { z } from "zod";

// Same rule as the API (backend/src/modules/auth/passwords.ts), checked here for instant feedback.
const newPassword = z
  .string()
  .min(10, "Use at least 10 characters")
  .max(128, "Use at most 128 characters")
  .refine((value) => /[A-Za-z]/.test(value) && /\d/.test(value), "Use at least one letter and one number");

// Same rule as the API (backend/src/common/phone.ts): a mobile, or a landline with its STD code.
const isPhone = (v: string) => {
  let d = v.replace(/[\s\-().]/g, "");
  if (d.startsWith("+91")) d = d.slice(3);
  else if (d.startsWith("0091")) d = d.slice(4);
  return /^[6-9]\d{9}$/.test(d) || /^0[1-9]\d{9}$/.test(d);
};

export const loginSchema = z.object({
  email: z.email("Enter your work email address"),
  password: z.string().min(1, "Enter your password"),
});

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, "Enter your current password"),
    newPassword,
    confirmPassword: z.string(),
  })
  .refine((v) => v.newPassword === v.confirmPassword, { path: ["confirmPassword"], message: "The passwords do not match" });

export const createUserSchema = z.object({
  fullName: z.string().trim().min(1, "Enter the full name").max(120),
  email: z.email("Enter a valid email address").max(160),
  phone: z
    .string()
    .trim()
    .max(20)
    .refine((v) => !v || isPhone(v), "Enter a 10-digit mobile number, or a landline with its STD code")
    .transform((value) => value || null),
  roleIds: z.array(z.string()).min(1, "Choose at least one role"),
  // Empty: the API generates one and shows it once.
  temporaryPassword: newPassword.or(z.literal("")).transform((value) => value || undefined),
});

// Editing reuses the create form; the temporary password is ignored there.
export const editUserSchema = createUserSchema.extend({ temporaryPassword: z.string() });

export const resetPasswordSchema = z.object({ temporaryPassword: newPassword.or(z.literal("")) });

export type LoginValues = z.infer<typeof loginSchema>;
export type ChangePasswordValues = z.infer<typeof changePasswordSchema>;
export type UserFormInput = z.input<typeof createUserSchema>;
export type CreateUserValues = z.output<typeof createUserSchema>;
export type UpdateUserValues = Partial<Omit<CreateUserValues, "temporaryPassword">> & { isActive?: boolean };
