export const CONFIG = {
  MIN_GREEN: 6, MAX_GREEN: 40, AMBER_TIME: 3, ALL_RED_TIME: 1.5,
  BASE_TIME: 12, SECONDS_PER_CAR: 2, W_QUEUE: 1, W_WAIT: 0.15,
  FIXED_GREEN: 20,
  MAX_SPEED: 18, ACCEL: 9, BRAKE: 16, CAR_LENGTH: 4.4, GAP: 2.2,
};

export const JUNCTION = 60;   // junction centres sit at ±60
export const HALF_ROAD = 12;
export const STOP_AT = 17;    // stop line, measured from a junction centre
export const EDGE = 170;      // cars appear and leave here
export const LANES = [3, 9];  // offsets from the centre line: inner (turn right), outer (turn left)
