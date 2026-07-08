import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export async function GET() {
  const interests = await prisma.interest.findMany({
    orderBy: [{ category: "asc" }, { name: "asc" }],
  });

  const grouped = interests.reduce(
    (acc, interest) => {
      if (!acc[interest.category]) acc[interest.category] = [];
      acc[interest.category].push({
        id: interest.id,
        name: interest.name,
        category: interest.category,
      });
      return acc;
    },
    {} as Record<string, { id: string; name: string; category: string }[]>
  );

  return NextResponse.json({ interests, grouped });
}
