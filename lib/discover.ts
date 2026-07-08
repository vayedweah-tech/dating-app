import { calculateAge } from "@/lib/age";
import { haversineKm } from "@/lib/geocode";
import { preferencesAreMutual } from "@/lib/matching";
import { signMediaUrls } from "@/services/cloudinary";

type InterestEntry = {
  interestId: string;
  rank: number | null;
  interest: { id: string; name: string };
};

type CandidateUser = {
  id: string;
  dob: Date;
  gender: Parameters<typeof preferencesAreMutual>[0]["gender"];
  genderPreferences: Parameters<typeof preferencesAreMutual>[0]["genderPreferences"];
  profile: {
    name: string | null;
    bio: string | null;
    city: string | null;
    latitude: number | null;
    longitude: number | null;
    photos: string[];
  } | null;
  interests: InterestEntry[];
};

export type DiscoverCandidate = {
  userId: string;
  name: string;
  age: number;
  city: string | null;
  bio: string | null;
  photos: string[];
  sharedInterests: string[];
  matchScore: number;
  distanceKm: number | null;
};

export function scoreCandidate(
  currentUser: CandidateUser & {
    profile: NonNullable<CandidateUser["profile"]> & {
      searchRadiusKm: number;
      latitude: number | null;
      longitude: number | null;
    };
  },
  candidate: CandidateUser
): DiscoverCandidate | null {
  if (!candidate.profile?.name || candidate.profile.photos.length === 0) {
    return null;
  }

  if (
    !preferencesAreMutual(
      {
        gender: currentUser.gender,
        genderPreferences: currentUser.genderPreferences,
      },
      {
        gender: candidate.gender,
        genderPreferences: candidate.genderPreferences,
      }
    )
  ) {
    return null;
  }

  let distanceKm: number | null = null;
  if (
    currentUser.profile.latitude != null &&
    currentUser.profile.longitude != null &&
    candidate.profile.latitude != null &&
    candidate.profile.longitude != null
  ) {
    distanceKm = haversineKm(
      currentUser.profile.latitude,
      currentUser.profile.longitude,
      candidate.profile.latitude,
      candidate.profile.longitude
    );
    if (distanceKm > currentUser.profile.searchRadiusKm) {
      return null;
    }
  }

  const myInterestIds = new Set(currentUser.interests.map((i) => i.interestId));
  const myTop3 = new Set(
    currentUser.interests.filter((i) => i.rank != null).map((i) => i.interestId)
  );
  const theirTop3 = new Set(
    candidate.interests.filter((i) => i.rank != null).map((i) => i.interestId)
  );

  const shared = candidate.interests.filter((i) =>
    myInterestIds.has(i.interestId)
  );
  const sharedNames = shared.map((i) => i.interest.name);

  let rankedBonus = 0;
  for (const s of shared) {
    if (myTop3.has(s.interestId) || theirTop3.has(s.interestId)) {
      rankedBonus += 5;
    }
  }

  const ageDiff = Math.abs(
    calculateAge(currentUser.dob) - calculateAge(candidate.dob)
  );

  const matchScore =
    shared.length * 10 +
    rankedBonus -
    (distanceKm ?? 0) * 0.5 -
    ageDiff * 0.3;

  return {
    userId: candidate.id,
    name: candidate.profile.name,
    age: calculateAge(candidate.dob),
    city: candidate.profile.city,
    bio: candidate.profile.bio,
    photos: signMediaUrls(candidate.profile.photos),
    sharedInterests: sharedNames,
    matchScore,
    distanceKm,
  };
}

export const DAILY_SWIPE_LIMIT = 50;
export const UNDO_WINDOW_MS = 5000;
