// The company intake, grouped. Keys are the request fields of PATCH /me/company (CompanyProfileInputPatch).
export type Kind = "text" | "area" | "int" | "num" | "select" | "money" | "smoney";
export type FieldDef = { key: string; label: string; kind: Kind; options?: string[]; note?: string };
export type Col = { key: string; label: string; kind: Kind; options?: string[] };
export type RowSet = { key: string; label: string; max: number; cols: Col[] };

const STAGES = ["pre_seed", "seed", "series_a", "series_b", "growth", "profitable", "other"];
export const INDUSTRIES = ["technology", "professional_services", "healthcare", "biotech_life_sciences", "fintech", "education", "consumer", "retail", "manufacturing", "industrial_logistics", "energy", "climate_sustainability", "media", "telecommunications", "real_estate", "construction", "transportation_mobility", "food_beverage", "hospitality_travel", "agriculture", "government_public_sector", "nonprofit_social_enterprise", "legal_services", "other"];
export const SUB_CATEGORIES = ["saas", "enterprise_software", "ai_ml", "automation", "data_analytics", "cybersecurity", "cloud_infrastructure", "developer_tools", "e_commerce", "marketplace", "d2c", "retail_tech", "consumer_apps", "health_tech", "digital_health", "medtech", "biotech", "fintech", "payments", "insurtech", "wealthtech", "proptech", "legaltech", "hr_tech", "govtech", "edtech", "climate_tech", "clean_energy", "agritech", "food_tech", "manufacturing_tech", "industrial_iot", "supply_chain", "logistics", "mobility", "travel_tech", "hospitality", "media_content", "marketing_services", "consulting", "accounting_services", "legal_services", "professional_services", "climate", "consumer", "b2b_services", "social_impact", "non_dilutive_grants", "other"];

const t = (key: string, label: string, kind: Kind = "text", options?: string[]): FieldDef => ({ key, label, kind, options });

export type Group = { id: string; label: string; fields: FieldDef[]; rows?: RowSet[]; special?: "sub_categories" | "use_of_funds" | "prior_funding" | "cap_table" };

export const GROUPS: Group[] = [
  {
    id: "identity",
    label: "Identity",
    special: "sub_categories",
    fields: [
      t("company_name", "Company name"), t("dba", "Doing business as"),
      t("legal_structure", "Legal structure", "select", ["corporation", "llc", "partnership", "sole_proprietorship", "non_profit", "other"]),
      t("industry", "Sector", "select", INDUSTRIES), t("company_stage", "Company stage", "select", STAGES),
      t("company_size", "Company size", "select", ["0-2", "0-5", "2-5", "2-10", "11-25", "26-50", "51-100", "101-250", "250+"]),
      t("year_established", "Year established", "int"), t("tagline", "Tagline"), t("website", "Website"),
      t("country_of_registration", "Country of registration"), t("country", "Country"), t("province", "Province or state"), t("city", "City"), t("postal_code", "Postal code"),
      t("street_number", "Street number"), t("street_name", "Street name"), t("unit_number", "Unit"), t("contact_phone", "Company phone"),
      t("summary", "Summary", "area"),
    ],
  },
  { id: "founder", label: "Founder", fields: [t("founder_full_name", "Founder full name"), t("founder_role", "Founder role")] },
  {
    id: "strategy",
    label: "Strategy",
    fields: [
      t("problem_statement", "Problem", "area"), t("solution", "Solution", "area"), t("target_market", "Target market", "area"), t("business_model", "Business model", "area"),
      t("competitive_advantages", "Competitive advantages", "area"), t("sales_strategy", "Sales strategy", "area"), t("exit_strategy", "Exit strategy", "area"),
      t("customers", "Customers", "area"), t("competitors", "Competitors", "area"), t("about_the_business", "About the business", "area"), t("key_assumptions", "Key assumptions", "area"),
    ],
  },
  {
    id: "program",
    label: "Program facts",
    fields: [t("growth_plan", "Growth potential", "area"), t("commercialization", "Commercialization pathway", "area"), t("program_alignment", "Program alignment", "area"), t("project_focus", "Project readiness", "area")],
  },
  {
    id: "team",
    label: "Team",
    fields: [],
    rows: [{ key: "team", label: "Team members", max: 30, cols: [{ key: "name", label: "Name", kind: "text" }, { key: "role", label: "Role", kind: "text" }, { key: "email", label: "Email", kind: "text" }, { key: "linkedin_url", label: "LinkedIn address", kind: "text" }, { key: "bio", label: "Bio", kind: "text" }, { key: "shares_percent", label: "Shares (%)", kind: "num" }] }],
  },
  {
    id: "traction",
    label: "Traction",
    fields: [t("annual_revenue", "Annual revenue", "money"), t("revenue_ytd", "Revenue year to date", "money"), t("arr", "Annual recurring revenue", "money"), t("mrr", "Monthly recurring revenue", "money"), t("active_customers", "Active customers", "int"), t("mom_growth_pct", "Month-over-month growth (%)", "num"), t("nrr_pct", "Net revenue retention (%)", "num"), t("grr_pct", "Gross revenue retention (%)", "num"), t("cac", "Customer acquisition cost", "money"), t("ltv", "Customer lifetime value", "money"), t("logo_churn_pct", "Logo churn (%)", "num")],
  },
  {
    id: "financials",
    label: "Financials",
    special: "use_of_funds",
    fields: [t("cash_on_hand", "Cash on hand", "money"), t("monthly_net_burn", "Monthly net burn", "money"), t("runway_months", "Runway (months)", "int"), t("ebitda", "EBITDA (may be negative)", "smoney"), t("total_debt", "Total debt", "money"), t("raise_stage", "Raise stage", "select", ["pre_seed", "seed", "series_a", "series_b", "growth", "strategic_round", "other"]), t("raise_amount", "Raise amount (whole units)", "int"), t("raise_currency", "Raise currency", "select", ["CAD", "USD"]), t("raise_duration_months", "Raise duration (months)", "int"), t("minimum_ask", "Minimum ask", "money"), t("maximum_ask", "Maximum ask", "money")],
    rows: [{ key: "yearly_projections", label: "Yearly projections", max: 6, cols: [{ key: "year", label: "Year", kind: "text" }, { key: "revenue", label: "Revenue", kind: "money" }, { key: "cogs", label: "Cost of goods", kind: "money" }, { key: "expenses", label: "Expenses", kind: "money" }, { key: "net", label: "Net", kind: "smoney" }] }],
  },
  {
    id: "cap",
    label: "Cap table",
    special: "cap_table",
    fields: [],
    rows: [
      { key: "share_classes", label: "Share classes", max: 20, cols: [{ key: "name", label: "Name", kind: "text" }, { key: "type", label: "Type", kind: "select", options: ["common", "preferred", "option", "other"] }, { key: "authorized", label: "Authorized shares", kind: "num" }] },
      { key: "holders", label: "Holders", max: 200, cols: [{ key: "name", label: "Name", kind: "text" }, { key: "class", label: "Class", kind: "text" }, { key: "type", label: "Type", kind: "select", options: ["founder", "employee", "advisor", "investor", "other"] }, { key: "shares", label: "Shares", kind: "num" }, { key: "percent", label: "Percent", kind: "num" }] },
    ],
  },
];

export const USE_OF_FUNDS = ["product_development", "sales_marketing", "hiring", "operations", "working_capital", "other"];
export const PRIOR_SOURCES: RowSet = { key: "sources", label: "Prior funding sources", max: 12, cols: [{ key: "investor_name", label: "Investor", kind: "text" }, { key: "year", label: "Year", kind: "int" }, { key: "website", label: "Website", kind: "text" }, { key: "amount", label: "Amount", kind: "money" }] };
