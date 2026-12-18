import { PrismaClient } from "@prisma/client";
import { fileURLToPath } from "url";
import path from "path";

const prisma = new PrismaClient();
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// ─── Delhi neighbourhoods with realistic coords ───────────────────────────────
const AREAS = [
  { area: "Lajpat Nagar", road: "Ring Road", city: "Delhi", state: "Delhi", pinCode: "110024", lat: 28.5672, lng: 77.2430 },
  { area: "Dwarka Sector 10", road: "Dwarka Expressway", city: "Delhi", state: "Delhi", pinCode: "110075", lat: 28.5921, lng: 77.0460 },
  { area: "Rohini Sector 3", road: "Rohini West", city: "Delhi", state: "Delhi", pinCode: "110085", lat: 28.7041, lng: 77.1025 },
  { area: "Karol Bagh", road: "Ajmal Khan Road", city: "Delhi", state: "Delhi", pinCode: "110005", lat: 28.6519, lng: 77.1909 },
  { area: "Saket", road: "Malviya Nagar Marg", city: "Delhi", state: "Delhi", pinCode: "110017", lat: 28.5244, lng: 77.2066 },
  { area: "Hauz Khas", road: "Aurobindo Marg", city: "Delhi", state: "Delhi", pinCode: "110016", lat: 28.5494, lng: 77.2001 },
  { area: "Pitampura", road: "Madhuban Chowk Road", city: "Delhi", state: "Delhi", pinCode: "110034", lat: 28.7050, lng: 77.1310 },
  { area: "Janakpuri", road: "Janakpuri District Centre", city: "Delhi", state: "Delhi", pinCode: "110058", lat: 28.6284, lng: 77.0851 },
  { area: "Mayur Vihar Phase 1", road: "Mayur Vihar Main Road", city: "Delhi", state: "Delhi", pinCode: "110091", lat: 28.6089, lng: 77.2952 },
  { area: "Vasant Kunj", road: "Nelson Mandela Marg", city: "Delhi", state: "Delhi", pinCode: "110070", lat: 28.5210, lng: 77.1580 },
  { area: "Mukherjee Nagar", road: "Mukherjee Nagar Chowk", city: "Delhi", state: "Delhi", pinCode: "110009", lat: 28.7127, lng: 77.2090 },
  { area: "Rajouri Garden", road: "Ring Road", city: "Delhi", state: "Delhi", pinCode: "110027", lat: 28.6490, lng: 77.1221 },
  { area: "Noida Sector 62", road: "Sector 62 Main Road", city: "Noida", state: "Uttar Pradesh", pinCode: "201309", lat: 28.6270, lng: 77.3648 },
  { area: "Gurgaon Sector 14", road: "MG Road", city: "Gurgaon", state: "Haryana", pinCode: "122001", lat: 28.4744, lng: 77.0266 },
  { area: "Uttam Nagar", road: "Uttam Nagar West", city: "Delhi", state: "Delhi", pinCode: "110059", lat: 28.6214, lng: 77.0588 },
  { area: "Preet Vihar", road: "Vikas Marg", city: "Delhi", state: "Delhi", pinCode: "110092", lat: 28.6362, lng: 77.2968 },
  { area: "Malviya Nagar", road: "MB Road", city: "Delhi", state: "Delhi", pinCode: "110017", lat: 28.5348, lng: 77.2067 },
  { area: "GTB Nagar", road: "GTB Nagar Metro Road", city: "Delhi", state: "Delhi", pinCode: "110009", lat: 28.7040, lng: 77.2060 },
  { area: "Civil Lines", road: "Rajpur Road", city: "Delhi", state: "Delhi", pinCode: "110054", lat: 28.6830, lng: 77.2220 },
  { area: "Tilak Nagar", road: "Tilak Nagar Main Road", city: "Delhi", state: "Delhi", pinCode: "110018", lat: 28.6395, lng: 77.0975 },
];

const TITLES_PG = [
  "Cozy PG near Metro Station",
  "Girls PG with AC and WiFi",
  "Boys PG in Prime Location",
  "Affordable PG near College",
  "Premium PG with All Meals",
  "Spacious PG with Attached Bath",
  "PG for Working Professionals",
  "Budget PG near Market",
  "Modern PG with Gym Access",
  "Safe PG for Female Students",
];

const TITLES_FLAT = [
  "2BHK Furnished Flat for Sharing",
  "1BHK Near Metro Station",
  "3BHK Flat for Co-living",
  "Fully Furnished Studio Apartment",
  "Semi-furnished 2BHK for Bachelors",
  "1BHK with Balcony and Parking",
  "Affordable 2BHK in Gated Society",
  "Luxury Flat with Gym and Pool",
  "2BHK Independent Floor",
  "Newly Renovated 1BHK Flat",
];

const TITLES_ROOM = [
  "Single Room with Attached Bath",
  "Furnished Room in Shared Flat",
  "AC Room Near University",
  "Budget Room for Students",
  "Double Room with Common Kitchen",
  "Room in 3BHK Shared Flat",
  "Bright Room with Natural Light",
  "Room Available Immediately",
];

const TITLES_HOSTEL = [
  "Student Hostel with 3 Meals",
  "Hostel near DTU Campus",
  "Affordable Hostel for Boys",
  "Girls Hostel with CCTV Security",
  "Hostel with Study Room",
  "Modern Hostel near Metro",
];

const DESCRIPTIONS = [
  "Well-maintained property in a safe neighbourhood. Close to markets, metro and colleges. Ideal for students and working professionals.",
  "Spacious and well-ventilated rooms with 24/7 water and power backup. House help available. Strictly vegetarian kitchen.",
  "Located in a peaceful society with 24-hour security. Fully furnished with wardrobe, bed, and study table. WiFi included.",
  "Walking distance from metro station. Nearby grocery stores, restaurants, and coaching centres. Available from next month.",
  "Sharing accommodation with like-minded students. Common kitchen, lounge, and terrace access. Bills included in rent.",
  "Premium property with modern amenities. Gated community with parking. Pet-friendly environment.",
  "Budget-friendly option for students. Tiffin service available nearby. Weekly cleaning included.",
  "Bright and airy room with cross ventilation. Close to IIT Delhi, JNU, and South Campus. Metro connectivity excellent.",
  "Newly renovated flat with modern fittings. Inverter backup, RO water, and cable TV. Minimum 6-month lease.",
  "Ideal for UPSC and competitive exam students. Quiet neighbourhood with library nearby. AC and cooler available.",
];

function rand<T>(arr: readonly T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

function randInt(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function randBool(prob = 0.4): boolean {
  return Math.random() < prob;
}

// Add small random offset to coordinates so listings aren't stacked
function jitter(val: number): number {
  return val + (Math.random() - 0.5) * 0.02;
}

async function main() {
  // Get guest user as owner
  const guestUser = await prisma.user.findUnique({ where: { email: "guest@flatmate.app" } });
  if (!guestUser) throw new Error("Guest user not found. Run the main seed first.");

  // Fetch all colleges for random association
  const colleges = await prisma.college.findMany({ select: { id: true } });

  // Seed 10 extra users to act as listing owners (more realistic)
  const ownerEmails = Array.from({ length: 10 }, (_, i) => `owner${i + 1}@flatmate.app`);
  const owners = [];

  for (const email of ownerEmails) {
    const user = await prisma.user.upsert({
      where: { email },
      update: {},
      create: {
        email,
        name: `Test User ${ownerEmails.indexOf(email) + 1}`,
        passwordHash: "$2b$10$oOkyOVFvDKEN9iE2tLCID.hnBwYwS08F4BkStSiwk0VSf01edsZgm", // guest1234
        emailVerified: new Date(),
        role: "USER",
      },
    });
    owners.push(user);
  }
  owners.push(guestUser); // include guest as a possible owner too
  console.log(`✅ ${owners.length} owner accounts ready`);

  // ── Generate 200 listings ──────────────────────────────────────────────────
  const TOTAL = 200;
  const categories = ["PG", "FLAT", "ROOM", "HOSTEL"] as const;
  const furnished = ["UNFURNISHED", "SEMI_FURNISHED", "FURNISHED"] as const;
  const sharing = ["SINGLE", "DOUBLE", "TRIPLE", "ANY"] as const;
  const gender = ["ANY", "MALE", "FEMALE"] as const;

  let created = 0;

  for (let i = 0; i < TOTAL; i++) {
    const area = rand(AREAS);
    const category = rand(categories);
    const owner = rand(owners);
    const college = Math.random() > 0.3 ? rand(colleges) : null;

    // Title based on category
    let title: string;
    if (category === "PG") title = rand(TITLES_PG);
    else if (category === "FLAT") title = rand(TITLES_FLAT);
    else if (category === "ROOM") title = rand(TITLES_ROOM);
    else title = rand(TITLES_HOSTEL);

    // Price ranges by category
    let price: number;
    if (category === "PG") price = randInt(5000, 15000);
    else if (category === "FLAT") price = randInt(10000, 35000);
    else if (category === "ROOM") price = randInt(4000, 12000);
    else price = randInt(4000, 10000);

    const deposit = Math.random() > 0.3 ? price * randInt(1, 3) : null;

    // ~15% of listings are unavailable (for realistic benchmarking)
    const isAvailable = Math.random() > 0.15;

    // Spread createdAt over the last 6 months
    const daysAgo = randInt(0, 180);
    const createdAt = new Date(Date.now() - daysAgo * 24 * 60 * 60 * 1000);

    try {
      // Create Location first
      const location = await prisma.location.create({
        data: {
          latitude: jitter(area.lat),
          longitude: jitter(area.lng),
          displayAddress: `${area.area}, ${area.city}`,
          area: area.area,
          road: area.road,
          city: area.city,
          state: area.state,
          country: "India",
          pinCode: area.pinCode,
        },
      });

      // Create Listing
      await prisma.listing.create({
        data: {
          ownerId: owner.id,
          category,
          locationId: location.id,
          collegeId: college?.id ?? null,
          title,
          description: rand(DESCRIPTIONS),
          furnishedStatus: rand(furnished),
          sharingType: rand(sharing),
          genderPreference: rand(gender),
          price,
          deposit,
          isAvailable,
          images: [],
          tag_ac: randBool(0.4),
          tag_cooler: randBool(0.5),
          tag_noBrokerage: randBool(0.6),
          tag_wifi: randBool(0.7),
          tag_cook: randBool(0.2),
          tag_maid: randBool(0.2),
          tag_geyser: randBool(0.6),
          tag_metroNear: randBool(0.5),
          tag_noRestrictions: randBool(0.3),
          createdAt,
          updatedAt: createdAt,
        },
      });

      created++;
      if (created % 25 === 0) console.log(`  → ${created}/${TOTAL} listings seeded...`);
    } catch (err) {
      console.warn(`⚠️  Failed to create listing ${i + 1}:`, (err as Error).message);
    }
  }

  console.log(`\n✅ Created ${created} listings`);

  // ── Seed some SavedListings ────────────────────────────────────────────────
  const allListings = await prisma.listing.findMany({ select: { id: true }, take: 50 });
  let saves = 0;
  for (const listing of allListings.slice(0, 30)) {
    try {
      await prisma.savedListing.upsert({
        where: { userId_listingId: { userId: guestUser.id, listingId: listing.id } },
        update: {},
        create: { userId: guestUser.id, listingId: listing.id },
      });
      saves++;
    } catch { /* skip duplicates */ }
  }
  console.log(`✅ ${saves} saved listings created`);

  // ── Seed some ConnectionRequests ──────────────────────────────────────────
  const availableListings = await prisma.listing.findMany({
    where: { isAvailable: true },
    select: { id: true, ownerId: true },
    take: 40,
  });

  let requests = 0;
  for (const listing of availableListings.slice(0, 30)) {
    if (listing.ownerId === guestUser.id) continue;
    try {
      await prisma.connectionRequest.upsert({
        where: { senderId_listingId: { senderId: guestUser.id, listingId: listing.id } },
        update: {},
        create: {
          senderId: guestUser.id,
          receiverId: listing.ownerId,
          listingId: listing.id,
          status: rand(["PENDING", "ACCEPTED", "PENDING", "PENDING"]), // mostly pending
          message: rand([
            "Hi, I am interested in your listing. Can we connect?",
            "Is this still available? I would like to visit.",
            "Looking for accommodation from next month. Please share details.",
            null,
          ]) as string | null | undefined,
        },
      });
      requests++;
    } catch { /* skip duplicates */ }
  }
  console.log(`✅ ${requests} connection requests created`);

  // ── Final counts ──────────────────────────────────────────────────────────
  const [listingCount, locationCount, savedCount, requestCount, userCount] = await Promise.all([
    prisma.listing.count(),
    prisma.location.count(),
    prisma.savedListing.count(),
    prisma.connectionRequest.count(),
    prisma.user.count(),
  ]);

  console.log("\n📊 Final DB state:");
  console.log(`   Users:               ${userCount}`);
  console.log(`   Listings:            ${listingCount}`);
  console.log(`   Locations:           ${locationCount}`);
  console.log(`   Saved Listings:      ${savedCount}`);
  console.log(`   Connection Requests: ${requestCount}`);
  console.log(`   Colleges:            (already seeded)`);
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
