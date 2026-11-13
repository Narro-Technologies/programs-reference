export type TierCode = "A" | "B" | "C";
export type StatusCode =
  | "not_contacted"
  | "intro_requested"
  | "meeting_booked"
  | "in_diligence"
  | "committed"
  | "passed"
  | "in_conversation"
  | "won";

export type InvestorType =
  | "angel"
  | "institutional"
  | "family_office"
  | "corporate_vc"
  | "government_fund";

export type AskType = "investment_conversation" | "advice" | "customer_pilot" | "partnership";

export type Money = { amount_minor: number; currency: "CAD" | "USD"; display: string };
export type Labelled = { code: string; label: string };
export type Tier = { code: TierCode; label: string; legend: string };
export type Status = { code: StatusCode; label: string };
export type Place = {
  city?: string;
  country_code?: string;
  country_label?: string;
  region_code?: string;
  region_label?: string;
};

export type InvestorSummary = {
  schema_version: "standard.v1";
  id: string;
  name: string;
  firm?: string;
  role?: string;
  investor_type?: { code: InvestorType; label: string };
  tier: Tier;
  why_matched: string;
  status: Status;
  warm_intro_available: boolean;
  cheque_range?: string;
  cheque_min?: Money;
  cheque_max?: Money;
  stages?: Labelled[];
  sectors?: Labelled[];
  geography?: Place;
  /** Sample-only. The live API does not publish who the path runs through. */
  intro_path?: string | null;
  interests?: string[];
  last_post_at?: string;
};

export type InvestorDetail = InvestorSummary & {
  warm_intro_label?: string;
  opening_line?: string;
  linkedin_url?: string;
  founder_notes?: string;
  location?: Place;
  last_verified: { date?: string; source_label: "Narro" };
  recent_deals?: { company: string; year?: number; sector?: Labelled; stage?: Labelled }[];
  headline?: string;
  bio?: string;
  education?: { school: string; credential?: string }[];
  roles?: { title: string; org?: string; since?: string }[];
  thesis?: string;
  website?: string;
  regions?: string[];
  typical_cheque?: string;
  fund_size?: string;
  founding_year?: number;
  investment_count?: number;
  portfolio?: string[];
  news?: { title: string; date?: string; url?: string }[];
  hosted_events?: { name: string; role?: string; date?: string }[];
  /** Sample preview only. Live responses never include contact details. */
  masked_contact?: {
    email?: string;
    linkedin?: string;
    phone?: string;
    location?: string;
  };
};

export type CustomerSummary = {
  schema_version: "standard.v1";
  id: string;
  name: string;
  firm?: string;
  role?: string;
  tier: Tier;
  why_matched: string;
  status: Status;
  warm_intro_available: boolean;
  sectors?: Labelled[];
  geography?: Place;
  intro_path?: string | null;
};

export type IntroRecord = {
  schema_version: "standard.v1";
  id: string;
  target_ref: string;
  target_name: string;
  kind: "intro" | "path_request";
  ask_type: AskType;
  status: string;
  status_label: string;
  base_status: "requested" | "withdrawn";
  message: string;
  created_at: string;
  updated_at: string;
  expires_at?: string;
  reason_code?: string;
  withdrawable: boolean;
};

export type PipelineCard = {
  schema_version: "standard.v1";
  id: string;
  target_ref: string;
  entity: "investor" | "customer";
  name: string;
  firm?: string;
  tier?: TierCode;
  status: StatusCode;
  status_label: string;
  origin: "system" | "founder";
  intro_made: boolean;
  updated_at: string;
  note?: string;
};

export type Founder = {
  index: number;
  memberId: string;
  email: string;
  name: string;
  firstName: string;
  company: string;
  initials: string;
  raising: boolean;
  focus: string;
};

export type Actor = {
  email: string;
  name: string;
  role: "incubator" | "founder";
  initials: string;
};

export type DataMode = "sample" | "live";

export type InvestorFilters = {
  q?: string;
  type?: string;
  tier?: string;
  cheque_band?: string;
  sectors?: string;
  geography?: string;
  status?: string;
  warm_intro?: string;
  stages?: string;
  topic?: string;
};
