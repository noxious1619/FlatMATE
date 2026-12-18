/**
 * Bulk seed script — inserts ~25,000 listings for load testing.
 *
 * Strategy:
 * - Uses prisma.createMany for Location and Listing in batches of 500
 * - Location rows are created first (all at once), then Listings reference them
 * - Spreads data across realistic Delhi/NCR areas, categories, price ranges
 * - Skips Nominatim — all coordinates are pre-defined with small random jitter
 *
 * Run: npx tsx prisma/seedBulk.ts
 */
import { PrismaClient } from "@prisma/client";
import { fileURLToPath } from "url";
import path from "path";

const prisma = new PrismaClient();
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// ── Config ───────────────────────────────────────────────────────────────────
const TARGET_LISTINGS = 25_000;
const BATCH_SIZE = 500;

// ── Data pools ───────────────────────────────────────────────────────────────
const AREAS = [
  { area: "Lajpat Nagar",          road: "Ring Road",                  city: "Delhi",   state: "Delhi",         pin: "110024", lat: 28.5672, lng: 77.2430 },
  { area: "Dwarka Sector 10",      road: "Dwarka Expressway",          city: "Delhi",   state: "Delhi",         pin: "110075", lat: 28.5921, lng: 77.0460 },
  { area: "Rohini Sector 3",       road: "Rohini West",                city: "Delhi",   state: "Delhi",         pin: "110085", lat: 28.7041, lng: 77.1025 },
  { area: "Karol Bagh",            road: "Ajmal Khan Road",            city: "Delhi",   state: "Delhi",         pin: "110005", lat: 28.6519, lng: 77.1909 },
  { area: "Saket",                 road: "Malviya Nagar Marg",         city: "Delhi",   state: "Delhi",         pin: "110017", lat: 28.5244, lng: 77.2066 },
  { area: "Hauz Khas",             road: "Aurobindo Marg",             city: "Delhi",   state: "Delhi",         pin: "110016", lat: 28.5494, lng: 77.2001 },
  { area: "Pitampura",             road: "Madhuban Chowk Road",        city: "Delhi",   state: "Delhi",         pin: "110034", lat: 28.7050, lng: 77.1310 },
  { area: "Janakpuri",             road: "District Centre",            city: "Delhi",   state: "Delhi",         pin: "110058", lat: 28.6284, lng: 77.0851 },
  { area: "Mayur Vihar Phase 1",   road: "Mayur Vihar Main Road",      city: "Delhi",   state: "Delhi",         pin: "110091", lat: 28.6089, lng: 77.2952 },
  { area: "Vasant Kunj",           road: "Nelson Mandela Marg",        city: "Delhi",   state: "Delhi",         pin: "110070", lat: 28.5210, lng: 77.1580 },
  { area: "Mukherjee Nagar",       road: "Mukherjee Nagar Chowk",     city: "Delhi",   state: "Delhi",         pin: "110009", lat: 28.7127, lng: 77.2090 },
  { area: "Rajouri Garden",        road: "Ring Road",                  city: "Delhi",   state: "Delhi",         pin: "110027", lat: 28.6490, lng: 77.1221 },
  { area: "Noida Sector 62",       road: "Sector 62 Main Road",        city: "Noida",   state: "Uttar Pradesh", pin: "201309", lat: 28.6270, lng: 77.3648 },
  { area: "Noida Sector 18",       road: "Atta Market Road",           city: "Noida",   state: "Uttar Pradesh", pin: "201301", lat: 28.5705, lng: 77.3219 },
  { area: "Gurgaon Sector 14",     road: "MG Road",                    city: "Gurgaon", state: "Haryana",       pin: "122001", lat: 28.4744, lng: 77.0266 },
  { area: "Gurgaon DLF Phase 1",   road: "Golf Course Road",           city: "Gurgaon", state: "Haryana",       pin: "122002", lat: 28.4817, lng: 77.0924 },
  { area: "Uttam Nagar",           road: "Uttam Nagar West",           city: "Delhi",   state: "Delhi",         pin: "110059", lat: 28.6214, lng: 77.0588 },
  { area: "Preet Vihar",           road: "Vikas Marg",                 city: "Delhi",   state: "Delhi",         pin: "110092", lat: 28.6362, lng: 77.2968 },
  { area: "Malviya Nagar",         road: "MB Road",                    city: "Delhi",   state: "Delhi",         pin: "110017", lat: 28.5348, lng: 77.2067 },
  { area: "GTB Nagar",             road: "GTB Nagar Metro Road",       city: "Delhi",   state: "Delhi",         pin: "110009", lat: 28.7040, lng: 77.2060 },
  { area: "Civil Lines",           road: "Rajpur Road",                city: "Delhi",   state: "Delhi",         pin: "110054", lat: 28.6830, lng: 77.2220 },
  { area: "Tilak Nagar",           road: "Tilak Nagar Main Road",      city: "Delhi",   state: "Delhi",         pin: "110018", lat: 28.6395, lng: 77.0975 },
  { area: "Shahdara",              road: "GT Road",                    city: "Delhi",   state: "Delhi",         pin: "110032", lat: 28.6730, lng: 77.2880 },
  { area: "Patel Nagar",           road: "Patel Road",                 city: "Delhi",   state: "Delhi",         pin: "110008", lat: 28.6534, lng: 77.1621 },
  { area: "Punjabi Bagh",          road: "Ring Road",                  city: "Delhi",   state: "Delhi",         pin: "110026", lat: 28.6681, lng: 77.1310 },
  { area: "South Extension",       road: "Ring Road",                  city: "Delhi",   state: "Delhi",         pin: "110049", lat: 28.5700, lng: 77.2200 },
  { area: "Greater Kailash",       road: "GK Main Road",               city: "Delhi",   state: "Delhi",         pin: "110048", lat: 28.5450, lng: 77.2370 },
  { area: "Kalkaji",               road: "Kalkaji Road",               city: "Delhi",   state: "Delhi",         pin: "110019", lat: 28.5500, lng: 77.2600 },
  { area: "Okhla",                 road: "Okhla Industrial Road",      city: "Delhi",   state: "Delhi",         pin: "110020", lat: 28.5355, lng: 77.2744 },
  { area: "Faridabad Sector 15",   road: "NIT Road",                   city: "Faridabad", state: "Haryana",     pin: "121001", lat: 28.3910, lng: 77.3177 },
];

const TITLES_PG    = ["Cozy PG near Metro","Girls PG with AC & WiFi","Boys PG Prime Location","Affordable PG near College","Premium PG All Meals","Spacious PG Attached Bath","PG for Working Professionals","Budget PG near Market","Modern PG Gym Access","Safe PG Female Students","Fully Furnished PG","AC PG with Meals","Single Occupancy PG","Well-Maintained PG","PG with CCTV Security"];
const TITLES_FLAT  = ["2BHK Furnished Flat Sharing","1BHK Near Metro","3BHK Co-living Flat","Furnished Studio Apartment","Semi-furnished 2BHK Bachelors","1BHK Balcony Parking","Affordable 2BHK Gated Society","Luxury Flat Gym Pool","2BHK Independent Floor","Newly Renovated 1BHK","3BHK Ready to Move","1BHK Modern Flat","2BHK Corner Flat","Spacious 2BHK Well Lit","Compact 1BHK Student Friendly"];
const TITLES_ROOM  = ["Single Room Attached Bath","Furnished Room Shared Flat","AC Room Near University","Budget Room Students","Double Room Common Kitchen","Room in 3BHK Flat","Bright Room Natural Light","Room Available Immediately","Well-Ventilated Room","Quiet Room Study Friendly"];
const TITLES_HOSTEL= ["Student Hostel 3 Meals","Hostel near DTU","Affordable Hostel Boys","Girls Hostel CCTV","Hostel with Study Room","Modern Hostel near Metro","Budget Hostel Students","Premium Hostel All Amenities"];

const DESCS = [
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
  "Excellent connectivity to all major universities. 24x7 water supply. No brokerage. Semi-furnished rooms available.",
  "Fully furnished accommodation with housekeeping. Meals optional. Preferred for long-term stays of 6 months or more.",
];

const CATEGORIES = ["PG", "FLAT", "ROOM", "HOSTEL"] as const;
const FURNISHED   = ["UNFURNISHED", "SEMI_FURNISHED", "FURNISHED"] as const;
const SHARING     = ["SINGLE", "DOUBLE", "TRIPLE", "ANY"] as const;
const GENDER      = ["ANY", "MALE", "FEMALE"] as const;

function rand<T>(arr: readonly T[]): T { return arr[Math.floor(Math.random() * arr.length)]; }
function randInt(min: number, max: number) { return Math.floor(Math.random() * (max - min + 1)) + min; }
function randBool(p = 0.4) { return Math.random() < p; }
function jitter(v: number) { return v + (Math.random() - 0.5) * 0.04; }

// ── Main ─────────────────────────────────────────────────────────────────────
async function main() {
  const existing = await prisma.listing.count();
  const remaining = Math.max(0, TARGET_LISTINGS - existing);
  if (remaining === 0) {
    console.log(`Already have ${existing.toLocaleString()} listings — nothing to seed.`);
    return;
  }
  console.log(`Current listings in DB: ${existing.toLocaleString()}`);
  console.log(`Target: ${TARGET_LISTINGS.toLocaleString()} total | Need to add: ${remaining.toLocaleString()}`);
  console.log(`Batch size: ${BATCH_SIZE} | Estimated batches: ${Math.ceil(remaining / BATCH_SIZE)}`);

  // Fetch owner IDs (use existing users)
  const users = await prisma.user.findMany({ select: { id: true } });
  if (users.length === 0) throw new Error("No users found — run main seed first.");
  const ownerIds = users.map(u => u.id);

  // Fetch college IDs for random association
  const colleges = await prisma.college.findMany({ select: { id: true } });
  const collegeIds = colleges.map(c => c.id);

  let totalCreated = 0;
  const startTime = Date.now();

  for (let batch = 0; batch < Math.ceil(remaining / BATCH_SIZE); batch++) {
    const batchSize = Math.min(BATCH_SIZE, remaining - totalCreated);

    // ── 1. Build Location rows ────────────────────────────────────────────
    type LocationData = {
      latitude: number; longitude: number; displayAddress: string;
      area: string; road: string; city: string; state: string;
      country: string; pinCode: string;
    };
    const locationData: LocationData[] = Array.from({ length: batchSize }, () => {
      const a = rand(AREAS);
      return {
        latitude:       jitter(a.lat),
        longitude:      jitter(a.lng),
        displayAddress: `${a.area}, ${a.city}`,
        area:           a.area,
        road:           a.road,
        city:           a.city,
        state:          a.state,
        country:        "India",
        pinCode:        a.pin,
      };
    });

    // createMany returns count, not ids — so we need to fetch ids back
    // We use a transaction: insert locations, grab their ids, insert listings
    await prisma.$transaction(async (tx) => {
      // Insert locations
      await tx.location.createMany({ data: locationData });

      // Fetch the ids of locations just created that have no listing yet
      const locs = await tx.location.findMany({
        where: { listing: null },
        orderBy: { createdAt: "desc" },
        take: batchSize,
        select: { id: true },
      });

      // Build listing rows
      type ListingData = {
        ownerId: string; locationId: string; collegeId: string | null;
        title: string; description: string; category: typeof CATEGORIES[number];
        furnishedStatus: typeof FURNISHED[number]; sharingType: typeof SHARING[number];
        genderPreference: typeof GENDER[number]; price: number; deposit: number | null;
        isAvailable: boolean; images: string[];
        tag_ac: boolean; tag_cooler: boolean; tag_noBrokerage: boolean;
        tag_wifi: boolean; tag_cook: boolean; tag_maid: boolean;
        tag_geyser: boolean; tag_metroNear: boolean; tag_noRestrictions: boolean;
        createdAt: Date; updatedAt: Date;
      };

      const listingData: ListingData[] = locs.map(loc => {
        const cat = rand(CATEGORIES);
        let title: string;
        if      (cat === "PG")     title = rand(TITLES_PG);
        else if (cat === "FLAT")   title = rand(TITLES_FLAT);
        else if (cat === "ROOM")   title = rand(TITLES_ROOM);
        else                       title = rand(TITLES_HOSTEL);

        let price: number;
        if      (cat === "PG")     price = randInt(5_000,  15_000);
        else if (cat === "FLAT")   price = randInt(10_000, 35_000);
        else if (cat === "ROOM")   price = randInt(4_000,  12_000);
        else                       price = randInt(4_000,  10_000);

        // Spread createdAt over last 12 months for realistic time distribution
        const daysAgo = randInt(0, 365);
        const ts = new Date(Date.now() - daysAgo * 86_400_000);

        return {
          ownerId:          rand(ownerIds),
          locationId:       loc.id,
          collegeId:        Math.random() > 0.4 ? rand(collegeIds) : null,
          title,
          description:      rand(DESCS),
          category:         cat,
          furnishedStatus:  rand(FURNISHED),
          sharingType:      rand(SHARING),
          genderPreference: rand(GENDER),
          price,
          deposit:          Math.random() > 0.3 ? price * randInt(1, 3) : null,
          isAvailable:      Math.random() > 0.12, // ~88% available
          images:           [],
          tag_ac:             randBool(0.4),
          tag_cooler:         randBool(0.5),
          tag_noBrokerage:    randBool(0.6),
          tag_wifi:           randBool(0.7),
          tag_cook:           randBool(0.2),
          tag_maid:           randBool(0.2),
          tag_geyser:         randBool(0.6),
          tag_metroNear:      randBool(0.5),
          tag_noRestrictions: randBool(0.3),
          createdAt:        ts,
          updatedAt:        ts,
        };
      });

      await tx.listing.createMany({ data: listingData });
    }, { timeout: 30_000 });

    totalCreated += batchSize;

    const elapsed  = ((Date.now() - startTime) / 1000).toFixed(1);
    const rate     = (totalCreated / Number(elapsed)).toFixed(0);
    const pct      = ((totalCreated / remaining) * 100).toFixed(1);
    process.stdout.write(`\r  Batch ${batch + 1} | ${totalCreated.toLocaleString()} / ${remaining.toLocaleString()} added (${pct}%) | ${rate} rows/s | ${elapsed}s elapsed`);
  }

  console.log("\n");

  // ── Final counts ────────────────────────────────────────────────────────
  const [listingCount, locationCount] = await Promise.all([
    prisma.listing.count(),
    prisma.location.count(),
  ]);

  const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);
  console.log("📊 Final DB state:");
  console.log(`   Listings:  ${listingCount.toLocaleString()}`);
  console.log(`   Locations: ${locationCount.toLocaleString()}`);
  console.log(`   Time:      ${elapsed}s`);
  console.log(`   Rate:      ${(TARGET_LISTINGS / Number(elapsed)).toFixed(0)} rows/s`);
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
