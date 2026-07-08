const MIN_AGE = 18;

export function calculateAge(dob: Date): number {
  const today = new Date();
  let age = today.getFullYear() - dob.getFullYear();
  const monthDiff = today.getMonth() - dob.getMonth();
  if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < dob.getDate())) {
    age--;
  }
  return age;
}

export function isAtLeast18(dob: Date): boolean {
  return calculateAge(dob) >= MIN_AGE;
}

export function parseDob(dobString: string): Date | null {
  const dob = new Date(dobString);
  if (Number.isNaN(dob.getTime())) return null;
  return dob;
}
