type Tile = { x: number; y: number; w: number; h: number };

export const META: {
  frames: number;
  cols: number;
  holds: number[];
  delay_cs: number;
  change_cs: number;
  scene_s: number;
  top: Tile;
  bottom: Tile;
};

export const PALETTE: [number, number, number][];
