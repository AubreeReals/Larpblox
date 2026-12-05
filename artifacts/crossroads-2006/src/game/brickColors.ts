// Classic BrickColor palette used by the original Crossroads Paintball Gun.
export const BRICK_COLORS: Record<number, number> = {
  1: 0xf2f3f3, 2: 0xa1a5a2, 5: 0xd7c59a, 11: 0x80bbdb, 12: 0xcb8442,
  18: 0xcc8e69, 21: 0xc4281c, 23: 0x0d69ac, 24: 0xf5cd30, 26: 0x1b2a35,
  27: 0x6d6e6c, 28: 0x287f47, 29: 0xa1c48c, 37: 0x4b974b, 38: 0xa05f35,
  39: 0xc1cade, 45: 0xb4d2e4, 102: 0x6e99ca, 104: 0x008f9c, 105: 0xe29b40,
  106: 0xda8541, 107: 0x008f9c, 119: 0xa4bd47, 135: 0x74869d,
  141: 0x27462d, 151: 0x789082, 153: 0x957977, 192: 0x694028,
  194: 0xa3a2a5, 199: 0x635f62, 208: 0xe5e4df, 217: 0x7c5c46, 226: 0xfdea8d,
};

export function brickColorToHex(colorId: number): number {
  return BRICK_COLORS[colorId] ?? 0x8b8b8b;
}
