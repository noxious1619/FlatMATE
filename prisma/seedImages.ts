/**
 * Assigns a placeholder image to every listing that has an empty images array.
 * Cycles through the three fallback URLs so the feed looks varied.
 *
 * Run: npx tsx prisma/seedImages.ts
 */
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

const PLACEHOLDER_IMAGES = [
  "https://img.magnific.com/free-photo/modern-studio-apartment-design-with-bedroom-living-space_1262-12375.jpg?semt=ais_hybrid&w=740&q=80",
  "https://img.magnific.com/free-photo/cozy-bedroom-with-comfortable-furniture-modern-apartment_181624-58069.jpg?semt=ais_hybrid&w=740&q=80",
  "https://img.magnific.com/free-photo/3d-rendering-abstract-building_23-2150896742.jpg?semt=ais_hybrid&w=740&q=80",
];

const BATCH_SIZE = 500;

async function main() {
  // Fetch only the ids we need to update
  const listings = await prisma.listing.findMany({
    where: { images: { equals: [] } },
    select: { id: true },
    orderBy: { createdAt: "asc" },
  });

  const total = listings.length;
  if (total === 0) {
    console.log("All listings already have images — nothing to do.");
    return;
  }

  console.log(`Found ${total.toLocaleString()} listings without images.`);
  console.log(`Updating in batches of ${BATCH_SIZE}...`);

  let updated = 0;
  const startTime = Date.now();

  for (let i = 0; i < listings.length; i += BATCH_SIZE) {
    const batch = listings.slice(i, i + BATCH_SIZE);

    // Split the batch into three groups, one per image URL, then fire one
    // UPDATE per group — a single query per 500 rows instead of 500 queries.
    const groups: Record<string, string[]> = { "0": [], "1": [], "2": [] };
    batch.forEach((listing, batchIndex) => {
      groups[String((i + batchIndex) % PLACEHOLDER_IMAGES.length)].push(listing.id);
    });

    for (const [imgIdx, ids] of Object.entries(groups)) {
      if (ids.length === 0) continue;
      const url = PLACEHOLDER_IMAGES[Number(imgIdx)];
      await prisma.$executeRawUnsafe(
        `UPDATE "Listing" SET images = ARRAY[$1::text], "updatedAt" = now() WHERE id = ANY($2::text[])`,
        url,
        ids
      );
    }

    updated += batch.length;
    const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);
    const pct = ((updated / total) * 100).toFixed(1);
    process.stdout.write(
      `\r  ${updated.toLocaleString()} / ${total.toLocaleString()} updated (${pct}%) | ${elapsed}s elapsed`
    );
  }

  console.log("\n✅ Done.");
  console.log(`   Updated: ${updated.toLocaleString()} listings`);
  console.log(`   Time:    ${((Date.now() - startTime) / 1000).toFixed(1)}s`);
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
