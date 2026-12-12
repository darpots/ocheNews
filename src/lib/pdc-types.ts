// The shapes of the PDC's public fixtures feed, as the site reads them
// (fixtures.darts.web.gc.pdcservices.co.uk/v2/<id> and /<id>/timeline).
// Only the fields the site uses are described; the feed has more.

export interface Participant {
  participantID: string | number;
  firstName?: string;
  lastName?: string;
  participantSlug?: string;
  countryCode?: string;
  ranking?: number;
}

export interface TournamentStage {
  numberOfSets?: number;
  numberOfLegsPerSet?: number;
  twoClearLegsToWin?: boolean;
  stage?: { name?: string };
}

export interface FixtureAttributes {
  fixtureID?: string | number;
  status: string;
  startDate: string;
  startTime?: string;
  participant1: Participant;
  participant2: Participant;
  participant1Score?: number;
  participant2Score?: number;
  winnerParticipantID?: string | number;
  tournamentID?: string | number;
  tournament?: { tournamentID?: string | number; name?: string };
  tournamentStage?: TournamentStage;
}

export interface Fixture {
  id: string;
  attributes: FixtureAttributes;
}

export interface Visit {
  order: number;
  visitNumber?: number;
  isParticipant1: boolean;
  score?: number;
  remaining?: number;
  isBust?: boolean;
  numberOfDartsThrown?: number;
}

export interface Leg {
  setNumber?: number;
  legNumber: number;
  visits: Visit[];
  /** Live legs only: 0 or 1 for the player throwing, the darts thrown this visit and its running total. */
  throwing?: number | null;
  dartsIn?: number;
  running?: number | null;
  lastAt?: number;
}

/** One player's match statistics in the timeline's fixtureMeta. */
export interface PlayerStats {
  threeDartAverage?: number | null;
  first9Average?: number | null;
  score180?: number;
  score140plus?: number;
  score140Plus?: number;
  score100plus?: number;
  score100Plus?: number;
  checkoutPercentage?: number;
  highestCheckout?: number;
}

export interface TimelineAttributes {
  resultMetric?: 'sets' | 'legs';
  set?: number;
  legs: Leg[];
  stage?: TournamentStage;
  fixtureMeta?: { participant1Data?: PlayerStats; participant2Data?: PlayerStats };
}

export interface Timeline {
  attributes: TimelineAttributes;
}

/** A match from PDC's live layer (src/lib/pdc.mjs slimLive). */
export interface LiveMatch {
  id: string;
  status: 'upcoming' | 'live' | 'result';
  set?: number;
  leg: number;
  legs?: [number, number];
  sets?: [number, number];
  stats?: { avg: number; t80: number; t140?: number; t100?: number; co: number; hi: number }[];
}
