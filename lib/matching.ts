import { Gender, GenderPreference } from "@prisma/client";

export function preferenceIncludesGender(
  preferences: GenderPreference[],
  gender: Gender
): boolean {
  if (preferences.length === 0) return true;
  if (preferences.includes(GenderPreference.EVERYONE)) return true;
  return preferences.includes(gender as unknown as GenderPreference);
}

export function preferencesAreMutual(
  userA: { gender: Gender; genderPreferences: GenderPreference[] },
  userB: { gender: Gender; genderPreferences: GenderPreference[] }
): boolean {
  return (
    preferenceIncludesGender(userA.genderPreferences, userB.gender) &&
    preferenceIncludesGender(userB.genderPreferences, userA.gender)
  );
}

export const GENDER_OPTIONS: { value: Gender; label: string }[] = [
  { value: "MALE", label: "Man" },
  { value: "FEMALE", label: "Woman" },
  { value: "NON_BINARY", label: "Non-binary" },
  { value: "OTHER", label: "Other" },
];

export const PREFERENCE_OPTIONS: { value: GenderPreference; label: string }[] = [
  { value: "EVERYONE", label: "Everyone" },
  { value: "MALE", label: "Men" },
  { value: "FEMALE", label: "Women" },
  { value: "NON_BINARY", label: "Non-binary" },
  { value: "OTHER", label: "Other" },
];
