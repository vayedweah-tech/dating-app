export const COMPATIBILITY_QUESTIONS = [
  { id: "q1", optionA: "Beach 🏖️", optionB: "Mountains 🏔️" },
  { id: "q2", optionA: "Morning person ☀️", optionB: "Night owl 🌙" },
  { id: "q3", optionA: "Cook at home 🍳", optionB: "Eat out 🍽️" },
  { id: "q4", optionA: "City life 🏙️", optionB: "Countryside 🌾" },
  { id: "q5", optionA: "Planned itinerary 📋", optionB: "Spontaneous 🎲" },
  { id: "q6", optionA: "Text first 💬", optionB: "Call first 📞" },
  { id: "q7", optionA: "Dogs 🐕", optionB: "Cats 🐈" },
  { id: "q8", optionA: "Adventure 🎢", optionB: "Relaxation 🧘" },
] as const;

export type CompatibilityQuestion = (typeof COMPATIBILITY_QUESTIONS)[number];

export function calculateCompatibility(
  answersA: Record<string, string>,
  answersB: Record<string, string>
): number {
  const ids = COMPATIBILITY_QUESTIONS.map((q) => q.id);
  let matches = 0;
  for (const id of ids) {
    if (answersA[id] && answersA[id] === answersB[id]) matches++;
  }
  return Math.round((matches / ids.length) * 100);
}
