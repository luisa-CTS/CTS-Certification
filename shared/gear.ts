// The gear shop: what players spend bolts on. Looks only; gear never changes how the game plays.
// Colors are pixel-palette overrides for the hero sprite (see makeHero in src/game/art/textures.ts):
// Y hat, O hat badge / vest body, W vest stripe, b boots, E eyes/glasses.

export type GearSlot = "hat" | "vest" | "boots" | "extra";

export interface GearItem {
  id: string;
  slot: GearSlot;
  name: string;
  price: number;
  colors: Record<string, string>;
}

export const GEAR_SLOTS: { slot: GearSlot; name: string }[] = [
  { slot: "hat", name: "HARD HAT" },
  { slot: "vest", name: "VEST" },
  { slot: "boots", name: "BOOTS" },
  { slot: "extra", name: "EXTRA" },
];

export const GEAR: GearItem[] = [
  { id: "hat-white", slot: "hat", name: "White Hard Hat", price: 0, colors: { Y: "#F4F4F4", H: "#FF582B" } },
  { id: "hat-yellow", slot: "hat", name: "Safety Yellow Hat", price: 40, colors: { Y: "#FFD23F", H: "#0D1D2C" } },
  { id: "hat-orange", slot: "hat", name: "CTS Orange Hat", price: 60, colors: { Y: "#FF582B", H: "#F4F4F4" } },
  { id: "hat-blue", slot: "hat", name: "Foreman Blue Hat", price: 90, colors: { Y: "#2F7DE1", H: "#F4F4F4" } },
  { id: "hat-black", slot: "hat", name: "Night Shift Hat", price: 140, colors: { Y: "#2A2F35", H: "#FF582B" } },
  { id: "hat-gold", slot: "hat", name: "Topping Out Gold Hat", price: 400, colors: { Y: "#FFD700", H: "#B8860B" } },

  { id: "vest-orange", slot: "vest", name: "Orange Hi-Vis Vest", price: 0, colors: { O: "#FF582B", W: "#FF582B" } },
  { id: "vest-stripes", slot: "vest", name: "Reflective Stripes", price: 50, colors: { O: "#FF582B", W: "#E9F1F7" } },
  { id: "vest-lime", slot: "vest", name: "Lime Hi-Vis Vest", price: 70, colors: { O: "#B5E61D", W: "#E9F1F7" } },
  { id: "vest-navy", slot: "vest", name: "Navy Crew Vest", price: 110, colors: { O: "#16304A", W: "#FF582B" } },
  { id: "vest-surveyor", slot: "vest", name: "Surveyor Vest", price: 160, colors: { O: "#FFD23F", W: "#FF582B" } },

  { id: "boots-brown", slot: "boots", name: "Brown Work Boots", price: 0, colors: { b: "#4A2C17" } },
  { id: "boots-black", slot: "boots", name: "Black Steel-Toes", price: 40, colors: { b: "#1B1B1B" } },
  { id: "boots-yellow", slot: "boots", name: "Rubber Site Boots", price: 60, colors: { b: "#F2B705" } },
  { id: "boots-orange", slot: "boots", name: "CTS Orange Boots", price: 90, colors: { b: "#FF582B" } },

  { id: "extra-none", slot: "extra", name: "Nothing extra", price: 0, colors: {} },
  { id: "extra-glasses", slot: "extra", name: "Safety Glasses", price: 60, colors: { E: "#39C5FF" } },
  { id: "extra-muffs", slot: "extra", name: "Ear Muffs", price: 90, colors: { M: "#FF582B" } },
  { id: "extra-roll", slot: "extra", name: "Drawing Roll", price: 120, colors: { D: "#7FB3FF", d: "#3F6FA8" } },
  { id: "extra-tablet", slot: "extra", name: "Field Tablet", price: 180, colors: { T: "#1B1B1B", t: "#7FE0FF" } },
];

export const DEFAULT_WEAR: Record<GearSlot, string> = {
  hat: "hat-white",
  vest: "vest-orange",
  boots: "boots-brown",
  extra: "extra-none",
};

export const gearById = (id: string) => GEAR.find((g) => g.id === id);

/** What a player wears, with defaults filled in and anything unknown or not owned dropped. */
export function wornGear(wearing: Partial<Record<GearSlot, string>> | undefined, owned: string[] = []): Record<GearSlot, string> {
  const out = { ...DEFAULT_WEAR };
  for (const { slot } of GEAR_SLOTS) {
    const id = wearing?.[slot];
    const item = id ? gearById(id) : undefined;
    if (item && item.slot === slot && (item.price === 0 || owned.includes(id!))) out[slot] = item.id;
  }
  return out;
}
