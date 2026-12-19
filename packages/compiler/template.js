// dit v1
const DIT = {"v":1,"mode":"open","uploadedAt":0,"default":[],"custom":null};

// The only place that knows Investec's field names. Confirmed by check V1: both arrive as strings.
const read = (authorization) => ({
  cents: Number(authorization.centsAmount),
  mcc: Number(authorization.merchant.category.code),
});

const fits = (clause, tx) =>
  (clause.limit === null || tx.cents < clause.limit) &&
  (clause.mcc === null || clause.mcc.includes(tx.mcc));

const decide = (authorization, now) => {
  if (DIT.mode === "open") return true;
  const tx = read(authorization);
  if (!Number.isFinite(tx.cents) || tx.cents <= 0) return false;
  if (DIT.default.some((clause) => fits(clause, tx))) return true;
  const custom = DIT.custom;
  if (custom === null) return false;
  if (custom.expiresAt !== null && now >= custom.expiresAt) return false;
  return custom.clauses.some((clause) => fits(clause, tx));
};

const beforeTransaction = async (authorization) => {
  try {
    return decide(authorization, Date.now());
  } catch (error) {
    return false; // any surprise declines
  }
};

const afterTransaction = async (transaction) => {};
const afterDecline = async (transaction) => {};