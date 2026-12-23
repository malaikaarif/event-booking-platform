// Builds all demo data in memory (no database here), so it can be checked offline.
// The content is deterministic: the same numbers every run (seeded random generator).
import { ObjectId } from "mongodb";
import { ALL_SEATS, CAPACITY, CATEGORIES, PAYMENT_METHODS, priceTiers, priceBooking } from "../src/pricing.js";

// small seeded random generator (mulberry32): same seed, same data
function makeRandom(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---- fixed reference dates, so every event is in the future on demo day (24 Dec 2026) ----
const FIRST_EVENT_DAY = Date.UTC(2026, 11, 26); // 26 Dec 2026, midnight UTC
const BOOKINGS_END = Date.UTC(2026, 11, 23, 12); // bookings were "made" up to 23 Dec 2026
const DAY = 86400000;
// event time as Pakistan time (UTC+5): hour24 is the local hour
const atKarachi = (dayOffset, hour24, minute = 0) => new Date(FIRST_EVENT_DAY + dayOffset * DAY + (hour24 - 5) * 3600000 + minute * 60000);

const image = (category) => `/images/${category.toLowerCase()}.jpg`; // local files in public/images (no internet needed)

// the 8 events the UI already showed, now with future dates and local images
const BASE_EVENTS = [
  { title: "Neon Nights Music Festival", category: "Music", city: "Lahore", venue: "Expo Center", day: 2, hour: 19, price: 3500, description: "A night of live music with top artists, lights, and food stalls." },
  { title: "Tech Summit 2026", category: "Tech", city: "Islamabad", venue: "Convention Hall", day: 5, hour: 10, price: 2000, description: "Talks and workshops on AI, web, and mobile development." },
  { title: "Stand-Up Comedy Night", category: "Comedy", city: "Karachi", venue: "Arts Council", day: 8, hour: 20, price: 1500, description: "Laugh out loud with the best stand-up comedians in town." },
  { title: "Street Food Carnival", category: "Food", city: "Lahore", venue: "Jilani Park", day: 10, hour: 17, price: 800, description: "Over 60 food stalls, live cooking, and family fun." },
  { title: "Cricket Premier Match", category: "Sports", city: "Karachi", venue: "National Stadium", day: 14, hour: 14, price: 2500, description: "Watch the season's biggest match live at the stadium." },
  { title: "Modern Art Exhibition", category: "Art", city: "Islamabad", venue: "National Gallery", day: 18, hour: 11, price: 600, description: "Paintings, sculptures, and digital art from 40 artists." },
  { title: "Startup Pitch Night", category: "Tech", city: "Lahore", venue: "Plan9", day: 22, hour: 18, price: 1000, description: "Founders pitch to investors. Network with the community." },
  { title: "Classical Qawwali Evening", category: "Music", city: "Lahore", venue: "Alhamra Hall", day: 26, hour: 21, price: 3000, description: "An evening of soulful qawwali by legendary performers." },
];

// the event for the live concurrency demo: 79 of 80 seats already sold, exactly one left
const LAST_SEAT_EVENT = { title: "Last Seat Demo Night", category: "Music", city: "Lahore", venue: "Alhamra Hall", day: 3, hour: 20, price: 1000, description: "Demo event: only one seat is left. Used to show how two buyers cannot get the same seat." };
export const LAST_SEAT = "E5"; // the one free seat

const CITY_VENUES = {
  Lahore: ["Expo Center", "Alhamra Hall", "Jilani Park", "Plan9", "Gaddafi Stadium"],
  Karachi: ["Arts Council", "National Stadium", "Frere Hall", "Expo Centre Karachi"],
  Islamabad: ["Convention Hall", "National Gallery", "Jinnah Stadium", "Monument Lawn"],
  Faisalabad: ["Iqbal Stadium", "Expo Hall", "Lyallpur Gallery"],
  Multan: ["Cricket Stadium", "Qasim Bagh", "Arts Hall"],
  Peshawar: ["Nishtarabad Hall", "Qayyum Stadium", "Cultural Center"],
};
const CITIES = Object.keys(CITY_VENUES);

const TITLE_BASES = {
  Music: ["Music Festival", "Sufi Soul Night", "Acoustic Sessions", "Rock the Stage", "Indie Music Fest", "Qawwali Night"],
  Tech: ["Tech Meetup", "AI Developers Day", "Cyber Security Conference", "Web Dev Workshop", "Hackathon Finals", "Startup Expo"],
  Comedy: ["Comedy Night", "Open Mic Laughs", "Improv Evening", "Comedy Roast", "Laugh Factory Live", "Sketch Show"],
  Food: ["Food Carnival", "BBQ Festival", "Dessert Expo", "Chai and Paratha Fest", "Coffee Lovers Fair", "Biryani Championship"],
  Sports: ["Cricket Match", "Football Cup Final", "City Marathon", "Badminton Open", "Kabaddi League", "Esports Arena"],
  Art: ["Art Exhibition", "Calligraphy Showcase", "Photography Walk", "Sculpture Expo", "Pottery Workshop", "Film Festival"],
};
const TITLE_PREFIX = ["Grand", "Annual", "Midnight", "Weekend", "City", "Royal", "Spring", "Winter"];
const PRICE_RANGE = { Music: [1500, 4500], Tech: [800, 3000], Comedy: [1000, 2500], Food: [300, 1200], Sports: [1500, 4000], Art: [300, 1000] };
const DESCRIPTIONS = {
  Music: ["Live performances, great sound and a crowd that sings along.", "An evening of music from local and visiting artists."],
  Tech: ["Talks, demos and networking for developers and founders.", "Hands-on sessions and expert speakers on modern technology."],
  Comedy: ["A night of stand-up from the funniest voices around.", "Fresh jokes, live crowd, and a lot of laughter."],
  Food: ["Dozens of stalls, live cooking and food for the whole family.", "Taste the best street food and desserts in the city."],
  Sports: ["Live action with a stadium atmosphere.", "Cheer for your team with thousands of fans."],
  Art: ["Original work from emerging and established artists.", "Walk through a curated collection and meet the creators."],
};

const FIRST_NAMES = ["Ayesha", "Ali", "Hamza", "Fatima", "Usman", "Zainab", "Bilal", "Hira", "Omar", "Sana", "Hassan", "Maryam", "Saad", "Noor", "Ahmed", "Iqra", "Talha", "Laiba", "Zain", "Areeba"];
const LAST_NAMES = ["Khan", "Ahmed", "Malik", "Sheikh", "Butt", "Raza", "Iqbal", "Hussain", "Chaudhry", "Siddiqui"];
const COMMENTS = ["Great event, well organised.", "Loved it, would book again.", "Good, but the queue was long.", "Amazing atmosphere.", "Worth the price.", "Average, expected more.", "Fantastic experience!"];

const pad = (n, w) => String(n).padStart(w, "0");

// hashes = { customer, demoCustomer, organizer } (bcrypt hashes made by seed.js; tests can pass fake text)
export function generate({ userCount = 2000, eventCount = 1000, bookingCount = 20000, reviewCount = 3000, hashes, seed = 20261224 }) {
  const rand = makeRandom(seed);
  const int = (lo, hi) => lo + Math.floor(rand() * (hi - lo + 1)); // inclusive
  const pick = (arr) => arr[Math.floor(rand() * arr.length)];
  const shuffle = (arr) => {
    const a = [...arr];
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  };

  // ---------- users ----------
  const createdAtUser = () => new Date(BOOKINGS_END - int(30, 200) * DAY);
  const users = [];
  const organizers = [];
  for (let i = 1; i <= 4; i++) {
    const u = { _id: new ObjectId(), name: `Organizer ${i}`, email: i === 1 ? "organizer@evento.test" : `organizer${i}@evento.test`, passwordHash: hashes.organizer, role: "organizer", seed: true, createdAt: createdAtUser() };
    organizers.push(u);
    users.push(u);
  }
  const demoCustomer = { _id: new ObjectId(), name: "Demo Customer", email: "customer@evento.test", passwordHash: hashes.demoCustomer, role: "customer", seed: true, createdAt: createdAtUser() };
  users.push(demoCustomer);
  const customers = [demoCustomer];
  for (let i = 1; i <= userCount; i++) {
    const u = { _id: new ObjectId(), name: `${pick(FIRST_NAMES)} ${pick(LAST_NAMES)}`, email: `user${pad(i, 4)}@evento.test`, passwordHash: hashes.customer, role: "customer", seed: true, createdAt: createdAtUser() };
    customers.push(u);
    users.push(u);
  }

  // ---------- events ----------
  const events = [];
  const makeEvent = (spec, status = "published") => {
    const e = {
      _id: new ObjectId(),
      title: spec.title,
      description: spec.description,
      category: spec.category,
      city: spec.city,
      venue: { name: spec.venue, address: spec.city },
      startsAt: atKarachi(spec.day, spec.hour),
      priceTiers: priceTiers(spec.price),
      capacity: CAPACITY,
      seatsAvailable: CAPACITY,
      imageUrl: image(spec.category),
      organizerId: pick(organizers)._id,
      status,
      ratingAvg: 0,
      ratingCount: 0,
      version: 1,
      createdAt: new Date(BOOKINGS_END - int(5, 90) * DAY),
    };
    events.push(e);
    return e;
  };
  const baseEvents = BASE_EVENTS.map((s) => makeEvent(s));
  const lastSeatEvent = makeEvent(LAST_SEAT_EVENT);

  while (events.length < eventCount) {
    const category = pick(CATEGORIES);
    const city = pick(CITIES);
    const [lo, hi] = PRICE_RANGE[category];
    const r = rand();
    makeEvent(
      {
        title: `${pick(TITLE_PREFIX)} ${pick(TITLE_BASES[category])}`,
        description: pick(DESCRIPTIONS[category]),
        category,
        city,
        venue: pick(CITY_VENUES[city]),
        day: int(1, 150),
        hour: pick([10, 14, 17, 19, 20, 21]),
        price: Math.round(int(lo, hi) / 50) * 50,
      },
      r < 0.94 ? "published" : r < 0.97 ? "draft" : "cancelled" // drafts and cancelled events stay hidden from the view
    );
  }

  // ---------- bookings and seat claims ----------
  const bookings = [];
  const seatClaims = [];
  const nextSeat = new Map(); // eventId -> { seats: shuffled seat list, used: how many are taken }
  const seatState = (e) => {
    const key = e._id.toString();
    if (!nextSeat.has(key)) nextSeat.set(key, { seats: shuffle(ALL_SEATS), used: 0 });
    return nextSeat.get(key);
  };

  function addBooking(e, user, seats, createdAt, cancelled) {
    const money = priceBooking(e.priceTiers, seats);
    const _id = new ObjectId();
    bookings.push({
      _id,
      userId: user._id,
      eventId: e._id,
      eventTitle: e.title,
      eventStartsAt: e.startsAt,
      eventVenue: `${e.venue.name}, ${e.city}`,
      eventImageUrl: e.imageUrl,
      eventCity: e.city,
      eventCategory: e.category,
      seats,
      quantity: seats.length,
      ...money,
      status: cancelled ? "cancelled" : "confirmed",
      payment: { method: pick(PAYMENT_METHODS), amount: money.totalAmount, status: cancelled ? "refunded" : "paid", paidAt: createdAt },
      createdAt,
    });
    if (!cancelled) {
      for (const seat of seats) seatClaims.push({ _id: new ObjectId(), eventId: e._id, seat, bookingId: _id, userId: user._id, createdAt });
      e.seatsAvailable -= seats.length;
    }
  }
  const randomTime = () => new Date(BOOKINGS_END - Math.floor(rand() * 90 * DAY));

  // 1) the last-seat demo event: sell every seat except LAST_SEAT
  const toSell = shuffle(ALL_SEATS.filter((s) => s !== LAST_SEAT));
  while (toSell.length) addBooking(lastSeatEvent, pick(customers), toSell.splice(0, int(1, 4)), randomTime(), false);

  // 2) everybody else: hot events get more bookings. The 8 UI events keep at least 45 free seats
  const sellable = shuffle(events.filter((e) => e.status === "published" && e !== lastSeatEvent));
  const seatLimit = (e) => (baseEvents.includes(e) ? CAPACITY - 45 : CAPACITY);
  let made = 0;
  let guard = 0;
  while (made < bookingCount && guard++ < bookingCount * 6) {
    const e = sellable[Math.floor(Math.pow(rand(), 1.3) * sellable.length)];
    const st = seatState(e);
    const left = seatLimit(e) - st.used;
    const cancelled = rand() < 0.06;
    if (!cancelled && left < 1) continue;
    const qty = Math.min(pick([1, 1, 2, 2, 2, 3, 4, 5, 6]), cancelled ? 6 : left);
    // the demo customer gets the first few bookings so "My bookings" has data on demo day
    const user = made < 6 ? demoCustomer : pick(customers);
    const seats = cancelled ? shuffle(ALL_SEATS).slice(0, qty) : st.seats.slice(st.used, st.used + qty);
    if (!cancelled) st.used += qty;
    addBooking(e, user, seats, randomTime(), cancelled);
    made++;
  }

  // ---------- reviews (one per user per event) ----------
  const reviews = [];
  const seen = new Set();
  const reviewable = events.filter((e) => e.status === "published");
  const sums = new Map();
  guard = 0;
  while (reviews.length < reviewCount && guard++ < reviewCount * 5) {
    const e = pick(reviewable);
    const u = pick(customers);
    const key = `${e._id}-${u._id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const rating = pick([3, 4, 4, 5, 5, 5, 2, 1].slice(0, int(5, 8)));
    reviews.push({ _id: new ObjectId(), eventId: e._id, userId: u._id, rating, comment: pick(COMMENTS), createdAt: randomTime() });
    const s = sums.get(e) ?? { total: 0, count: 0 };
    s.total += rating;
    s.count++;
    sums.set(e, s);
  }
  // denormalized rating on the event, so the event list never has to aggregate reviews
  for (const [e, s] of sums) {
    e.ratingAvg = Math.round((s.total / s.count) * 100) / 100;
    e.ratingCount = s.count;
  }

  return { users, events, bookings, seatClaims, reviews, lastSeatEvent, demoCustomer };
}
