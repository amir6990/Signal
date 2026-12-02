// directive 38, addendum L3/L2 — evidence grade of a cell's operational forecast (fixed mapping, nothing here is tuned on outcomes)
//   A = tier robust AND replay «مهارت مثبت» AND (stock: lock-excluded skill > 0 and lock-excluded p < 0.10)   B = replay positive but not A   C = «شواهد ناکافی» (information only)   X = «تنزل» or stock mechanical flag (no forecast shown)   null = status not approved/trial
module.exports = function grade(c, f, status, tier) { if (!(status === 'approved' || status === 'trial')) return null; if (c.verdict === 'تنزل') return 'X';
  const nl = c.nolock; if (f === 'stock' && nl && nl.hold && nl.hold.skill != null && nl.hold.skill <= 0) return 'X';
  if (c.verdict !== 'مهارت مثبت در بازپخش') return 'C';
  const nlOk = f !== 'stock' || (nl && nl.hold && nl.hold.skill > 0 && nl.live && nl.live.pBetter != null && nl.live.pBetter < 0.10);
  return tier === 'robust' && nlOk ? 'A' : 'B'; };
module.exports.mechanical = (c, f) => f === 'stock' && c.nolock && c.nolock.hold && c.nolock.hold.skill != null && c.nolock.hold.skill <= 0;
