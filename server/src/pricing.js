// One place for the seat map and price rules.
// The booking route, the seed script and the tests all import this file,
// so the total the server calculates always matches the UI rules.

export const ROWS = ["A", "B", "C", "D", "E", "F", "G", "H"];
export const SEATS_PER_ROW = 10;
export const CAPACITY = ROWS.length * SEATS_PER_ROW; // 80 seats per event
export const ALL_SEATS = ROWS.flatMap((r) => Array.from({ length: SEATS_PER_ROW }, (_, i) => `${r}${i + 1}`));
export const SEAT_RE = /^[A-H](?:[1-9]|10)$/; // A1 ... H10
export const MAX_SEATS = 6; // per booking
export const SERVICE_FEE = 50; // Rs. per seat
export const VIP_ROWS = ["A", "B"];
export const VIP_MULTIPLIER = 1.5;
export const PAYMENT_METHODS = ["card", "jazzcash", "easypaisa"]; // card number / CVV are never sent or stored
export const CATEGORIES = ["Music", "Tech", "Comedy", "Food", "Sports", "Art"];

// the two price tiers of an event, built from the Regular price
export const priceTiers = (regular) => [
  { label: "Regular", price: regular },
  { label: "VIP", price: Math.round(regular * VIP_MULTIPLIER) },
];

// price of one seat: rows A and B are VIP
export function seatPrice(tiers, seat) {
  const label = VIP_ROWS.includes(seat[0]) ? "VIP" : "Regular";
  return tiers.find((t) => t.label === label).price;
}

// the server always calculates the money, never the browser
export function priceBooking(tiers, seats) {
  const subtotal = seats.reduce((sum, s) => sum + seatPrice(tiers, s), 0);
  const serviceFee = seats.length * SERVICE_FEE;
  return { subtotal, serviceFee, totalAmount: subtotal + serviceFee };
}
