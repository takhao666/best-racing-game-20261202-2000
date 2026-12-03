// Every tuning number, colour and name in one place. Coral Coast GP is a top-down
// 2D circuit racer: one original coastal track, six cars, three laps. The world is a
// fixed 2600x1700 area; the renderer follows the player with a 1280x720 camera, so no
// rule below depends on the screen size.

export const WORLD = { width: 2600, height: 1700 };
export const FIELD = { width: 1280, height: 720 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

export const GAME = {
  name: 'Coral Coast GP',
  trackName: 'Coral Coast Circuit',
  laps: 3,
  cars: 6,
  /** km/h shown for one world unit per second. */
  kmhPerUnit: 0.55,
};

/** The track's centreline, as control points for a closed Catmull-Rom spline. The loop
 * runs clockwise from the start/finish straight along the bottom: a long straight, a
 * tight right-hand hairpin, an S-curve, then the bridge over the bay and a sweeping
 * left-hander back to the line. The first point is mid-straight, so the grid sits on
 * straight road with the nose pointing down the straight. */
export const TRACK_POINTS = [
  [950, 1450], [1550, 1420], [2050, 1360], [2300, 1150],
  [2360, 860], [2240, 600], [1980, 480], [1680, 600],
  [1420, 400], [1050, 360], [700, 400], [480, 580],
  [380, 880], [320, 1180], [320, 1440],
];
export const TRACK_WIDTH = 120;
export const TRACK_HALF = TRACK_WIDTH / 2;

/** The bay the bridge crosses: an ellipse of water with a sand rim around it. */
export const BAY = { x: 1000, y: 300, rx: 700, ry: 300, sand: 52 };

export const CAR = {
  length: 36,
  width: 20,
  /** Engine force, world units per second squared. */
  accel: 300,
  brake: 560,
  reverseAccel: 220,
  maxSpeed: 430,
  maxReverse: 140,
  /** Off the asphalt the car is capped here and accelerates weakly. */
  offroadMax: 175,
  offroadAccel: 130,
  /** How fast the nose turns, radians per second at full lock. */
  turnRate: 2.5,
  /** Grip: how fast sideways velocity bleeds off. Lower while drifting. */
  gripRoad: 7.5,
  gripOffroad: 3.5,
  gripDrift: 2.2,
  /** Sideways speed above this leaves skid marks and plays the skid sound. */
  driftSlip: 55,
};

/** The six cars on the grid. The player is car 0. */
export const DRIVERS = [
  { name: 'YOU', colour: '#ff5a1f', accent: '#ffd21f', number: 7, skill: 1.0 },
  { name: 'MARA', colour: '#2f7bff', accent: '#bfe0ff', number: 12, skill: 0.99 },
  { name: 'JUNO', colour: '#ffd21f', accent: '#7a5b00', number: 23, skill: 0.985 },
  { name: 'KAI', colour: '#22c55e', accent: '#d8ffe6', number: 31, skill: 0.98 },
  { name: 'NOVA', colour: '#c026d3', accent: '#ffd6fb', number: 44, skill: 0.975 },
  { name: 'REEF', colour: '#06b6d4', accent: '#d2f6ff', number: 58, skill: 0.97 },
];

export const PALETTE = {
  backdrop: '#0b1520',
  grass: '#4f9e4d',
  grassDark: '#458c44',
  sand: '#e8d29a',
  water: '#2f7fc9',
  waterDeep: '#2568a8',
  asphalt: '#3d414c',
  asphaltInner: '#454a57',
  edgeLine: '#f2f2ea',
  kerbRed: '#d23b2e',
  kerbWhite: '#f5f2e8',
  centreLine: '#e8e4c8',
  bridgeDeck: '#5a5148',
  bridgeRail: '#c9a227',
  tyre: '#1c1e24',
  tyreMark: '#d8d8d8',
  palmTrunk: '#8a6b46',
  palmLeaf: '#2f8f3a',
  stand: '#7c4a21',
  standRoof: '#b3392c',
  panel: 'rgba(10, 18, 28, 0.88)',
  panelEdge: '#ffd21f',
  text: '#f4f6f8',
  muted: '#b9c4cf',
  gold: '#ffd21f',
  danger: '#ff5a4d',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the best lap is kept between visits (this browser only). */
export const BEST_KEY = 'coral-coast-gp.best-lap-ms';
