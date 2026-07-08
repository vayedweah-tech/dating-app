import bcrypt from "bcryptjs";
import {
  Gender,
  GenderPreference,
  PrismaClient,
  UserRole,
  VerifiedStatus,
} from "@prisma/client";

const prisma = new PrismaClient();

const INTERESTS = [
  { name: "Hiking", category: "Outdoors" },
  { name: "Camping", category: "Outdoors" },
  { name: "Rock Climbing", category: "Outdoors" },
  { name: "Surfing", category: "Outdoors" },
  { name: "Sushi", category: "Food" },
  { name: "Cooking", category: "Food" },
  { name: "Wine Tasting", category: "Food" },
  { name: "Coffee Culture", category: "Food" },
  { name: "Live Music", category: "Music" },
  { name: "DJing", category: "Music" },
  { name: "Vinyl Collecting", category: "Music" },
  { name: "Yoga", category: "Fitness" },
  { name: "CrossFit", category: "Fitness" },
  { name: "Running", category: "Fitness" },
  { name: "Painting", category: "Arts" },
  { name: "Photography", category: "Arts" },
  { name: "Theater", category: "Arts" },
  { name: "Video Games", category: "Gaming" },
  { name: "Board Games", category: "Gaming" },
  { name: "Solo Travel", category: "Travel" },
  { name: "Backpacking", category: "Travel" },
  { name: "Road Trips", category: "Travel" },
];

// A/B icebreaker templates: A = question format, B = activity suggestion format
const ICEBREAKER_TEMPLATES = [
  { category: "Outdoors", variant: "A", prompt: "You both love {interest} — what's the best spot you've found for it?" },
  { category: "Outdoors", variant: "B", prompt: "You both love {interest} — you should plan a {interest} day together sometime!" },
  { category: "Food", variant: "A", prompt: "You both love {interest} — what's your go-to order?" },
  { category: "Food", variant: "B", prompt: "You both love {interest} — sounds like a first date idea: find the best {interest} in town." },
  { category: "Music", variant: "A", prompt: "You both love {interest} — what's on your playlist right now?" },
  { category: "Music", variant: "B", prompt: "You both love {interest} — you two should swap concert stories." },
  { category: "Fitness", variant: "A", prompt: "You both love {interest} — morning or evening sessions?" },
  { category: "Fitness", variant: "B", prompt: "You both love {interest} — a workout session together could be fun!" },
  { category: "Arts", variant: "A", prompt: "You both love {interest} — favorite artist or style?" },
  { category: "Arts", variant: "B", prompt: "You both love {interest} — maybe check out a gallery or show together?" },
  { category: "Gaming", variant: "A", prompt: "You both love {interest} — what's your all-time favorite?" },
  { category: "Gaming", variant: "B", prompt: "You both love {interest} — co-op session as a first hangout?" },
  { category: "Travel", variant: "A", prompt: "You both love {interest} — what's the best trip you've taken?" },
  { category: "Travel", variant: "B", prompt: "You both love {interest} — start planning your dream itineraries together." },
  { category: "default", variant: "A", prompt: "You both love {interest} — what got you into it?" },
  { category: "default", variant: "B", prompt: "You both love {interest} — you should do it together sometime!" },
];

function photoSet(seed: string) {
  return [
    `https://picsum.photos/seed/${seed}a/600/800`,
    `https://picsum.photos/seed/${seed}b/600/800`,
    `https://picsum.photos/seed/${seed}c/600/800`,
  ];
}

async function main() {
  console.log("Seeding Kindred database…");

  for (const interest of INTERESTS) {
    await prisma.interest.upsert({
      where: { name: interest.name },
      update: { category: interest.category },
      create: interest,
    });
  }

  for (const t of ICEBREAKER_TEMPLATES) {
    await prisma.icebreakerTemplate.upsert({
      where: { category_variant: { category: t.category, variant: t.variant } },
      update: { prompt: t.prompt },
      create: t,
    });
  }

  const passwordHash = await bcrypt.hash("password123", 12);

  const admin = await prisma.user.upsert({
    where: { whatsappNumber: "15550000001" },
    update: {
      role: UserRole.ADMIN,
      genderPreferences: [GenderPreference.EVERYONE],
    },
    create: {
      whatsappNumber: "15550000001",
      email: "admin@kindred.dev",
      passwordHash,
      dob: new Date("1990-01-15"),
      gender: Gender.OTHER,
      genderPreference: GenderPreference.EVERYONE,
      genderPreferences: [GenderPreference.EVERYONE],
      verifiedStatus: VerifiedStatus.VERIFIED,
      role: UserRole.ADMIN,
      profile: {
        create: {
          name: "Admin",
          bio: "Kindred admin account",
          city: "San Francisco",
          latitude: 37.7749,
          longitude: -122.4194,
          photos: photoSet("admin"),
          onboardingStep: 4,
        },
      },
    },
  });

  const testUsers = [
    {
      whatsappNumber: "15550000002",
      email: "alex@kindred.dev",
      name: "Alex",
      dob: new Date("1995-06-20"),
      gender: Gender.MALE,
      genderPreference: GenderPreference.FEMALE,
      genderPreferences: [GenderPreference.FEMALE],
      bio: "Outdoor enthusiast and coffee lover",
      city: "Austin",
      lat: 30.2672,
      lng: -97.7431,
      seed: "alex",
      role: UserRole.ADMIN,
    },
    {
      whatsappNumber: "15550000003",
      email: "jordan@kindred.dev",
      name: "Jordan",
      dob: new Date("1997-03-12"),
      gender: Gender.FEMALE,
      genderPreference: GenderPreference.MALE,
      genderPreferences: [GenderPreference.MALE],
      bio: "Artist, traveler, board game nerd",
      city: "Portland",
      lat: 45.5152,
      lng: -122.6784,
      seed: "jordan",
      role: UserRole.USER,
    },
    {
      whatsappNumber: "15550000004",
      email: "sam@kindred.dev",
      name: "Sam",
      dob: new Date("1993-11-08"),
      gender: Gender.NON_BINARY,
      genderPreference: GenderPreference.EVERYONE,
      genderPreferences: [GenderPreference.EVERYONE],
      bio: "Musician and foodie",
      city: "Chicago",
      lat: 41.8781,
      lng: -87.6298,
      seed: "sam",
      role: UserRole.USER,
    },
  ];

  for (const u of testUsers) {
    await prisma.user.upsert({
      where: { whatsappNumber: u.whatsappNumber },
      update: {
        role: u.role,
        genderPreferences: u.genderPreferences,
        profile: {
          upsert: {
            create: {
              name: u.name,
              bio: u.bio,
              city: u.city,
              latitude: u.lat,
              longitude: u.lng,
              photos: photoSet(u.seed),
              onboardingStep: 4,
            },
            update: {
              name: u.name,
              bio: u.bio,
              city: u.city,
              latitude: u.lat,
              longitude: u.lng,
              photos: photoSet(u.seed),
              onboardingStep: 4,
            },
          },
        },
      },
      create: {
        whatsappNumber: u.whatsappNumber,
        email: u.email,
        passwordHash,
        dob: u.dob,
        gender: u.gender,
        genderPreference: u.genderPreference,
        genderPreferences: u.genderPreferences,
        verifiedStatus: VerifiedStatus.VERIFIED,
        role: u.role,
        profile: {
          create: {
            name: u.name,
            bio: u.bio,
            city: u.city,
            latitude: u.lat,
            longitude: u.lng,
            photos: photoSet(u.seed),
            onboardingStep: 4,
          },
        },
      },
    });
  }

  const allInterests = await prisma.interest.findMany();
  const users = await prisma.user.findMany({
    where: { role: { in: [UserRole.USER, UserRole.ADMIN] } },
  });

  for (const user of users) {
    const shuffled = [...allInterests].sort(() => Math.random() - 0.5);
    const picks = shuffled.slice(0, 5);
    for (let i = 0; i < picks.length; i++) {
      await prisma.userInterest.upsert({
        where: {
          userId_interestId: {
            userId: user.id,
            interestId: picks[i].id,
          },
        },
        update: { rank: i < 3 ? i + 1 : null },
        create: {
          userId: user.id,
          interestId: picks[i].id,
          rank: i < 3 ? i + 1 : null,
        },
      });
    }
  }

  console.log(`Seeded ${INTERESTS.length} interests`);
  console.log(`Seeded ${ICEBREAKER_TEMPLATES.length} icebreaker templates (A/B)`);
  console.log("Admin accounts: admin@kindred.dev, alex@kindred.dev / password123");
  console.log("Test users: jordan@kindred.dev, sam@kindred.dev / password123");
  console.log("WhatsApp test numbers: 15550000001–15550000004");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
