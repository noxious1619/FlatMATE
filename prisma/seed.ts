import { PrismaClient } from "@prisma/client";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const prisma = new PrismaClient();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

type CollegeInput = {
  name: string;
  city: string;
  state: string;
};

// Hardcoded fallback coordinates for colleges that Nominatim can't resolve
const FALLBACK_COORDS: Record<string, { latitude: number; longitude: number }> = {
  "Indraprastha Institute of Information Technology Delhi": { latitude: 28.5450, longitude: 77.2730 },
  "Amity Institute of Education Saket": { latitude: 28.5244, longitude: 77.2066 },
  "Amity School of Engineering and Technology Bijwasan": { latitude: 28.5561, longitude: 77.0506 },
  "Banarsidas Chandiwala Institute of Hotel Management and Catering Technology": { latitude: 28.5200, longitude: 77.2300 },
  "Banarsidas Chandiwala Institute of Information Technology": { latitude: 28.5200, longitude: 77.2300 },
  "Banarsidas Chandiwala Institute of Physiotherapy": { latitude: 28.5200, longitude: 77.2300 },
  "Banarsidas Chandiwala Institute of Professional Studies": { latitude: 28.5200, longitude: 77.2300 },
  "Bharati Vidyapeeth's College of Engineering": { latitude: 28.6160, longitude: 77.0330 },
  "Bharati Vidyapeeth Institute of Computer Applications and Management": { latitude: 28.6160, longitude: 77.0330 },
  "Chanderprabhu Jain College of Higher Studies and School of Law": { latitude: 28.6800, longitude: 77.1200 },
  "COMM-IT Career Academy": { latitude: 28.6139, longitude: 77.2090 },
  "Delhi School of Professional Studies and Research": { latitude: 28.6800, longitude: 77.1500 },
  "Delhi Institute of Advanced Studies": { latitude: 28.7200, longitude: 77.1300 },
  "Delhi Institute of Rural Development Holambi Khurd": { latitude: 28.7700, longitude: 77.1100 },
  "Delhi Institute of Rural Development Nangli Puna": { latitude: 28.7800, longitude: 77.0900 },
  "Fairfield Institute of Management and Technology": { latitude: 28.6500, longitude: 76.9800 },
  "Gitarattan Institute of Advanced Studies and Training": { latitude: 28.7100, longitude: 77.1100 },
  "Gitarattan International Business School": { latitude: 28.7100, longitude: 77.1100 },
  "Guru Nanak Institute of Management": { latitude: 28.6500, longitude: 77.1800 },
  "Guru Teg Bahadur Institute of Technology": { latitude: 28.6800, longitude: 77.1100 },
  "HMR Institute of Technology and Management": { latitude: 28.7300, longitude: 77.1700 },
  "Ideal Institute of Management and Technology": { latitude: 28.6300, longitude: 77.2800 },
  "Institute of Information Technology and Management Janakpuri": { latitude: 28.6284, longitude: 77.0851 },
  "Institute of Innovation in Technology and Management": { latitude: 28.6300, longitude: 77.0900 },
  "Jagan Institute of Management Studies": { latitude: 28.7000, longitude: 77.1500 },
  "Jagannath International Management School Vasant Kunj": { latitude: 28.5210, longitude: 77.1580 },
  "Kalka Institute for Research and Advanced Studies": { latitude: 28.6700, longitude: 77.1600 },
  "Kasturi Ram College of Higher Education": { latitude: 28.7400, longitude: 77.1400 },
  "Kamal Institute of Higher Education and Advance Technology": { latitude: 28.6400, longitude: 77.1700 },
  "Lal Bahadur Shastri Institute of Management": { latitude: 28.5500, longitude: 77.2650 },
  "Lingaya's Lalita Devi Institute of Management Science": { latitude: 28.5900, longitude: 77.2700 },
  "Maharaja Agrasen Institute of Management Studies": { latitude: 28.7270, longitude: 77.1200 },
  "Maharaja Agrasen Institute of Technology": { latitude: 28.7270, longitude: 77.1200 },
  "Maharaja Surajmal Institute": { latitude: 28.6600, longitude: 77.1300 },
  "Maharaja Surajmal Institute of Technology": { latitude: 28.6600, longitude: 77.1300 },
  "Management Education and Research Institute": { latitude: 28.5900, longitude: 77.2000 },
  "New Delhi Institute of Management": { latitude: 28.5700, longitude: 77.2800 },
  "Northern India Engineering College": { latitude: 28.7100, longitude: 77.1800 },
  "Rukmini Devi Institute of Advanced Studies": { latitude: 28.7300, longitude: 77.1200 },
  "Vivekananda Institute of Professional Studies": { latitude: 28.7100, longitude: 77.1100 },
  "University of Delhi": { latitude: 28.6880, longitude: 77.2100 },
  "Jamia Millia Islamia": { latitude: 28.5613, longitude: 77.2789 },
  "Jawaharlal Nehru University": { latitude: 28.5411, longitude: 77.1661 },
  "Indian Institute of Technology Delhi": { latitude: 28.5459, longitude: 77.1926 },
  "All India Institute of Medical Sciences Delhi": { latitude: 28.5672, longitude: 77.2100 },
  "Indira Gandhi National Open University": { latitude: 28.5373, longitude: 77.2795 },
  "National Institute of Fashion Technology Delhi": { latitude: 28.5532, longitude: 77.2410 },
  "Indian Institute of Foreign Trade Delhi": { latitude: 28.5650, longitude: 77.1700 },
};

async function nominatimSearch(query: string): Promise<{ latitude: number; longitude: number } | null> {
  const url = `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(query)}`;
  try {
    const res = await fetch(url, {
      headers: { "User-Agent": "flatmates-seed-script/1.0" },
    });
    const contentType = res.headers.get("content-type") || "";
    if (!contentType.includes("application/json")) return null;
    const data = await res.json();
    if (!Array.isArray(data) || !data.length) return null;
    return { latitude: Number(data[0].lat), longitude: Number(data[0].lon) };
  } catch {
    return null;
  }
}

async function getCoords(college: CollegeInput): Promise<{ latitude: number; longitude: number } | null> {
  // 1. Try Nominatim
  const live = await nominatimSearch(`${college.name}, ${college.city}, India`);
  if (live) return live;

  await new Promise((r) => setTimeout(r, 1200));

  // 2. Fall back to hardcoded coords
  const fallback = FALLBACK_COORDS[college.name];
  if (fallback) {
    console.log(`  (using fallback coords for ${college.name})`);
    return fallback;
  }

  return null;
}

async function main() {
  const filePath = path.join(__dirname, "data", "colleges.json");
  const colleges: CollegeInput[] = JSON.parse(fs.readFileSync(filePath, "utf-8"));

  const existing = await prisma.college.findMany({ select: { name: true, city: true } });
  const existingSet = new Set(existing.map((c) => `${c.name}|${c.city}`));
  const toSeed = colleges.filter((c) => !existingSet.has(`${c.name}|${c.city}`));

  console.log(`Already seeded: ${existing.length}, remaining: ${toSeed.length}`);

  for (const college of toSeed) {
    const coords = await getCoords(college);

    if (!coords) {
      console.warn(`⚠️  Skipped (no coords): ${college.name}`);
      continue;
    }

    await prisma.college.upsert({
      where: { name_city: { name: college.name, city: college.city } },
      update: {},
      create: {
        name: college.name,
        city: college.city,
        state: college.state,
        latitude: coords.latitude,
        longitude: coords.longitude,
      },
    });

    console.log(`✅ Seeded: ${college.name}`);
    await new Promise((r) => setTimeout(r, 1200));
  }

  const total = await prisma.college.count();
  console.log(`\nDone. Total colleges in DB: ${total}`);
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
